import { useSyncExternalStore } from 'react';
import type { RecipeLine } from '../../shared/pricing';
import type { StoreId } from '../../shared/types';
import { SEED_RECIPES } from './seed';

export interface Recipe {
  id: string;
  name: string;
  servings: number;
  tags: string[];
  lines: RecipeLine[];
  method: string;
}

export interface Settings {
  usePromos: boolean;
  /** Ingredient tags I avoid, e.g. "gluten", "dairy". */
  avoidTags: string[];
  /** Specific ingredient ids I avoid. */
  avoidIngredients: string[];
}

export interface PlanItem {
  recipeId: string;
  servings: number;
}

export interface AppState {
  version: 1;
  recipes: Recipe[];
  pins: Record<string, Partial<Record<StoreId, string>>>;
  settings: Settings;
  plan: PlanItem[];
}

const KEY = 'vibe-eating:v1';

const initial = (): AppState => ({
  version: 1,
  recipes: SEED_RECIPES,
  pins: {},
  settings: { usePromos: false, avoidTags: [], avoidIngredients: [] },
  plan: [],
});

function load(): AppState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...initial(), ...(JSON.parse(raw) as AppState) };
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
  setState(() => ({ ...initial(), ...next }));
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

export const newId = () => Math.random().toString(36).slice(2, 10);
