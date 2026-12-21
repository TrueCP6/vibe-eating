# Recipes

One YAML file per recipe; the file name (without `.yaml`) is the recipe id. Recipes are only added or changed by committing here. The app can't edit them.

```yaml
name: Baharat chicken with chickpeas
servings: 4
tags: [dinner]
source: https://example.com/recipe
# Published minutes for `servings`, from the source. No published time? Estimate it from the method and add `estimated: true`.
time: { prep: 15, cook: 30, total: 45 }
ingredients:
  # `use` is what the recipe calls for. `substitutes` are fallbacks, best first.
  - use: { ingredient: chinese-cooking-wine, amount: 2, unit: tbsp }
    substitutes:
      - { ingredient: dry-sherry, amount: 2, unit: tbsp }
      - { ingredient: mirin, amount: 1, unit: tbsp }
  # A substitution can be several ingredients used together (a list):
  - use: { ingredient: baharat, amount: 2, unit: tsp }
    substitutes:
      - - { ingredient: ground-cumin, amount: 1, unit: tsp }
        - { ingredient: ground-coriander, amount: 0.5, unit: tsp }
        - { ingredient: paprika, amount: 0.5, unit: tsp }
    note: optional note shown with the ingredient
instructions:
  - Step one.
  - Step two.
notes: optional free text
```

- The user is lactose intolerant: use the `lactose-free-*` dairy ingredients (butter, parmesan and feta are fine as they are; for cream, use the recipe's own substitute).
- `ingredient` must be an id in `data/ingredients.json` (that's what gets price-scraped), including every substitute.
- A new ingredient also needs an entry in `data/fodmap.json` (FODMAPs per 100 g, each value with a lower and upper bound, the rule that set them and its source; `null` = unknown, only for negligible ingredients). Values with src `usda` are filled by `npx tsx scripts/nutrition.ts`, which also lists the values still unknown.
- It also needs an entry in `data/fibre.json`: give it a `profile` (its food group), its `measured` split if Englyst 1988/1989 has the food, and `resistantStarch`, then run the same script, which fills the USDA total and the fibre types.
- `unit`: `g`, `kg`, `ml`, `l`, `tsp`, `tbsp`, `cup` (250 ml) or `ea` (items).
- `use` may also be a list, if the recipe's first choice is itself a combination.
- When pricing at a store, the app uses the first option (`use`, then each substitute in order) that the store has.
- `time` seeds the cooking-time prediction (Q1–Q3 on the recipe page), which then learns from the times logged in the app (`shared/cookTime.ts`).
- `npm test` checks every recipe parses and only references known ingredients and units.
