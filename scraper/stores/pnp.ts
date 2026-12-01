import type { Product } from '../../shared/types';
import { parseSize } from '../../shared/units';
import { parsePromoPrice, postJson } from '../http';

/** Pick n Pay store whose prices to use. Override with PNP_STORE_CODE. */
const STORE_CODE = process.env.PNP_STORE_CODE || 'WC21';

interface PnpProduct {
  code: string;
  name: string;
  brandSellerId?: string;
  url?: string;
  price?: { value: number; oldPrice?: number };
  potentialPromotions?: { promotionTextMessage?: string }[];
  images?: { format: string; url: string }[];
}

export async function searchPnp(query: string, limit: number): Promise<Product[]> {
  const url = `https://www.pnp.co.za/pnphybris/v2/pnp-spa/products/search?query=${encodeURIComponent(query)}&pageSize=${limit}&fields=FULL&storeCode=${STORE_CODE}`;
  const data = await postJson<{ products?: PnpProduct[] }>(url, {});
  return (data.products ?? [])
    .filter((p) => p.price?.value)
    .map((p) => {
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
        size: parseSize(p.name),
        url: p.url ? `https://www.pnp.co.za${p.url}` : undefined,
        image: p.images?.find((i) => i.format === 'product')?.url,
      };
    });
}
