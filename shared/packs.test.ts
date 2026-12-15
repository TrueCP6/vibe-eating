import { describe, expect, it } from 'vitest';
import type { IngredientDef, PriceFile } from './types';
import { candidateProducts, matchesIngredient, packQty, pricePerBase } from './pricing';

const redPepper: IngredientDef = {
  id: 'red-pepper',
  name: 'Red pepper',
  unit: 'g',
  search: 'red pepper',
  include: ['red', 'pepper'],
  exclude: ['mix'],
  perEach: 200,
  roundUp: 1,
  perishable: true,
  packs: { checkers: { mixed: { name: 'Mixed Peppers 4-Pack', supplies: { qty: 1, unit: 'ea' } } } },
};

const prices: PriceFile = {
  generatedAt: '',
  stores: {} as PriceFile['stores'],
  ingredients: {
    'red-pepper': {
      checkers: [
        { store: 'checkers', id: 'single', name: 'Red Pepper', price: 25, size: { qty: 1, unit: 'ea' } },
        { store: 'checkers', id: 'mixed', name: 'Mixed Peppers 4-Pack', price: 40, size: { qty: 4, unit: 'ea' } },
        { store: 'checkers', id: 'other', name: 'Mixed Peppers 6-Pack', price: 50, size: { qty: 6, unit: 'ea' } },
      ],
      woolworths: [{ store: 'woolworths', id: 'mixed', name: 'Mixed Peppers 4 pk', price: 47, size: { qty: 4, unit: 'ea' } }],
    },
  },
};
const opts = { usePromos: false, pins: {} };

describe('packs (e.g. mixed peppers for a red pepper)', () => {
  it('lets a listed pack supply the ingredient despite its name, counting only what it gives', () => {
    const [, mixed, other] = prices.ingredients['red-pepper']!.checkers!;
    expect(matchesIngredient(mixed, redPepper)).toBe(true);
    expect(matchesIngredient(other, redPepper)).toBe(false);
    expect(packQty(mixed, redPepper)).toBe(200); // one red pepper, not four
    expect(pricePerBase(mixed, redPepper, opts)).toBeCloseTo(40 / 200);
    expect(candidateProducts(prices, redPepper, 'checkers', opts).map((p) => p.product.id)).toEqual(['single', 'mixed']);
  });

  it('applies per store', () => {
    expect(candidateProducts(prices, redPepper, 'woolworths', opts)).toEqual([]);
  });
});
