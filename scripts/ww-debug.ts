// Manual check of the Woolworths scraper: npx tsx scripts/ww-debug.ts eggs
import { WoolworthsScraper } from '../scraper/stores/woolworths';
const w = new WoolworthsScraper();
const r = await w.search(process.argv[2] || 'eggs', 5);
console.log(r.length, r.slice(0, 3));
await w.close();
