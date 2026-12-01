# Vibe Eating: requirements

Personal meal app for one user (South Africa) with unusual dietary requirements and food tastes.

**Maintaining this file:** record every requirement the user states, as they state it, and keep it concise. Mark anything inferred rather than stated as *(inferred)*. Don't record implementation details here unless they are requirements.

## Platform
- Usable on the web from a computer, and installable as a PWA on a phone.
- Use a framework well suited to a recipe app (current choice: React + TypeScript + Vite + vite-plugin-pwa, static site).

## Grocery prices
- Scrape ingredient/grocery prices from **Checkers, Pick n Pay and Woolworths**.
- Scrape **periodically, about once a week** (not continuously) to refresh prices in the app.
- Scraping is for personal use; the user considers it acceptable.

## Core purpose
- Show how much meals will cost, based on current prices.
- Compare grocery prices across the three stores so the user can always order from the cheapest one.
- Support the user's dietary requirements and taste *(specifics not yet given)*.

## UI
- **Not specified yet**: the user will define the UI later. Don't build or extend UI until they do. The existing `src/` UI is a provisional placeholder.

## Open questions
- Checkers' firewall returns 403 to the scraper. Bypassing it needs the user's approval.
- The user's diet, preferred meals, and Pick n Pay store/region are unknown.
