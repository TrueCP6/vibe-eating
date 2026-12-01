import type { IngredientDef, PriceFile, Product, StoreId } from './types';
import { STORES } from './types';
import { convertBase, recipeQtyToBase } from './units';

export interface PriceOptions {
  /** Use loyalty-card promo prices (Smart Shopper / Xtra Savings) where known. */
  usePromos: boolean;
  /** Pinned product id per ingredient per store (overrides auto pick). */
  pins: Record<string, Partial<Record<StoreId, string>>>;
}

const lc = (s: string) => s.toLowerCase();

export function matchesIngredient(p: Product, ing: IngredientDef): boolean {
  const name = lc(p.name);
  if (ing.include?.some((w) => !name.includes(lc(w)))) return false;
  if (ing.exclude?.some((w) => name.includes(lc(w)))) return false;
  // A liquid can't stand in for a solid (lemon juice vs lemons) unless the
  // ingredient explicitly gives a density to convert between them.
  if (p.size && p.size.unit !== 'ea' && ing.unit !== 'ea' && p.size.unit !== ing.unit && ing.density === undefined) return false;
  return true;
}

export function effectivePrice(p: Product, opts: Pick<PriceOptions, 'usePromos'>): number {
  if (opts.usePromos && p.promoPrice && p.promoPrice < p.price) return p.promoPrice;
  return p.price;
}

/** Price per base unit of the ingredient (R per g / ml / item), or undefined if unknown size. */
export function pricePerBase(p: Product, ing: IngredientDef, opts: Pick<PriceOptions, 'usePromos'>): number | undefined {
  if (!p.size) return undefined;
  const qty = convertBase(p.size.qty, p.size.unit, ing.unit, ing);
  if (!qty) return undefined;
  return effectivePrice(p, opts) / qty;
}

/** Pack size of a product in the ingredient's base unit. */
export function packQty(p: Product, ing: IngredientDef): number | undefined {
  if (!p.size) return undefined;
  return convertBase(p.size.qty, p.size.unit, ing.unit, ing);
}

export interface ProductPick {
  product: Product;
  perBase: number;
  pack: number;
  pinned: boolean;
}

/** Best product for an ingredient at one store: pinned, else cheapest per unit among matches. */
export function pickProduct(prices: PriceFile | undefined, ing: IngredientDef, store: StoreId, opts: PriceOptions): ProductPick | undefined {
  const list = prices?.ingredients[ing.id]?.[store] ?? [];
  const pinId = opts.pins[ing.id]?.[store];
  if (pinId) {
    const p = list.find((x) => x.id === pinId);
    if (p) {
      const perBase = pricePerBase(p, ing, opts);
      const pack = packQty(p, ing);
      if (perBase !== undefined && pack) return { product: p, perBase, pack, pinned: true };
    }
  }
  let best: ProductPick | undefined;
  for (const p of list) {
    if (!matchesIngredient(p, ing)) continue;
    const perBase = pricePerBase(p, ing, opts);
    const pack = packQty(p, ing);
    if (perBase === undefined || !pack) continue;
    if (!best || perBase < best.perBase) best = { product: p, perBase, pack, pinned: false };
  }
  return best;
}

export interface RecipeLine {
  ingredientId: string;
  amount: number;
  unit: string;
  note?: string;
}

export interface LineCost {
  line: RecipeLine;
  ingredient?: IngredientDef;
  baseQty?: number;
  /** Cost of just the amount used, per store. */
  used: Partial<Record<StoreId, number>>;
}

export function costLines(lines: RecipeLine[], ingredients: Map<string, IngredientDef>, prices: PriceFile | undefined, opts: PriceOptions, scale = 1): LineCost[] {
  return lines.map((line) => {
    const ing = ingredients.get(line.ingredientId);
    const out: LineCost = { line, ingredient: ing, used: {} };
    if (!ing) return out;
    const base = recipeQtyToBase(line.amount * scale, line.unit, ing);
    out.baseQty = base;
    if (base === undefined) return out;
    for (const s of STORES) {
      const pick = pickProduct(prices, ing, s, opts);
      if (pick) out.used[s] = pick.perBase * base;
    }
    return out;
  });
}

export interface StoreTotal {
  store: StoreId;
  total: number;
  missing: string[];
}

/** Total of "cost of amount used" per store, listing ingredients a store couldn't price. */
export function storeTotals(costs: LineCost[]): StoreTotal[] {
  return STORES.map((store) => {
    let total = 0;
    const missing: string[] = [];
    for (const c of costs) {
      const v = c.used[store];
      if (v === undefined) missing.push(c.ingredient?.name ?? c.line.ingredientId);
      else total += v;
    }
    return { store, total, missing };
  });
}

export interface BasketItem {
  ingredient: IngredientDef;
  baseQty: number;
  perStore: Partial<Record<StoreId, { pick: ProductPick; packs: number; cost: number }>>;
}

/** Aggregate many recipe lines into a shopping basket, rounding up to whole packs. */
export function buildBasket(lines: { line: RecipeLine; scale: number }[], ingredients: Map<string, IngredientDef>, prices: PriceFile | undefined, opts: PriceOptions): BasketItem[] {
  const totals = new Map<string, number>();
  for (const { line, scale } of lines) {
    const ing = ingredients.get(line.ingredientId);
    if (!ing) continue;
    const base = recipeQtyToBase(line.amount * scale, line.unit, ing);
    if (base === undefined) continue;
    totals.set(ing.id, (totals.get(ing.id) ?? 0) + base);
  }
  const items: BasketItem[] = [];
  for (const [id, baseQty] of totals) {
    const ing = ingredients.get(id)!;
    const perStore: BasketItem['perStore'] = {};
    for (const s of STORES) {
      const pick = pickProduct(prices, ing, s, opts);
      if (!pick) continue;
      const packs = Math.max(1, Math.ceil(baseQty / pick.pack - 1e-9));
      perStore[s] = { pick, packs, cost: packs * effectivePrice(pick.product, opts) };
    }
    items.push({ ingredient: ing, baseQty, perStore });
  }
  return items.sort((a, b) => a.ingredient.name.localeCompare(b.ingredient.name));
}

export function cheapestStore(perStore: Partial<Record<StoreId, number>>): StoreId | undefined {
  let best: StoreId | undefined;
  for (const s of STORES) {
    const v = perStore[s];
    if (v !== undefined && (best === undefined || v < perStore[best]!)) best = s;
  }
  return best;
}
