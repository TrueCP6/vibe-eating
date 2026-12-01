// Lists which scraped products count as each ingredient: npx tsx scripts/audit-matches.ts [ingredient-id]
import { readFileSync } from 'node:fs';
import { candidateProducts } from '../shared/pricing';
import type { IngredientDef, PriceFile } from '../shared/types';
import { STORES } from '../shared/types';
const catalogue = JSON.parse(readFileSync('data/ingredients.json', 'utf8')) as IngredientDef[];
const prices = JSON.parse(readFileSync('public/data/prices.json', 'utf8')) as PriceFile;
for (const ing of catalogue.filter((i) => !process.argv[2] || i.id === process.argv[2]))
  for (const s of STORES) {
    const c = candidateProducts(prices, ing, s, { usePromos: false, pins: {} });
    if (c.length) console.log(`${ing.id} [${s}]: ${c.map((p) => p.product.name).join(' | ')}`);
  }
