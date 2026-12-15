import { useSyncExternalStore } from 'react';
import type { CookObservation } from '../../shared/cookTime';
import type { StoreId } from '../../shared/types';

export interface Settings {
  usePromos: boolean;
  /** Ingredient tags I avoid, e.g. "gluten", "dairy". */
  avoidTags: string[];
  /** Specific ingredient ids I avoid. */
  avoidIngredients: string[];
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

const initial = (): AppState => ({
  version: 1,
  pins: {},
  settings: { usePromos: false, avoidTags: [], avoidIngredients: [], blacklist: [] },
  plan: [],
  have: [],
  cookLog: {},
});

function load(): AppState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const saved = JSON.parse(raw) as AppState;
      return { ...initial(), ...saved, settings: { ...initial().settings, ...saved.settings } };
    }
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
  setState(() => ({ ...initial(), ...next, settings: { ...initial().settings, ...next.settings } }));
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

