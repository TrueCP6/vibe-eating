# Vibe Eating: requirements

Personal meal app for one user (South Africa) with unusual dietary requirements and food tastes.

**Maintaining this file:** record every requirement the user states, as they state it, and keep it concise. Mark anything inferred rather than stated as *(inferred)*. Don't record implementation details here unless they are requirements.

## Platform
- Usable on the web from a computer, and installable as a PWA on a phone.
- Use a framework well suited to a recipe app (current choice: React + TypeScript + Vite + vite-plugin-pwa, static site).

## Grocery prices
- Scrape ingredient/grocery prices from **Checkers, Pick n Pay and Woolworths**.
- Scrape **periodically, about once a week** (not continuously) to refresh prices in the app.
- **Stock**: use the user's local branches (user is in **Newlands, Cape Town**; Pick n Pay = **Claremont**). Check stock **daily** for the ingredients recipes use (prices still fully refreshed weekly). Out-of-stock products count as unavailable at that store.
- **Paused** from 2026-12-03: the user won't need updated prices for about a month, so the scheduled GitHub scrape is off (manual runs still work).
- Scraping is for personal use; the user considers it acceptable.
- **Checkers** is scraped from the **user's own computer** (one command, weekly), since it blocks cloud servers; the GitHub run does Pick n Pay and Woolworths. Don't disguise the scraper to get past blocks.

