export const USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Polite delay between requests to the same store (with a little jitter). */
export const pause = () => sleep(1500 + Math.random() * 1500);

export async function postJson<T>(url: string, body: unknown, tries = 3): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': USER_AGENT },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(30_000),
      });
      if (res.status === 403) throw Object.assign(new Error(`HTTP 403 from ${new URL(url).host} (blocked)`), { blocked: true });
      if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).host}`);
      return (await res.json()) as T;
    } catch (e) {
      lastErr = e;
      if ((e as { blocked?: boolean }).blocked) break; // retrying a block is pointless
      await sleep(3000 * (i + 1));
    }
  }
  throw lastErr;
}

/** "R69.99", "Now R29.99 " -> 69.99 / 29.99; combo deals ("2 for R50") -> undefined. */
export function parsePromoPrice(text?: string): number | undefined {
  if (!text) return undefined;
  const t = text.trim();
  const m = t.match(/^(?:now\s*|only\s*|save\s*to\s*)?R\s?(\d+(?:[.,]\d{1,2})?)$/i);
  return m ? parseFloat(m[1].replace(',', '.')) : undefined;
}
