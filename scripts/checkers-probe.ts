// Temporary: find how checkers.co.za passes the selected store to its catalogue API.
import { USER_AGENT } from '../scraper/http';
const H = { 'user-agent': USER_AGENT, accept: 'text/html,application/javascript,*/*' };
const base = 'https://www.checkers.co.za';
const html = await (await fetch(base + '/', { headers: H })).text();
console.log('home', html.length);
const srcs = [...new Set([...html.matchAll(/src="([^"]+\.js)"/g)].map((m) => m[1]))];
console.log(srcs.slice(0, 40));
const seen = new Set<string>();
const queue = srcs.map((s) => new URL(s, base).href).filter((u) => u.startsWith(base));
let n = 0;
while (queue.length && n < 120) {
  const u = queue.shift()!;
  if (seen.has(u)) continue;
  seen.add(u); n++;
  let js = '';
  try { js = await (await fetch(u, { headers: H })).text(); } catch { continue; }
  for (const m of js.matchAll(/["'(]((?:\.\/|\/_next\/static\/chunks\/)[\w./-]+\.js)["')]/g)) queue.push(new URL(m[1], u).href);
  for (const re of [/storeContexts/g, /isStockAvailable/g, /get-products-filter/g, /storeId|selectedStore|fulfil?lmentStore/g]) {
    let k = 0;
    for (const m of js.matchAll(re)) { if (k++ > 3) break; console.log(`\n### ${re} in ${u}\n`, js.slice(Math.max(0, m.index! - 500), m.index! + 700)); }
  }
  await new Promise((r) => setTimeout(r, 300));
}
console.log('fetched', n);
for (const path of ['/api/store/search?query=Claremont', '/api/stores?query=Claremont', '/api/store-locator?query=Claremont']) {
  const r = await fetch(base + path, { headers: { ...H, accept: 'application/json' } });
  console.log(path, r.status, (await r.text()).slice(0, 500));
}
