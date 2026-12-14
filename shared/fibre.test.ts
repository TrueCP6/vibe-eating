import { describe, expect, it } from 'vitest';
import catalogue from '../data/ingredients.json';
import fibreData from '../data/fibre.json';
import fodmapData from '../data/fodmap.json';
import type { FibreFile } from './fibre';
import { classTypes, deriveFibre, FIBRE_CLASSES, FIBRE_TYPES, PROFILE_TYPES, recipeFibre, sumFibre } from './fibre';
import type { FodmapFile } from './fodmap';
import type { Recipe } from './recipes';
import type { IngredientDef } from './types';

const all = catalogue as IngredientDef[];
const file = fibreData as unknown as FibreFile;
const fodmaps = fodmapData as unknown as FodmapFile;

describe('fibre data', () => {
  it('has an entry, with every field, for each catalogue ingredient and no others', () => {
    expect(Object.keys(file.ingredients).sort()).toEqual(all.map((i) => i.id).sort());
    for (const [id, r] of Object.entries(file.ingredients)) expect(Object.keys(r).sort(), id).toEqual(['profile', 'usdaTotal', ...FIBRE_TYPES].sort());
  });

  it('every ingredient has a known total and every value is plausible with a listed source', () => {
    for (const [id, r] of Object.entries(file.ingredients)) {
      expect(r.usdaTotal, `${id}.usdaTotal`).not.toBeNull();
      for (const v of [r.usdaTotal, ...FIBRE_TYPES.map((t) => r[t])]) {
        if (v === null) continue;
        expect(v.g, id).toBeGreaterThanOrEqual(0);
        expect(v.g, id).toBeLessThanOrEqual(100);
        expect(file.references[v.src], `${id} src ${v.src}`).toBeTruthy();
      }
    }
  });

  it('profiles split the whole total, and only foods without fibre have none', () => {
    for (const [name, p] of Object.entries(file.profiles)) {
      const sum = Object.values(p.split).reduce((a, b) => a + b, 0);
      expect(sum, name).toBeCloseTo(name === 'none' ? 0 : 1);
    }
    for (const [id, r] of Object.entries(file.ingredients)) if (r.profile === 'none') expect(r.usdaTotal?.g ?? 0, id).toBeLessThan(0.5);
  });

  it('derived values are up to date (run scripts/nutrition.ts)', () => {
    const copy = JSON.parse(JSON.stringify(file)) as FibreFile;
    expect(deriveFibre(copy, fodmaps)).toBe(0);
  });

  it('puts every type in exactly one class', () => {
    expect(FIBRE_CLASSES.flatMap(classTypes).sort()).toEqual([...FIBRE_TYPES].sort());
    expect(PROFILE_TYPES.every((t) => FIBRE_TYPES.includes(t))).toBe(true);
  });
});

describe('recipeFibre', () => {
  const ings = new Map(all.map((i) => [i.id, i]));
  const ing = (use: string, amount: number, unit: string) => ({ options: [[{ ingredient: use, amount, unit }]] });
  const recipe = (items: ReturnType<typeof ing>[], servings = 2) => ({ id: 't', name: 't', servings, tags: [], instructions: [], ingredients: items }) as unknown as Recipe;

  it('sums per serving, and the total is the sum of the types', () => {
    const f = recipeFibre(recipe([ing('rolled-oats', 200, 'g')]), ings, file, fodmaps.negligible.ingredients);
    const r = file.ingredients['rolled-oats'];
    expect(f.betaGlucan.g).toBeCloseTo(r.betaGlucan!.g); // 200 g over 2 servings = 100 g each
    expect(f.resistantStarch.g).toBeCloseTo(r.resistantStarch!.g);
    expect(sumFibre(f).g).toBeCloseTo(FIBRE_TYPES.reduce((a, t) => a + (r[t]?.g ?? 0), 0));
  });

  it('flags unknown values, except for negligible ingredients', () => {
    const copy = JSON.parse(JSON.stringify(file)) as FibreFile;
    copy.ingredients.onions.fructans = null;
    copy.ingredients['ground-cumin'].fructans = null;
    const f = recipeFibre(recipe([ing('onions', 100, 'g'), ing('ground-cumin', 2, 'g')]), ings, copy, ['ground-cumin']);
    expect(f.fructans.unknown).toEqual([ings.get('onions')!.name]);
    expect(sumFibre(f).unknown).toEqual([ings.get('onions')!.name]);
  });
});
