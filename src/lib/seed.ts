import type { Recipe } from './store';

/** A few starter recipes built from the tracked staples. Edit or delete freely. */
export const SEED_RECIPES: Recipe[] = [
  {
    id: 'seed-lentil-dhal',
    name: 'Red lentil dhal',
    servings: 4,
    tags: ['vegan', 'batch-cook'],
    lines: [
      { ingredientId: 'lentils-red', amount: 300, unit: 'g' },
      { ingredientId: 'onions', amount: 1, unit: 'ea' },
      { ingredientId: 'garlic', amount: 3, unit: 'ea', note: 'cloves' },
      { ingredientId: 'chopped-tomatoes', amount: 400, unit: 'g' },
      { ingredientId: 'sunflower-oil', amount: 2, unit: 'tbsp' },
      { ingredientId: 'spinach', amount: 100, unit: 'g' },
      { ingredientId: 'lemons', amount: 0.5, unit: 'ea' },
      { ingredientId: 'rice-white', amount: 300, unit: 'g' },
    ],
    method: 'Soften onion and garlic in oil. Add lentils, tomatoes and 750 ml water; simmer 20 min. Stir in spinach and lemon. Serve with rice.',
  },
  {
    id: 'seed-chicken-traybake',
    name: 'Chicken & potato traybake',
    servings: 4,
    tags: ['gluten-free'],
    lines: [
      { ingredientId: 'chicken-thighs', amount: 1, unit: 'kg' },
      { ingredientId: 'potatoes', amount: 800, unit: 'g' },
      { ingredientId: 'carrots', amount: 3, unit: 'ea' },
      { ingredientId: 'onions', amount: 2, unit: 'ea' },
      { ingredientId: 'garlic', amount: 4, unit: 'ea', note: 'cloves' },
      { ingredientId: 'olive-oil', amount: 3, unit: 'tbsp' },
      { ingredientId: 'lemons', amount: 1, unit: 'ea' },
      { ingredientId: 'salt', amount: 1, unit: 'tsp' },
    ],
    method: 'Toss everything with oil, salt and lemon. Roast at 200 °C for 45–50 min, turning once.',
  },
  {
    id: 'seed-overnight-oats',
    name: 'Peanut butter overnight oats',
    servings: 1,
    tags: ['breakfast', 'vegetarian'],
    lines: [
      { ingredientId: 'rolled-oats', amount: 0.5, unit: 'cup' },
      { ingredientId: 'milk-full-cream', amount: 0.5, unit: 'cup' },
      { ingredientId: 'plain-yoghurt', amount: 3, unit: 'tbsp' },
      { ingredientId: 'peanut-butter', amount: 1, unit: 'tbsp' },
      { ingredientId: 'bananas', amount: 1, unit: 'ea' },
    ],
    method: 'Mix oats, milk, yoghurt and peanut butter. Refrigerate overnight. Top with sliced banana.',
  },
];
