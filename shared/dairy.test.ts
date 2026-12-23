import highsLoader from 'highs';
import { describe, expect, it } from 'vitest';
import catalogue from '../data/ingredients.json';
import fodmapData from '../data/fodmap.json';
import terms from '../data/stores.json';
import { fodmapsWithDairySetting, withDairySetting } from './dairy';
import type { FodmapFile } from './fodmap';
import { comparePurchases } from './optimizer';
import { matchesIngredient, pickProduct } from './pricing';
import type { Recipe } from './recipes';
import type { DeliveryTerms, IngredientDef, PriceFile, Product, StoreId } from './types';

const all = catalogue as IngredientDef[];
const file = fodmapData as unknown as FodmapFile;
const map = (lactoseFree: boolean) => new Map(withDairySetting(all, lactoseFree).map((i) => [i.id, i]));
const on = map(true);
const off = map(false);
const product = (id: string, name: string, price: number): Product => ({ store: 'checkers', id, name, price, size: { qty: 1000, unit: 'ml' } });
const prices = {
  generatedAt: '',
  stores: {},
  ingredients: { 'lactose-free-milk': { checkers: [product('lf', 'Simple Truth Lactose Free Full Cream Milk 1L', 22), product('reg', 'Clover Fresh Full Cream Milk 1L', 18)] } },
} as unknown as PriceFile;
const opts = { usePromos: false, pins: {} };

describe('lactose-free setting', () => {
  it('every lactose-free ingredient has an ordinary version, with lactose from a listed source', () => {
    for (const i of all.filter((x) => x.id.startsWith('lactose-free-'))) {
      expect(i.regular, i.id).toBeDefined();
      expect(i.regular!.lactose.g, i.id).toBeGreaterThan(0);
      expect(file.references[i.regular!.lactose.src], i.id).toBeTruthy();
    }
  });

  it('on: ordinary dairy never counts, even pinned', () => {
    const milk = on.get('lactose-free-milk')!;
    expect(pickProduct(prices, milk, 'checkers', opts)?.product.id).toBe('lf');
    expect(pickProduct(prices, milk, 'checkers', { ...opts, pins: { [milk.id]: { checkers: 'reg' } } })?.product.id).toBe('lf');
  });

  it('off: both count, and the cheapest is picked unless one is pinned', () => {
    const milk = off.get('lactose-free-milk')!;
    expect(milk.name).toBe('Full cream milk');
    expect(pickProduct(prices, milk, 'checkers', opts)?.product.id).toBe('reg');
    expect(pickProduct(prices, milk, 'checkers', { ...opts, pins: { [milk.id]: { checkers: 'lf' } } })?.product.id).toBe('lf');
  });

  it.each([
    ['lactose-free-milk', 'Almond Milk Full Cream 1L', false],
    ['lactose-free-milk', 'Fresh Low Fat Milk 1L', false],
    ['lactose-free-cheddar', 'LANCEWOOD Cheddar Cheese 500g', true],
    ['lactose-free-gouda', 'Clover Gouda Cheese 800g', true],
    ['lactose-free-yoghurt', 'Crystal Valley Double Cream Plain Yoghurt 1kg', true],
    ['lactose-free-yoghurt', 'Dairy Free Plain Coconut Yoghurt 500g', false],
    ['lactose-free-greek-yoghurt', 'Greek Style Double Cream Plain Yoghurt 1 kg', true],
    ['lactose-free-greek-yoghurt', 'LANCEWOOD Plain Double Cream Yoghurt 1kg', false],
  ])('off: %s from "%s" is %s', (id, name, expected) => {
    const p = { ...product('x', name, 10), size: undefined };
    expect(matchesIngredient(p, off.get(id)!)).toBe(expected);
    expect(matchesIngredient(p, on.get(id)!)).toBe(false);
  });

  it('double cream yoghurt is plain yoghurt, not Greek, with the setting on or off', () => {
    const p = { ...product('x', 'LANCEWOOD Lactose Free Double Cream Plain Yoghurt 1kg', 45), size: undefined };
    for (const m of [on, off]) {
      expect(matchesIngredient(p, m.get('lactose-free-greek-yoghurt')!)).toBe(false);
      expect(matchesIngredient(p, m.get('lactose-free-yoghurt')!)).toBe(true);
    }
    const greek = { ...p, name: 'Lactose Free Greek Style Yoghurt 1kg' };
    expect(matchesIngredient(greek, on.get('lactose-free-greek-yoghurt')!)).toBe(true);
  });

  it('the optimiser buys ordinary milk only when it is off', async () => {
    // Enough to pass the minimum order: below it, a top-up makes both cost the same.
    const recipe = { id: 'r', name: 'r', servings: 1, tags: [], instructions: ['x'], ingredients: [{ options: [[{ ingredient: 'lactose-free-milk', amount: 10, unit: 'l' }]] }] } as Recipe;
    const highs = await highsLoader();
    const bought = async (ings: typeof on) =>
      (await comparePurchases([{ recipe, servings: 1 }], ings, prices, opts, terms as Record<StoreId, DeliveryTerms>, highs)).best.orders.flatMap((o) => o.lines.map((l) => l.pick.product.id));
    expect(await bought(on)).toEqual(['lf']);
    expect(await bought(off)).toEqual(['reg']);
  });

  it('off: the FODMAPs count ordinary dairy lactose; on: the file is unchanged', () => {
    expect(fodmapsWithDairySetting(file, all, true)).toBe(file);
    const f = fodmapsWithDairySetting(file, all, false);
    expect(f.ingredients['lactose-free-milk'].lactose).toEqual(on.get('lactose-free-milk')!.regular!.lactose);
    expect(f.ingredients['lactose-free-milk'].gos).toEqual(file.ingredients['lactose-free-milk'].gos);
    expect(f.ingredients.garlic).toEqual(file.ingredients.garlic);
  });
});
