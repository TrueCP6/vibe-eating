# Vibe Eating

A personal meal planner that costs recipes against **Checkers**, **Pick n Pay** and **Woolworths** prices, so you can see what meals cost and which store is cheapest this week.

- **Web + installable PWA**: open it in a browser on your computer, or "Add to Home Screen" on your phone. Works offline with the last prices. The installed app updates itself: it checks for a new version on open, when brought back to the foreground and hourly, and reloads onto it as soon as it has downloaded (`src/pwa.ts`; `node scripts/check-autoupdate.mjs` tests this).
- **Price scrape + daily stock check**: a GitHub Action runs every morning (06:17 SAST) for Pick n Pay and Woolworths. On Sundays it searches each store for every tracked ingredient; on other days only for the ingredients the recipes use, which refreshes stock (and prices) for them. It commits `public/data/prices.json`. **Checkers** blocks cloud servers, so you run it from your own computer (see below).
- **Local stock**: prices and stock are for the branches that deliver to the user (`data/location.json`): Pick n Pay Claremont (store `WC18`) and Woolworths Cavendish (store 3701, found by entering a Newlands street in the site's delivery-address box). Out-of-stock products are skipped by costing and the optimiser, which then uses another product, a substitute or another store.
- **Compare stores**: per-ingredient price per kg / L / item, recipe cost per store, and a weekly basket total per store (rounded up to whole packs) plus a "cheapest mix" split.
- **Recipes live in the repo** (`data/recipes/*.yaml`, see its README): instructions plus ingredients, each with an ordered list of substitutions (a substitution can be several ingredients). Each store is priced with the best option it stocks.
- **Cheapest way to order**: an exact MILP solver (HiGHS) picks which store(s) to order from, including each delivery service's fee, minimum order and item limits (`data/stores.json`), any mix of pack sizes, and substitutions. It splits across stores only when that's cheaper overall. Try it: `npx tsx scripts/plan.ts penne-arrabbiata:4 golden-saffron-rice-bake:10`.
- **Blacklist**: add words such as "palm oil" in Settings. Products whose name, brand or ingredient list mentions one are never picked, offered or bought; a blacklisted catalogue ingredient makes recipes use their substitution. The scraper reads ingredient lists from Woolworths product pages and Pick n Pay product details for the cheapest few matches of each ingredient the recipes use, keeps them between runs, and fetches at most 150 new ones per store per run. Checkers lists aren't fetched yet, so Checkers products are only checked by name.
- **Your diet**: mark ingredient types or specific ingredients to avoid; clashing recipes are flagged and hidden.

## Stack

| Part | Tech |
| --- | --- |
| App | React 18 + TypeScript + Vite, `vite-plugin-pwa` (static site, no server) |
| Scraper | TypeScript (`tsx`); Pick n Pay & Checkers via their site search APIs, Woolworths via headless Chromium (Playwright) |
| Shared logic | `shared/` – size parsing, unit conversion, product matching, costing (unit-tested with Vitest) |
| Hosting / schedule | GitHub Actions (daily scrape) + GitHub Pages (or any static host) |

Recipes are bundled from the repo at build time. Your plan, pinned products and settings live in the browser's local storage. Use **Settings → Export / Import backup** to move them between devices.

## Develop

```bash
npm install
npm run dev          # app at http://localhost:5173
npm test             # unit tests
npm run scrape       # refresh prices (all stores)
npm run scrape -- --stores=pnp --only=lactose-free-milk,eggs-large
npm run scrape -- --recipe-ingredients   # the daily stock check
```

## Scraping from your computer

Checkers returns HTTP 403 to cloud servers (GitHub Actions included), so its prices come from your own computer. You can also scrape every store from there. Once:

```bash
git clone https://github.com/TrueCP6/vibe-eating.git && cd vibe-eating
npm install                    # needs Node 22+ and git (with push access to the repo)
npx playwright install chromium   # only for Woolworths (npm run scrape-all)
```

Then, from the repo on `main`:

```bash
npm run scrape-all             # all three stores: pull main, scrape, commit and push (~15 minutes)
npm run scrape-all -- --stock  # quick refresh of just what the recipes use
npm run checkers               # just Checkers (~5 minutes), e.g. after the GitHub run
npm run scrape-all -- --stores=pnp,woolworths   # any subset
```

Each pulls the latest `main`, scrapes, and commits and pushes only the data of the stores that succeeded (`scripts/publish-prices.ts` lays it over the latest prices, so it never overwrites another run's data). A store that fails, e.g. because it blocks your connection, says so and keeps its previous prices.

## Tracked ingredients

`data/ingredients.json` lists what the scraper searches for. Each entry:

```json
{ "id": "olive-oil", "name": "Olive oil", "unit": "ml", "search": "extra virgin olive oil",
  "include": ["olive oil"], "exclude": ["spray", "blend"], "density": 0.91, "tags": ["pantry"] }
```

- `unit`: what recipes and prices are compared in: `g`, `ml` or `ea` (items).
- `include` / `exclude`: words a product name must / must not contain to count as this ingredient.
- `density` (g per ml) and `perEach` (g per item) let recipes use cups, tbsp or "2 onions".
- `perishable` (required): `false` for things that keep (oils, rice, pasta, tins, spices, sugar, nuts…). For those the optimiser buys the best-value pack (lowest price per kg / L / item; ties go to the smaller pack; at most 10× what the basket needs), from one store only, and counts only the share the recipes use when choosing stores. The Basket total is still what you pay, with a line for what the meals use.
- `nutritionSource` + `nutrition` (required): `kcal`, `protein`, `carbs` (total) and `fat` per 100 g (per 100 ml for `ml` ingredients), from **USDA FoodData Central** (SR Legacy, public domain). `nutritionSource` names the USDA food (`{ "usda": 171287 }`), or a blend by weight for spice mixes (`[[id, weight], …]`), plus a `factor` for the share actually eaten (egg shell, chicken bone, lemon juice only). Ingredients with no USDA match use `{ "estimate": "why" }` and hand-entered values. After adding or changing an ingredient, run `npx tsx scripts/nutrition.ts` (downloads the dataset to `.cache/fdc` the first time) to fill `nutrition`. Recipes are shown with calories and protein per serving, for the recipe as written (first choices, no optional extras).
- `roundUp` marks an ingredient indivisible: when servings are scaled, its amount rounds up to a multiple of that many items (`1` = whole eggs, tins, onions; `0.5` = halves, used for lemons). Tins use `perEach` as the tin size (400 g).
- `searches`: optional per-store search terms, e.g. `{ "woolworths": "cake wheat flour" }`.
- `extraSearches`: optional extra per-store searches whose results are added, e.g. `{ "woolworths": ["mixed peppers"] }`.
- `regular`: on lactose-free dairy only, the ordinary version that may also be bought when **Lactose-free alternatives** is off in Settings: its `name`, an extra `search`, the `include` that replaces the ingredient's own, extra `exclude` words, and its `lactose` (same shape as in `data/fodmap.json`).
- `packs`: products whose name doesn't match but that can still supply the ingredient, per store, by product id, with how much one pack gives (whole pack price). E.g. mixed pepper packs count as one red pepper: `{ "checkers": { "<id>": { "name": "Mixed Peppers 4-Pack", "supplies": { "qty": 1, "unit": "ea" } } } }`.

In the Prices tab you can **pin** a specific product per store if the automatic pick (cheapest per unit that matches) isn't what you buy.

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
- **Checkers** blocks the scraper with HTTP 403 from cloud servers (GitHub Actions too since 1 Dec 2026), so it's scraped from your computer with `npm run checkers`. When a store blocks a run, the scraper stops after 3 failed searches and the last prices are kept. Its stock flag (`isStockAvailable`) is read, but for the site's default store: picking a Checkers branch isn't implemented.
- Pick n Pay branch: `data/location.json` (`PNP_STORE_CODE` overrides it). Store codes and names are listed at `https://www.pnp.co.za/occ/v2/basesites?fields=FULL` (base site `pnp-spa`).
- Woolworths: the delivery address is `data/location.json` (`WOOLWORTHS_ADDRESS` overrides it). If setting it fails, Woolworths stock is unknown for that run (treated as in stock).
- Loyalty-card promos (Smart Shopper, Xtra Savings) are stored separately and only used if you switch them on in Settings.
- Loose produce sold without a pack size (e.g. "PnP Lemons") can't be priced per kg and is skipped.
