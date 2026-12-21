import { describe, expect, it } from 'vitest';
import type { AppState } from './store';
import { getState, replaceState } from './store';

const restored = (settings: object) => {
  replaceState({ version: 1, pins: {}, plan: [], have: [], cookLog: {}, settings } as unknown as AppState);
  return getState().settings;
};

describe('settings', () => {
  it('defaults: palm oil blacklisted, lactose-free and FODMAPs on', () => {
    expect(getState().settings).toEqual({ usePromos: false, lactoseFree: true, showFodmaps: true, blacklist: ['palm oil'] });
  });

  it('adds palm oil to settings saved before it was the default, and drops the old exclusions', () => {
    expect(restored({ usePromos: true, avoidTags: ['dairy'], avoidIngredients: [], blacklist: ['msg'] })).toEqual({ usePromos: true, lactoseFree: true, showFodmaps: true, blacklist: ['palm oil', 'msg'] });
  });

  it('keeps palm oil removed once the user removes it', () => {
    expect(restored({ usePromos: false, lactoseFree: false, showFodmaps: false, blacklist: [] })).toEqual({ usePromos: false, lactoseFree: false, showFodmaps: false, blacklist: [] });
  });
});
