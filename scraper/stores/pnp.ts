import type { Product } from '../../shared/types';
import { parseSize } from '../../shared/units';
import { parsePromoPrice, postJson } from '../http';
import { findIngredientsText } from '../ingredientLists';

import location from '../../data/location.json' with { type: 'json' };

/** Pick n Pay branch whose prices and stock to use (data/location.json; override with PNP_STORE_CODE). */
export const PNP_STORE_CODE = process.env.PNP_STORE_CODE || location.pnp.storeCode;
const STORE_CODE = PNP_STORE_CODE;

interface PnpProduct {
  code: string;
  name: string;
  brandSellerId?: string;
  url?: string;
  price?: { value: number; oldPrice?: number };
  potentialPromotions?: { promotionTextMessage?: string }[];
  images?: { format: string; url: string }[];
  stock?: { stockLevelStatus?: string };
  /** Sold by average weight (fresh meat etc.): value in kg, e.g. 0.5 for "avg weight: 500g". */
  averageWeight?: { value?: number };
  /** Sold per kg in chosen weights (e.g. mince: 400 g … 1.5 kg); price.value is then per kg. */
  quantityType?: string;
  allowedQuantities?: {
    quantity: number;
    unitCode: string;
    displayQuantity?: string;
  }[];
}

export async function searchPnp(query: string, limit: number): Promise<Product[]> {
  const url = `https://www.pnp.co.za/pnphybris/v2/pnp-spa/products/search?query=${encodeURIComponent(query)}&pageSize=${limit}&fields=FULL&storeCode=${STORE_CODE}`;
  const data = await postJson<{ products?: PnpProduct[] }>(url, {});
  return (data.products ?? [])
    .filter((p) => p.price?.value)
    .flatMap((p) => {
      const products = [toProduct(p)];
      const weights = p.quantityType === 'RESTRICTED_ALLOWED_QUANTITY' ? (p.allowedQuantities ?? []).filter((q) => q.unitCode === 'GRM' && q.quantity > 0) : [];
      if (!weights.length) return products;
      // One option per weight you can order, priced from the per-kg price.
      const base = products[0];
      return weights.map((q) => ({
        ...base,
        id: `${base.id}@${q.quantity}g`,
        name: `${base.name} (${q.displayQuantity ?? `${q.quantity}g`})`,
        price: +((base.price * q.quantity) / 1000).toFixed(2),
        wasPrice: base.wasPrice ? +((base.wasPrice * q.quantity) / 1000).toFixed(2) : undefined,
        promoPrice: undefined,
        size: { qty: q.quantity, unit: 'g' as const },
      }));
    });
}

function toProduct(p: PnpProduct): Product {
  const promo = p.potentialPromotions?.map((x) => x.promotionTextMessage?.trim()).find(Boolean);
  const old = p.price!.oldPrice;
  return {
    store: 'pnp' as const,
    id: p.code,
    name: p.name.trim(),
    brand: p.brandSellerId,
    price: p.price!.value,
    wasPrice: old && old > p.price!.value ? old : undefined,
    promo,
    promoPrice: parsePromoPrice(promo),
    // "4 Pack" of chicken thighs is priced for its average weight, not per piece.
    size: p.averageWeight?.value ? { qty: Math.round(p.averageWeight.value * 1000), unit: 'g' as const } : parseSize(p.name),
    url: p.url ? `https://www.pnp.co.za${p.url}` : undefined,
    image: p.images?.find((i) => i.format === 'product')?.url,
    inStock: p.stock?.stockLevelStatus ? p.stock.stockLevelStatus !== 'outOfStock' : undefined,
  };
}

/** The product's ingredient list, from its full product details (where the listing has one). */
export async function pnpIngredientList(p: Product): Promise<string | undefined> {
  const code = p.id.split('@')[0]; // weighed options share their product's code
  const data = await postJson<unknown>(`https://www.pnp.co.za/pnphybris/v2/pnp-spa/products/${encodeURIComponent(code)}?fields=FULL&storeCode=${STORE_CODE}`, {});
  return findIngredientsText(data);
}