## Recipes
- Baked into the repo (`data/recipes/*.yaml`, format in `data/recipes/README.md`); the user adds them by committing. **No adding or editing recipes in the app.**
- Each recipe has instructions and ingredients; ingredients link to the scraped prices.
- Each ingredient has an **ordered list of substitutions, best first** (e.g. Chinese cooking wine → dry sherry → …).
- A substitution can be **several ingredients together** (e.g. Baharat → its component spices when a shop doesn't stock it).
- Always use the first choice; switch to a substitution **only when the better option isn't available at that store**, never because the substitution is cheaper (applies to costing and the optimiser).
- **Indivisible ingredients**: when servings are scaled, amounts round **up** to whole items: eggs, tins (chopped tomatoes, chickpeas), garlic cloves, onions, red onions, red pepper, fresh chillies, fresh tomatoes, carrots, bananas, apples, chicken thighs/drumsticks (pieces); lemons round up to halves. Everything weighed or poured (dairy, mince, chicken breast, potatoes, grains, pasta, oils, spices, herbs, nuts, tomato paste, eggplant, baby marrow…) stays divisible.
- **Mixed pepper packs** count as a way to get **one red pepper** (whole pack price): Checkers Mixed Peppers 4-Pack, Trio Peppers 3-Pack, Mixed Pepper Duo 2-Pack; Woolworths Mixed Peppers 4 pk, Colour Peppers. Pick n Pay Robot Pepper 3 Pack. Not Woolworths Sweet Peppers 2 pk (not always red).
- **Perishable or not** is stored for every ingredient. Non-perishables: buy the **best-value pack** (lowest price per kg/L/item), not the least amount (e.g. 1 L olive oil instead of 500 ml if it's cheaper per litre). Perishables: buy the least that covers the need.
- The optimiser **minimises the cost of what the recipes actually use** (only the used share of bulk non-perishables counts); the **displayed total includes the bulk packs** actually bought, with an extra line showing the cost of just the ingredients the meals use. *(inferred safeguards: a bulk pack is at most 10× what the basket needs; each non-perishable is bought from one store only.)*
- **Lactose intolerant**: every recipe uses lactose-free dairy (lactose-free milk, yoghurt, cheddar, gouda…). Exceptions: **parmesan** and **feta** (no lactose-free version in SA; leave as is) and **butter** (low in lactose; no need to replace). For **cream**, use the recipe's own substitution instead of cow's cream. This is a **setting, on by default** (2026-12-21); switched off, the optimiser may also buy ordinary milk, yoghurt and cheese, whichever is cheapest. *(inferred: the FODMAP lactose amounts then use ordinary dairy.)*
- **Ingredient choices**: mince (beef, lamb) is **regular**, never lean or extra lean; lactose-free milk is **full cream** only; **Greek yoghurt** is only yoghurt sold as Greek or Greek style, never plain double cream; tomato **purée counts as passata**; apples are tracked by type (red, Golden Delicious, Granny Smith, Pink Lady); fresh flat-leaf parsley is **Italian parsley** only; dried herbs and ground spices (e.g. ground coriander) never match fresh ones, and vice versa.
- **Nutrition**: every ingredient stores protein, carbs, fat and calories, taken from **USDA FoodData Central** (downloaded dataset); when new ingredients are added, fetch their nutritional profile from a food database where possible; each recipe shows **calories and protein per serving**, on the Basket, Recipes and recipe pages (next to the recipe prices). The **recipe list** shows them **as bought from the shop whose price it shows**, with that shop's substitutions (2026-12-22) *(inferred: the FODMAP dots there too)*; the recipe page shows the recipe as written, with each shop's "n substitutions" in a **different colour** because they change the nutrition.
- **FODMAPs**: track each ingredient's amount of each FODMAP type (excess fructose, lactose, fructans, GOS, sorbitol, mannitol). Gather amounts from USDA and published papers where possible; the user has the Monash FODMAP app for the rest but wants to hand-enter as few as possible. **Every FODMAP entry has a lower and an upper bound**, so estimates and approximate Monash app readings are clearly shown as approximate (2026-12-21). *(current method: the rules are listed under `bounds` in `data/fodmap.json`; only the spices and herbs marked negligible may stay unknown.)* *Later*: restrictions on the amount of each FODMAP type.
- **Fibre**: every ingredient stores its fibre amount and how much of each fibre type it has; each type is classified by **solubility and fermentability**. The recipe page shows **total fibre per serving** next to the nutrition, and the **full breakdown** (totals of each type across all the recipe's ingredients) at the bottom, **just below the cook-time logger**. The user mainly cares how much of the fibre is **soluble and/or fermentable**, less about individual types like fructans, so the breakdown shows **only the total and the four solubility × fermentability classes** (2026-12-15). *(inferred: breakdown per serving and for the selected servings, grouped into the four solubility × fermentability classes. Current method: USDA total dietary fibre split by each food's measured soluble/insoluble/cellulose shares (Englyst 1988/1989; food-group profile where not measured; lignin estimated), plus fructans and GOS from the FODMAP data, plus resistant starch from Patterson 2020; fermentability per type after So et al. 2021.)*
- **Cooking time**: every recipe stores its published prep + cook + total time (with source); where none is published it's estimated from the method and marked so. Time is assumed linear in servings, **T = A·n + B**. The user logs "cooked n servings in k minutes" each time (stored locally); the app fits a probability distribution of time given servings and shows the **1st and 3rd quartile** for the selected servings on the recipe page. *(current method: Bayesian linear regression, conjugate normal-inverse-gamma prior seeded from the published time, Student-t predictive; noise proportional to expected time)*
- **Blacklist**: the user can blacklist ingredients (for now **palm oil**; later maybe other things such as certain preservatives) so that **no product bought for a recipe contains them**. Blacklisted products are excluded from every product choice (costing, optimiser, Prices picker). *(current method: words managed in Settings, palm oil there by default (2026-12-21), matched against product name, brand and the store's ingredient list; ingredient lists scraped from Woolworths (and Pick n Pay, untested).)* Products whose ingredient list is unknown (incl. all Checkers products) are **allowed**, checked by name only (user's choice, 2026-12-13).
- Across stores, pick the cheapest overall combination even if a chosen store has to use a substitution that another store wouldn't need.

## Core purpose
- Show how much meals will cost, based on current prices.
- Compare grocery prices across the three stores so the user can always order from the cheapest one.

## Store choice (ordering)
- The user orders online for delivery through each store's own delivery service/app.
- Recommend the overall cheapest way to buy **all** the ingredients, **including delivery fees**.
- Consider splitting across 2 (or 3) stores, paying each delivery fee, when that's cheaper overall; usually one store will win.
- Use a proper optimisation solver (e.g. SAT/MILP), not ad-hoc heuristics, to find the cheapest combination.
- Respect each service's constraints, e.g. minimum order value (Checkers ≈ R150; similar limits likely at Pick n Pay and Woolworths).
- Support the user's dietary requirements and taste (lactose intolerant, see Recipes; other specifics not yet given).

## UI
- **Basket**: add several meals, set the servings of each, and run the optimiser over the **whole basket** (combined quantities across all meals), not per recipe, to get the cheapest way to order the week's ingredients.
- **Already have**: tick off ingredients already at home (incl. substitutes); each shows the total amount the whole basket needs, so the user can judge whether what's left is enough; ticked ones aren't bought and the optimiser reruns over the rest. An item is covered if any of its options is fully at home; parts of a multi-ingredient substitute that are at home aren't bought.
- **FODMAP dots**: each recipe shows 6 dots in the Monash app's layout and order (top: fructose, lactose, mannitol; bottom: sorbitol, GOS, fructan), on a **continuous colour scale** (not just green/yellow/red) whose maximum is the **highest amount among all recipes**, not recommended limits. Unlabelled in the recipe list (next to the title); labelled with explicit quantities on the recipe page. Each dot is a **gradient** from its lower bound's colour on the left to its upper bound's on the right (the user likes this, 2026-12-21). *(inferred: amounts per serving, shown as lower–upper bound.)*
- **Recipe page**: no explanatory text for the colour scale or the nutrition basis; data source attributions go at the **very bottom of the page in small text**.
- **Settings** (2026-12-21): toggles for lactose-free alternatives and for showing the FODMAP dots (recipe list and recipe pages), both on by default. No excluding of ingredients or ingredient types, and no "Tracked ingredients" form.
- **Cook mode**: a toggle on the recipe page that keeps the phone or laptop screen from turning off while it's on.
- Everything else is not specified yet: don't build or extend other UI until the user does. The rest of `src/` is a provisional placeholder.

## Open questions
- The user's diet beyond lactose intolerance is unknown. Pick n Pay's minimum order (R100) is unverified.
- Checkers blocks cloud servers (HTTP 403, incl. GitHub Actions since 2026-12-01); its branch/stock isn't set up.
