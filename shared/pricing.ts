import type { Component, IngredientOption, Recipe, RecipeItem } from './recipes';
import type { IngredientDef, PriceFile, Product, StoreId } from './types';
import { STORES } from './types';
import { convertBase, recipeQtyToBase, roundUpBase } from './units';

export interface PriceOptions {
  /** Use loyalty-card promo prices (Smart Shopper / Xtra Savings) where known. */
  usePromos: boolean;
  /** Pinned product id per ingredient per store (overrides auto pick). */
  pins: Record<string, Partial<Record<StoreId, string>>>;
  /** Blacklisted words, e.g. "palm oil": products (and catalogue ingredients) mentioning one are never picked. */
  blacklist?: string[];
}

const lc = (s: string) => s.toLowerCase();

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The first blacklisted word found in any of the texts (matched case-insensitively at the start of a word), or undefined. */
export function blacklistHit(texts: (string | undefined)[], blacklist: readonly string[] | undefined): string | undefined {
  if (!blacklist?.length) return undefined;
  const hay = texts.filter(Boolean).join('\n');
  return blacklist.find((w) => w.trim() && new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRe(w.trim())}`, 'iu').test(hay));
}

/** Blacklisted word a product mentions in its name, brand or ingredient list (when the store gives one). */
export const productBlacklistHit = (p: Product, blacklist: readonly string[] | undefined) => blacklistHit([p.name, p.brand, p.ingredients], blacklist);

/** Blacklisted word in a catalogue ingredient's name or id: it is then unavailable everywhere (recipes use their substitutions). */
export const ingredientBlacklistHit = (ing: IngredientDef, blacklist: readonly string[] | undefined) => blacklistHit([ing.name, ing.id.replace(/-/g, ' ')], blacklist);

/** Whether a product can be bought for an ingredient: in stock (or unknown) and not blacklisted. */
export const usable = (p: Product, opts: Pick<PriceOptions, 'blacklist'>) => p.inStock !== false && !productBlacklistHit(p, opts.blacklist);

/** The `packs` entry that lets this product supply the ingredient despite its name (e.g. a mixed pepper pack), if any. */
export const packFor = (p: Product, ing: IngredientDef) => ing.packs?.[p.store]?.[p.id];

/** How much of the ingredient one of this product gives: the `packs` amount, else the pack size. */
const sizeFor = (p: Product, ing: IngredientDef) => packFor(p, ing)?.supplies ?? p.size;

export function matchesIngredient(p: Product, ing: IngredientDef): boolean {
  if (packFor(p, ing)) return true;
  const name = lc(p.name);
  // Each include term must match; "a|b" means either word will do (e.g. "oregano|origanum").
  if (ing.include?.some((w) => !lc(w).split('|').some((alt) => name.includes(alt)))) return false;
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
  const size = sizeFor(p, ing);
  if (!size) return undefined;
  const qty = convertBase(size.qty, size.unit, ing.unit, ing);
  if (!qty) return undefined;
  return effectivePrice(p, opts) / qty;
}

/** Pack size of a product in the ingredient's base unit. */
export function packQty(p: Product, ing: IngredientDef): number | undefined {
  const size = sizeFor(p, ing);
  if (!size) return undefined;
  return convertBase(size.qty, size.unit, ing.unit, ing);
}

/** Every product that can supply an ingredient at a store: the pinned one only, else all matches with a known pack size. */
export function candidateProducts(prices: PriceFile | undefined, ing: IngredientDef, store: StoreId, opts: PriceOptions): ProductPick[] {
  if (ingredientBlacklistHit(ing, opts.blacklist)) return [];
  const list = prices?.ingredients[ing.id]?.[store] ?? [];
  const pinId = opts.pins[ing.id]?.[store];
  const pinned = pinId ? list.filter((p) => p.id === pinId && matchesIngredient(p, ing) && usable(p, opts)) : []; // out of stock, blacklisted or no longer allowed (ordinary dairy): fall back to other matches
  const out: ProductPick[] = [];
  for (const p of pinned.length ? pinned : list.filter((x) => matchesIngredient(x, ing))) {
    if (!usable(p, opts)) continue;
    const perBase = pricePerBase(p, ing, opts);
    const pack = packQty(p, ing);
    if (perBase !== undefined && pack) out.push({ product: p, perBase, pack, pinned: pinned.length > 0 });
  }
  return out;
}

export interface ProductPick {
  product: Product;
  perBase: number;
  pack: number;
  pinned: boolean;
}

/** A non-perishable pack may be at most this many times what the basket needs. */
export const MAX_BULK_FACTOR = 10;

/**
 * Products the optimiser may buy for an ingredient: every candidate for
 * perishables (buy as little as possible); for non-perishables only the best
 * value per unit (the rest keeps), among packs no bigger than MAX_BULK_FACTOR
 * times `need`. If every pack is bigger, the one with the lowest price (one pack
 * covers the need anyway). Ties go to the smaller pack.
 */
export function purchaseOptions(prices: PriceFile | undefined, ing: IngredientDef, store: StoreId, opts: PriceOptions, need = Infinity): ProductPick[] {
  const all = candidateProducts(prices, ing, store, opts);
  if (ing.perishable !== false || all.length < 2) return all;
  const allowed = all.filter((p) => p.pack <= MAX_BULK_FACTOR * need + 1e-9);
  if (!allowed.length) {
    const price = (p: ProductPick) => p.perBase * p.pack;
    return [all.reduce((a, b) => (price(b) < price(a) - 1e-9 || (Math.abs(price(b) - price(a)) <= 1e-9 && b.pack < a.pack) ? b : a))];
  }
  const best = allowed.reduce((a, b) => (b.perBase < a.perBase - 1e-12 || (Math.abs(b.perBase - a.perBase) <= 1e-12 && b.pack < a.pack) ? b : a));
  return [best];
}

/** Best product for an ingredient at one store: pinned, else cheapest per unit among matches. */
export function pickProduct(prices: PriceFile | undefined, ing: IngredientDef, store: StoreId, opts: PriceOptions): ProductPick | undefined {
  if (ingredientBlacklistHit(ing, opts.blacklist)) return undefined;
  const list = prices?.ingredients[ing.id]?.[store] ?? [];
  const pinId = opts.pins[ing.id]?.[store];
  if (pinId) {
    const p = list.find((x) => x.id === pinId);
    if (p && matchesIngredient(p, ing) && usable(p, opts)) {
      const perBase = pricePerBase(p, ing, opts);
      const pack = packQty(p, ing);
      if (perBase !== undefined && pack) return { product: p, perBase, pack, pinned: true };
    }
  }
  let best: ProductPick | undefined;
  for (const p of list) {
    if (!matchesIngredient(p, ing) || !usable(p, opts)) continue;
    const perBase = pricePerBase(p, ing, opts);
    const pack = packQty(p, ing);
    if (perBase === undefined || !pack) continue;
    if (!best || perBase < best.perBase) best = { product: p, perBase, pack, pinned: false };
  }
  return best;
}

/** A component of a recipe slot, priced at one store. */
export interface ResolvedComponent {
  component: Component;
  ingredient: IngredientDef;
  baseQty: number;
  pick: ProductPick;
  /** Cost of just the amount used. */
  cost: number;
}

/** How one recipe slot is filled at one store. */
export interface ResolvedItem {
  /** Index into item.options: 0 = what the recipe calls for, 1+ = substitutions. */
  optionIndex: number;
  components: ResolvedComponent[];
  cost: number;
}

function resolveOption(option: IngredientOption, store: StoreId, ingredients: Map<string, IngredientDef>, prices: PriceFile | undefined, opts: PriceOptions, scale: number, have: ReadonlySet<string>): ResolvedComponent[] | undefined {
  const out: ResolvedComponent[] = [];
  for (const component of option) {
    if (have.has(component.ingredient)) continue; // already at home: nothing to buy
    const ingredient = ingredients.get(component.ingredient);
    if (!ingredient) return undefined;
    const rawQty = recipeQtyToBase(component.amount * scale, component.unit, ingredient);
    if (rawQty === undefined) return undefined;
    const baseQty = roundUpBase(rawQty, ingredient);
    const pick = pickProduct(prices, ingredient, store, opts);
    if (!pick) return undefined;
    out.push({ component, ingredient, baseQty, pick, cost: pick.perBase * baseQty });
  }
  return out;
}

/**
 * Best option for a recipe slot that this store can fully supply (best first), or undefined.
 * Ingredients in `have` (already at home) count as available and aren't bought.
 */
export function resolveItem(item: RecipeItem, store: StoreId, ingredients: Map<string, IngredientDef>, prices: PriceFile | undefined, opts: PriceOptions, scale = 1, have: ReadonlySet<string> = new Set()): ResolvedItem | undefined {
  for (let i = 0; i < item.options.length; i++) {
    const components = resolveOption(item.options[i], store, ingredients, prices, opts, scale, have);
    if (components) return { optionIndex: i, components, cost: components.reduce((a, c) => a + c.cost, 0) };
  }
  return undefined;
}

export interface RecipeStoreCost {
  store: StoreId;
  /** Cost of the amounts used (not whole packs). */
  total: number;
  /** Per slot, how it was filled (undefined = no option available at this store). */
  items: (ResolvedItem | undefined)[];
  /** Names of slots this store can't supply at all. */
  missing: string[];
  /** Number of slots filled with a substitution rather than the recipe's first choice. */
  substituted: number;
}

export function itemLabel(item: RecipeItem, ingredients: Map<string, IngredientDef>): string {
  return item.options[0].map((c) => ingredients.get(c.ingredient)?.name ?? c.ingredient).join(' + ');
}

export function costRecipe(recipe: Recipe, ingredients: Map<string, IngredientDef>, prices: PriceFile | undefined, opts: PriceOptions, servings = recipe.servings): RecipeStoreCost[] {
  const scale = servings / recipe.servings;
  return STORES.map((store) => {
    const items = recipe.ingredients.map((item) => (item.optional ? undefined : resolveItem(item, store, ingredients, prices, opts, scale)));
    return {
      store,
      items,
      total: items.reduce((a, r) => a + (r?.cost ?? 0), 0),
      missing: recipe.ingredients.filter((item, i) => !item.optional && !items[i]).map((item) => itemLabel(item, ingredients)),
      substituted: items.filter((r) => r && r.optionIndex > 0).length,
    };
  });
}

/** The recipe as filled at one store: each slot keeps only the option that store supplies, so nutrition and FODMAPs count its substitutions. */
export function recipeAtStore(recipe: Recipe, cost: RecipeStoreCost): Recipe {
  return {
    ...recipe,
    ingredients: recipe.ingredients.map((item, i) => {
      const r = cost.items[i];
      return r ? { ...item, options: [item.options[r.optionIndex]] } : item;
    }),
  };
}

export interface BasketLine {
  ingredient: IngredientDef;
  baseQty: number;
  pick: ProductPick;
  packs: number;
  cost: number;
}

export interface StoreBasket {
  store: StoreId;
  lines: BasketLine[];
  /** Whole-pack total. */
  total: number;
  missing: string[];
  substituted: number;
}

/**
 * Shopping basket for several recipes at each store: every slot is filled with the
 * best option that store has, quantities are combined, and rounded up to whole packs.
 */
export function buildBaskets(entries: { recipe: Recipe; servings: number }[], ingredients: Map<string, IngredientDef>, prices: PriceFile | undefined, opts: PriceOptions): StoreBasket[] {
  return STORES.map((store) => {
    const qty = new Map<string, { ingredient: IngredientDef; baseQty: number; pick: ProductPick }>();
    const missing: string[] = [];
    let substituted = 0;
    for (const { recipe, servings } of entries) {
      const scale = servings / recipe.servings;
      for (const item of recipe.ingredients) {
        if (item.optional) continue;
        const r = resolveItem(item, store, ingredients, prices, opts, scale);
        if (!r) {
          missing.push(`${itemLabel(item, ingredients)} (${recipe.name})`);
          continue;
        }
        if (r.optionIndex > 0) substituted++;
        for (const c of r.components) {
          const prev = qty.get(c.ingredient.id);
          qty.set(c.ingredient.id, { ingredient: c.ingredient, pick: c.pick, baseQty: (prev?.baseQty ?? 0) + c.baseQty });
        }
      }
    }
    const lines = [...qty.values()]
      .map(({ ingredient, baseQty, pick }) => {
        const packs = Math.max(1, Math.ceil(baseQty / pick.pack - 1e-9));
        return { ingredient, baseQty, pick, packs, cost: packs * effectivePrice(pick.product, opts) };
      })
      .sort((a, b) => a.ingredient.name.localeCompare(b.ingredient.name));
    return { store, lines, total: lines.reduce((a, l) => a + l.cost, 0), missing, substituted };
  });
}

export function cheapestStore(perStore: Partial<Record<StoreId, number>>): StoreId | undefined {
  let best: StoreId | undefined;
  for (const s of STORES) {
    const v = perStore[s];
    if (v !== undefined && (best === undefined || v < perStore[best]!)) best = s;
  }
  return best;
}
