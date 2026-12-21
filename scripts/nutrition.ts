/**
 * Fill each ingredient's `nutrition` in data/ingredients.json from USDA
 * FoodData Central (SR Legacy, public domain), using its `nutritionSource`:
 *   { "usda": 171287 }                       one USDA food (fdcId)
 *   { "usda": [[170922, 2], [170923, 1]] }   a blend, by weight
 *   { "factor": 0.88 }                       share of the recipe amount that is eaten/used (shell, bone, juice)
 *   { "estimate": "why" }                    no USDA match: `nutrition` is entered by hand and left alone
 * ml ingredients get values per 100 ml (USDA gives per 100 g; converted with `density`).
 *
 *   npx tsx scripts/nutrition.ts            downloads the dataset to .cache/fdc on first run
 *   npx tsx scripts/nutrition.ts --check    only report differences
 *
 * It also fills the FODMAP values in data/fodmap.json whose src is "usda" (excess
 * fructose = fructose − glucose, and lactose) with their bounds, from the same USDA foods, and each
 * ingredient's fibre in data/fibre.json: usdaTotal (total dietary fibre) whose src
 * is "usda", then the types derived from it and from the FODMAP file.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FibreFile } from '../shared/fibre';
import { deriveFibre, formatFibreFile } from '../shared/fibre';
import type { FodmapFile, FodmapValue } from '../shared/fodmap';
import { FODMAP_FIELDS, formatFodmapFile } from '../shared/fodmap';
import type { IngredientDef, Nutrients } from '../shared/types';

const DATASET = 'FoodData_Central_sr_legacy_food_json_2018-04';
const CACHE = '.cache/fdc';
const FILE = 'data/ingredients.json';
const FODMAP_FILE = 'data/fodmap.json';
const FIBRE_FILE = 'data/fibre.json';

/** Sugars USDA lists for a food; undefined = not analysed. */
type Sugars = { fructose?: number; glucose?: number; lactose?: number; total?: number };

type UsdaFood = { description: string; n: Nutrients; sugars: Sugars; fibre?: number };

function loadUsda(): Map<number, UsdaFood> {
  const json = join(CACHE, `${DATASET}.json`);
  if (!existsSync(json)) {
    mkdirSync(CACHE, { recursive: true });
    const zip = join(CACHE, `${DATASET}.zip`);
    console.log(`Downloading ${DATASET}…`);
    execFileSync('curl', ['-sSfL', '-o', zip, `https://fdc.nal.usda.gov/fdc-datasets/${DATASET}.zip`], { stdio: 'inherit' });
    execFileSync('unzip', ['-oq', zip, '-d', CACHE], { stdio: 'inherit' });
  }
  type Food = { fdcId: number; description: string; foodNutrients: { amount?: number; nutrient?: { number: string } }[] };
  const foods = (JSON.parse(readFileSync(json, 'utf8')) as { SRLegacyFoods: Food[] }).SRLegacyFoods;
  const map = new Map<number, UsdaFood>();
  for (const f of foods) {
    const listed = (num: string) => f.foodNutrients.find((x) => x.nutrient?.number === num);
    const get = (num: string) => listed(num)?.amount ?? 0;
    const sugar = (num: string) => (listed(num) ? get(num) : undefined);
    // 208 energy (kcal), 203 protein, 205 carbohydrate (by difference), 204 total fat; 212 fructose, 211 glucose, 213 lactose, 269 total sugars; 291 total dietary fibre
    map.set(f.fdcId, {
      description: f.description,
      n: { kcal: get('208'), protein: get('203'), carbs: get('205'), fat: get('204') },
      sugars: { fructose: sugar('212'), glucose: sugar('211'), lactose: sugar('213'), total: sugar('269') },
      fibre: sugar('291'),
    });
  }
  return map;
}

const round = (n: Nutrients): Nutrients => ({
  kcal: Math.round(n.kcal),
  protein: +n.protein.toFixed(1),
  carbs: +n.carbs.toFixed(1),
  fat: +n.fat.toFixed(1),
});

