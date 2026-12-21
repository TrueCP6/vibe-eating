/**
 * Weekly price scrape. Searches every ingredient in data/ingredients.json at
 * each store, keeps the top matches, and writes public/data/prices.json plus a
 * compact price history. A store that fails keeps last week's data.
 *
 *   npm run scrape                       # everything
 *   npm run scrape -- --stores=pnp       # one store
 *   npm run scrape -- --only=milk,eggs   # some ingredients
 *   npm run scrape -- --recipe-ingredients   # only what recipes use (the daily stock check)
 *
 * Stock is for the branches in data/location.json.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import location from '../data/location.json' with { type: 'json' };
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { allowRegularDairy } from '../shared/dairy';
import type { ProductOverrides } from '../shared/overrides';
import { applyOverride } from '../shared/overrides';
import { pickProduct } from '../shared/pricing';
import { parseRecipe } from '../shared/recipes';
import type { IngredientDef, PriceFile, PriceHistory, Product, StoreId } from '../shared/types';
import { STORES } from '../shared/types';
import { pause } from './http';
import { searchCheckers } from './stores/checkers';
import { PNP_STORE_CODE, pnpIngredientList, searchPnp } from './stores/pnp';
import type { IngredientListFetcher } from './ingredientLists';
import { carryOverIngredientLists, fetchIngredientLists, knownIngredientLists } from './ingredientLists';
import { WoolworthsScraper } from './stores/woolworths';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const INGREDIENTS = resolve(root, 'data/ingredients.json');
const PRICES = resolve(root, 'public/data/prices.json');
const HISTORY = resolve(root, 'public/data/history.json');
const OVERRIDES = resolve(root, 'data/product-overrides.json');
const RESULTS_PER_SEARCH = 12;

const RECIPES = resolve(root, 'data/recipes');

const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
const flag = (name: string) => process.argv.includes(`--${name}`);

/** Every ingredient any recipe could use (first choices and substitutes). */
function recipeIngredientIds(): Set<string> {
  const ids = new Set<string>();
  for (const f of readdirSync(RECIPES).filter((f) => f.endsWith('.yaml'))) {
    const r = parseRecipe(f.replace(/\.yaml$/, ''), readFileSync(resolve(RECIPES, f), 'utf8'));
    for (const item of r.ingredients) for (const o of item.options) for (const c of o) ids.add(c.ingredient);
  }
  return ids;
}

