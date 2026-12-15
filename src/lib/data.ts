import { useEffect, useMemo, useState } from 'react';
import catalogue from '../../data/ingredients.json';
import fodmapData from '../../data/fodmap.json';
import fibreData from '../../data/fibre.json';
import type { FibreFile, RecipeFibre } from '../../shared/fibre';
import { recipeFibre } from '../../shared/fibre';
import type { FodmapFile, RecipeFodmaps } from '../../shared/fodmap';
import { fodmapMaxima, recipeFodmaps } from '../../shared/fodmap';

export const FODMAP_FILE = fodmapData as unknown as FodmapFile;
export const FIBRE_FILE = fibreData as unknown as FibreFile;
import type { IngredientDef, PriceFile, PriceHistory } from '../../shared/types';
import type { PriceOptions } from '../../shared/pricing';
import type { Recipe } from '../../shared/recipes';
import { parseRecipe } from '../../shared/recipes';
import { useAppState } from './store';

export const INGREDIENTS = catalogue as IngredientDef[];
export const INGREDIENT_MAP = new Map(INGREDIENTS.map((i) => [i.id, i]));
/** Recipes are files in data/recipes/*.yaml, bundled at build time. */
const recipeFiles = import.meta.glob('../../data/recipes/*.yaml', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
export const RECIPES: Recipe[] = Object.entries(recipeFiles)
  .map(([path, text]) => parseRecipe(path.split('/').pop()!.replace(/\.yaml$/, ''), text))
  .sort((a, b) => a.name.localeCompare(b.name));
export const RECIPE_MAP = new Map(RECIPES.map((r) => [r.id, r]));

/** FODMAPs per serving of each recipe, and the highest of each across all recipes (the top of the colour scale). */
export const RECIPE_FODMAPS = new Map<string, RecipeFodmaps>(RECIPES.map((r) => [r.id, recipeFodmaps(r, INGREDIENT_MAP, FODMAP_FILE)]));
export const FODMAP_MAX = fodmapMaxima([...RECIPE_FODMAPS.values()]);

/** Fibre by type per serving of each recipe (spices' unknown fructans and GOS count as 0, as for FODMAPs). */
export const RECIPE_FIBRE = new Map<string, RecipeFibre>(RECIPES.map((r) => [r.id, recipeFibre(r, INGREDIENT_MAP, FIBRE_FILE, FODMAP_FILE.negligible.ingredients)]));

export const ALL_TAGS = [...new Set(INGREDIENTS.flatMap((i) => i.tags ?? []))].sort();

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

/** Why a recipe clashes with my dietary settings (empty = fine). */
export function dietClashes(ingredientIds: string[], avoidTags: string[], avoidIngredients: string[]): string[] {
  const out = new Set<string>();
  for (const id of ingredientIds) {
    const ing = INGREDIENT_MAP.get(id);
    if (!ing) continue;
    if (avoidIngredients.includes(id)) out.add(ing.name);
    for (const t of ing.tags ?? []) if (avoidTags.includes(t)) out.add(`${t} (${ing.name})`);
  }
  return [...out];
}
