import type { Browser, BrowserContext } from 'playwright';
import { chromium } from 'playwright';
import type { Product } from '../../shared/types';
import { parseSize } from '../../shared/units';
import { parsePromoPrice, USER_AGENT } from '../http';

/**
 * Woolworths blocks plain HTTP clients, so we load the normal search page in
 * headless Chromium and read the product cards, exactly as a visitor sees them.
 */
export class WoolworthsScraper {
  private browser?: Browser;
  private ctx?: BrowserContext;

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
  }

  async close() {
    await this.browser?.close();
  }

  async search(query: string, limit: number): Promise<Product[]> {
    if (!this.ctx) await this.open();
    const page = await this.ctx!.newPage();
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
          };
        });
    } finally {
      await page.close();
    }
  }
}
