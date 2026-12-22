import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildBaskets, costRecipe, recipeAtStore } from './pricing';
import { recipeNutrition } from './nutrition';
import { parseRecipe, validateRecipe } from './recipes';
import type { IngredientDef, PriceFile, Product, StoreId } from './types';

const catalogue = JSON.parse(readFileSync('data/ingredients.json', 'utf8')) as IngredientDef[];
const catalogueMap = new Map(catalogue.map((i) => [i.id, i]));

describe('recipes in data/recipes', () => {
  const files = readdirSync('data/recipes').filter((f) => f.endsWith('.yaml'));
  it('has recipes', () => expect(files.length).toBeGreaterThan(0));
  it.each(files)('%s is valid', (f) => {
    const r = parseRecipe(f.replace(/\.yaml$/, ''), readFileSync(`data/recipes/${f}`, 'utf8'));
    expect(validateRecipe(r, catalogueMap)).toEqual([]);
  });
});

const ing = (id: string): IngredientDef => ({ id, name: id, unit: 'g', search: id, perishable: true });
const ingredients = new Map(['baharat', 'cumin', 'coriander', 'wine', 'sherry', 'mirin'].map((id) => [id, ing(id)]));
const prod = (store: StoreId, id: string, price: number, grams: number): Product => ({ store, id, name: id, price, size: { qty: grams, unit: 'g' } });

// pnp has baharat; checkers only the component spices; woolworths has nothing for baharat.
// Wine: pnp has wine and sherry; checkers only mirin.
const prices: PriceFile = {
  generatedAt: '',
  stores: {} as PriceFile['stores'],
  ingredients: {
    baharat: { pnp: [prod('pnp', 'b', 50, 100)] },
    cumin: { checkers: [prod('checkers', 'c', 10, 100)], woolworths: [prod('woolworths', 'c2', 10, 100)] },
    coriander: { checkers: [prod('checkers', 'd', 20, 100)] },
    wine: { pnp: [prod('pnp', 'w', 100, 1000)] },
    sherry: { pnp: [prod('pnp', 's', 50, 1000)] },
    mirin: { checkers: [prod('checkers', 'm', 200, 1000)] },
  },
};

const recipe = parseRecipe(
  'test',
  `
name: Test
servings: 2
ingredients:
  - use: { ingredient: baharat, amount: 10, unit: g }
    substitutes:
      - - { ingredient: cumin, amount: 5, unit: g }
        - { ingredient: coriander, amount: 5, unit: g }
  - use: { ingredient: wine, amount: 100, unit: g }
    substitutes:
      - { ingredient: sherry, amount: 100, unit: g }
      - { ingredient: mirin, amount: 50, unit: g }
instructions: [Cook.]
`,
);
const opts = { usePromos: false, pins: {} };

describe('substitutions', () => {
  const costs = Object.fromEntries(costRecipe(recipe, ingredients, prices, opts).map((c) => [c.store, c]));

  it('parses options best first, with multi-ingredient substitutions', () => {
    expect(recipe.ingredients[0].options.map((o) => o.map((c) => c.ingredient))).toEqual([['baharat'], ['cumin', 'coriander']]);
    expect(recipe.ingredients[1].options).toHaveLength(3);
  });

  it('uses the first choice when the store has it, even if a substitute is cheaper', () => {
    expect(costs.pnp.items[1]).toMatchObject({ optionIndex: 0 });
    expect(costs.pnp.items[0]?.cost).toBeCloseTo(5);
    expect(costs.pnp.substituted).toBe(0);
  });

  it('falls back to a multi-ingredient substitution', () => {
    const b = costs.checkers.items[0]!;
    expect(b.optionIndex).toBe(1);
    expect(b.components.map((c) => c.ingredient.id)).toEqual(['cumin', 'coriander']);
    expect(b.cost).toBeCloseTo(0.5 + 1);
  });

  it('skips to the next option when one component of a combination is missing', () => {
    expect(costs.woolworths.items[0]).toBeUndefined();
    expect(costs.woolworths.missing).toEqual(['baharat', 'wine']);
  });

  it('uses the third option when the first two are unavailable', () => {
    expect(costs.checkers.items[1]).toMatchObject({ optionIndex: 2 });
    expect(costs.checkers.substituted).toBe(2);
  });

  it('scales with servings', () => {
    const four = costRecipe(recipe, ingredients, prices, opts, 4).find((c) => c.store === 'pnp')!;
    expect(four.total).toBeCloseTo(costs.pnp.total * 2);
  });

  it('builds per-store baskets of whole packs from the chosen options', () => {
    const baskets = Object.fromEntries(buildBaskets([{ recipe, servings: 2 }, { recipe, servings: 2 }], ingredients, prices, opts).map((b) => [b.store, b]));
    expect(baskets.checkers.lines.map((l) => l.ingredient.id)).toEqual(['coriander', 'cumin', 'mirin']);
    expect(baskets.pnp.lines.find((l) => l.ingredient.id === 'baharat')).toMatchObject({ baseQty: 20, packs: 1, cost: 50 });
    expect(baskets.woolworths.missing).toHaveLength(4);
  });
});

describe('nutrition as bought at a store', () => {
  const food = (id: string, kcal: number): [string, IngredientDef] => [id, { ...ing(id), nutrition: { kcal, protein: 0, carbs: 0, fat: 0 } }];
  const map = new Map([food('wine', 100), food('sherry', 200), food('mirin', 300), food('cumin', 50)]);
  const r = parseRecipe(
    'n',
    `
name: n
servings: 2
ingredients:
  - use: { ingredient: wine, amount: 100, unit: g }
    substitutes:
      - { ingredient: sherry, amount: 100, unit: g }
      - { ingredient: mirin, amount: 50, unit: g }
  - use: { ingredient: cumin, amount: 100, unit: g }
instructions: [x]
`,
  );
  const kcal = (store: StoreId) => {
    const cost = costRecipe(r, map, prices, { usePromos: false, pins: {} }).find((c) => c.store === store)!;
    return recipeNutrition(recipeAtStore(r, cost), map).perServing.kcal;
  };
  it('counts the substitution, in its own amount, only where the store needs it', () => {
    expect(kcal('pnp')).toBe((100 + 50) / 2); // wine in stock; the missing cumin still counts as written
    expect(kcal('checkers')).toBe((150 + 50) / 2); // mirin instead of wine
    expect(recipeNutrition(r, map).perServing.kcal).toBe(75); // the recipe itself is unchanged
  });
});
