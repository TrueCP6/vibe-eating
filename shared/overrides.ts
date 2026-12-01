import type { Product, Size, StoreId } from './types';

/**
 * Manual corrections for products whose store listing has no usable pack size
 * (e.g. "PnP Garlic in Netting"). Lives in data/product-overrides.json:
 *   { "<store>": { "<product id>": { "name": "...", "size": { "qty": 150, "unit": "g" }, "note": "why" } } }
 */
export type ProductOverrides = Partial<Record<StoreId, Record<string, { name?: string; size?: Size; note?: string }>>>;

export function applyOverride(p: Product, overrides: ProductOverrides): Product {
  const o = overrides[p.store]?.[p.id];
  return o?.size ? { ...p, size: o.size } : p;
}
