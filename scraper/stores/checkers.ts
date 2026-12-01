import type { Product } from '../../shared/types';
import { parseSize } from '../../shared/units';
import { parsePromoPrice, postJson } from '../http';

interface CheckersProduct {
  id: string;
  name: string;
  brand?: string;
  price: number;
  oldPrice?: number;
  unitOfMeasure?: string;
  isStockAvailable?: boolean;
  bonusBuy?: { name?: string; shortDescription?: string };
  imageProductCardURL?: string;
}

export async function searchCheckers(query: string, limit: number): Promise<Product[]> {
  const body = {
    storeContexts: [],
    filterData: {
      filter: {
        showAllDisplayVariants: false,
        showNotRangedProducts: false,
        productListSource: { search: query },
        paginationOptions: { page: 0, pageSize: limit },
        filterOptions: { dealsOnly: false, serviceOptions: [], facetOptions: [] },
        sortOptions: null,
      },
      displayOptions: {},
    },
    forYouBonusBuyIds: [],
  };
  const data = await postJson<{ products?: CheckersProduct[] }>('https://www.checkers.co.za/api/catalogue/get-products-filter', body);
  return (data.products ?? [])
    .filter((p) => p.price > 0)
    .map((p) => {
      const name = p.name.trim();
      const promo = p.bonusBuy?.name?.trim() || undefined;
      let size = parseSize(name);
      if (!size && p.unitOfMeasure?.toUpperCase() === 'KG') size = { qty: 1000, unit: 'g' };
      // oldPrice comes in cents (3299 = R32.99) and equals the price when nothing is on sale.
      const oldPrice = p.oldPrice ? p.oldPrice / 100 : undefined;
      return {
        store: 'checkers' as const,
        id: p.id,
        name,
        brand: p.brand,
        price: p.price,
        wasPrice: oldPrice && oldPrice > p.price + 0.005 ? oldPrice : undefined,
        promo,
        promoPrice: parsePromoPrice(promo),
        size,
        url: `https://www.checkers.co.za/search?Search=${encodeURIComponent(name)}`,
        image: p.imageProductCardURL,
        inStock: p.isStockAvailable,
      };
    });
}
