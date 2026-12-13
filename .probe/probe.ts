import { chromium } from 'playwright';
import { USER_AGENT } from '../scraper/http';

const find = (o: unknown, path = '', out: string[] = []) => {
  if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) find(v, `${path}.${k}`, out);
  else if (typeof o === 'string' && /ngredient|palm/i.test(path + o)) out.push(`${path} = ${o.slice(0, 400)}`);
  return out;
};

async function pnp() {
  const code = '000000000000515687_EA';
  for (const [method, url] of [
    ['GET', `https://www.pnp.co.za/pnphybris/v2/pnp-spa/products/${code}?fields=FULL&storeCode=WC18`],
    ['POST', `https://www.pnp.co.za/pnphybris/v2/pnp-spa/products/${code}?fields=FULL&storeCode=WC18`],
    ['POST', `https://www.pnp.co.za/pnphybris/v2/pnp-spa/products/search?query=knorr%20vegetable%20stock%20pot&pageSize=2&fields=FULL&storeCode=WC18`],
  ]) {
    try {
      const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': USER_AGENT }, body: method === 'POST' ? '{}' : undefined });
      const t = await r.text();
      console.log(`\n=== PNP ${method} ${url} -> ${r.status} (${t.length} bytes)`);
      try {
        const j = JSON.parse(t);
        console.log('top keys:', Object.keys(j).join(','));
        if (j.products?.[0]) console.log('product keys:', Object.keys(j.products[0]).join(','));
        console.log(find(j).slice(0, 40).join('\n'));
        if (j.classifications) console.log('classifications:', JSON.stringify(j.classifications).slice(0, 3000));
      } catch { console.log(t.slice(0, 500)); }
    } catch (e) { console.log('PNP error', e); }
  }
}

async function ww() {
  const b = await chromium.launch();
  const p = await (await b.newContext({ userAgent: USER_AGENT, locale: 'en-ZA' })).newPage();
  p.on('response', async (r) => {
    try {
      if (!(r.headers()['content-type'] ?? '').includes('json')) return;
      const t = await r.text();
      if (/ngredient/i.test(t)) console.log(`\n=== WW JSON with ingredients: ${r.url()}\n${find(JSON.parse(t)).slice(0, 20).join('\n')}`);
    } catch {}
  });
  await p.goto('https://www.woolworths.co.za/prod/_/A-6009245611624', { waitUntil: 'networkidle', timeout: 90000 }).catch((e) => console.log('goto', e.message));
  const html = await p.content();
  const i = html.search(/ingredients/i);
  console.log('\n=== WW html around Ingredients:', html.slice(Math.max(0, i - 300), i + 2500));
  console.log('\n=== WW __NEXT_DATA__/state hits:', (html.match(/"[^"]*ngredient[^"]*"\s*:\s*"[^"]{0,300}/gi) ?? []).slice(0, 10).join('\n'));
  await p.getByText('show more').first().click({ timeout: 5000 }).catch((e) => console.log('show more:', e.message.split('\n')[0]));
  await p.waitForTimeout(2000);
  const text = await p.evaluate(() => document.body.innerText);
  const j = text.search(/Ingredients/);
  console.log('\n=== WW innerText after show more:', text.slice(j, j + 1500));
  await b.close();
}

await pnp();
await ww();
