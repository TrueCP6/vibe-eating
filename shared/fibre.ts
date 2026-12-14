import type { FodmapFile } from './fodmap';
import { amountGrams } from './nutrition';
import type { Recipe } from './recipes';
import type { IngredientDef } from './types';

/**
 * Dietary fibre of each ingredient, by type, from data/fibre.json. Values are g
 * per 100 g (per 100 ml for ml ingredients) as the recipe amount counts it, like
 * `nutrition`. A value is null when no source gives it yet.
 */
export const FIBRE_TYPES = ['fructans', 'gos', 'pectin', 'betaGlucan', 'gums', 'resistantStarch', 'hemicellulose', 'cellulose', 'lignin', 'chitin'] as const;
export type FibreType = (typeof FIBRE_TYPES)[number];

/** Types derived from the ingredient's USDA total fibre and its profile. */
export const PROFILE_TYPES = ['pectin', 'betaGlucan', 'gums', 'hemicellulose', 'cellulose', 'lignin', 'chitin'] as const satisfies readonly FibreType[];
/** Types copied from data/fodmap.json (oligosaccharides, which the USDA total leaves out). */
export const FODMAP_TYPES = ['fructans', 'gos'] as const satisfies readonly FibreType[];

export type Solubility = 'soluble' | 'insoluble';
/** How much of it gut bacteria ferment: high = rapidly and almost completely; none = passes through intact. */
export type Fermentability = 'high' | 'moderate' | 'low' | 'none';

export const FIBRE_INFO: Record<FibreType, { label: string; solubility: Solubility; fermentability: Fermentability }> = {
  fructans: { label: 'Fructans (inulin, FOS)', solubility: 'soluble', fermentability: 'high' },
  gos: { label: 'GOS', solubility: 'soluble', fermentability: 'high' },
  pectin: { label: 'Pectin', solubility: 'soluble', fermentability: 'high' },
  betaGlucan: { label: 'Beta-glucan', solubility: 'soluble', fermentability: 'high' },
  gums: { label: 'Gums and mucilages', solubility: 'soluble', fermentability: 'high' },
  resistantStarch: { label: 'Resistant starch', solubility: 'insoluble', fermentability: 'high' },
  hemicellulose: { label: 'Hemicellulose', solubility: 'insoluble', fermentability: 'moderate' },
  cellulose: { label: 'Cellulose', solubility: 'insoluble', fermentability: 'low' },
  lignin: { label: 'Lignin', solubility: 'insoluble', fermentability: 'none' },
  chitin: { label: 'Chitin (mushrooms)', solubility: 'insoluble', fermentability: 'low' },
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
  /** Key in FibreFile.references; 'profile' and 'fodmap' values are filled by deriveFibre. */
  src: string;
  note?: string;
}

export interface IngredientFibre extends Record<FibreType, FibreValue | null> {
  /** How the USDA total splits into polysaccharide types: a key of FibreFile.profiles. */
  profile: string;
  /** Total dietary fibre as USDA measures it (AOAC 985.29/991.43): the polysaccharides, without fructans, GOS or most resistant starch. */
  usdaTotal: FibreValue | null;
}

export interface FibreProfile {
  note: string;
  /** Share of the USDA total in each polysaccharide type; sums to 1. */
  split: Partial<Record<(typeof PROFILE_TYPES)[number], number>>;
}

export interface FibreFile {
  about: string;
  references: Record<string, string>;
  profiles: Record<string, FibreProfile>;
  ingredients: Record<string, IngredientFibre>;
}

const round = (g: number) => +g.toFixed(2);

/**
 * Fills the derived values of every ingredient: the polysaccharide types from
 * usdaTotal × its profile, and fructans and GOS from the FODMAP file. Values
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
    for (const t of PROFILE_TYPES) {
      if (r[t] && r[t]!.src !== 'profile') continue;
      set(r, t, r.usdaTotal ? { g: round(r.usdaTotal.g * (profile.split[t] ?? 0)), src: 'profile' } : null);
    }
    for (const t of FODMAP_TYPES) {
      if (r[t] && r[t]!.src !== 'fodmap') continue;
      const v = fodmaps.ingredients[id]?.[t];
      set(r, t, v ? { g: v.g, src: 'fodmap' } : null);
    }
  }
  return changed;
}

/** Writes the file one ingredient value per line, so diffs stay readable. */
export function formatFibreFile(f: FibreFile): string {
  const keys = ['profile', 'usdaTotal', ...FIBRE_TYPES] as const;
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
    }
  }
  return Object.keys(file.references).filter((k) => used.has(k));
}
