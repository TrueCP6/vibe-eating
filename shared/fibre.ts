import type { FodmapFile } from './fodmap';
import { amountGrams } from './nutrition';
import type { Recipe } from './recipes';
import type { IngredientDef } from './types';

/**
 * Dietary fibre of each ingredient, by type, from data/fibre.json. Values are g
 * per 100 g (per 100 ml for ml ingredients) as the recipe amount counts it, like
 * `nutrition`. A value is null when no source gives it yet.
 */
export const FIBRE_TYPES = ['fructans', 'gos', 'solublePolysaccharides', 'resistantStarch', 'insolubleNonCellulosic', 'cellulose', 'lignin', 'chitin'] as const;
export type FibreType = (typeof FIBRE_TYPES)[number];

/** Types the USDA total is split into, by the ingredient's measured split or its profile. */
export const SPLIT_TYPES = ['solublePolysaccharides', 'insolubleNonCellulosic', 'cellulose', 'lignin', 'chitin'] as const satisfies readonly FibreType[];
export type SplitType = (typeof SPLIT_TYPES)[number];
/** Types copied from data/fodmap.json (oligosaccharides, which the USDA total leaves out). */
export const FODMAP_TYPES = ['fructans', 'gos'] as const satisfies readonly FibreType[];

export type Solubility = 'soluble' | 'insoluble';
/** How much of it gut bacteria ferment: high = rapidly and almost completely; none = passes through intact. */
export type Fermentability = 'high' | 'moderate' | 'low' | 'none';

export const FIBRE_INFO: Record<FibreType, { label: string; solubility: Solubility; fermentability: Fermentability }> = {
  fructans: { label: 'Fructans (inulin, FOS)', solubility: 'soluble', fermentability: 'high' },
  gos: { label: 'GOS', solubility: 'soluble', fermentability: 'high' },
  solublePolysaccharides: { label: 'Soluble polysaccharides (pectin, beta-glucan, gums)', solubility: 'soluble', fermentability: 'high' },
  resistantStarch: { label: 'Resistant starch', solubility: 'insoluble', fermentability: 'high' },
  insolubleNonCellulosic: { label: 'Hemicellulose and insoluble pectin', solubility: 'insoluble', fermentability: 'moderate' },
  cellulose: { label: 'Cellulose', solubility: 'insoluble', fermentability: 'low' },
  lignin: { label: 'Lignin', solubility: 'insoluble', fermentability: 'none' },
  chitin: { label: 'Chitin and fungal glucans', solubility: 'insoluble', fermentability: 'low' },
};

/** The four classes, solubility × fermentability, in display order. */
export const FIBRE_CLASSES = [
  { id: 'soluble-fermentable', label: 'Soluble, fermentable', solubility: 'soluble', fermentable: true },
  { id: 'soluble-unfermented', label: 'Soluble, little fermented', solubility: 'soluble', fermentable: false },
  { id: 'insoluble-fermentable', label: 'Insoluble, fermentable', solubility: 'insoluble', fermentable: true },
  { id: 'insoluble-unfermented', label: 'Insoluble, little fermented', solubility: 'insoluble', fermentable: false },
] as const;
export type FibreClass = (typeof FIBRE_CLASSES)[number];

export const isFermentable = (t: FibreType) => FIBRE_INFO[t].fermentability === 'high' || FIBRE_INFO[t].fermentability === 'moderate';
export const classTypes = (c: FibreClass): FibreType[] =>
  FIBRE_TYPES.filter((t) => FIBRE_INFO[t].solubility === c.solubility && isFermentable(t) === c.fermentable);

export interface FibreValue {
  /** g per 100 g / 100 ml. */
  g: number;
  /** Key in FibreFile.references; 'split' and 'fodmap' values are filled by deriveFibre. */
  src: string;
  note?: string;
}

/**
 * A measured split of the food's non-starch polysaccharides (Englyst method), in
 * any consistent unit (the papers give g/100 g dry weight): soluble, insoluble
 * and the cellulose part of the insoluble.
 */
export interface MeasuredSplit {
  soluble: number;
  insoluble: number;
  cellulose: number;
  /** Key in FibreFile.references. */
  src: string;
  /** Which food in the paper. */
  note: string;
}

export interface IngredientFibre extends Record<FibreType, FibreValue | null> {
  /** The food group: its lignin share, and its split where nothing was measured. A key of FibreFile.profiles. */
  profile: string;
  /** The food's own measured split; null = use the profile's. */
  measured: MeasuredSplit | null;
  /** Total dietary fibre as USDA measures it (AOAC 985.29/991.43): the polysaccharides, without fructans, GOS or most resistant starch. */
  usdaTotal: FibreValue | null;
}

export interface FibreProfile {
  note: string;
  /** Share of the USDA total in each type; sums to 1. Lignin is always taken from here (the Englyst method doesn't measure it). */
  split: Partial<Record<SplitType, number>>;
}

export interface FibreFile {
  about: string;
  references: Record<string, string>;
  profiles: Record<string, FibreProfile>;
  ingredients: Record<string, IngredientFibre>;
}

const round = (g: number) => +g.toFixed(2);

