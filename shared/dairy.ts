import type { FodmapFile } from './fodmap';
import type { IngredientDef } from './types';

/**
 * The lactose-free setting. Recipes call for lactose-free dairy; an ingredient's
 * `regular` says what else may be bought for it when the setting is off.
 */

/** The ingredient with ordinary dairy allowed: lactose-free products still count, so whichever is cheapest wins. */
export function allowRegularDairy(ing: IngredientDef): IngredientDef {
  const r = ing.regular;
  if (!r) return ing;
  return { ...ing, name: r.name, include: r.include, exclude: [...(ing.exclude ?? []), ...(r.exclude ?? [])] };
}

export const withDairySetting = (ingredients: IngredientDef[], lactoseFree: boolean) => (lactoseFree ? ingredients : ingredients.map(allowRegularDairy));

/** The FODMAP file with ordinary dairy's lactose, for when the lactose-free setting is off. */
export function fodmapsWithDairySetting(file: FodmapFile, ingredients: IngredientDef[], lactoseFree: boolean): FodmapFile {
  if (lactoseFree) return file;
  const out = { ...file.ingredients };
  for (const { id, regular } of ingredients) if (regular && out[id]) out[id] = { ...out[id], lactose: regular.lactose };
  return { ...file, ingredients: out };
}
