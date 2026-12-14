/**
 * Scrape prices from your own computer, then commit and push them. Run from the
 * repo, on main:
 *
 *   npm run scrape-all          # all three stores (weekly full price scrape)
 *   npm run scrape-all -- --stock   # only the ingredients recipes use (quick stock check)
 *   npm run checkers            # just Checkers (blocks cloud servers, so it's always local)
 *
 * It pulls the latest main, scrapes, then commits and pushes the data of the
 * stores that succeeded, laid over the latest main so it never overwrites other
 * runs' data. A store that fails keeps its previous prices. Needs Node 22+, git
 * with push access, and (for Woolworths) Chromium: `npx playwright install chromium`.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import type { PriceFile, StoreId } from '../shared/types';
import { STORE_NAMES, STORES } from '../shared/types';
import { publish } from './publish-prices';

const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const stop = (msg: string) => {
  console.error(msg);
  process.exit(1);
};

const stores = ((process.argv.find((a) => a.startsWith('--stores='))?.split('=')[1].split(',') as StoreId[] | undefined) ?? [...STORES]).filter((s) =>
  STORES.includes(s),
);
if (!stores.length) stop(`No known stores given; use some of: ${STORES.join(', ')}.`);
const stock = process.argv.includes('--stock');

const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
if (branch !== 'main') stop(`Switch to main first (git checkout main); you're on ${branch}.`);
if (git('status', '--porcelain', '--', 'public/data', 'data')) stop('public/data or data/ has uncommitted changes; commit or discard them first.');
console.log('Getting the latest recipes and prices…');
git('pull', '--quiet', '--ff-only', 'origin', 'main');

const before = (JSON.parse(readFileSync('public/data/prices.json', 'utf8')) as PriceFile).stores;
try {
  execFileSync(process.execPath, ['--import', 'tsx', 'scraper/index.ts', `--stores=${stores.join(',')}`, ...(stock ? ['--recipe-ingredients'] : [])], { stdio: 'inherit' });
} catch {
  // The scraper exits non-zero when every store fails; the statuses below say why.
}

const after = (JSON.parse(readFileSync('public/data/prices.json', 'utf8')) as PriceFile).stores;
// A store succeeded if this run marked it ok (its stock-check time moved on).
const ok = stores.filter((s) => after[s]?.ok && after[s]?.stockCheckedAt !== before[s]?.stockCheckedAt);
for (const s of stores) if (!ok.includes(s)) console.error(`${STORE_NAMES[s]} failed (${after[s]?.error ?? 'unknown error'}); keeping its previous prices.`);
if (!ok.length) {
  git('checkout', '--', 'public/data');
  stop('\nNothing was published.');
}
publish(ok, `${stock ? 'Stock' : 'Price'} update ${new Date().toISOString().slice(0, 10)} (${ok.join(', ')}, local run)`);
