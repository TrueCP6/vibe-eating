import { amountGrams } from './nutrition';
import type { Recipe } from './recipes';
import type { IngredientDef } from './types';

/**
 * FODMAP content of each ingredient, from data/fodmap.json. Values are g per
 * 100 g (per 100 ml for ml ingredients), as the recipe amount counts it, like
 * `nutrition`. A field is null when no source gives it yet.
 */
export const FODMAP_FIELDS = ['excessFructose', 'lactose', 'fructans', 'gos', 'sorbitol', 'mannitol'] as const;
export type FodmapField = (typeof FODMAP_FIELDS)[number];

export interface FodmapValue {
  /** g per 100 g / 100 ml. */
  g: number;
  /** Key in FodmapFile.references; 'usda' values are filled by scripts/nutrition.ts. */
  src: string;
  note?: string;
}

export type IngredientFodmaps = Record<FodmapField, FodmapValue | null>;

export interface FodmapFile {
  about: string;
  fields: Record<FodmapField, string>;
  references: Record<string, string>;
  /** Ingredients used in amounts too small to matter: unknown values count as 0. */
  negligible: { note: string; ingredients: string[] };
  ingredients: Record<string, IngredientFodmaps>;
}

/** Writes the file one ingredient field per line, so diffs stay readable. */
export function formatFodmapFile(f: FodmapFile): string {
  const ingredients = Object.entries(f.ingredients)
    .map(([id, r]) => `    ${JSON.stringify(id)}: {\n${FODMAP_FIELDS.map((k) => `      ${JSON.stringify(k)}: ${JSON.stringify(r[k])}`).join(',\n')}\n    }`)
    .join(',\n');
  const refs = Object.entries(f.references)
    .map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)}`)
    .join(',\n');
  const negligible = `{\n    "note": ${JSON.stringify(f.negligible.note)},\n    "ingredients": ${JSON.stringify(f.negligible.ingredients)}\n  }`;
  return `{\n  "about": ${JSON.stringify(f.about)},\n  "fields": ${JSON.stringify(f.fields)},\n  "references": {\n${refs}\n  },\n  "negligible": ${negligible},\n  "ingredients": {\n${ingredients}\n  }\n}\n`;
}

/** The order of the Monash app's dots: top row fructose, lactose, mannitol; bottom row sorbitol, GOS, fructan. */
export const FODMAP_DOT_ORDER: readonly FodmapField[] = ['excessFructose', 'lactose', 'mannitol', 'sorbitol', 'gos', 'fructans'];

export const FODMAP_LABELS: Record<FodmapField, string> = {
  excessFructose: 'Fructose',
  lactose: 'Lactose',
  mannitol: 'Mannitol',
  sorbitol: 'Sorbitol',
  gos: 'GOS',
  fructans: 'Fructan',
};

export interface FodmapAmount {
  /** g per serving from the ingredients whose value is known. */
  g: number;
  /** Ingredients whose value is unknown, so g is a lower bound. */
  unknown: string[];
}

export type RecipeFodmaps = Record<FodmapField, FodmapAmount>;

/**
 * FODMAPs per serving of a recipe as written (first choices, without optional
 * extras), like recipeNutrition. Unknown values of "negligible" ingredients count as 0.
 */
export function recipeFodmaps(recipe: Recipe, ingredients: Map<string, IngredientDef>, file: FodmapFile): RecipeFodmaps {
  const out = Object.fromEntries(FODMAP_FIELDS.map((k) => [k, { g: 0, unknown: [] as string[] }])) as RecipeFodmaps;
  const negligible = new Set(file.negligible.ingredients);
  for (const item of recipe.ingredients) {
    if (item.optional) continue;
    for (const c of item.options[0]) {
      const ing = ingredients.get(c.ingredient);
      const name = ing?.name ?? c.ingredient;
      const grams = ing && amountGrams(c.amount, c.unit, ing);
      const values = file.ingredients[c.ingredient];
      for (const k of FODMAP_FIELDS) {
        const v = values?.[k];
        if (v === null && negligible.has(c.ingredient)) continue;
        if (v?.g === 0) continue;
        if (v && grams !== undefined) out[k].g += (v.g * grams) / 100 / recipe.servings;
        else if (!out[k].unknown.includes(name)) out[k].unknown.push(name);
      }
    }
  }
  return out;
}

/** Highest amount per serving of each FODMAP across recipes: the red end of the colour scale. */
export function fodmapMaxima(all: RecipeFodmaps[]): Record<FodmapField, number> {
  return Object.fromEntries(FODMAP_FIELDS.map((k) => [k, Math.max(0, ...all.map((f) => f[k].g))])) as Record<FodmapField, number>;
}

/** The references (keys of FodmapFile.references) behind a recipe's FODMAP values, in the file's order. */
export function recipeFodmapSources(recipe: Recipe, file: FodmapFile, fields: readonly FodmapField[] = FODMAP_FIELDS): string[] {
  const used = new Set<string>();
  for (const item of recipe.ingredients) {
    if (item.optional) continue;
    for (const c of item.options[0]) for (const k of fields) {
      const v = file.ingredients[c.ingredient]?.[k];
      if (v) used.add(v.src);
    }
  }
  return Object.keys(file.references).filter((r) => used.has(r));
}
