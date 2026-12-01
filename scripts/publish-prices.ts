/**
 * Commit and push freshly scraped data for some stores without touching the
 * others' data: the scraped stores' prices, stock and history are laid over the
 * latest public/data on origin/main, so the GitHub daily run (Pick n Pay,
 * Woolworths) and a local Checkers run never overwrite each other.
 *
 *   npx tsx scripts/publish-prices.ts --stores=checkers
 *
 * Run it on main, right after `npm run scrape -- --stores=…`.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import type { PriceFile, PriceHistory, StoreId } from '../shared/types';

const PRICES = 'public/data/prices.json';
const HISTORY = 'public/data/history.json';

const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const tryGit = (...args: string[]) => {
  try {
    return git(...args);
  } catch {
    return undefined;
  }
};

/** Lay `stores`' data from `ours` over `base`. */
export function mergePrices(base: PriceFile, ours: PriceFile, stores: StoreId[]): PriceFile {
  const out: PriceFile = { ...base, generatedAt: ours.generatedAt, stores: { ...base.stores }, ingredients: { ...base.ingredients } };
  for (const s of stores) if (ours.stores[s]) out.stores[s] = ours.stores[s];
  for (const [id, byStore] of Object.entries(ours.ingredients)) {
    const merged = { ...out.ingredients[id] };
    for (const s of stores) {
      if (byStore[s]) merged[s] = byStore[s];
    }
    out.ingredients[id] = merged;
  }
  return out;
}

export function mergeHistory(base: PriceHistory, ours: PriceHistory, stores: StoreId[]): PriceHistory {
  const out: PriceHistory = { ...base };
  for (const [day, snap] of Object.entries(ours)) {
    const merged: PriceHistory[string] = {};
    for (const [id, v] of Object.entries(base[day] ?? {}) as [string, Partial<Record<StoreId, number>>][]) merged[id] = { ...v };
    for (const [id, byStore] of Object.entries(snap)) for (const s of stores) if (byStore[s] !== undefined) (merged[id] ??= {})[s] = byStore[s];
    out[day] = merged;
  }
  return out;
}

export function publish(stores: StoreId[], message: string) {
  const ours = { prices: JSON.parse(readFileSync(PRICES, 'utf8')) as PriceFile, history: JSON.parse(readFileSync(HISTORY, 'utf8')) as PriceHistory };
  for (let attempt = 1; attempt <= 4; attempt++) {
    git('fetch', '--quiet', 'origin', 'main');
    git('checkout', '--quiet', '--', 'public/data'); // the scraped versions are held in memory
    git('merge', '--quiet', '--ff-only', 'origin/main');
    const base = {
      prices: JSON.parse(readFileSync(PRICES, 'utf8')) as PriceFile,
      history: JSON.parse(readFileSync(HISTORY, 'utf8')) as PriceHistory,
    };
    writeFileSync(PRICES, JSON.stringify(mergePrices(base.prices, ours.prices, stores), null, 1));
    writeFileSync(HISTORY, JSON.stringify(mergeHistory(base.history, ours.history, stores)));
    git('add', PRICES, HISTORY);
    if (tryGit('diff', '--cached', '--quiet') !== undefined) {
      console.log('No price changes to publish.');
      return;
    }
    git('commit', '--quiet', '-m', message);
    if (tryGit('push', '--quiet', 'origin', 'HEAD:main') !== undefined) {
      console.log(`Published: ${message}`);
      return;
    }
    // Someone else pushed meanwhile: drop our commit and lay our data over theirs again.
    git('reset', '--quiet', '--hard', 'HEAD~1');
    console.warn(`Push rejected (attempt ${attempt}); retrying on the latest main…`);
  }
  throw new Error('Could not push the price update after 4 attempts.');
}

if (process.argv[1]?.endsWith('publish-prices.ts')) {
  const stores = (process.argv.find((a) => a.startsWith('--stores='))?.split('=')[1].split(',') ?? []) as StoreId[];
  if (!stores.length) throw new Error('Pass --stores=…');
  publish(stores, `Price and stock update ${new Date().toISOString().slice(0, 10)} (${stores.join(', ')})`);
}
