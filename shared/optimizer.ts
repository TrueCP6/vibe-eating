/**
 * Cheapest way to buy a meal plan across stores, including delivery fees,
 * solved exactly as a mixed-integer linear program (MILP) with HiGHS.
 *
 * Decisions
 *   y[s]     1 if we place an order with store s
 *   x[k,s]   1 if recipe slot k is bought at store s (using the best option s stocks)
 *   n[s,p]   whole packs of product p bought at store s (any mix of pack sizes for perishables;
 *            only the best-value pack per kg/L/item for non-perishables, which keep)
 *   t[s,j]   1 if store s's order falls in delivery-fee tier j
 *   u[s]     rand of other groceries added to reach store s's minimum order / fee tier
 *
 * Minimise   sum price[s,p]*n[s,p] + sum u[s] + sum fee[s,j]*t[s,j]  (+ tiny tie-break per substitution)
 * Subject to each available slot bought exactly once; x[k,s] <= y[s];
 *            packs cover the quantity needed; exactly one fee tier per used store;
 *            subtotal + top-up >= minimum order and tier threshold; optional max items per order.
 */
import type { Highs } from 'highs';
import type { PriceOptions, ProductPick, ResolvedItem } from './pricing';
import { effectivePrice, itemLabel, purchaseOptions, resolveItem } from './pricing';
import type { Recipe } from './recipes';
import type { DeliveryTerms, IngredientDef, PriceFile, StoreId } from './types';
import { STORES } from './types';

export interface PlanEntry {
  recipe: Recipe;
  servings: number;
}

export interface OrderLine {
  ingredient: IngredientDef;
  pick: ProductPick;
  baseQty: number;
  packs: number;
  cost: number;
}

export interface StoreOrder {
  store: StoreId;
  lines: OrderLine[];
  subtotal: number;
  /** Extra groceries needed to reach the minimum order (or a cheaper fee tier). */
  topUp: number;
  deliveryFee: number;
  total: number;
}

export interface SlotAssignment {
  recipe: string;
  item: string;
  store: StoreId;
  /** 0 = recipe's first choice, 1+ = substitution used. */
  optionIndex: number;
}

export interface PurchasePlan {
  feasible: boolean;
  orders: StoreOrder[];
  total: number;
  assignments: SlotAssignment[];
  /** Recipe items no allowed store can supply. */
  unavailable: string[];
  /** Recipe items fully covered by what's already at home (nothing bought). */
  fromHome: string[];
}

const SUBSTITUTION_TIEBREAK = 0.01;
const f = (v: number) => (Math.abs(v) < 1e-9 ? '0' : v.toFixed(6));

