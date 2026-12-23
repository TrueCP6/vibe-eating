import { useEffect, useMemo, useState } from 'react';
import catalogue from '../../data/ingredients.json';
import fodmapData from '../../data/fodmap.json';
import fibreData from '../../data/fibre.json';
import { fodmapsWithDairySetting, withDairySetting } from '../../shared/dairy';
import type { FibreFile, RecipeFibre } from '../../shared/fibre';
import { recipeFibre } from '../../shared/fibre';
import type { FodmapField, FodmapFile, RecipeFodmaps } from '../../shared/fodmap';
import { fodmapMaxima, recipeFodmaps } from '../../shared/fodmap';

const FODMAP_FILE = fodmapData as unknown as FodmapFile;
export const FIBRE_FILE = fibreData as unknown as FibreFile;
import type { IngredientDef, Nutrients, PriceFile, PriceHistory, StoreId } from '../../shared/types';
import { recipeNutrition } from '../../shared/nutrition';
import type { PriceOptions } from '../../shared/pricing';
import { cheapestStore, costRecipe, recipeAtStore } from '../../shared/pricing';
import type { Recipe } from '../../shared/recipes';
import { parseRecipe } from '../../shared/recipes';
import { useAppState } from './store';

/** Recipes are files in data/recipes/*.yaml, bundled at build time. */
const recipeFiles = import.meta.glob('../../data/recipes/*.yaml', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
export const RECIPES: Recipe[] = Object.entries(recipeFiles)
  .map(([path, text]) => parseRecipe(path.split('/').pop()!.replace(/\.yaml$/, ''), text))
  .sort((a, b) => a.name.localeCompare(b.name));
export const RECIPE_MAP = new Map(RECIPES.map((r) => [r.id, r]));

/** The catalogue and what's worked out from it, which depend on the lactose-free setting. */
export interface Catalogue {
  ingredients: IngredientDef[];
  ingredientMap: Map<string, IngredientDef>;
  fodmapFile: FodmapFile;
  /** FODMAPs per serving of each recipe as written. */
  recipeFodmaps: Map<string, RecipeFodmaps>;
}

function buildCatalogue(lactoseFree: boolean): Catalogue {
  const all = catalogue as IngredientDef[];
  const ingredients = withDairySetting(all, lactoseFree);
  const ingredientMap = new Map(ingredients.map((i) => [i.id, i]));
  const fodmapFile = fodmapsWithDairySetting(FODMAP_FILE, all, lactoseFree);
  const fodmaps = new Map(RECIPES.map((r) => [r.id, recipeFodmaps(r, ingredientMap, fodmapFile)]));
  return { ingredients, ingredientMap, fodmapFile, recipeFodmaps: fodmaps };
}

const catalogues = new Map<boolean, Catalogue>();

/** Same object for the same setting, so it's safe in hook dependencies. */
export function useCatalogue(): Catalogue {
  const { lactoseFree } = useAppState().settings;
  if (!catalogues.has(lactoseFree)) catalogues.set(lactoseFree, buildCatalogue(lactoseFree));
  return catalogues.get(lactoseFree)!;
}

/** Fibre by type per serving of each recipe (spices' unknown fructans and GOS count as 0, as for FODMAPs). */
export const RECIPE_FIBRE = new Map<string, RecipeFibre>(
  RECIPES.map((r) => [r.id, recipeFibre(r, new Map((catalogue as IngredientDef[]).map((i) => [i.id, i])), FIBRE_FILE, FODMAP_FILE.negligible.ingredients)]),
);

export interface CheapestRecipe {
  recipe: Recipe;
  /** Cheapest store that can supply everything, if any. */
  store?: StoreId;
  /** Cost of the ingredients used, at that store. */
  perServing?: number;
  /** Per serving as bought at that store, with its substitutions (as written if no store has everything). */
  nutrition: Nutrients;
  fodmaps: RecipeFodmaps;
}

/**
 * Every recipe as bought at its cheapest store, and the top of the FODMAP colour
 * scale: the highest amount across the recipes, as bought or as written, so the
 * recipe list and the recipe pages share one scale.
 */
export function useCheapestRecipes(): { recipes: CheapestRecipe[]; fodmapMax: Record<FodmapField, number> } {
  const { prices } = usePrices();
  const opts = usePriceOptions();
  const { ingredientMap, fodmapFile, recipeFodmaps: asWritten } = useCatalogue();
  return useMemo(() => {
    const recipes = RECIPES.map((recipe) => {
      const costs = costRecipe(recipe, ingredientMap, prices, opts);
      const store = cheapestStore(Object.fromEntries(costs.filter((c) => !c.missing.length).map((c) => [c.store, c.total])));
      const cost = costs.find((c) => c.store === store);
      const bought = cost ? recipeAtStore(recipe, cost) : recipe;
      return {
        recipe,
        store,
        perServing: cost && cost.total / recipe.servings,
        nutrition: recipeNutrition(bought, ingredientMap).perServing,
        fodmaps: recipeFodmaps(bought, ingredientMap, fodmapFile),
      };
    });
    return { recipes, fodmapMax: fodmapMaxima([...asWritten.values(), ...recipes.map((r) => r.fodmaps)]) };
  }, [prices, opts, ingredientMap, fodmapFile, asWritten]);
}

const url = (p: string) => `${import.meta.env.BASE_URL}data/${p}`;

let pricesPromise: Promise<PriceFile | undefined> | undefined;
let historyPromise: Promise<PriceHistory> | undefined;

function fetchJson<T>(p: string): Promise<T | undefined> {
  return fetch(url(p), { cache: 'no-cache' })
    .then((r) => (r.ok ? (r.json() as Promise<T>) : undefined))
    .catch(() => undefined);
}

export function usePrices(): { prices?: PriceFile; loading: boolean } {
  const [prices, setPrices] = useState<PriceFile>();
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    pricesPromise ??= fetchJson<PriceFile>('prices.json');
    pricesPromise.then((p) => {
      setPrices(p);
      setLoading(false);
    });
  }, []);
  return { prices, loading };
}

export function useHistory(): PriceHistory {
  const [h, setH] = useState<PriceHistory>({});
  useEffect(() => {
    historyPromise ??= fetchJson<PriceHistory>('history.json').then((x) => x ?? {});
    historyPromise.then(setH);
  }, []);
  return h;
}

export function usePriceOptions(): PriceOptions {
  const { settings, pins } = useAppState();
  return useMemo(() => ({ usePromos: settings.usePromos, pins, blacklist: settings.blacklist }), [settings.usePromos, pins, settings.blacklist]);
}