/** Shares of the USDA total in each split type, from the measured split (with the profile's lignin) or the profile. */
export function splitShares(r: IngredientFibre, profile: FibreProfile): Record<SplitType, number> {
  const p = { solublePolysaccharides: 0, insolubleNonCellulosic: 0, cellulose: 0, lignin: 0, chitin: 0, ...profile.split };
  const m = r.measured;
  if (!m) return p;
  const nsp = 1 - p.lignin;
  const total = m.soluble + m.insoluble;
  // Fungi: the insoluble part is chitin and fungal glucans rather than plant cell wall.
  const fungal = p.chitin > 0;
  return {
    solublePolysaccharides: (nsp * m.soluble) / total,
    insolubleNonCellulosic: fungal ? 0 : (nsp * (m.insoluble - m.cellulose)) / total,
    cellulose: fungal ? 0 : (nsp * m.cellulose) / total,
    lignin: p.lignin,
    chitin: fungal ? (nsp * m.insoluble) / total : 0,
  };
}

/**
 * Fills the derived values of every ingredient: the split types from usdaTotal ×
 * its shares (splitShares), and fructans and GOS from the FODMAP file. Values
 * with any other src (a measurement for that food) are left as they are.
 * Returns the number of values changed.
 */
export function deriveFibre(file: FibreFile, fodmaps: FodmapFile): number {
  let changed = 0;
  const set = (r: IngredientFibre, t: FibreType, v: FibreValue | null) => {
    if (JSON.stringify(r[t]) !== JSON.stringify(v)) {
      r[t] = v;
      changed++;
    }
  };
  for (const [id, r] of Object.entries(file.ingredients)) {
    const profile = file.profiles[r.profile];
    if (!profile) throw new Error(`${id}: unknown fibre profile ${r.profile}`);
    const shares = splitShares(r, profile);
    for (const t of SPLIT_TYPES) {
      if (r[t] && r[t]!.src !== 'split') continue;
      set(r, t, r.usdaTotal ? { g: round(r.usdaTotal.g * shares[t]), src: 'split' } : null);
    }
    for (const t of FODMAP_TYPES) {
      if (r[t] && r[t]!.src !== 'fodmap') continue;
      const v = fodmaps.ingredients[id]?.[t];
      set(r, t, v?.g !== undefined ? { g: v.g, src: 'fodmap' } : null); // bounds alone give no single amount
    }
  }
  return changed;
}

/** Writes the file one ingredient value per line, so diffs stay readable. */
export function formatFibreFile(f: FibreFile): string {
  const keys = ['profile', 'measured', 'usdaTotal', ...FIBRE_TYPES] as const;
  const ingredients = Object.entries(f.ingredients)
    .map(([id, r]) => `    ${JSON.stringify(id)}: {\n${keys.map((k) => `      ${JSON.stringify(k)}: ${JSON.stringify(r[k])}`).join(',\n')}\n    }`)
    .join(',\n');
  const block = (o: Record<string, unknown>) =>
    Object.entries(o)
      .map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)}`)
      .join(',\n');
  return `{\n  "about": ${JSON.stringify(f.about)},\n  "references": {\n${block(f.references)}\n  },\n  "profiles": {\n${block(f.profiles)}\n  },\n  "ingredients": {\n${ingredients}\n  }\n}\n`;
}

export interface FibreAmount {
  /** g from the ingredients whose value is known. */
  g: number;
  /** Ingredients whose value is unknown, so g is a lower bound. */
  unknown: string[];
}

export type RecipeFibre = Record<FibreType, FibreAmount>;

/**
 * Fibre of each type per serving of a recipe as written (first choices, without
 * optional extras), like recipeFodmaps. Unknown values of ingredients in
 * `negligible` (spices and herbs used by the pinch) count as 0.
 */
export function recipeFibre(recipe: Recipe, ingredients: Map<string, IngredientDef>, file: FibreFile, negligible: string[] = []): RecipeFibre {
  const out = Object.fromEntries(FIBRE_TYPES.map((t) => [t, { g: 0, unknown: [] as string[] }])) as RecipeFibre;
  const skip = new Set(negligible);
  for (const item of recipe.ingredients) {
    if (item.optional) continue;
    for (const c of item.options[0]) {
      const ing = ingredients.get(c.ingredient);
      const name = ing?.name ?? c.ingredient;
      const grams = ing && amountGrams(c.amount, c.unit, ing);
      const values = file.ingredients[c.ingredient];
      for (const t of FIBRE_TYPES) {
        const v = values?.[t];
        if (v === null && skip.has(c.ingredient)) continue;
        if (v?.g === 0) continue;
        if (v && grams !== undefined) out[t].g += (v.g * grams) / 100 / recipe.servings;
        else if (!out[t].unknown.includes(name)) out[t].unknown.push(name);
      }
    }
  }
  return out;
}

/** Sum of several types, with every ingredient that leaves any of them unknown. */
export function sumFibre(f: RecipeFibre, types: readonly FibreType[] = FIBRE_TYPES): FibreAmount {
  return {
    g: types.reduce((a, t) => a + f[t].g, 0),
    unknown: [...new Set(types.flatMap((t) => f[t].unknown))],
  };
}

/** The references behind a recipe's fibre values (keys of FibreFile.references, in the file's order). */
export function recipeFibreSources(recipe: Recipe, file: FibreFile): string[] {
  const used = new Set<string>();
  for (const item of recipe.ingredients) {
    if (item.optional) continue;
    for (const c of item.options[0]) {
      const r = file.ingredients[c.ingredient];
      if (!r) continue;
      for (const v of [r.usdaTotal, ...FIBRE_TYPES.map((t) => r[t])]) if (v && v.g > 0) used.add(v.src);
      if (r.usdaTotal && r.usdaTotal.g > 0) used.add(r.measured ? r.measured.src : 'profile');
    }
  }
  if (used.size) used.add('so2021');
  return Object.keys(file.references).filter((k) => used.has(k));
}
