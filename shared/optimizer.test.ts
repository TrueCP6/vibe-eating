import highsLoader from 'highs';
import { readdirSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import type { PlanEntry } from './optimizer';
import { comparePurchases, optimisePurchase } from './optimizer';
import { effectivePrice, resolveItem } from './pricing';
import type { Recipe } from './recipes';
import { parseRecipe } from './recipes';
import type { DeliveryTerms, IngredientDef, PriceFile, Product, StoreId } from './types';
import { STORES } from './types';

let highs: Awaited<ReturnType<typeof highsLoader>>;
beforeAll(async () => {
  highs = await highsLoader();
});

const opts = { usePromos: false, pins: {} };
const ing = (id: string): IngredientDef => ({ id, name: id, unit: 'g', search: id, perishable: true });
const prod = (store: StoreId, id: string, price: number, grams: number): Product => ({ store, id: `${store}-${id}`, name: id, price, size: { qty: grams, unit: 'g' } });
const terms = (over: Partial<Record<StoreId, Partial<DeliveryTerms>>> = {}): Record<StoreId, DeliveryTerms> =>
  Object.fromEntries(STORES.map((s) => [s, { service: s, minOrder: 0, feeTiers: [{ minSubtotal: 0, fee: 40 }], ...over[s] }])) as Record<StoreId, DeliveryTerms>;

function setup(table: Record<string, Partial<Record<StoreId, [number, number]>>>) {
  const ingredients = new Map(Object.keys(table).map((id) => [id, ing(id)]));
  const prices: PriceFile = {
    generatedAt: '',
    stores: {} as PriceFile['stores'],
    ingredients: Object.fromEntries(
      Object.entries(table).map(([id, per]) => [id, Object.fromEntries(Object.entries(per).map(([s, [price, grams]]) => [s, [prod(s as StoreId, id, price, grams)]]))]),
    ),
  };
  return { ingredients, prices };
}

const recipeOf = (items: Record<string, number>, extra = ''): Recipe =>
  parseRecipe(
    'r',
    `name: R\nservings: 1\ningredients:\n${Object.entries(items)
      .map(([id, g]) => `  - use: { ingredient: ${id}, amount: ${g}, unit: g }`)
      .join('\n')}\n${extra}instructions: [x]\n`,
  );

describe('optimisePurchase', () => {
  it('buys everything at one store when splitting would cost an extra delivery fee', async () => {
    const { ingredients, prices } = setup({ a: { pnp: [100, 100], checkers: [90, 100] }, b: { pnp: [100, 100], checkers: [120, 100] } });
    const plan = await optimisePurchase([{ recipe: recipeOf({ a: 100, b: 100 }), servings: 1 }], ingredients, prices, opts, terms(), highs);
    expect(plan.orders.map((o) => o.store)).toEqual(['pnp']);
    expect(plan.total).toBeCloseTo(240);
  });

  it('splits across two stores when the savings beat the second delivery fee', async () => {
    const { ingredients, prices } = setup({ a: { pnp: [300, 100], checkers: [100, 100] }, b: { pnp: [100, 100], checkers: [300, 100] } });
    const plan = await optimisePurchase([{ recipe: recipeOf({ a: 100, b: 100 }), servings: 1 }], ingredients, prices, opts, terms(), highs);
    expect(plan.orders.map((o) => o.store).sort()).toEqual(['checkers', 'pnp']);
    expect(plan.total).toBeCloseTo(100 + 100 + 40 + 40);
  });

  it('accounts for minimum order values (top-up makes a small second order not worth it)', async () => {
    // Splitting saves R60 on item b, but a R50 order at Checkers must be topped up to R150.
    const { ingredients, prices } = setup({ a: { pnp: [200, 100], checkers: [400, 100] }, b: { pnp: [110, 100], checkers: [50, 100] } });
    const t = terms({ checkers: { minOrder: 150, feeTiers: [{ minSubtotal: 0, fee: 10 }] }, pnp: { feeTiers: [{ minSubtotal: 0, fee: 10 }] } });
    const plan = await optimisePurchase([{ recipe: recipeOf({ a: 100, b: 100 }), servings: 1 }], ingredients, prices, opts, t, highs);
    expect(plan.orders.map((o) => o.store)).toEqual(['pnp']);
    expect(plan.total).toBeCloseTo(320);
  });

  it('tops up a single small order to the minimum', async () => {
    const { ingredients, prices } = setup({ a: { pnp: [50, 100] } });
    const plan = await optimisePurchase([{ recipe: recipeOf({ a: 100 }), servings: 1 }], ingredients, prices, opts, terms({ pnp: { minOrder: 100 } }), highs);
    expect(plan.orders[0]).toMatchObject({ store: 'pnp', subtotal: 50, topUp: 50, deliveryFee: 40, total: 140 });
  });

  it('uses free-delivery tiers', async () => {
    const { ingredients, prices } = setup({ a: { pnp: [360, 100], woolworths: [340, 100] } });
    const t = terms({ pnp: { feeTiers: [{ minSubtotal: 0, fee: 37 }, { minSubtotal: 350, fee: 0 }] }, woolworths: { feeTiers: [{ minSubtotal: 0, fee: 45 }] } });
    const plan = await optimisePurchase([{ recipe: recipeOf({ a: 100 }), servings: 1 }], ingredients, prices, opts, t, highs);
    expect(plan.orders[0]).toMatchObject({ store: 'pnp', deliveryFee: 0, total: 360 });
  });

  it('respects a maximum number of items per order', async () => {
    const { ingredients, prices } = setup({ a: { woolworths: [10, 100], pnp: [12, 100] } });
    const t = terms({ woolworths: { maxItems: 3 } });
    const plan = await optimisePurchase([{ recipe: recipeOf({ a: 500 }), servings: 1 }], ingredients, prices, opts, t, highs);
    expect(plan.orders.map((o) => o.store)).toEqual(['pnp']);
  });

  it('rounds up to whole packs and combines quantities across recipes', async () => {
    const { ingredients, prices } = setup({ a: { pnp: [30, 1000] } });
    const r = recipeOf({ a: 600 });
    const plan = await optimisePurchase([{ recipe: r, servings: 1 }, { recipe: r, servings: 1 }], ingredients, prices, opts, terms(), highs);
    expect(plan.orders[0].lines[0]).toMatchObject({ packs: 2, baseQty: 1200, cost: 60 });
  });

  it('uses each store’s best available substitution and reports items no store has', async () => {
    const { ingredients, prices } = setup({ baharat: { pnp: [100, 100] }, cumin: { checkers: [10, 100] }, sumac: {} });
    const recipe = recipeOf(
      {},
      '',
    );
    recipe.ingredients = parseRecipe(
      'r',
      `name: R\nservings: 1\ningredients:\n  - use: { ingredient: baharat, amount: 10, unit: g }\n    substitutes:\n      - { ingredient: cumin, amount: 10, unit: g }\n  - use: { ingredient: sumac, amount: 5, unit: g }\ninstructions: [x]\n`,
    ).ingredients;
    const plan = await optimisePurchase([{ recipe, servings: 1 }], ingredients, prices, opts, terms(), highs);
    expect(plan.assignments).toEqual([{ recipe: 'R', item: 'baharat', store: 'checkers', optionIndex: 1 }]);
    expect(plan.unavailable).toEqual(['sumac (R)']);
  });
});

/** Exhaustive search over every slot→store assignment, for cross-checking the solver. */
function bruteForce(entries: PlanEntry[], ingredients: Map<string, IngredientDef>, prices: PriceFile, t: Record<StoreId, DeliveryTerms>): number {
  const slots = entries.flatMap(({ recipe, servings }) =>
    recipe.ingredients.map((item) => STORES.map((s) => resolveItem(item, s, ingredients, prices, opts, servings / recipe.servings))),
  );
  let best = Infinity;
  const assign = (k: number, chosen: StoreId[]) => {
    if (k === slots.length) {
      let total = 0;
      for (const s of STORES) {
        const qty = new Map<string, { q: number; pack: number; price: number }>();
        slots.forEach((per, i) => {
          if (chosen[i] !== s) return;
          for (const c of per[STORES.indexOf(s)]!.components) {
            const prev = qty.get(c.ingredient.id);
            qty.set(c.ingredient.id, { q: (prev?.q ?? 0) + c.baseQty, pack: c.pick.pack, price: effectivePrice(c.pick.product, opts) });
          }
        });
        if (!chosen.includes(s)) continue;
        let sub = 0;
        let items = 0;
        for (const { q, pack, price } of qty.values()) {
          const packs = Math.ceil(q / pack - 1e-9);
          sub += packs * price;
          items += packs;
        }
        if (t[s].maxItems && items > t[s].maxItems!) return;
        let cost = Infinity;
        for (const tier of t[s].feeTiers) cost = Math.min(cost, Math.max(sub, t[s].minOrder, tier.minSubtotal) + tier.fee);
        total += cost;
      }
      best = Math.min(best, total);
      return;
    }
    STORES.forEach((s, si) => {
      if (slots[k][si]) assign(k + 1, [...chosen, s]);
    });
  };
  assign(0, []);
  return best;
}

describe('optimiser matches exhaustive search on random cases', () => {
  let seed = 42;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  for (let n = 0; n < 25; n++) {
    it(`case ${n}`, async () => {
      const ids = ['a', 'b', 'c', 'd', 'e', 'f'].slice(0, 3 + Math.floor(rnd() * 4));
      const table: Record<string, Partial<Record<StoreId, [number, number]>>> = {};
      for (const id of ids) {
        table[id] = {};
        for (const s of STORES) if (rnd() < 0.85) table[id][s] = [Math.round(10 + rnd() * 120), [250, 500, 1000][Math.floor(rnd() * 3)]];
      }
      const { ingredients, prices } = setup(table);
      const t = Object.fromEntries(
        STORES.map((s) => [
          s,
          {
            service: s,
            minOrder: [0, 100, 150][Math.floor(rnd() * 3)],
            maxItems: rnd() < 0.3 ? 4 : undefined,
            feeTiers: rnd() < 0.5 ? [{ minSubtotal: 0, fee: 35 + Math.round(rnd() * 15) }] : [{ minSubtotal: 0, fee: 45 }, { minSubtotal: 300, fee: 0 }],
          },
        ]),
      ) as Record<StoreId, DeliveryTerms>;
      const entries = [{ recipe: recipeOf(Object.fromEntries(ids.map((id) => [id, Math.round(100 + rnd() * 900)]))), servings: 1 }];
      const expected = bruteForce(entries, ingredients, prices, t);
      const plan = await optimisePurchase(entries, ingredients, prices, opts, t, highs);
      if (expected === Infinity) expect(plan.feasible && plan.unavailable.length === 0).toBe(false);
      else expect(plan.total).toBeCloseTo(expected, 4);
    });
  }
});

describe('real recipes and prices', () => {
  it('finds a plan for the repo recipes', async () => {
    const catalogue = JSON.parse(readFileSync('data/ingredients.json', 'utf8')) as IngredientDef[];
    const prices = JSON.parse(readFileSync('public/data/prices.json', 'utf8')) as PriceFile;
    const storeTerms = JSON.parse(readFileSync('data/stores.json', 'utf8')) as Record<StoreId, DeliveryTerms>;
    const entries = readdirSync('data/recipes')
      .filter((f) => f.endsWith('.yaml'))
      .map((f) => ({ recipe: parseRecipe(f, readFileSync(`data/recipes/${f}`, 'utf8')), servings: 4 }));
    const cmp = await comparePurchases(entries, new Map(catalogue.map((i) => [i.id, i])), prices, opts, storeTerms, highs);
    expect(cmp.best.feasible).toBe(true);
    for (const s of STORES) if (cmp.singleStore[s].feasible && cmp.singleStore[s].unavailable.length === 0) expect(cmp.best.total).toBeLessThanOrEqual(cmp.singleStore[s].total + 1e-6);
  });
});

describe('pack sizes', () => {
  it('chooses the cheapest mix of pack sizes for the quantity needed, not the cheapest per kg', async () => {
    const ingredients = new Map([['chicken', ing('chicken')]]);
    const prices: PriceFile = {
      generatedAt: '',
      stores: {} as PriceFile['stores'],
      ingredients: { chicken: { pnp: [prod('pnp', 'c5kg', 237, 5000), prod('pnp', 'c1kg', 70, 1000), prod('pnp', 'c500', 40, 500)] } },
    };
    const plan = await optimisePurchase([{ recipe: recipeOf({ chicken: 1800 }), servings: 1 }], ingredients, prices, opts, terms(), highs);
    // 1.8 kg: 2×1kg = R140 beats 1×5kg = R237 and 1kg + 2×500g = R150.
    expect(plan.orders[0].lines.map((l) => `${l.packs}×${l.pick.product.name}`)).toEqual(['2×c1kg']);
    expect(plan.orders[0].subtotal).toBeCloseTo(140);
  });

  it('only uses a pinned product', async () => {
    const ingredients = new Map([['chicken', ing('chicken')]]);
    const prices: PriceFile = {
      generatedAt: '',
      stores: {} as PriceFile['stores'],
      ingredients: { chicken: { pnp: [prod('pnp', 'c5kg', 237, 5000), prod('pnp', 'c1kg', 70, 1000)] } },
    };
    const plan = await optimisePurchase([{ recipe: recipeOf({ chicken: 1800 }), servings: 1 }], ingredients, prices, { usePromos: false, pins: { chicken: { pnp: 'pnp-c5kg' } } }, terms(), highs);
    expect(plan.orders[0].lines.map((l) => `${l.packs}×${l.pick.product.name}`)).toEqual(['1×c5kg']);
  });
});

describe('substitution rule', () => {
  it('never uses a cheaper substitution when the store stocks the first choice', async () => {
    const ingredients = new Map(['lamb', 'beef'].map((id) => [id, ing(id)]));
    const prices: PriceFile = {
      generatedAt: '',
      stores: {} as PriceFile['stores'],
      ingredients: { lamb: { pnp: [prod('pnp', 'lamb', 200, 500)] }, beef: { pnp: [prod('pnp', 'beef', 50, 500)] } },
    };
    const recipe = parseRecipe('r', `name: R\nservings: 1\ningredients:\n  - use: { ingredient: lamb, amount: 500, unit: g }\n    substitutes:\n      - { ingredient: beef, amount: 500, unit: g }\ninstructions: [x]\n`);
    const plan = await optimisePurchase([{ recipe, servings: 1 }], ingredients, prices, opts, terms(), highs);
    expect(plan.assignments).toEqual([{ recipe: 'R', item: 'lamb', store: 'pnp', optionIndex: 0 }]);
    expect(plan.orders[0].lines.map((l) => l.ingredient.id)).toEqual(['lamb']);
  });
});

describe('already at home', () => {
  const sub = (first: string, second: string, g = 100): Recipe =>
    parseRecipe('r', `name: R\nservings: 1\ningredients:\n  - use: { ingredient: ${first}, amount: ${g}, unit: g }\n    substitutes:\n      - { ingredient: ${second}, amount: ${g}, unit: g }\ninstructions: [x]\n`);

  it('does not buy ticked ingredients and re-optimises the stores', async () => {
    // Without "a", Checkers is cheapest for "b" alone.
    const { ingredients, prices } = setup({ a: { pnp: [100, 100], checkers: [300, 100] }, b: { pnp: [60, 100], checkers: [50, 100] } });
    const entries = [{ recipe: recipeOf({ a: 100, b: 100 }), servings: 1 }];
    const before = await optimisePurchase(entries, ingredients, prices, opts, terms(), highs);
    expect(before.orders.map((o) => o.store)).toEqual(['pnp']);
    const after = await optimisePurchase(entries, ingredients, prices, opts, terms(), highs, STORES, new Set(['a']));
    expect(after.orders.map((o) => o.store)).toEqual(['checkers']);
    expect(after.total).toBeCloseTo(90);
    expect(after.fromHome).toEqual(['a (R)']);
  });

  it('a substitute at home covers the item', async () => {
    const { ingredients, prices } = setup({ a: { pnp: [100, 100] }, b: { pnp: [10, 100] } });
    const plan = await optimisePurchase([{ recipe: sub('a', 'b'), servings: 1 }], ingredients, prices, opts, terms(), highs, STORES, new Set(['b']));
    expect(plan.orders).toEqual([]);
    expect(plan.fromHome).toHaveLength(1);
  });

  it('only buys the missing parts of a multi-ingredient substitute', async () => {
    const { ingredients, prices } = setup({ blend: {}, x: { pnp: [10, 100] }, y: { pnp: [20, 100] } });
    const recipe = parseRecipe('r', `name: R\nservings: 1\ningredients:\n  - use: { ingredient: blend, amount: 10, unit: g }\n    substitutes:\n      - - { ingredient: x, amount: 5, unit: g }\n        - { ingredient: y, amount: 5, unit: g }\ninstructions: [x]\n`);
    const plan = await optimisePurchase([{ recipe, servings: 1 }], ingredients, prices, opts, terms(), highs, STORES, new Set(['x']));
    expect(plan.orders[0].lines.map((l) => l.ingredient.id)).toEqual(['y']);
  });
});

describe('stock', () => {
  it('skips out-of-stock products, falling back to another product, then a substitute or another store', async () => {
    const { ingredients, prices } = setup({ a: { pnp: [50, 100], checkers: [90, 100] }, b: { pnp: [10, 100] } });
    const entries = [{ recipe: recipeOf({ a: 100 }), servings: 1 }];
    // Another in-stock pack of "a" at PnP: used instead.
    prices.ingredients.a.pnp!.push({ ...prod('pnp', 'a2', 70, 100), inStock: true });
    prices.ingredients.a.pnp![0].inStock = false;
    let plan = await optimisePurchase(entries, ingredients, prices, opts, terms(), highs);
    expect(plan.orders[0].lines[0].pick.product.id).toBe('pnp-a2');
    // Nothing of "a" in stock at PnP: Checkers.
    prices.ingredients.a.pnp![1].inStock = false;
    plan = await optimisePurchase(entries, ingredients, prices, opts, terms(), highs);
    expect(plan.orders.map((o) => o.store)).toEqual(['checkers']);
    // Unknown stock (undefined) counts as available.
    delete prices.ingredients.a.pnp![1].inStock;
    plan = await optimisePurchase(entries, ingredients, prices, opts, terms(), highs);
    expect(plan.orders[0].lines[0].pick.product.id).toBe('pnp-a2');
  });

  it('an out-of-stock pinned product falls back to the other matches', async () => {
    const { ingredients, prices } = setup({ a: { pnp: [50, 100] } });
    prices.ingredients.a.pnp!.push(prod('pnp', 'a2', 70, 100));
    prices.ingredients.a.pnp![0].inStock = false;
    const plan = await optimisePurchase([{ recipe: recipeOf({ a: 100 }), servings: 1 }], ingredients, prices, { usePromos: false, pins: { a: { pnp: 'pnp-a' } } }, terms(), highs);
    expect(plan.orders[0].lines[0].pick.product.id).toBe('pnp-a2');
  });
});

describe('perishables', () => {
  it('buys the best-value pack of a non-perishable, the cheapest cover of a perishable', async () => {
    // Need 500 g. Packs: 500 g for R60 (R120/kg) or 1 kg for R100 (R100/kg).
    const build = (perishable: boolean) => {
      const { ingredients, prices } = setup({ a: { pnp: [60, 500] } });
      prices.ingredients.a.pnp!.push(prod('pnp', 'a-1kg', 100, 1000));
      ingredients.set('a', { ...ingredients.get('a')!, perishable });
      return { ingredients, prices };
    };
    const entries = [{ recipe: recipeOf({ a: 500 }), servings: 1 }];
    const p1 = build(true);
    const fresh = await optimisePurchase(entries, p1.ingredients, p1.prices, opts, terms(), highs);
    expect(fresh.orders[0].lines.map((l) => [l.pick.product.id, l.packs])).toEqual([['pnp-a', 1]]);
    const p2 = build(false);
    const keeps = await optimisePurchase(entries, p2.ingredients, p2.prices, opts, terms(), highs);
    expect(keeps.orders[0].lines.map((l) => [l.pick.product.id, l.packs])).toEqual([['pnp-a-1kg', 1]]);
  });

  it('every catalogue ingredient says whether it is perishable', () => {
    const all: IngredientDef[] = JSON.parse(readFileSync('data/ingredients.json', 'utf8'));
    for (const i of all) expect(typeof i.perishable, i.id).toBe('boolean');
  });
});

describe('used value of non-perishables', () => {
  it('chooses stores on the value used, but the total is what you pay', async () => {
    // Need 100 g. PnP only sells 1 kg at R200 (R0.20/g, R20 used); Checkers 100 g at R40.
    const { ingredients, prices } = setup({ a: { pnp: [200, 1000], checkers: [40, 100] } });
    ingredients.set('a', { ...ingredients.get('a')!, perishable: false });
    const plan = await optimisePurchase([{ recipe: recipeOf({ a: 100 }), servings: 1 }], ingredients, prices, opts, terms(), highs);
    expect(plan.orders.map((o) => o.store)).toEqual(['pnp']);
    expect(plan.orders[0].lines[0].packs).toBe(1);
    expect(plan.total).toBeCloseTo(240); // R200 + R40 delivery
    expect(plan.usedCost).toBeCloseTo(20);
  });

  it('does not buy extra bulk packs to reach a minimum order', async () => {
    const { ingredients, prices } = setup({ a: { pnp: [20, 1000] } });
    ingredients.set('a', { ...ingredients.get('a')!, perishable: false });
    const plan = await optimisePurchase([{ recipe: recipeOf({ a: 100 }), servings: 1 }], ingredients, prices, opts, terms({ pnp: { minOrder: 150 } }), highs);
    expect(plan.orders[0]).toMatchObject({ subtotal: 20, topUp: 130 });
  });
});

describe('bulk safeguards', () => {
  it('caps a bulk pack at 10x the need, unless every pack is bigger', async () => {
    // Need 10 g. 100 g at R10 (R0.10/g) vs 8 kg at R200 (R0.025/g): the 8 kg is over 10x.
    const { ingredients, prices } = setup({ a: { pnp: [10, 100] } });
    prices.ingredients.a.pnp!.push(prod('pnp', 'a-8kg', 200, 8000));
    ingredients.set('a', { ...ingredients.get('a')!, perishable: false });
    const plan = await optimisePurchase([{ recipe: recipeOf({ a: 10 }), servings: 1 }], ingredients, prices, opts, terms(), highs);
    expect(plan.orders[0].lines.map((l) => l.pick.product.id)).toEqual(['pnp-a']);
  });

  it('buys a non-perishable from one store even when two recipes use it', async () => {
    // b is only at PnP and c only at Checkers, so both stores are used; "a" (used by both recipes) comes from one.
    const { ingredients, prices } = setup({ a: { pnp: [30, 100], checkers: [31, 100] }, b: { pnp: [50, 100] }, c: { checkers: [50, 100] } });
    ingredients.set('a', { ...ingredients.get('a')!, perishable: false });
    const plan = await optimisePurchase(
      [{ recipe: recipeOf({ a: 10, b: 100 }), servings: 1 }, { recipe: recipeOf({ a: 10, c: 100 }), servings: 1 }],
      ingredients, prices, opts, terms(), highs,
    );
    expect(plan.orders.flatMap((o) => o.lines.filter((l) => l.ingredient.id === 'a').map(() => o.store))).toHaveLength(1);
  });
});
