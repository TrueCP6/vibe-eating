import { readFileSync } from 'node:fs';
const d = JSON.parse(readFileSync('public/data/prices.json', 'utf8'));
for (const id of ['vegetable-stock', 'dark-chocolate', 'peanut-butter'])
  for (const s of ['pnp', 'woolworths']) for (const p of d.ingredients[id]?.[s] ?? []) if (p.ingredients) console.log(`${id} ${s} | ${p.name} | ${p.ingredients.slice(0, 200)}`);
