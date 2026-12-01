import { describe, expect, it } from 'vitest';
import catalogue from '../data/ingredients.json';
import { amountNutrients, recipeNutrition } from './nutrition';
import { parseRecipe } from './recipes';
import type { IngredientDef } from './types';

const all = catalogue as IngredientDef[];
const map = new Map(all.map((i) => [i.id, i]));

describe('nutrition data', () => {
  it('every catalogue ingredient has kcal, protein, carbs and fat', () => {
    for (const i of all) {
      const n = i.nutrition;
      expect(n, i.id).toBeDefined();
      for (const k of ['kcal', 'protein', 'carbs', 'fat'] as const) expect(n![k], `${i.id}.${k}`).toBeGreaterThanOrEqual(0);
      expect(n!.protein + n!.carbs + n!.fat, i.id).toBeLessThanOrEqual(100.5);
    }
  });

  it('every ingredient names its source: USDA FoodData Central ids, or a reason for a hand estimate', () => {
    for (const i of all) {
      const s = i.nutritionSource;
      expect(s, i.id).toBeDefined();
      if ('usda' in s!) expect(typeof s.usda === 'number' || (Array.isArray(s.usda) && s.usda.length > 0), i.id).toBe(true);
      else expect(s!.estimate, i.id).toBeTruthy();
    }
  });

  it('energy roughly matches 4/4/9 kcal per g of protein/carbs/fat', () => {
    for (const i of all) {
      if (['vanilla-extract', 'apple-cider-vinegar', 'red-wine-vinegar'].includes(i.id)) continue; // energy mostly from alcohol / acetic acid
      const n = i.nutrition!;
      const est = 4 * n.protein + 4 * n.carbs + 9 * n.fat;
      // Lower bound is loose: total carbs include fibre (~2 kcal/g), a lot in spices.
      expect(n.kcal, i.id).toBeLessThanOrEqual(est * 1.15 + 10);
      expect(n.kcal, i.id).toBeGreaterThanOrEqual(est * 0.55 - 10);
    }
  });
});

describe('amountNutrients', () => {
  it('converts recipe units: spoons via density, items via perEach', () => {
    const oil = amountNutrients(1, 'tbsp', map.get('olive-oil')!)!;
    expect(oil.kcal).toBeCloseTo(120.6, 1); // 15 ml
    const egg = amountNutrients(2, 'ea', map.get('eggs-large')!)!;
    expect(egg.protein).toBeCloseTo(2 * 0.55 * 11.1, 5);
  });
});

describe('recipeNutrition', () => {
  it('counts first choices only, skips optional items, divides by servings', () => {
    const r = parseRecipe(
      't',
      `name: T
servings: 2
ingredients:
  - use: { ingredient: chicken-breast, amount: 400, unit: g }
    substitutes:
      - { ingredient: olive-oil, amount: 1, unit: l }
  - use: { ingredient: basmati-rice, amount: 200, unit: g }
    optional: true
instructions: [x]
`,
    );
    const n = recipeNutrition(r, map);
    expect(n.missing).toEqual([]);
    expect(n.total.protein).toBeCloseTo(90, 5);
    expect(n.perServing.kcal).toBeCloseTo(240, 5);
  });
});
