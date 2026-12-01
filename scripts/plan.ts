/**
 * Cheapest way to buy a week's recipes, including delivery fees.
 *   npx tsx scripts/plan.ts penne-arrabbiata:4 golden-saffron-rice-bake:10
 * (recipe id[:servings]; defaults to every recipe at its own servings)
 */
import highsLoader from 'highs';
import { readdirSync, readFileSync } from 'node:fs';
import { comparePurchases } from '../shared/optimizer';
import { parseRecipe } from '../shared/recipes';
import type { DeliveryTerms, IngredientDef, PriceFile, StoreId } from '../shared/types';
import { STORE_NAMES, STORES } from '../shared/types';

const R = (v: number) => `R${v.toFixed(2)}`;
const catalogue = JSON.parse(readFileSync('data/ingredients.json', 'utf8')) as IngredientDef[];
const prices = JSON.parse(readFileSync('public/data/prices.json', 'utf8')) as PriceFile;
const terms = JSON.parse(readFileSync('data/stores.json', 'utf8')) as Record<StoreId, DeliveryTerms>;
const args = process.argv.slice(2);
const wanted = args.length ? args : readdirSync('data/recipes').filter((f) => f.endsWith('.yaml')).map((f) => f.replace(/\.yaml$/, ''));
const entries = wanted.map((a) => {
  const [id, serv] = a.split(':');
  const recipe = parseRecipe(id, readFileSync(`data/recipes/${id}.yaml`, 'utf8'));
  return { recipe, servings: serv ? +serv : recipe.servings };
});

const highs = await highsLoader();
const { best, singleStore } = await comparePurchases(entries, new Map(catalogue.map((i) => [i.id, i])), prices, { usePromos: false, pins: {} }, terms, highs);

console.log(`Plan: ${entries.map((e) => `${e.recipe.name} ×${e.servings}`).join(', ')}\n`);
console.log('Single-store totals (items + top-up + delivery):');
for (const s of STORES) {
  const p = singleStore[s];
  const o = p.orders[0];
  if (!prices.stores[s]?.scrapedAt) {
    console.log(`  ${STORE_NAMES[s].padEnd(11)}         –  no price data`);
    continue;
  }
  console.log(`  ${STORE_NAMES[s].padEnd(11)} ${o ? R(p.total).padStart(9) : "        –"}${o ? `  uses ${R(p.usedCost)}` : ""}${o ? `  (items ${R(o.subtotal)}, delivery ${R(o.deliveryFee)}${o.topUp ? `, top-up ${R(o.topUp)}` : ''})` : ''}${p.unavailable.length ? `  missing: ${p.unavailable.join(', ')}` : ''}`);
}
console.log(`\nCheapest overall: ${R(best.total)} from ${best.orders.map((o) => STORE_NAMES[o.store]).join(' + ')}`);
console.log(`Ingredients the meals use: ${R(best.usedCost)} (bulk non-perishables left over: ${R(best.orders.reduce((a, o) => a + o.subtotal - o.usedCost, 0))})`);
for (const o of best.orders) {
  console.log(`\n  ${STORE_NAMES[o.store]}: items ${R(o.subtotal)} + delivery ${R(o.deliveryFee)}${o.topUp ? ` + top-up ${R(o.topUp)}` : ''} = ${R(o.total)}`);
  for (const l of o.lines) console.log(`    ${l.packs} × ${l.pick.product.name.padEnd(55)} ${R(l.cost).padStart(8)}${l.usedCost < l.cost - 0.005 ? `  (uses ${R(l.usedCost)})` : ""}`);
}
const subs = best.assignments.filter((a) => a.optionIndex > 0);
if (subs.length) console.log(`\nSubstitutions used: ${subs.map((a) => `${a.item} (${a.recipe}) → option ${a.optionIndex + 1} at ${STORE_NAMES[a.store]}`).join('; ')}`);
if (best.unavailable.length) console.log(`\nNot available anywhere: ${best.unavailable.join(', ')}`);
