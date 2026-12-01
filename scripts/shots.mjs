// Screenshots of the running app for a quick visual check: node scripts/shots.mjs <outDir>
import { chromium, devices } from 'playwright';
const out = process.argv[2] || '.';
const base = 'http://localhost:4173/#';
const b = await chromium.launch();
const errors = [];
for (const [label, opts] of [['phone', devices['Pixel 7']], ['desktop', { viewport: { width: 1280, height: 900 } }]]) {
  const ctx = await b.newContext(opts);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`${label}: ${e.message}`));
  p.on('console', (m) => m.type() === 'error' && errors.push(`${label}: ${m.text()}`));
  await p.goto(base + '/basket');
  for (const v of ['penne-arrabbiata', 'portuguese-chicken-potato-bake', 'golden-saffron-rice-bake']) await p.selectOption('select[aria-label="Add a meal"]', v);
  await p.waitForSelector('text=Cheapest way to order', { timeout: 20000 });
  await p.waitForTimeout(1500);
  await p.screenshot({ path: `${out}/${label}-basket.png`, fullPage: true });
  await p.goto(base + '/recipes');
  await p.waitForTimeout(400);
  await p.screenshot({ path: `${out}/${label}-recipes.png`, fullPage: true });
  await p.goto(base + '/recipes/golden-saffron-rice-bake');
  await p.waitForTimeout(400);
  await p.screenshot({ path: `${out}/${label}-recipe.png`, fullPage: true });
  await p.goto(base + '/prices');
  await p.waitForTimeout(400);
  await p.click('text=Large eggs');
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${out}/${label}-prices.png`, fullPage: true });
  await ctx.close();
}
await b.close();
console.log(errors.length ? errors.join('\n') : 'no console errors');