function readJson<T>(path: string, fallback: T): T {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

async function main() {
  const all = readJson<IngredientDef[]>(INGREDIENTS, []);
  const only = arg('only')?.split(',');
  const inRecipes = flag('recipe-ingredients') ? recipeIngredientIds() : undefined;
  const ingredients = all.filter((i) => (!only || only.includes(i.id)) && (!inRecipes || inRecipes.has(i.id)));
  console.log(`Searching ${ingredients.length} ingredients${inRecipes ? ' (used by recipes)' : ''}`);
  const stores = (arg('stores')?.split(',') as StoreId[] | undefined) ?? [...STORES];

  const overrides = readJson<ProductOverrides>(OVERRIDES, {});
  const prev = readJson<PriceFile | null>(PRICES, null);
  const knownLists = knownIngredientLists(prev);
  const out: PriceFile = {
    generatedAt: new Date().toISOString(),
    stores: prev?.stores ?? ({} as PriceFile['stores']),
    ingredients: prev?.ingredients ?? {},
  };
  // Drop ingredients that were removed from the catalogue.
  for (const id of Object.keys(out.ingredients)) if (!all.some((i) => i.id === id)) delete out.ingredients[id];

  const ww = stores.includes('woolworths') ? new WoolworthsScraper() : undefined;
  const searchers: Record<StoreId, (q: string, n: number) => Promise<Product[]>> = {
    pnp: searchPnp,
    checkers: searchCheckers,
    woolworths: (q, n) => ww!.search(q, n),
  };

  // Ingredient lists (for the blacklist); Checkers' isn't fetched yet.
  const listFetchers: Partial<Record<StoreId, IngredientListFetcher>> = {
    pnp: pnpIngredientList,
    woolworths: (p) => ww!.ingredientList(p),
  };
  const recipeIds = inRecipes ?? recipeIngredientIds();

  await Promise.all(
    stores.map(async (store) => {
      let found = 0;
      let failures = 0;
      let lastError: string | undefined;
      for (const ing of ingredients) {
        const query = ing.searches?.[store] ?? ing.search;
        try {
          const products = (await searchers[store](query, RESULTS_PER_SEARCH)).map((p) => applyOverride(p, overrides));
          for (const extra of [...(ing.extraSearches?.[store] ?? []), ...(ing.regular ? [ing.regular.search] : [])]) {
            await pause();
            for (const p of await searchers[store](extra, RESULTS_PER_SEARCH)) if (!products.some((x) => x.id === p.id)) products.push(applyOverride(p, overrides));
          }
          (out.ingredients[ing.id] ??= {})[store] = products;
          found += products.length;
          const best = pickProduct(out, ing, store, { usePromos: false, pins: {} });
          console.log(`[${store}] ${ing.id}: ${products.length} results${best ? `, best ${best.product.name} R${best.product.price}` : ', NO MATCH'}`);
        } catch (e) {
          failures++;
          lastError = e instanceof Error ? e.message : String(e);
          console.warn(`[${store}] ${ing.id}: FAILED (${lastError}) - keeping previous data`);
          if (failures >= 3 && found === 0) {
            console.warn(`[${store}] first ${failures} searches failed; stopping (blocked?)`);
            failures = ingredients.length;
            break;
          }
        }
        await pause();
      }
      const ok = failures < ingredients.length;
      carryOverIngredientLists(out, knownLists);
      const fetchList = listFetchers[store];
      if (ok && fetchList && !flag('no-ingredient-lists'))
        await fetchIngredientLists(out, ingredients.filter((i) => recipeIds.has(i.id)).flatMap((i) => (i.regular ? [i, allowRegularDairy(i)] : [i])), store, fetchList).catch((e) => console.warn(`[${store}] ingredient lists failed: ${e}`));
      const now = new Date().toISOString();
      const branch =
        store === 'pnp' ? (PNP_STORE_CODE === location.pnp.storeCode ? location.pnp.name : `Pick n Pay ${PNP_STORE_CODE}`) : store === 'woolworths' && ww?.storeId ? location.woolworths.name : undefined;
      const prevStatus = out.stores[store];
      out.stores[store] = ok
        ? {
            ok: true,
            // A partial (recipe-ingredients) run refreshes stock but isn't a full price scrape.
            scrapedAt: inRecipes || only ? (prevStatus?.scrapedAt ?? now) : now,
            stockCheckedAt: now,
            products: found,
            ...(branch ? { branch } : {}),
            ...(failures ? { error: `${failures} searches failed: ${lastError}` } : {}),
          }
        : { ...(prevStatus ?? { products: 0 }), ok: false, error: lastError };
    }),
  );
  await ww?.close();

  mkdirSync(dirname(PRICES), { recursive: true });
  writeFileSync(PRICES, JSON.stringify(out, null, 1));

  // History: cheapest price per base unit, one entry per scrape date.
  const history = readJson<PriceHistory>(HISTORY, {});
  const day = out.generatedAt.slice(0, 10);
  const snap: PriceHistory[string] = {};
  for (const ing of all) {
    for (const s of STORES) {
      const best = pickProduct(out, ing, s, { usePromos: false, pins: {} });
      if (best) (snap[ing.id] ??= {})[s] = +best.perBase.toFixed(6);
    }
  }
  history[day] = snap;
  writeFileSync(HISTORY, JSON.stringify(history));

  const summary = STORES.map((s) => `${s}: ${out.stores[s]?.ok ? 'ok' : 'FAILED'}`).join(', ');
  console.log(`\nDone. ${summary}`);
  if (stores.every((s) => !out.stores[s]?.ok)) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
