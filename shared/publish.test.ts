import { describe, expect, it } from 'vitest';
import { mergeHistory, mergePrices } from '../scripts/publish-prices';
import type { PriceFile } from './types';

const p = (store: 'pnp' | 'checkers', price: number) => ({ store, id: `${store}${price}`, name: 'x', price });

describe('publishing one store over the latest data', () => {
  it("replaces only the given stores' prices, status and history", () => {
    const base: PriceFile = {
      generatedAt: 'a',
      stores: { pnp: { ok: true, products: 1 }, checkers: { ok: false, products: 1 } } as PriceFile['stores'],
      ingredients: { milk: { pnp: [p('pnp', 2)], checkers: [p('checkers', 1)] }, salt: { pnp: [p('pnp', 9)] } },
    };
    const ours: PriceFile = {
      generatedAt: 'b',
      stores: { pnp: { ok: false, products: 0 }, checkers: { ok: true, products: 5 } } as PriceFile['stores'],
      ingredients: { milk: { pnp: [p('pnp', 99)], checkers: [p('checkers', 3)] }, eggs: { checkers: [p('checkers', 4)] } },
    };
    const m = mergePrices(base, ours, ['checkers']);
    expect(m.stores.pnp.ok).toBe(true);
    expect(m.stores.checkers.products).toBe(5);
    expect(m.ingredients.milk.pnp![0].price).toBe(2);
    expect(m.ingredients.milk.checkers![0].price).toBe(3);
    expect(m.ingredients.eggs.checkers![0].price).toBe(4);
    expect(m.ingredients.salt.pnp![0].price).toBe(9);
    const h = mergeHistory({ d: { milk: { pnp: 1, checkers: 1 } } }, { d: { milk: { pnp: 7, checkers: 2 } }, e: { milk: { checkers: 3 } } }, ['checkers']);
    expect(h).toEqual({ d: { milk: { pnp: 1, checkers: 2 } }, e: { milk: { checkers: 3 } } });
  });
});
