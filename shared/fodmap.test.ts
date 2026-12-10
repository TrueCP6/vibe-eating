import { describe, expect, it } from 'vitest';
import catalogue from '../data/ingredients.json';
import fodmapData from '../data/fodmap.json';
import type { FodmapFile } from './fodmap';
import { FODMAP_FIELDS } from './fodmap';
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
