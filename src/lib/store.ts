import { useSyncExternalStore } from 'react';
import type { CookObservation } from '../../shared/cookTime';
import type { StoreId } from '../../shared/types';

export interface Settings {
  usePromos: boolean;
  /** Only buy lactose-free milk, yoghurt and cheese; off = ordinary dairy may be bought too. */
  lactoseFree: boolean;
  /** Show the FODMAP dots on the recipe list and recipe pages. */
  showFodmaps: boolean;
  /** Blacklisted words (e.g. "palm oil"): products mentioning one are never picked or offered. */
  blacklist: string[];
}

export interface PlanItem {
  recipeId: string;
  servings: number;
}

export interface AppState {
  version: 1;
  pins: Record<string, Partial<Record<StoreId, string>>>;
  settings: Settings;
  plan: PlanItem[];
  /** Ingredient ids ticked off as already at home (not bought). */
  have: string[];
  /** Logged cooking times per recipe id ("cooked n servings in k minutes"). */
  cookLog: Record<string, CookObservation[]>;
}

const KEY = 'vibe-eating:v1';

const DEFAULT_BLACKLIST = ['palm oil'];

const initial = (): AppState => ({
  version: 1,
  pins: {},
  settings: { usePromos: false, lactoseFree: true, showFodmaps: true, blacklist: [...DEFAULT_BLACKLIST] },
  plan: [],
  have: [],
  cookLog: {},
});

/** Fill in anything a saved state or backup lacks, and drop settings that no longer exist. */
function restore(saved: AppState): AppState {
  const base = initial();
  const old: Partial<Settings> = saved.settings ?? {};
  // Saved before palm oil was blacklisted by default (when lactoseFree didn't exist): add it once; removing it later sticks.
  const blacklist = old.lactoseFree === undefined ? [...new Set([...DEFAULT_BLACKLIST, ...(old.blacklist ?? [])])] : (old.blacklist ?? base.settings.blacklist);
  return {
    ...base,
    ...saved,
    settings: {
      usePromos: old.usePromos ?? base.settings.usePromos,
      lactoseFree: old.lactoseFree ?? base.settings.lactoseFree,
      showFodmaps: old.showFodmaps ?? base.settings.showFodmaps,
      blacklist,
    },
  };
}

function load(): AppState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return restore(JSON.parse(raw) as AppState);
  } catch {
    /* storage unavailable: fall back to defaults */
  }
  return initial();
}

let state = load();
const listeners = new Set<() => void>();

export function getState() {
  return state;
}

export function setState(update: (s: AppState) => AppState) {
  state = update(state);
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* ignore quota/private-mode errors */
  }
  listeners.forEach((l) => l());
}

export function replaceState(next: AppState) {
  setState(() => restore(next));
}

export function resetState() {
  setState(() => initial());
}

export function useAppState(): AppState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

