import type { FodmapValue } from './fodmap';

export const STORES = ['checkers', 'pnp', 'woolworths'] as const;
export type StoreId = (typeof STORES)[number];

export const STORE_NAMES: Record<StoreId, string> = {
  checkers: 'Checkers',
  pnp: 'Pick n Pay',
  woolworths: 'Woolworths',
};

/** Base dimension every quantity is normalised to. */
export type BaseUnit = 'g' | 'ml' | 'ea';

export interface Size {
  qty: number;
  unit: BaseUnit;
}

/** One ingredient we track prices for (data/ingredients.json). */
export interface IngredientDef {
  id: string;
  name: string;
  /** Dimension recipes and prices are compared in. */
  unit: BaseUnit;
  /** Search term sent to every store (override per store with `searches`). */
  search: string;
  searches?: Partial<Record<StoreId, string>>;
  /** Extra searches per store whose results are added to this ingredient's products (to scrape the `packs` below). */
  extraSearches?: Partial<Record<StoreId, string[]>>;
  /**
   * Products whose name doesn't match (e.g. a mixed pepper pack for red pepper)
   * but that can still supply this ingredient: per store, product id -> how much
   * of the ingredient one pack gives (the whole pack price is paid for it).
   */
  packs?: Partial<Record<StoreId, Record<string, { name: string; supplies: Size }>>>;
  /** Every word/phrase here must appear in a product name for it to count ("a|b" = either). */
  include?: string[];
  /** A product is ignored if its name contains any of these. */
  exclude?: string[];
  /** grams per ml, for converting e.g. "1 cup flour" to grams. */
  density?: number;
  /** grams (or ml) per single item, for "2 onions" vs a 1kg bag. */
  perEach?: number;
  /**
   * Indivisible: scaled recipe amounts round UP to a multiple of this many
   * items (1 = whole eggs/tins/onions, 0.5 = halves). Needs perEach unless unit is 'ea'.
   */
  roundUp?: number;
  /**
   * false = keeps for months (oil, rice, spices, tins…): buy the best-value pack
   * (lowest price per kg/L/item) rather than the cheapest way to cover the amount.
   */
  perishable: boolean;
  /**
   * Typical nutrition per 100 g (per 100 ml for ml ingredients) as the recipe
   * amount counts it, e.g. bone-in chicken includes the bone, lemons are juiced.
   * carbs = total carbohydrate.
   */
  nutrition?: Nutrients;
  /** Where `nutrition` comes from: USDA FoodData Central ids (filled by scripts/nutrition.ts) or a hand estimate. */
  nutritionSource?: { usda: number | [number, number][]; factor?: number; note?: string } | { estimate: string };
  tags?: string[];
  /** Lactose-free dairy only: the ordinary version, allowed when the lactose-free setting is off (see dairy.ts). */
  regular?: RegularDairy;
}

export interface RegularDairy {
  /** Shown instead of the lactose-free name. */
  name: string;
  /** Extra search at every store, whose results are added to this ingredient's products. */
  search: string;
  /** Replaces the ingredient's `include`; must also match the lactose-free products. */
  include: string[];
  /** Added to the ingredient's `exclude`. */
  exclude?: string[];
  /** Lactose per 100 g (per 100 ml for ml ingredients); the other FODMAPs don't differ. */
  lactose: FodmapValue;
}

export interface Nutrients {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

/** A product as scraped from a store's search results. */
export interface Product {
  store: StoreId;
  id: string;
  name: string;
  brand?: string;
  /** Normal shelf price in rand. */
  price: number;
  /** Pre-sale price, if the shelf price is a sale price. */
  wasPrice?: number;
  /** Loyalty-card / combo promotion text (Smart Shopper, Xtra Savings, ...). */
  promo?: string;
  /** Promo price, when the promo is a simple "R xx.xx" price. */
  promoPrice?: number;
  size?: Size;
  url?: string;
  image?: string;
  /** Stock at the configured branch (data/location.json): false = out of stock, undefined = unknown. */
  inStock?: boolean;
  /** Ingredient list from the product page, when the store gives one (checked against the blacklist). */
  ingredients?: string;
}

export interface StoreRunStatus {
  ok: boolean;
  scrapedAt?: string;
  error?: string;
  products: number;
  /** Branch whose stock (and prices) this is, e.g. "Pick n Pay Claremont". */
  branch?: string;
  /** Last stock check (the daily run), if different from scrapedAt. */
  stockCheckedAt?: string;
}

export interface PriceFile {
  generatedAt: string;
  stores: Record<StoreId, StoreRunStatus>;
  /** ingredientId -> store -> candidate products (best search matches). */
  ingredients: Record<string, Partial<Record<StoreId, Product[]>>>;
}

/** Compact weekly history: date -> ingredientId -> store -> cheapest price per base unit. */
export type PriceHistory = Record<string, Record<string, Partial<Record<StoreId, number>>>>;

/** Delivery terms for a store's online delivery service (data/stores.json). */
export interface DeliveryTerms {
  service: string;
  /** Minimum order subtotal (rand) to check out. */
  minOrder: number;
  /** Maximum number of items (units) per order, if limited. */
  maxItems?: number;
  /** Delivery fee by subtotal: the tier with the highest minSubtotal reached applies. */
  feeTiers: { minSubtotal: number; fee: number }[];
  source?: string;
  checked?: string;
}
