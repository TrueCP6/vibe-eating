import type { BaseUnit, IngredientDef, Size } from './types';

const num = (s: string) => parseFloat(s.replace(',', '.'));

const MASS: Record<string, number> = { mg: 0.001, g: 1, gr: 1, kg: 1000 };
const VOLUME: Record<string, number> = { ml: 1, cl: 10, l: 1000, lt: 1000, litre: 1000, litres: 1000, liter: 1000, liters: 1000 };

function toBase(qty: number, unit: string): Size | undefined {
  const u = unit.toLowerCase();
  if (u in MASS) return { qty: qty * MASS[u], unit: 'g' };
  if (u in VOLUME) return { qty: qty * VOLUME[u], unit: 'ml' };
  return undefined;
}

/**
 * Pull a pack size out of a product name, e.g.
 * "Clover Fresh Full Cream Milk 2L" -> 2000 ml, "Long Life Milk 6 x 1 L" -> 6000 ml,
 * "PnP Large Eggs 30 Pack" -> 30 ea, "Bananas per kg" -> 1000 g.
 */
export function parseSize(name: string): Size | undefined {
  const n = ` ${name.replace(/×/g, 'x')} `;
  const unitRe = '(mg|kg|g|gr|ml|cl|l|lt|litres?|liters?)';

  // Eggs graded by minimum weight: "Nulaid Large Eggs 30 x >51g" is 30 eggs.
  const graded = n.match(/(\d+)\s*x\s*>\s*\d+\s*g\b/i);
  if (graded) return { qty: num(graded[1]), unit: 'ea' };

  const multi = [...n.matchAll(new RegExp(`(\\d+)\\s*x\\s*(\\d+(?:[.,]\\d+)?)\\s*${unitRe}\\b`, 'gi'))];
  if (multi.length) {
    const m = multi[multi.length - 1];
    const s = toBase(num(m[2]), m[3]);
    if (s) return { qty: s.qty * num(m[1]), unit: s.unit };
  }

  const single = [...n.matchAll(new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*${unitRe}\\b`, 'gi'))];
  if (single.length) {
    const m = single[single.length - 1];
    const s = toBase(num(m[1]), m[2]);
    if (s && s.qty > 0) return s;
  }

  if (/\bper\s*kg\b|\/\s*kg\b/i.test(n)) return { qty: 1000, unit: 'g' };

  const each = n.match(/(\d+)\s*(?:'s|s\b|pack|pk|pc|pcs|piece|pieces|eggs|ea|each|units?|bags|sachets|rolls)\b/i);
  if (each) return { qty: num(each[1]), unit: 'ea' };
  if (/\bsingle\b/i.test(n)) return { qty: 1, unit: 'ea' };
  const xEach = n.match(/\bx\s*(\d+)\b/i);
  if (xEach) return { qty: num(xEach[1]), unit: 'ea' };

  return undefined;
}

/** Units a recipe may use, with their conversion to a base dimension. */
export const RECIPE_UNITS: Record<string, { to: BaseUnit; factor: number; label: string }> = {
  g: { to: 'g', factor: 1, label: 'g' },
  kg: { to: 'g', factor: 1000, label: 'kg' },
  ml: { to: 'ml', factor: 1, label: 'ml' },
  l: { to: 'ml', factor: 1000, label: 'L' },
  tsp: { to: 'ml', factor: 5, label: 'tsp' },
  tbsp: { to: 'ml', factor: 15, label: 'tbsp' },
  cup: { to: 'ml', factor: 250, label: 'cup' }, // SA metric cup
  ea: { to: 'ea', factor: 1, label: 'each' },
};

/**
 * Convert a quantity between base dimensions using the ingredient's density
 * (g per ml) and perEach (g or ml per item). Returns undefined if impossible.
 */
export function convertBase(qty: number, from: BaseUnit, to: BaseUnit, ing?: Pick<IngredientDef, 'density' | 'perEach' | 'unit'>): number | undefined {
  if (from === to) return qty;
  const density = ing?.density ?? 1;
  // Express everything via the ingredient's own dimension for perEach.
  const toMassOrVol = (q: number, u: BaseUnit): { q: number; u: 'g' | 'ml' } | undefined => {
    if (u !== 'ea') return { q, u };
    if (!ing?.perEach) return undefined;
    const eachUnit: 'g' | 'ml' = ing.unit === 'ml' ? 'ml' : 'g';
    return { q: q * ing.perEach, u: eachUnit };
  };
  const a = toMassOrVol(qty, from);
  if (!a) return undefined;
  let q = a.q;
  let u: 'g' | 'ml' = a.u;
  if (to === 'ea') {
    if (!ing?.perEach) return undefined;
    const eachUnit: 'g' | 'ml' = ing.unit === 'ml' ? 'ml' : 'g';
    if (u !== eachUnit) q = u === 'g' ? q / density : q * density;
    return q / ing.perEach;
  }
  if (u === to) return q;
  return u === 'g' ? q / density : q * density;
}

/** Recipe amount -> quantity in the ingredient's base unit. */
export function recipeQtyToBase(amount: number, unit: string, ing: IngredientDef): number | undefined {
  const u = RECIPE_UNITS[unit];
  if (!u) return undefined;
  return convertBase(amount * u.factor, u.to, ing.unit, ing);
}

/** Size of one indivisible step in the ingredient's base unit, if it has one. */
export function roundStep(ing: IngredientDef): number | undefined {
  if (!ing.roundUp) return undefined;
  const each = ing.unit === 'ea' ? 1 : ing.perEach;
  return each ? ing.roundUp * each : undefined;
}

/** Round a base quantity up to the ingredient's indivisible step (no-op if divisible). */
export function roundUpBase(qty: number, ing: IngredientDef): number {
  const step = roundStep(ing);
  return step ? Math.ceil(qty / step - 1e-9) * step : qty;
}

/**
 * A recipe amount scaled to some servings, in the recipe's own unit, rounded
 * up for indivisible ingredients (2 eggs at 0.6x -> 2, not 1.2).
 */
export function scaledAmount(amount: number, unit: string, scale: number, ing: IngredientDef | undefined): number {
  const raw = amount * scale;
  if (!ing || !roundStep(ing)) return raw;
  const base = recipeQtyToBase(raw, unit, ing);
  return base ? raw * (roundUpBase(base, ing) / base) : raw;
}

export function formatQty(qty: number, unit: BaseUnit): string {
  const small = (q: number) => (q < 10 ? `${+q.toFixed(q < 1 ? 2 : 1)}` : `${Math.round(q)}`);
  if (unit === 'g') return qty >= 1000 ? `${+(qty / 1000).toFixed(2)} kg` : `${small(qty)} g`;
  if (unit === 'ml') return qty >= 1000 ? `${+(qty / 1000).toFixed(2)} L` : `${small(qty)} ml`;
  return `${+qty.toFixed(1)}`;
}

/** Human label for a per-unit price, e.g. "R12.40 / kg". */
export function unitPriceLabel(pricePerBase: number, unit: BaseUnit): string {
  if (unit === 'g') return `R${(pricePerBase * 1000).toFixed(2)}/kg`;
  if (unit === 'ml') return `R${(pricePerBase * 1000).toFixed(2)}/L`;
  return `R${pricePerBase.toFixed(2)} each`;
}
