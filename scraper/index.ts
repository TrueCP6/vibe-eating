/**
 * Weekly price scrape. Searches every ingredient in data/ingredients.json at
 * each store, keeps the top matches, and writes public/data/prices.json plus a
 * compact price history. A store that fails keeps last week's data.
 *
 *   npm run scrape                       # everything
 *   npm run scrape -- --stores=pnp       # one store
 *   npm run scrape -- --only=milk,eggs   # some ingredients
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ProductOverrides } from '../shared/overrides';
import { applyOverride } from '../shared/overrides';
import { pickProduct } from '../shared/pricing';
import type { IngredientDef, PriceFile, PriceHistory, Product, StoreId } from '../shared/types';
import { STORES } from '../shared/types';
import { pause } from './http';
import { searchCheckers } from './stores/checkers';
import { searchPnp } from './stores/pnp';
import { WoolworthsScraper } from './stores/woolworths';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const INGREDIENTS = resolve(root, 'data/ingredients.json');
const PRICES = resolve(root, 'public/data/prices.json');
const HISTORY = resolve(root, 'public/data/history.json');
const OVERRIDES = resolve(root, 'data/product-overrides.json');
const RESULTS_PER_SEARCH = 12;

const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];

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
  const ingredients = only ? all.filter((i) => only.includes(i.id)) : all;
  const stores = (arg('stores')?.split(',') as StoreId[] | undefined) ?? [...STORES];

  const overrides = readJson<ProductOverrides>(OVERRIDES, {});
  const prev = readJson<PriceFile | null>(PRICES, null);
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

  await Promise.all(
    stores.map(async (store) => {
      let found = 0;
      let failures = 0;
      let lastError: string | undefined;
      for (const ing of ingredients) {
        const query = ing.searches?.[store] ?? ing.search;
        try {
          const products = (await searchers[store](query, RESULTS_PER_SEARCH)).map((p) => applyOverride(p, overrides));
          (out.ingredients[ing.id] ??= {})[store] = products;
          found += products.length;
          const best = pickProduct(out, ing, store, { usePromos: false, pins: {} });
          console.log(`[${store}] ${ing.id}: ${products.length} results${best ? `, best ${best.product.name} R${best.product.price}` : ', NO MATCH'}`);
        } catch (e) {
          failures++;
          lastError = e instanceof Error ? e.message : String(e);
          console.warn(`[${store}] ${ing.id}: FAILED (${lastError}) - keeping previous data`);
        }
        await pause();
      }
      const ok = failures < ingredients.length;
      out.stores[store] = ok
        ? { ok: true, scrapedAt: new Date().toISOString(), products: found, ...(failures ? { error: `${failures} searches failed: ${lastError}` } : {}) }
        : { ...(out.stores[store] ?? { products: 0 }), ok: false, error: lastError };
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