const check = process.argv.includes('--check');
const usda = loadUsda();
const ingredients = JSON.parse(readFileSync(FILE, 'utf8')) as IngredientDef[];
let changed = 0;
for (const ing of ingredients) {
  const src = ing.nutritionSource;
  if (!src) throw new Error(`${ing.id}: no nutritionSource`);
  if ('estimate' in src) {
    if (!ing.nutrition) throw new Error(`${ing.id}: estimate without nutrition`);
    continue;
  }
  const parts: [number, number][] = typeof src.usda === 'number' ? [[src.usda, 1]] : src.usda;
  const total = parts.reduce((a, [, w]) => a + w, 0);
  const sum: Nutrients = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  for (const [id, w] of parts) {
    const food = usda.get(id);
    if (!food) throw new Error(`${ing.id}: USDA food ${id} not found`);
    for (const k of Object.keys(sum) as (keyof Nutrients)[]) sum[k] += (food.n[k] * w) / total;
  }
  const f = (src.factor ?? 1) * (ing.unit === 'ml' ? (ing.density ?? 1) : 1);
  const n = round({ kcal: sum.kcal * f, protein: sum.protein * f, carbs: sum.carbs * f, fat: sum.fat * f });
  if (JSON.stringify(n) !== JSON.stringify(ing.nutrition)) {
    changed++;
    console.log(`${ing.id.padEnd(28)} ${JSON.stringify(ing.nutrition)} -> ${JSON.stringify(n)}  (${parts.map(([id]) => usda.get(id)!.description).join(' + ')})`);
    ing.nutrition = n;
  }
}
if (!check) writeFileSync(FILE, `[\n${ingredients.map((i) => `  ${JSON.stringify(i)}`).join(',\n')}\n]\n`);
console.log(`${changed} ingredient${changed === 1 ? '' : 's'} ${check ? 'differ' : 'updated'}.`);

// FODMAPs: fill the USDA-derived values and their bounds (the rules are listed under "bounds" in the file).
/** Natural variation allowed around a measured value. */
const SPREAD = 0.3;
/** Error allowed on fructose and glucose each; it adds up in their difference. */
const SUGAR_ERROR = 0.15;
const fodmaps = JSON.parse(readFileSync(FODMAP_FILE, 'utf8')) as FodmapFile;
let fodmapChanged = 0;
for (const ing of ingredients) {
  const r = fodmaps.ingredients[ing.id];
  if (!r) throw new Error(`${ing.id}: missing from ${FODMAP_FILE}`);
  const src = ing.nutritionSource!;
  for (const k of FODMAP_FIELDS) {
    const val = r[k];
    if (val?.src !== 'usda') continue;
    if ('estimate' in src) throw new Error(`${ing.id}.${k}: src usda but nutrition is a hand estimate`);
    const parts: [number, number][] = typeof src.usda === 'number' ? [[src.usda, 1]] : src.usda;
    const total = parts.reduce((a, [, w]) => a + w, 0);
    const avg = (s: keyof Sugars) =>
      parts.reduce((a, [id, w]) => {
        const x = usda.get(id)!.sugars[s];
        if (x === undefined) throw new Error(`${ing.id}.${k}: USDA food ${id} lists no ${s}`);
        return a + (x * w) / total;
      }, 0);
    const scale = (src.factor ?? 1) * (ing.unit === 'ml' ? (ing.density ?? 1) : 1);
    const scaled = (x: number) => +(Math.max(0, x) * scale).toFixed(2);
    let next: Pick<FodmapValue, 'min' | 'max' | 'g'>;
    if (val.basis === 'ceiling') {
      // What the sugars and fibre USDA lists leave over; excess fructose can be at most all the sugar.
      const max = parts.reduce((a, [id, w]) => {
        const { n, sugars, fibre } = usda.get(id)!;
        return a + ((k === 'excessFructose' ? (sugars.total ?? n.carbs) : Math.max(0, n.carbs - (sugars.total ?? 0) - (fibre ?? 0))) * w) / total;
      }, 0);
      next = { min: 0, max: scaled(max) };
    } else if (k === 'lactose') {
      const x = avg('lactose');
      next = { min: scaled(x * (1 - SPREAD)), max: scaled(x * (1 + SPREAD)), g: scaled(x) };
    } else {
      const [f, g] = [avg('fructose'), avg('glucose')];
      next = { min: scaled(f * (1 - SUGAR_ERROR) - g * (1 + SUGAR_ERROR)), max: scaled(f * (1 + SUGAR_ERROR) - g * (1 - SUGAR_ERROR)), g: scaled(f - g) };
    }
    // A bound the note widens with another source is kept.
    if (val.basis === 'cited') next = { ...next, min: Math.min(next.min, val.min), max: Math.max(next.max, val.max) };
    if (next.min !== val.min || next.max !== val.max || next.g !== val.g) {
      fodmapChanged++;
      console.log(`${ing.id.padEnd(28)} ${k}: ${val.g} (${val.min}–${val.max}) -> ${next.g} (${next.min}–${next.max})`);
      const { src: s, note, basis } = val;
      r[k] = { ...next, basis, src: s, ...(note ? { note } : {}) };
    }
  }
}
if (!check) writeFileSync(FODMAP_FILE, formatFodmapFile(fodmaps));
console.log(`${fodmapChanged} FODMAP value${fodmapChanged === 1 ? '' : 's'} ${check ? 'differ' : 'updated'}.`);

