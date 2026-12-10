import { describe, expect, it } from 'vitest';
import catalogue from '../data/ingredients.json';
import fodmapData from '../data/fodmap.json';
import type { FodmapFile } from './fodmap';
import { FODMAP_FIELDS, fodmapMaxima, recipeFodmaps } from './fodmap';
import type { Recipe } from './recipes';
import type { IngredientDef } from './types';

const all = catalogue as IngredientDef[];
const file = fodmapData as unknown as FodmapFile;

describe('FODMAP data', () => {
  it('has an entry, with every field, for each catalogue ingredient and no others', () => {
    expect(Object.keys(file.ingredients).sort()).toEqual(all.map((i) => i.id).sort());
    for (const [id, r] of Object.entries(file.ingredients)) expect(Object.keys(r).sort(), id).toEqual([...FODMAP_FIELDS].sort());
  });

  it('every known value is a plausible g/100 g amount with a listed source', () => {
    for (const [id, r] of Object.entries(file.ingredients))
      for (const k of FODMAP_FIELDS) {
        const v = r[k];
        if (v === null) continue;
        expect(typeof v.g, `${id}.${k}`).toBe('number');
        expect(v.g, `${id}.${k}`).toBeGreaterThanOrEqual(0);
        expect(v.g, `${id}.${k}`).toBeLessThanOrEqual(100);
        expect(file.references[v.src], `${id}.${k} src ${v.src}`).toBeTruthy();
      }
  });

  it('negligible ingredients are catalogue ingredients', () => {
    const ids = new Set(all.map((i) => i.id));
    for (const id of file.negligible.ingredients) expect(ids.has(id), id).toBe(true);
    expect(file.negligible.ingredients).not.toContain('garlic-powder');
  });
});

describe('recipeFodmaps', () => {
  const ings = new Map(all.map((i) => [i.id, i]));
  const ing = (use: string, amount: number, unit: string) => ({ options: [[{ ingredient: use, amount, unit }]] });
  const recipe = (items: ReturnType<typeof ing>[], servings = 2) => ({ id: 't', name: 't', servings, tags: [], instructions: [], ingredients: items }) as unknown as Recipe;

  it('sums per serving, counts negligible unknowns as 0 and flags other unknowns', () => {
    const known = all.find((i) => i.unit === 'g' && file.ingredients[i.id].fructans && file.ingredients[i.id].fructans!.g > 0)!;
    const negligible = file.negligible.ingredients.find((id) => ings.get(id)?.unit === 'g' && file.ingredients[id].fructans === null);
    const unknown = Object.keys(file.ingredients).find((id) => ings.get(id)?.unit === 'g' && !file.negligible.ingredients.includes(id) && file.ingredients[id].fructans === null);
    const items = [ing(known.id, 200, 'g'), ...(negligible ? [ing(negligible, 5, 'g')] : [])];
    const f = recipeFodmaps(recipe(items), ings, file);
    expect(f.fructans.g).toBeCloseTo(file.ingredients[known.id].fructans!.g); // 200 g over 2 servings = 100 g each
    expect(f.fructans.unknown).toEqual([]);
    if (unknown) expect(recipeFodmaps(recipe([...items, ing(unknown, 10, 'g')]), ings, file).fructans.unknown).toEqual([ings.get(unknown)!.name]);
  });

  it('takes the highest per serving across recipes as the maximum', () => {
    const a = recipeFodmaps(recipe([]), ings, file);
    const b = { ...a, gos: { g: 1.5, unknown: [] } };
    expect(fodmapMaxima([a, b]).gos).toBe(1.5);
    expect(fodmapMaxima([a]).gos).toBe(0);
  });
});
