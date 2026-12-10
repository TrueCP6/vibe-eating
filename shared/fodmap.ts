/**
 * FODMAP content of each ingredient, from data/fodmap.json. Values are g per
 * 100 g (per 100 ml for ml ingredients), as the recipe amount counts it, like
 * `nutrition`. A field is null when no source gives it yet.
 */
export const FODMAP_FIELDS = ['excessFructose', 'lactose', 'fructans', 'gos', 'sorbitol', 'mannitol'] as const;
export type FodmapField = (typeof FODMAP_FIELDS)[number];

export interface FodmapValue {
  /** g per 100 g / 100 ml. */
  g: number;
  /** Key in FodmapFile.references; 'usda' values are filled by scripts/nutrition.ts. */
  src: string;
  note?: string;
}

export type IngredientFodmaps = Record<FodmapField, FodmapValue | null>;

export interface FodmapFile {
  about: string;
  fields: Record<FodmapField, string>;
  references: Record<string, string>;
  /** Ingredients used in amounts too small to matter: unknown values count as 0. */
  negligible: { note: string; ingredients: string[] };
  ingredients: Record<string, IngredientFodmaps>;
}

/** Writes the file one ingredient field per line, so diffs stay readable. */
export function formatFodmapFile(f: FodmapFile): string {
  const ingredients = Object.entries(f.ingredients)
    .map(([id, r]) => `    ${JSON.stringify(id)}: {\n${FODMAP_FIELDS.map((k) => `      ${JSON.stringify(k)}: ${JSON.stringify(r[k])}`).join(',\n')}\n    }`)
    .join(',\n');
  const refs = Object.entries(f.references)
    .map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)}`)
    .join(',\n');
  const negligible = `{\n    "note": ${JSON.stringify(f.negligible.note)},\n    "ingredients": ${JSON.stringify(f.negligible.ingredients)}\n  }`;
  return `{\n  "about": ${JSON.stringify(f.about)},\n  "fields": ${JSON.stringify(f.fields)},\n  "references": {\n${refs}\n  },\n  "negligible": ${negligible},\n  "ingredients": {\n${ingredients}\n  }\n}\n`;
}
