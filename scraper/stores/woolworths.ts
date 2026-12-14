import type { Browser, BrowserContext, Page, Response } from 'playwright';
import { chromium } from 'playwright';
import location from '../../data/location.json' with { type: 'json' };
import type { Product } from '../../shared/types';
import { parseSize } from '../../shared/units';
import { parsePromoPrice, USER_AGENT } from '../http';
import { clean } from '../ingredientLists';

/**
 * Woolworths blocks plain HTTP clients, so we load the normal search page in
 * headless Chromium and read the product cards, exactly as a visitor sees them.
 */
export class WoolworthsScraper {
  private browser?: Browser;
  private ctx?: BrowserContext;
  /** Store that delivers to the configured address (from the site's storeId cookie). */
  storeId?: string;

  async open() {
    this.browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH || undefined,
    });
    this.ctx = await this.browser.newContext({ userAgent: USER_AGENT, locale: 'en-ZA', viewport: { width: 1366, height: 900 } });
    // Skip images/fonts/media: faster and lighter on their servers.
    await this.ctx.route('**/*', (route) => {
      const t = route.request().resourceType();
      return t === 'image' || t === 'font' || t === 'media' ? route.abort() : route.continue();
    });
    const address = process.env.WOOLWORTHS_ADDRESS || location.woolworths.address;
    for (let attempt = 1; attempt <= 2 && !this.storeId; attempt++)
      await this.setDeliveryAddress(address).catch((e) =>
        console.warn(`[woolworths] couldn't set delivery address, attempt ${attempt} (${e instanceof Error ? e.message.split('\n')[0] : e})`),
      );
    if (!this.storeId) console.warn('[woolworths] stock will be unknown this run');
  }

  /**
   * Enter the delivery address in the site's own "Delivery Address" dialog, as
   * a visitor would. The site then shows prices and stock for the store that
   * delivers there (it keeps that store in a session cookie).
   */
  private async setDeliveryAddress(address: string) {
    const page = await this.ctx!.newPage();
    try {
      await page.goto('https://www.woolworths.co.za/browse?searchterm=milk', { waitUntil: 'domcontentloaded', timeout: 60_000 });
      await page.waitForSelector('article[data-testid="product-card"]', { timeout: 30_000 });
      await page.getByText('Accept', { exact: true }).click({ timeout: 3000 }).catch(() => undefined);
      await page.getByText('Delivery Address').first().click();
      const street = address.split(',')[0].trim();
      await page.locator('input[placeholder^="Enter your street address"]').pressSequentially(address, { delay: 60 });
      // First suggestion in the dropdown that mentions the street.
      const suggestion = page.getByText(street, { exact: false }).first();
      await suggestion.waitFor({ timeout: 15_000 });
      await suggestion.click();
      await page.waitForTimeout(3000); // the site looks the place up before it can be confirmed
      await page.getByText('CONFIRM ADDRESS').click({ timeout: 15_000 });
      await page.getByText('CONFIRM DELIVERY').click({ timeout: 15_000 });
      await page.waitForTimeout(4000);
      this.storeId = (await this.ctx!.cookies()).find((c) => c.name === 'storeId' && c.value !== '000')?.value;
      if (!this.storeId) throw new Error('no store selected');
      console.log(`[woolworths] delivering to "${address}" from store ${this.storeId}`);
    } catch (e) {
      if (process.env.WW_DEBUG_SHOT) await page.screenshot({ path: process.env.WW_DEBUG_SHOT });
      throw e;
    } finally {
      await page.close();
    }
  }

  /** Stock counts the page itself loads for its cards, for the selected store. */
  private collectStock(page: Page): Map<string, number> {
    const stock = new Map<string, number>();
    page.on('response', async (r: Response) => {
      if (!this.storeId || !r.url().includes('getProductInventoryByStoreId')) return;
      try {
        const data = (await r.json()) as Record<string, Record<string, number>>;
        for (const [sku, perStore] of Object.entries(data)) if (this.storeId in perStore) stock.set(sku, perStore[this.storeId]);
      } catch {
        /* ignore */
      }
    });
    return stock;
  }

  /**
   * The product's ingredient list. The product page embeds its data, ingredients
   * included, as JSON ("INGREDIENTS":"Water, Salt, …") before the accordion that
   * shows it is opened.
   */
  async ingredientList(p: Product): Promise<string | undefined> {
    if (!this.ctx) await this.open();
    const page = await this.ctx!.newPage();
    try {
      await page.goto(p.url ?? `https://www.woolworths.co.za/prod/_/A-${p.id}`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
      return woolworthsIngredients(await page.content());
    } finally {
      await page.close();
    }
  }

  async close() {
    await this.browser?.close();
  }

  async search(query: string, limit: number): Promise<Product[]> {
    if (!this.ctx) await this.open();
    const page = await this.ctx!.newPage();
    const stock = this.collectStock(page);
    try {
      await page.goto(`https://www.woolworths.co.za/browse?searchterm=${encodeURIComponent(query)}`, {
        waitUntil: 'domcontentloaded',
        timeout: 60_000,
      });
      await page.waitForSelector('article[data-testid="product-card"]', { timeout: 30_000 }).catch(() => undefined);
      const raw = await page.$$eval(
        'article[data-testid="product-card"]',
        (cards, max) =>
          cards.slice(0, max as number).map((c) => {
            const id = c.getAttribute('data-cnstrc-item-id') || '';
            const priceEl = c.querySelector('[data-testid="product-card-price"]');
            const details = c.querySelector(`[id^="prod_details_"]`);
            const promoEl = c.querySelector(`[id^="promotion_"]`);
            const brandEl = details?.firstElementChild;
            return {
              id,
              name: c.getAttribute('data-cnstrc-item-name') || '',
              price: c.getAttribute('data-cnstrc-item-price') || '',
              priceText: priceEl?.textContent || '',
              brand: brandEl && brandEl.children.length === 0 && brandEl.nextElementSibling ? brandEl.textContent : '',
              promo: promoEl?.textContent || '',
              image: (c.querySelector('img') as HTMLImageElement | null)?.src || '',
            };
          }),
        limit,
      );
      // The page fetches stock for its cards just after they render.
      for (let waited = 0; this.storeId && raw.length && !raw.every((r) => stock.has(r.id)) && waited < 8000; waited += 250) await page.waitForTimeout(250);
      return raw
        .filter((r) => r.id && parseFloat(r.price) > 0)
        .map((r) => {
          const price = parseFloat(r.price);
          const shown = [...r.priceText.matchAll(/R\s?(\d+(?:\.\d{1,2})?)/g)].map((m) => parseFloat(m[1]));
          const was = Math.max(0, ...shown);
          const promo = r.promo.trim() || undefined;
          return {
            store: 'woolworths' as const,
            id: r.id,
            name: r.name.trim(),
            brand: r.brand && r.brand.trim() !== r.name.trim() ? r.brand.trim() : undefined,
            price,
            wasPrice: was > price ? was : undefined,
            promo,
            promoPrice: parsePromoPrice(promo),
            size: parseSize(r.name),
            url: `https://www.woolworths.co.za/prod/_/A-${r.id}`,
            image: r.image || undefined,
            // Negative/zero = out of stock at the delivering store; not listed = unknown.
            inStock: stock.has(r.id) ? stock.get(r.id)! > 0 : undefined,
          };
        });
    } finally {
      await page.close();
    }
  }
}

/** The ingredient list embedded in a Woolworths product page's data, if it has one. */
export function woolworthsIngredients(html: string): string | undefined {
  const m = html.match(/"INGREDIENTS"\s*:\s*("(?:[^"\\]|\\.)*")/);
  if (!m) return undefined;
  try {
    const text = clean(JSON.parse(m[1]) as string);
    return text || undefined;
  } catch {
    return undefined;
  }
}
