import { describe, expect, it } from 'vitest';
import catalogue from '../data/ingredients.json';
import fodmapData from '../data/fodmap.json';
import type { FodmapFile } from './fodmap';
import { FODMAP_FIELDS, fodmapMaxima, recipeFodmaps, unmeasuredFodmaps } from './fodmap';
import type { Recipe } from './recipes';
import type { IngredientDef } from './types';

const all = catalogue as IngredientDef[];
const file = fodmapData as unknown as FodmapFile;

describe('FODMAP data', () => {
  it('has an entry, with every field, for each catalogue ingredient and no others', () => {
    expect(Object.keys(file.ingredients).sort()).toEqual(all.map((i) => i.id).sort());
    for (const [id, r] of Object.entries(file.ingredients)) expect(Object.keys(r).sort(), id).toEqual([...FODMAP_FIELDS].sort());
  });

  it('every value has plausible bounds around it, a listed source and a listed rule', () => {
    for (const [id, r] of Object.entries(file.ingredients))
      for (const k of FODMAP_FIELDS) {
        const v = r[k];
        if (v === null) {
          expect(file.negligible.ingredients, `${id}.${k} has no bounds`).toContain(id);
          continue;
        }
        expect(v.min, `${id}.${k}`).toBeGreaterThanOrEqual(0);
        expect(v.max, `${id}.${k}`).toBeGreaterThanOrEqual(v.min);
        expect(v.max, `${id}.${k}`).toBeLessThanOrEqual(100);
        if (v.g !== undefined) {
          expect(v.g, `${id}.${k}`).toBeGreaterThanOrEqual(v.min);
          expect(v.g, `${id}.${k}`).toBeLessThanOrEqual(v.max);
        }
        expect(file.references[v.src], `${id}.${k} src ${v.src}`).toBeTruthy();
        expect(file.bounds[v.basis], `${id}.${k} basis ${v.basis}`).toBeTruthy();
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

  it('adds up the bounds per serving, counts negligible unknowns as 0 and flags other unknowns', () => {
    const spice = file.negligible.ingredients.find((id) => ings.get(id)?.unit === 'g' && file.ingredients[id].fructans === null)!;
    const f = recipeFodmaps(recipe([ing('garlic-powder', 200, 'g'), ing(spice, 5, 'g')]), ings, file).fructans;
    const powder = file.ingredients['garlic-powder'].fructans!;
    expect(powder.min).toBeLessThan(powder.max);
    expect(f.min).toBeCloseTo(powder.min); // 200 g over 2 servings = 100 g each
    expect(f.max).toBeCloseTo(powder.max);
    expect(f.unknown).toEqual([]);
    const gap = { ...file, ingredients: { ...file.ingredients, eggplant: { ...file.ingredients.eggplant, gos: null } } };
    expect(recipeFodmaps(recipe([ing('eggplant', 10, 'g')]), ings, gap).gos.unknown).toEqual([ings.get('eggplant')!.name]);
  });

  it('takes the highest upper bound per serving across recipes as the maximum', () => {
    const a = recipeFodmaps(recipe([]), ings, file);
    const b = { ...a, gos: { min: 0.5, max: 1.5, unknown: [] } };
    expect(fodmapMaxima([a, b]).gos).toBe(1.5);
    expect(fodmapMaxima([a]).gos).toBe(0);
  });

  it('names the ingredients that only have a ceiling', () => {
    expect(unmeasuredFodmaps(recipe([ing('vegetable-stock', 10, 'ml'), ing('garlic-powder', 1, 'g')]), ings, file)).toEqual([ings.get('vegetable-stock')!.name]);
  });
});
