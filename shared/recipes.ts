import { parse } from 'yaml';
import type { RecipeTime } from './cookTime';
import type { IngredientDef } from './types';
import { RECIPE_UNITS } from './units';

/** One ingredient in a given amount. */
export interface Component {
  ingredient: string; // id in data/ingredients.json
  amount: number;
  unit: string; // key of RECIPE_UNITS
  note?: string;
}

/** One way to fill a recipe slot: a single ingredient or several used together. */
export type IngredientOption = Component[];

/** A recipe slot: options ordered best first. options[0] is what the recipe calls for. */
export interface RecipeItem {
  options: IngredientOption[];
  note?: string;
  /** Optional ingredient (e.g. a garnish): shown, but not costed or bought. */
  optional?: boolean;
}

export interface Recipe {
  id: string;
  name: string;
  servings: number;
  tags: string[];
  ingredients: RecipeItem[];
  instructions: string[];
  notes?: string;
  /** Where the recipe came from. */
  source?: string;
  /** Published prep/cook/total minutes for `servings` (or estimated from the method). */
  time?: RecipeTime;
}

type RawComponent = Component | Component[];
interface RawItem {
  use: RawComponent;
  substitutes?: RawComponent[];
  note?: string;
  optional?: boolean;
}

const asList = (c: RawComponent): Component[] => (Array.isArray(c) ? c : [c]);

/** Parse a recipe YAML file (see data/recipes/README.md for the format). */
export function parseRecipe(id: string, text: string): Recipe {
  const raw = parse(text) as {
    name: string;
    servings: number;
    tags?: string[];
    ingredients: RawItem[];
    instructions: string[] | string;
    notes?: string;
    source?: string;
    time?: RecipeTime;
  };
  return {
    id,
    name: raw.name,
    servings: raw.servings,
    tags: raw.tags ?? [],
    ingredients: (raw.ingredients ?? []).map((i) => ({
      options: [asList(i.use), ...(i.substitutes ?? []).map(asList)],
      ...(i.note ? { note: i.note } : {}),
      ...(i.optional ? { optional: true } : {}),
    })),
    instructions: Array.isArray(raw.instructions) ? raw.instructions : [raw.instructions],
    ...(raw.notes ? { notes: raw.notes } : {}),
    ...(raw.source ? { source: raw.source } : {}),
    ...(raw.time ? { time: raw.time } : {}),
  };
}

/** Problems with a recipe (unknown ingredients, bad units, missing fields). Empty = valid. */
export function validateRecipe(r: Recipe, ingredients: Map<string, IngredientDef>): string[] {
  const errs: string[] = [];
  if (!r.name) errs.push('missing name');
  if (!(r.servings > 0)) errs.push('servings must be > 0');
  if (!r.ingredients.length) errs.push('no ingredients');
  if (!r.instructions.length || r.instructions.some((s) => typeof s !== 'string' || !s.trim())) errs.push('missing instructions');
  if (r.time && !(r.time.total > 0 && r.time.prep >= 0 && r.time.cook >= 0)) errs.push('time needs prep, cook and total minutes (total > 0)');
  r.ingredients.forEach((item, i) =>
    item.options.forEach((opt, o) => {
      if (!opt.length) errs.push(`ingredient ${i + 1} option ${o + 1} is empty`);
      for (const c of opt) {
        const where = `ingredient ${i + 1} option ${o + 1}`;
        if (!ingredients.has(c.ingredient)) errs.push(`${where}: unknown ingredient "${c.ingredient}" (add it to data/ingredients.json)`);
        if (!RECIPE_UNITS[c.unit]) errs.push(`${where}: unknown unit "${c.unit}"`);
        if (!(c.amount > 0)) errs.push(`${where}: amount must be > 0`);
      }
    }),
  );
  return errs;
}
