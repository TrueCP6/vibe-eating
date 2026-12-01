# Vibe Eating

A personal meal planner that costs recipes against **Checkers**, **Pick n Pay** and **Woolworths** prices, so you can see what meals cost and which store is cheapest this week.

- **Web + installable PWA**: open it in a browser on your computer, or "Add to Home Screen" on your phone. Works offline with the last prices. The installed app updates itself: it checks for a new version on open, when brought back to the foreground and hourly, and reloads onto it as soon as it has downloaded (`src/pwa.ts`; `node scripts/check-autoupdate.mjs` tests this).
- **Weekly price scrape**: a GitHub Action runs every Sunday morning, searches each store for every tracked ingredient, and commits `public/data/prices.json`.
- **Compare stores**: per-ingredient price per kg / L / item, recipe cost per store, and a weekly basket total per store (rounded up to whole packs) plus a "cheapest mix" split.
- **Recipes live in the repo** (`data/recipes/*.yaml`, see its README): instructions plus ingredients, each with an ordered list of substitutions (a substitution can be several ingredients). Each store is priced with the best option it stocks.
- **Cheapest way to order**: an exact MILP solver (HiGHS) picks which store(s) to order from, including each delivery service's fee, minimum order and item limits (`data/stores.json`), any mix of pack sizes, and substitutions. It splits across stores only when that's cheaper overall. Try it: `npx tsx scripts/plan.ts penne-arrabbiata:4 golden-saffron-rice-bake:10`.
- **Your diet**: mark ingredient types or specific ingredients to avoid; clashing recipes are flagged and hidden.

## Stack

| Part | Tech |
| --- | --- |
| App | React 18 + TypeScript + Vite, `vite-plugin-pwa` (static site, no server) |
| Scraper | TypeScript (`tsx`); Pick n Pay & Checkers via their site search APIs, Woolworths via headless Chromium (Playwright) |
| Shared logic | `shared/` – size parsing, unit conversion, product matching, costing (unit-tested with Vitest) |
| Hosting / schedule | GitHub Actions (weekly scrape) + GitHub Pages (or any static host) |

Recipes are bundled from the repo at build time. Your plan, pinned products and settings live in the browser's local storage. Use **Settings → Export / Import backup** to move them between devices.

## Develop

```bash
npm install
npm run dev          # app at http://localhost:5173
npm test             # unit tests
npm run scrape       # refresh prices (all stores)
npm run scrape -- --stores=pnp --only=milk-full-cream,eggs-large
```

## Tracked ingredients

`data/ingredients.json` lists what the scraper searches for. Each entry:

```json
{ "id": "olive-oil", "name": "Olive oil", "unit": "ml", "search": "extra virgin olive oil",
  "include": ["olive oil"], "exclude": ["spray", "blend"], "density": 0.91, "tags": ["pantry"] }
```

- `unit`: what recipes and prices are compared in: `g`, `ml` or `ea` (items).
- `include` / `exclude`: words a product name must / must not contain to count as this ingredient.
- `density` (g per ml) and `perEach` (g per item) let recipes use cups, tbsp or "2 onions".
- `roundUp` marks an ingredient indivisible: when servings are scaled, its amount rounds up to a multiple of that many items (`1` = whole eggs, tins, onions; `0.5` = halves, used for lemons). Tins use `perEach` as the tin size (400 g).
- `searches`: optional per-store search terms, e.g. `{ "woolworths": "cake wheat flour" }`.

The Settings page has a helper that builds an entry for you. In the Prices tab you can **pin** a specific product per store if the automatic pick (cheapest per unit that matches) isn't what you buy.

## Deploy

1. Push to `main`. The **Deploy to GitHub Pages** workflow builds and publishes the app.
   - GitHub Pages on a *private* repo needs a paid GitHub plan. Otherwise connect the repo to Netlify, Vercel or Cloudflare Pages (build `npm run build`, output `dist`). The weekly price commits trigger a redeploy there too.
2. In the repo's **Settings → Pages**, set the source to **GitHub Actions**.
3. **Actions → Scrape prices → Run workflow** fetches the first prices without waiting for Sunday.

## Products without a pack size

Some listings give no weight (e.g. "PnP Garlic in Netting"), so they can't be priced per kg. Give them a size in `data/product-overrides.json`, keyed by store and product id (shown in `public/data/prices.json`). The scraper applies it every week.

## Delivery terms

`data/stores.json` holds each delivery service's fee tiers, minimum order and item cap, with the source and the date each was checked. Update it when a store changes its terms. If you subscribe to Pick n Pay Smart Shopper Pro (free delivery over R350), add `{ "minSubtotal": 350, "fee": 0 }` to Pick n Pay's `feeTiers`.

## Notes and limits

- Scraping is for personal use, once a week, with pauses between requests. Store sites change; if a store's scrape fails, last week's prices are kept and the Prices tab shows the failure.
- **Checkers** scrapes fine from GitHub Actions, which is where the weekly scrape runs. Its firewall blocks the scraper from some other environments (e.g. Claude's cloud sandbox), so a local `npm run scrape` may report Checkers as failed and keep last week's Checkers prices.
- Pick n Pay prices come from store `WC21`; set `PNP_STORE_CODE` to change it.
- Loyalty-card promos (Smart Shopper, Xtra Savings) are stored separately and only used if you switch them on in Settings.
- Loose produce sold without a pack size (e.g. "PnP Lemons") can't be priced per kg and is skipped.
