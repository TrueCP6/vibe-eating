import { describe, expect, it } from 'vitest';
import { pickProduct } from './pricing';
import type { IngredientDef, PriceFile } from './types';
import { formatQty, parseSize, recipeQtyToBase } from './units';

describe('parseSize', () => {
  it.each([
    ['Clover Fresh Full Cream Milk 2L ', { qty: 2000, unit: 'ml' }],
    ['Long Life Full Cream Milk 6 x 1 L', { qty: 6000, unit: 'ml' }],
    ['PnP UHT Full Cream Milk 6 x 1L', { qty: 6000, unit: 'ml' }],
    ['Doritos Sweet Chilli 20 x 145g', { qty: 2900, unit: 'g' }],
    ['PnP Large Eggs 30 Pack', { qty: 30, unit: 'ea' }],
    ['Tastic Rice 2kg', { qty: 2000, unit: 'g' }],
    ['Olive Oil 750ml', { qty: 750, unit: 'ml' }],
    ['Butter 500 g', { qty: 500, unit: 'g' }],
    ['Bananas per kg', { qty: 1000, unit: 'g' }],
    ['Lemons 1,5kg', { qty: 1500, unit: 'g' }],
    ['Large Eggs 18s', { qty: 18, unit: 'ea' }],
  ])('%s', (name, want) => expect(parseSize(name)).toEqual(want));

  it('returns undefined with no size', () => expect(parseSize('Fresh Basil')).toBeUndefined());
});

const milk: IngredientDef = { id: 'milk', name: 'Milk', unit: 'ml', search: 'milk', include: ['milk'], exclude: ['choc'], density: 1.03 };
const eggs: IngredientDef = { id: 'eggs', name: 'Eggs', unit: 'ea', search: 'eggs', perEach: 55 };

describe('conversions', () => {
  it('cups to ml', () => expect(recipeQtyToBase(2, 'cup', milk)).toBe(500));
  it('grams of eggs to count', () => expect(recipeQtyToBase(110, 'g', eggs)).toBeCloseTo(2));
});

const prices: PriceFile = {
  generatedAt: '',
  stores: {} as PriceFile['stores'],
  ingredients: {
    milk: {
      pnp: [
        { store: 'pnp', id: 'a', name: 'Milk 1L', price: 20, size: { qty: 1000, unit: 'ml' } },
        { store: 'pnp', id: 'b', name: 'Milk 2L', price: 30, size: { qty: 2000, unit: 'ml' } },
        { store: 'pnp', id: 'c', name: 'Choc Milk 2L', price: 10, size: { qty: 2000, unit: 'ml' } },
      ],
      checkers: [{ store: 'checkers', id: 'd', name: 'Milk 2L', price: 40, promoPrice: 25, promo: 'Now R25', size: { qty: 2000, unit: 'ml' } }],
    },
  },
};

describe('pricing', () => {
  const opts = { usePromos: false, pins: {} };
  it('picks cheapest per unit, respecting excludes', () => expect(pickProduct(prices, milk, 'pnp', opts)?.product.id).toBe('b'));
  it('honours pins', () => expect(pickProduct(prices, milk, 'pnp', { usePromos: false, pins: { milk: { pnp: 'a' } } })?.product.id).toBe('a'));
  it('uses promos only when asked', () => {
    expect(pickProduct(prices, milk, 'checkers', opts)?.perBase).toBeCloseTo(0.02);
    expect(pickProduct(prices, milk, 'checkers', { usePromos: true, pins: {} })?.perBase).toBeCloseTo(0.0125);
  });
});

describe('naming quirks', () => {
  it('reads "Single Red Pepper" as one item', () => expect(parseSize('Single Red Pepper')).toEqual({ qty: 1, unit: 'ea' }));
});

describe('formatQty', () => {
  it('keeps small amounts visible', () => expect(formatQty(0.25, 'g')).toBe('0.25 g'));
  it('rounds normal amounts', () => expect(formatQty(638.2, 'g')).toBe('638 g'));
});

describe('graded eggs', () => {
  it('reads "30 x >51g" as 30 eggs', () => expect(parseSize('Nulaid Grade 1 Large Eggs 30 x >51g')).toEqual({ qty: 30, unit: 'ea' }));
});

describe('product overrides', () => {
  it('gives a size to a listing without one', async () => {
    const { applyOverride } = await import('./overrides');
    const garlic = { store: 'pnp' as const, id: 'g1', name: 'PnP Garlic in Netting', price: 34.99 };
    expect(applyOverride(garlic, { pnp: { g1: { size: { qty: 150, unit: 'g' } } } }).size).toEqual({ qty: 150, unit: 'g' });
    expect(applyOverride(garlic, {}).size).toBeUndefined();
  });
});
