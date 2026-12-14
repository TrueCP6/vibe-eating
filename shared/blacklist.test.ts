import { describe, expect, it } from 'vitest';
import type { IngredientDef, PriceFile } from './types';
import { blacklistHit, candidateProducts, pickProduct, resolveItem } from './pricing';

const stock: IngredientDef = { id: 'chicken-stock', name: 'Chicken stock cubes', unit: 'ea', search: 'stock cubes', perishable: false };
const veg: IngredientDef = { id: 'vegetable-stock', name: 'Vegetable stock cubes', unit: 'ea', search: 'veg stock', perishable: false };
const palm: IngredientDef = { id: 'palm-oil', name: 'Palm oil', unit: 'ml', search: 'palm oil', perishable: false };
const ingredients = new Map([stock, veg, palm].map((i) => [i.id, i]));

const prices: PriceFile = {
  generatedAt: '',
  stores: {} as PriceFile['stores'],
  ingredients: {
    'chicken-stock': {
      pnp: [
        { store: 'pnp', id: 'cheap', name: 'Cubes 24 Pack', price: 20, size: { qty: 24, unit: 'ea' }, ingredients: 'Salt, Palm Oil, Flavourings' },
        { store: 'pnp', id: 'dear', name: 'Cubes 12 Pack', price: 30, size: { qty: 12, unit: 'ea' }, ingredients: 'Salt, Sunflower Oil' },
      ],
      checkers: [{ store: 'checkers', id: 'named', name: 'Cubes with Palm Fat 10 Pack', price: 10, size: { qty: 10, unit: 'ea' } }],
    },
    'vegetable-stock': { checkers: [{ store: 'checkers', id: 'v', name: 'Veg Cubes 10 Pack', price: 25, size: { qty: 10, unit: 'ea' } }] },
    'palm-oil': { pnp: [{ store: 'pnp', id: 'p', name: 'Red Oil 500ml', price: 40, size: { qty: 500, unit: 'ml' } }] },
  },
};

describe('blacklist', () => {
  it('matches at the start of a word, any case', () => {
    expect(blacklistHit(['Salt, PALM OIL'], ['palm oil'])).toBe('palm oil');
    expect(blacklistHit(['Palm fat'], ['palm'])).toBe('palm');
    expect(blacklistHit(['Napalm oil'], ['palm'])).toBeUndefined();
    expect(blacklistHit(['anything'], [])).toBeUndefined();
  });

  it('skips products whose ingredient list or name mentions a blacklisted word', () => {
    const opts = { usePromos: false, pins: {} };
    expect(pickProduct(prices, stock, 'pnp', opts)?.product.id).toBe('cheap');
    expect(pickProduct(prices, stock, 'pnp', { ...opts, blacklist: ['palm oil'] })?.product.id).toBe('dear');
    expect(pickProduct(prices, stock, 'checkers', { ...opts, blacklist: ['palm'] })).toBeUndefined();
    expect(candidateProducts(prices, stock, 'pnp', { ...opts, blacklist: ['palm'] }).map((p) => p.product.id)).toEqual(['dear']);
  });

  it('ignores a pin on a blacklisted product', () => {
    expect(pickProduct(prices, stock, 'pnp', { usePromos: false, pins: { 'chicken-stock': { pnp: 'cheap' } }, blacklist: ['palm'] })?.product.id).toBe('dear');
  });

  it('makes a blacklisted catalogue ingredient unavailable, so recipes use the substitution', () => {
    expect(pickProduct(prices, palm, 'pnp', { usePromos: false, pins: {}, blacklist: ['palm oil'] })).toBeUndefined();
    const item = { options: [[{ ingredient: 'chicken-stock', amount: 1, unit: 'ea' }], [{ ingredient: 'vegetable-stock', amount: 1, unit: 'ea' }]] };
    const r = resolveItem(item as never, 'checkers', ingredients, prices, { usePromos: false, pins: {}, blacklist: ['palm'] });
    expect(r?.optionIndex).toBe(1);
  });
});