export async function optimisePurchase(
  entries: PlanEntry[],
  ingredients: Map<string, IngredientDef>,
  prices: PriceFile | undefined,
  opts: PriceOptions,
  terms: Record<StoreId, DeliveryTerms>,
  highs: Highs,
  allowedStores: readonly StoreId[] = STORES,
  /** Ingredient ids already at home: never bought; an item is skipped if any of its options is fully at home. */
  have: ReadonlySet<string> = new Set(),
): Promise<PurchasePlan> {
  const stores = [...allowedStores];

  // Slots: every recipe item, resolved per store to the best option that store has.
  interface Slot {
    recipe: string;
    item: string;
    per: Partial<Record<StoreId, ResolvedItem>>;
  }
  const slots: Slot[] = [];
  const unavailable: string[] = [];
  const fromHome: string[] = [];
  for (const { recipe, servings } of entries) {
    const scale = servings / recipe.servings;
    for (const item of recipe.ingredients) {
      if (item.optional) continue; // garnishes etc. aren't bought
      const label = itemLabel(item, ingredients);
      // Covered at home (by the first choice or a substitute): free, so always the cheapest.
      if (item.options.some((o) => o.every((c) => have.has(c.ingredient)))) {
        fromHome.push(`${label} (${recipe.name})`);
        continue;
      }
      const per: Slot['per'] = {};
      for (const s of stores) {
        const r = resolveItem(item, s, ingredients, prices, opts, scale, have);
        if (r) per[s] = r;
      }
      if (Object.keys(per).length) slots.push({ recipe: recipe.name, item: label, per });
      else unavailable.push(`${label} (${recipe.name})`);
    }
  }
  if (!slots.length) return { feasible: unavailable.length === 0, orders: [], total: 0, assignments: [], unavailable, fromHome };

  // Ingredients each store might need, with every product (pack size) that could supply them.
  const packInfo = new Map<StoreId, Map<string, { ingredient: IngredientDef; picks: ProductPick[] }>>();
  for (const s of stores) packInfo.set(s, new Map());
  for (const slot of slots)
    for (const [s, r] of Object.entries(slot.per) as [StoreId, ResolvedItem][])
      for (const c of r.components)
        if (!packInfo.get(s)!.has(c.ingredient.id)) packInfo.get(s)!.set(c.ingredient.id, { ingredient: c.ingredient, picks: purchaseOptions(prices, c.ingredient, s, opts) });

  const ingIndex = new Map<string, number>();
  for (const m of packInfo.values()) for (const id of m.keys()) if (!ingIndex.has(id)) ingIndex.set(id, ingIndex.size);

  const si = (s: StoreId) => STORES.indexOf(s);
  const obj: string[] = [];
  const cons: string[] = [];
  const bins: string[] = [];
  const ints: string[] = [];
  const bounds: string[] = [];
  let c = 0;
  const con = (expr: string) => cons.push(` c${c++}: ${expr}`);

  for (const s of stores) {
    const S = si(s);
    const t = terms[s];
    const tiers = [...t.feeTiers].sort((a, b) => a.minSubtotal - b.minSubtotal);
    for (let j = 1; j < tiers.length; j++) if (tiers[j].fee > tiers[j - 1].fee) throw new Error(`${s}: delivery fee tiers must not increase with order size`);
    const items = [...packInfo.get(s)!.values()];
    bins.push(`y${S}`);

    // Packs and subtotal.
    const nv = (I: number, p: number) => `n${S}_${I}_${p}`;
    const subtotal = items.flatMap(({ ingredient, picks }) => picks.map((pk, p) => `${f(effectivePrice(pk.product, opts))} ${nv(ingIndex.get(ingredient.id)!, p)}`));
    const allPacks = items.flatMap(({ ingredient, picks }) => picks.map((_, p) => nv(ingIndex.get(ingredient.id)!, p)));
    for (const { ingredient, picks } of items) {
      const I = ingIndex.get(ingredient.id)!;
      picks.forEach((pk, p) => {
        ints.push(nv(I, p));
        obj.push(`${f(effectivePrice(pk.product, opts))} ${nv(I, p)}`);
      });
      const need = slots.flatMap((slot, k) => {
        const comp = slot.per[s]?.components.filter((x) => x.ingredient.id === ingredient.id) ?? [];
        const q = comp.reduce((a, x) => a + x.baseQty, 0);
        return q > 0 ? [`- ${f(q)} x${k}_${S}`] : [];
      });
      con(`${picks.map((pk, p) => `${f(pk.pack)} ${nv(I, p)}`).join(' + ')} ${need.join(' ')} >= 0`);
    }

    // Fee tiers, minimum order and top-up.
    const tierVars = tiers.map((_, j) => `t${S}_${j}`);
    bins.push(...tierVars);
    tiers.forEach((tier, j) => obj.push(`${f(tier.fee)} t${S}_${j}`));
    con(`${tierVars.join(' + ')} - y${S} = 0`);
    obj.push(`u${S}`);
    const sub = subtotal.length ? subtotal.join(' + ') : '0 y' + S;
    con(`${sub} + u${S} - ${f(t.minOrder)} y${S} >= 0`);
    con(`${sub} + u${S} ${tiers.map((tier, j) => `- ${f(tier.minSubtotal)} t${S}_${j}`).join(' ')} >= 0`);
    const bigM = Math.max(t.minOrder, ...tiers.map((x) => x.minSubtotal)) + 1;
    con(`u${S} - ${f(bigM)} y${S} <= 0`);
    if (t.maxItems && allPacks.length) con(`${allPacks.join(' + ')} <= ${t.maxItems}`);
  }

  slots.forEach((slot, k) => {
    const options = Object.entries(slot.per) as [StoreId, ResolvedItem][];
    con(`${options.map(([s]) => `x${k}_${si(s)}`).join(' + ')} = 1`);
    for (const [s, r] of options) {
      bins.push(`x${k}_${si(s)}`);
      con(`x${k}_${si(s)} - y${si(s)} <= 0`);
      if (r.optionIndex > 0) obj.push(`${f(SUBSTITUTION_TIEBREAK * r.optionIndex)} x${k}_${si(s)}`);
    }
  });

  const lp = ['Minimize', ` obj: ${obj.join(' + ')}`, 'Subject To', ...cons, 'Bounds', ...bounds, 'General', ...ints.map((v) => ` ${v}`), 'Binary', ...bins.map((v) => ` ${v}`), 'End'].join('\n');
  const sol = highs.solve(lp);
  if (sol.Status !== 'Optimal') return { feasible: false, orders: [], total: Infinity, assignments: [], unavailable, fromHome };

  const val = (name: string) => Math.round((sol.Columns[name] as { Primal?: number } | undefined)?.Primal ?? 0);
  const orders: StoreOrder[] = [];
  for (const s of stores) {
    const S = si(s);
    if (!val(`y${S}`)) continue;
    const lines: OrderLine[] = [];
    for (const { ingredient, picks } of packInfo.get(s)!.values()) {
      const baseQty = slots.reduce((a, slot, k) => (val(`x${k}_${S}`) ? a + (slot.per[s]?.components.filter((x) => x.ingredient.id === ingredient.id).reduce((b, x) => b + x.baseQty, 0) ?? 0) : a), 0);
      picks.forEach((pick, p) => {
        const packs = val(`n${S}_${ingIndex.get(ingredient.id)}_${p}`);
        if (packs) lines.push({ ingredient, pick, baseQty, packs, cost: packs * effectivePrice(pick.product, opts) });
      });
    }
    lines.sort((a, b) => a.ingredient.name.localeCompare(b.ingredient.name));
    const subtotal = lines.reduce((a, l) => a + l.cost, 0);
    const tiers = [...terms[s].feeTiers].sort((a, b) => a.minSubtotal - b.minSubtotal);
    const j = Math.max(0, tiers.findIndex((_, jj) => val(`t${S}_${jj}`) === 1));
    // Top up with other groceries to reach the minimum order and the chosen fee tier.
    const topUp = Math.max(0, terms[s].minOrder - subtotal, tiers[j].minSubtotal - subtotal);
    const deliveryFee = tiers[j].fee;
    orders.push({ store: s, lines, subtotal, topUp, deliveryFee, total: subtotal + topUp + deliveryFee });
  }
  const assignments: SlotAssignment[] = slots.flatMap((slot, k) =>
    (Object.entries(slot.per) as [StoreId, ResolvedItem][]).filter(([s]) => val(`x${k}_${si(s)}`)).map(([s, r]) => ({ recipe: slot.recipe, item: slot.item, store: s, optionIndex: r.optionIndex })),
  );
  return { feasible: true, orders, total: orders.reduce((a, o) => a + o.total, 0), assignments, unavailable, fromHome };
}

export interface PurchaseComparison {
  best: PurchasePlan;
  /** Buying everything from one store (where it can supply it). */
  singleStore: Record<StoreId, PurchasePlan>;
}

export async function comparePurchases(
  entries: PlanEntry[],
  ingredients: Map<string, IngredientDef>,
  prices: PriceFile | undefined,
  opts: PriceOptions,
  terms: Record<StoreId, DeliveryTerms>,
  highs: Highs,
  have: ReadonlySet<string> = new Set(),
): Promise<PurchaseComparison> {
  const best = await optimisePurchase(entries, ingredients, prices, opts, terms, highs, STORES, have);
  const singleStore = {} as Record<StoreId, PurchasePlan>;
  for (const s of STORES) singleStore[s] = await optimisePurchase(entries, ingredients, prices, opts, terms, highs, [s], have);
  return { best, singleStore };
}
