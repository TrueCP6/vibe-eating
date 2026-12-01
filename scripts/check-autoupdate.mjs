// Checks that an open app reloads itself onto a new deploy.
// Usage: node scripts/check-autoupdate.mjs   (expects a static server on :4173 serving dist/ that re-reads files, e.g. python3 -m http.server 4173 --directory dist)
import { chromium } from 'playwright';
import { execSync } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';

const b = await chromium.launch();
const page = await (await b.newContext()).newPage();
await page.goto('http://localhost:4173/');
await page.evaluate(async () => {
  await navigator.serviceWorker.ready;
  if (!navigator.serviceWorker.controller) await new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }));
});
const before = await page.evaluate(() => [...document.querySelectorAll('link[rel=stylesheet]')].map((l) => l.href).join());
await page.evaluate(() => (window.__oldVersion = true));

// "Deploy" a new version: change the CSS so asset hashes and the service worker change.
const css = readFileSync('src/styles.css', 'utf8');
appendFileSync('src/styles.css', `\n.autoupdate-test-${Date.now()} { color: red; }\n`); // a real rule: comments are minified away
try {
  execSync('npx vite build', { stdio: 'ignore' });
} finally {
  writeFileSync('src/styles.css', css);
}

const reloaded = page.waitForEvent('load', { timeout: 30_000 });
await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); // as if the app came back to the foreground
await reloaded;
const after = await page.evaluate(() => ({ old: window.__oldVersion === true, css: [...document.querySelectorAll('link[rel=stylesheet]')].map((l) => l.href).join() }));
console.log(after.old ? 'FAIL: page did not reload' : 'reloaded by itself', '|', before === after.css ? 'FAIL: same assets' : 'now on new assets');
await b.close();
execSync('npx vite build', { stdio: 'ignore' }); // restore the real build
