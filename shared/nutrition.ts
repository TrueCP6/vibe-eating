import type { Recipe } from './recipes';
import type { IngredientDef, Nutrients } from './types';
import { recipeQtyToBase } from './units';

export const ZERO: Nutrients = { kcal: 0, protein: 0, carbs: 0, fat: 0 };

const add = (a: Nutrients, b: Nutrients, f = 1): Nutrients => ({
  kcal: a.kcal + b.kcal * f,
  protein: a.protein + b.protein * f,
  carbs: a.carbs + b.carbs * f,
  fat: a.fat + b.fat * f,
});

export const scaleNutrients = (n: Nutrients, f: number): Nutrients => add(ZERO, n, f);
export const sumNutrients = (list: Nutrients[]): Nutrients => list.reduce((a, b) => add(a, b), ZERO);

/** Nutrients in an amount of an ingredient, or undefined if it has no data or the unit can't be converted. */
export function amountNutrients(amount: number, unit: string, ing: IngredientDef): Nutrients | undefined {
  if (!ing.nutrition) return undefined;
  const gramsOrMl = amountGrams(amount, unit, ing);
  return gramsOrMl === undefined ? undefined : scaleNutrients(ing.nutrition, gramsOrMl / 100);
}

/** An amount of an ingredient in g (ml for ml ingredients), or undefined if the unit can't be converted. */
export function amountGrams(amount: number, unit: string, ing: IngredientDef): number | undefined {
  const base = recipeQtyToBase(amount, unit, ing);
  if (base === undefined) return undefined;
  return ing.unit === 'ea' ? (ing.perEach ? base * ing.perEach : undefined) : base;
}

export interface RecipeNutrition {
  /** Whole recipe as written (its own servings). */
  total: Nutrients;
  perServing: Nutrients;
  /** Ingredients that couldn't be counted. */
  missing: string[];
}

/**
 * Nutrition of a recipe as written: what it calls for (the first choice of each
 * ingredient, not substitutions), leaving out optional ingredients such as rice to serve.
 */
export function recipeNutrition(recipe: Recipe, ingredients: Map<string, IngredientDef>): RecipeNutrition {
  const parts: Nutrients[] = [];
  const missing: string[] = [];
  for (const item of recipe.ingredients) {
    if (item.optional) continue;
    for (const c of item.options[0]) {
      const ing = ingredients.get(c.ingredient);
      const n = ing && amountNutrients(c.amount, c.unit, ing);
      if (n) parts.push(n);
      else missing.push(ing?.name ?? c.ingredient);
    }
  }
  const total = sumNutrients(parts);
  return { total, perServing: scaleNutrients(total, 1 / recipe.servings), missing };
}

/** "520 kcal · 32 g protein" */
export const kcalProteinLabel = (n: Nutrients) => `${Math.round(n.kcal)} kcal · ${Math.round(n.protein)} g protein`;
