import { useEffect, useMemo, useState } from 'react';
import catalogue from '../../data/ingredients.json';
import type { IngredientDef, PriceFile, PriceHistory } from '../../shared/types';
import type { PriceOptions } from '../../shared/pricing';
import { useAppState } from './store';

export const INGREDIENTS = catalogue as IngredientDef[];
export const INGREDIENT_MAP = new Map(INGREDIENTS.map((i) => [i.id, i]));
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
  return useMemo(() => ({ usePromos: settings.usePromos, pins }), [settings.usePromos, pins]);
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
