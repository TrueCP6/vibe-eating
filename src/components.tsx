import type { ReactNode } from 'react';
import { Fragment } from 'react';
import type { FibreAmount, RecipeFibre } from '../shared/fibre';
import { classTypes, FIBRE_CLASSES, FIBRE_INFO, sumFibre } from '../shared/fibre';
import type { FodmapField, RecipeFodmaps } from '../shared/fodmap';
import { FODMAP_DOT_ORDER, FODMAP_LABELS } from '../shared/fodmap';
import { cheapestStore } from '../shared/pricing';
import type { Nutrients, StoreId } from '../shared/types';
import { STORE_NAMES, STORES } from '../shared/types';
import { rand } from './lib/format';

export function StoreTotals({
  totals,
  missing = {},
  note,
}: {
  totals: Partial<Record<StoreId, number>>;
  /** Items a store couldn't price: stores missing fewer items win ties on fairness. */
  missing?: Partial<Record<StoreId, number>>;
  note?: (s: StoreId) => ReactNode;
}) {
  const fewest = Math.min(...STORES.filter((s) => totals[s] !== undefined).map((s) => missing[s] ?? 0));
  const best = cheapestStore(Object.fromEntries(STORES.filter((s) => (missing[s] ?? 0) === fewest).map((s) => [s, totals[s]])));
  return (
    <div className="store-totals">
      {STORES.map((s) => (
        <div key={s} className={`store-total store-${s} ${best === s ? 'best' : ''}`}>
          <div className="store-name">{STORE_NAMES[s]}</div>
          <div className="store-amount">{rand(totals[s])}</div>
          {best === s && <div className="badge">Cheapest</div>}
          {totals[s] === undefined && <div className="missing">No prices yet</div>}
          {totals[s] !== undefined && !!missing[s] && <div className="missing">{missing[s]} item{missing[s] === 1 ? '' : 's'} not found</div>}
          {note?.(s)}
        </div>
      ))}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

/** "524 kcal · 27 g protein" (full: also carbs and fat). */
export function NutritionLine({ n, full, inline, suffix = '' }: { n: Nutrients; full?: boolean; inline?: boolean; suffix?: string }) {
  const g = (x: number) => `${Math.round(x)} g`;
  const Tag = inline ? 'span' : 'div';
  return (
    <Tag className="nutrition small">
      <strong>{Math.round(n.kcal)} kcal</strong> · <strong>{g(n.protein)} protein</strong>
      {full && ` · ${g(n.carbs)} carbs · ${g(n.fat)} fat`}
      {suffix}
    </Tag>
  );
}

/**
 * Continuous green → yellow → red, for 0 → 1. Lightness peaks at yellow so the
 * middle of the scale doesn't look muddy.
 */
export function fodmapColour(t: number): string {
  const x = Math.min(1, Math.max(0, t));
  const hue = 145 - 120 * x;
  const light = 0.62 + 0.24 * Math.max(0, 1 - Math.abs(x - 0.5) * 2.4);
  return `oklch(${light.toFixed(3)} 0.19 ${hue.toFixed(1)})`;
}

const grams = (g: number) => (g === 0 ? '0 g' : g < 0.01 ? '<0.01 g' : g < 1 ? `${g.toFixed(2)} g` : `${g.toFixed(1)} g`);

/** "0.42 g", or "≥ 0.42 g" when some ingredients' values are unknown. */
export const fodmapAmountLabel = (f: RecipeFodmaps, k: FodmapField) => `${f[k].unknown.length ? '≥ ' : ''}${grams(f[k].g)}`;

/**
 * Six FODMAP dots in the Monash app's layout (fructose, lactose, mannitol /
 * sorbitol, GOS, fructan), coloured on a continuous scale from 0 (green) to the
 * highest amount per serving among all recipes (red). A dashed ring marks a
 * lower bound: some ingredients' values for that FODMAP are unknown.
 */
export function FodmapDots({ f, max, labelled }: { f: RecipeFodmaps; max: Record<FodmapField, number>; labelled?: boolean }) {
  const title = FODMAP_DOT_ORDER.map((k) => `${FODMAP_LABELS[k]}: ${fodmapAmountLabel(f, k)}`).join('\n');
  return (
    <div className={`fodmap-dots ${labelled ? 'labelled' : ''}`} title={labelled ? undefined : `FODMAPs per serving\n${title}`} aria-label={labelled ? undefined : `FODMAPs per serving: ${title.replace(/\n/g, ', ')}`}>
      {FODMAP_DOT_ORDER.map((k) => {
        const partial = f[k].unknown.length > 0;
        const dot = (
          <span
            className={`fodmap-dot ${partial ? 'partial' : ''}`}
            style={{ background: fodmapColour(max[k] > 0 ? f[k].g / max[k] : 0) }}
            title={labelled && partial ? `Unknown for: ${f[k].unknown.join(', ')}` : undefined}
          />
        );
        if (!labelled) return <span key={k}>{dot}</span>;
        return (
          <div key={k} className="fodmap-cell">
            {dot}
            <div className="fodmap-name">{FODMAP_LABELS[k]}</div>
            <div className="fodmap-amount">{fodmapAmountLabel(f, k)}</div>
          </div>
        );
      })}
    </div>
  );
}

const fibreGrams = (a: FibreAmount, f = 1) => `${a.unknown.length ? '≥ ' : ''}${grams(a.g * f)}`;

/**
 * Fibre by type, grouped into solubility × fermentability classes, per serving
 * and for the selected number of servings. Types and classes with none are left out.
 */
export function FibreTable({ f, servings }: { f: RecipeFibre; servings: number }) {
  const shown = (a: FibreAmount) => a.g > 0.005 || a.unknown.length > 0;
  const total = sumFibre(f);
  return (
    <div className="table-wrap">
      <table className="cost-table fibre-table">
        <thead>
          <tr>
            <th>Type</th>
            <th className="num">Per serving</th>
            <th className="num">
              {servings} serving{servings === 1 ? '' : 's'}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr className="fibre-total">
            <td>Total</td>
            <td className="num">{fibreGrams(total)}</td>
            <td className="num">{fibreGrams(total, servings)}</td>
          </tr>
          {FIBRE_CLASSES.map((c) => {
            const types = classTypes(c).filter((t) => shown(f[t]));
            if (!types.length) return null;
            const sub = sumFibre(f, types);
            return (
              <Fragment key={c.id}>
                <tr className="fibre-class">
                  <td>{c.label}</td>
                  <td className="num">{fibreGrams(sub)}</td>
                  <td className="num">{fibreGrams(sub, servings)}</td>
                </tr>
                {types.map((t) => (
                  <tr key={t} className="fibre-type">
                    <td>{FIBRE_INFO[t].label}</td>
                    <td className="num">{fibreGrams(f[t])}</td>
                    <td className="num">{fibreGrams(f[t], servings)}</td>
                  </tr>
                ))}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