// Fibre: the USDA total, then the types derived from it and from the FODMAPs.
const fibre = JSON.parse(readFileSync(FIBRE_FILE, 'utf8')) as FibreFile;
let fibreChanged = 0;
for (const ing of ingredients) {
  const r = fibre.ingredients[ing.id];
  if (!r) throw new Error(`${ing.id}: missing from ${FIBRE_FILE}`);
  const src = ing.nutritionSource!;
  if ('estimate' in src || (r.usdaTotal && r.usdaTotal.src !== 'usda')) continue;
  const parts: [number, number][] = typeof src.usda === 'number' ? [[src.usda, 1]] : src.usda;
  const total = parts.reduce((a, [, w]) => a + w, 0);
  // A food USDA lists no fibre for counts as 0 if it has (almost) no carbohydrate.
  const per100 = parts.reduce((a, [id, w]) => {
    const food = usda.get(id)!;
    const x = food.fibre ?? (food.n.carbs < 1 ? 0 : NaN);
    return a + (x * w) / total;
  }, 0);
  if (Number.isNaN(per100)) {
    console.log(`${ing.id.padEnd(28)} fibre: USDA lists none; fill usdaTotal in ${FIBRE_FILE} by hand`);
    continue;
  }
  const g = +(per100 * (src.factor ?? 1) * (ing.unit === 'ml' ? (ing.density ?? 1) : 1)).toFixed(2);
  if (r.usdaTotal?.g !== g) {
    fibreChanged++;
    console.log(`${ing.id.padEnd(28)} fibre: ${r.usdaTotal?.g ?? null} -> ${g}`);
    r.usdaTotal = { g, src: 'usda' };
  }
}
const derivedChanged = deriveFibre(fibre, fodmaps);
if (!check) writeFileSync(FIBRE_FILE, formatFibreFile(fibre));
console.log(`${fibreChanged} fibre total${fibreChanged === 1 ? '' : 's'} and ${derivedChanged} fibre type value${derivedChanged === 1 ? '' : 's'} ${check ? 'differ' : 'updated'}.`);

// List what is still unknown (negligible ingredients aside), to look up later.
const negligible = new Set(fodmaps.negligible.ingredients);
const unknown = ingredients
  .filter((ing) => !negligible.has(ing.id))
  .map((ing) => [ing.id, FODMAP_FIELDS.filter((k) => fodmaps.ingredients[ing.id][k] === null)] as const)
  .filter(([, ks]) => ks.length);
if (unknown.length) {
  console.log(`\nFODMAP values still unknown (${unknown.length} ingredients; fill them in ${FODMAP_FILE}):`);
  for (const [id, ks] of unknown) console.log(`  ${id.padEnd(28)} ${ks.join(', ')}`);
}
