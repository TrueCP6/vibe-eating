/**
 * Checkers blocks the scraper from cloud servers, so its prices are fetched
 * from your own computer. Run weekly from the repo (on main):
 *
 *   npm run checkers            # full price scrape (weekly)
 *   npm run checkers -- --stock # only the ingredients recipes use (quick stock check)
 *
 * It pulls the latest main, scrapes Checkers, then commits and pushes only the
 * Checkers data. Needs Node 22+, git, and push access to the repo.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import type { PriceFile } from '../shared/types';
import { publish } from './publish-prices';

const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim();

const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
const stop = (msg: string) => {
  console.error(msg);
  process.exit(1);
};
if (branch !== 'main') stop(`Switch to main first (git checkout main); you're on ${branch}.`);
if (git('status', '--porcelain', '--', 'public/data', 'data')) stop('public/data or data/ has uncommitted changes; commit or discard them first.');
console.log('Getting the latest recipes and prices…');
git('pull', '--quiet', '--ff-only', 'origin', 'main');

const stock = process.argv.includes('--stock');
try {
  execFileSync(process.execPath, ['--import', 'tsx', 'scraper/index.ts', '--stores=checkers', ...(stock ? ['--recipe-ingredients'] : [])], { stdio: 'inherit' });
} catch {
  // The scraper exits non-zero when the store fails; the status below says why.
}

const status = (JSON.parse(readFileSync('public/data/prices.json', 'utf8')) as PriceFile).stores.checkers;
if (!status?.ok) {
  git('checkout', '--', 'public/data');
  console.error(`\nCheckers scrape failed (${status?.error ?? 'unknown error'}). Nothing was published.`);
  process.exit(1);
}
publish(['checkers'], `Checkers ${stock ? 'stock' : 'price'} update ${new Date().toISOString().slice(0, 10)} (local run)`);
