import type { IngredientDef, PriceFile, Product, StoreId } from '../shared/types';
import { matchesIngredient, pricePerBase } from '../shared/pricing';
import { pause } from './http';

/**
 * Ingredient lists ("Water, Salt, Palm oil, …") for the products that can
 * stand in for each catalogue ingredient, so the app's blacklist can skip
 * products containing e.g. palm oil. Lists rarely change, so a product keeps
 * the list from earlier runs and only new products are fetched, at most
 * MAX_NEW_PER_STORE per run (the rest follow on later runs).
 */
export type IngredientListFetcher = (p: Product) => Promise<string | undefined>;

/** Only the cheapest few matches per ingredient are checked: those are the ones the app picks from. */
const PER_INGREDIENT = 6;
const MAX_NEW_PER_STORE = 250;

/** Ingredient lists in a prices file, by "store:product id". Take this before scraping replaces the products. */
export function knownIngredientLists(prices: PriceFile | null): Map<string, string> {
  const known = new Map<string, string>();
  for (const byStore of Object.values(prices?.ingredients ?? {}))
    for (const list of Object.values(byStore)) for (const p of list ?? []) if (p.ingredients) known.set(`${p.store}:${p.id}`, p.ingredients);
  return known;
}

/** Copy lists already known from earlier runs onto freshly scraped products. */
export function carryOverIngredientLists(out: PriceFile, known: Map<string, string>) {
  for (const byStore of Object.values(out.ingredients))
    for (const list of Object.values(byStore)) for (const p of list ?? []) if (!p.ingredients && known.has(`${p.store}:${p.id}`)) p.ingredients = known.get(`${p.store}:${p.id}`);
}

export async function fetchIngredientLists(out: PriceFile, ingredients: IngredientDef[], store: StoreId, fetcher: IngredientListFetcher) {
  const todo = new Map<string, Product[]>(); // product id -> every copy of it in the file (the same product can match several ingredients)
  for (const ing of ingredients) {
    const list = out.ingredients[ing.id]?.[store] ?? [];
    const matches = list
      .filter((p) => matchesIngredient(p, ing) && p.inStock !== false)
      .sort((a, b) => (pricePerBase(a, ing, { usePromos: false }) ?? Infinity) - (pricePerBase(b, ing, { usePromos: false }) ?? Infinity))
      .slice(0, PER_INGREDIENT);
    for (const p of matches) if (!p.ingredients) todo.set(p.id, [...(todo.get(p.id) ?? []), p]);
  }
  for (const list of Object.values(out.ingredients)) for (const p of list[store] ?? []) if (todo.has(p.id) && !todo.get(p.id)!.includes(p)) todo.get(p.id)!.push(p);

  let fetched = 0;
  let failed = 0;
  for (const copies of [...todo.values()].slice(0, MAX_NEW_PER_STORE)) {
    try {
      const text = await fetcher(copies[0]);
      if (text) {
        for (const p of copies) p.ingredients = text;
        fetched++;
      }
    } catch (e) {
      failed++;
      if (failed >= 5 && fetched === 0) {
        console.warn(`[${store}] ingredient lists: first ${failed} failed (${e instanceof Error ? e.message : e}); giving up this run`);
        break;
      }
    }
    await pause();
  }
  console.log(`[${store}] ingredient lists: ${fetched} new, ${todo.size - fetched} without one${todo.size > MAX_NEW_PER_STORE ? ` (${todo.size - MAX_NEW_PER_STORE} left for later runs)` : ''}`);
}

/** Find an ingredients text anywhere in a JSON value (a field or a name/value pair called "ingredients"). */
export function findIngredientsText(o: unknown): string | undefined {
  if (!o || typeof o !== 'object') return undefined;
  if (Array.isArray(o)) {
    for (const v of o) {
      const hit = findIngredientsText(v);
      if (hit) return hit;
    }
    return undefined;
  }
  const rec = o as Record<string, unknown>;
  // { name: "Ingredients", value: "…" } or { name: "Ingredients", featureValues: [{ value: "…" }] }
  if (typeof rec.name === 'string' && /^ingredients?$/i.test(rec.name.trim())) {
    if (typeof rec.value === 'string' && rec.value.trim()) return clean(rec.value);
    const fv = rec.featureValues;
    if (Array.isArray(fv)) {
      const text = fv.map((x) => (x as { value?: unknown }).value).filter((v): v is string => typeof v === 'string').join(', ');
      if (text.trim()) return clean(text);
    }
  }
  for (const [k, v] of Object.entries(rec)) if (/^ingredients?$/i.test(k) && typeof v === 'string' && v.trim()) return clean(v);
  for (const v of Object.values(rec)) {
    const hit = findIngredientsText(v);
    if (hit) return hit;
  }
  return undefined;
}

export const clean = (s: string) =>
  s
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
