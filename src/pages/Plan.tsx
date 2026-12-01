import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { buildBaskets, effectivePrice } from '../../shared/pricing';
import type { StoreId } from '../../shared/types';
import { STORE_NAMES, STORES } from '../../shared/types';
import { formatQty } from '../../shared/units';
import { Empty, StoreTotals } from '../components';
import { INGREDIENT_MAP, RECIPE_MAP, RECIPES, usePriceOptions, usePrices } from '../lib/data';
import { rand } from '../lib/format';
import { setState, useAppState } from '../lib/store';

export default function PlanPage() {
  const { plan } = useAppState();
  const { prices, loading } = usePrices();
  const opts = usePriceOptions();
  const [view, setView] = useState<StoreId>('pnp');

  const entries = plan.flatMap((p) => {
    const recipe = RECIPE_MAP.get(p.recipeId);
    return recipe ? [{ recipe, servings: p.servings }] : [];
  });
  const baskets = useMemo(() => buildBaskets(entries, INGREDIENT_MAP, prices, opts), [entries, prices, opts]);
  const priced = baskets.filter((b) => b.lines.length);
  const basket = baskets.find((b) => b.store === view)!;

  const update = (i: number, servings: number) =>
    setState((s) => ({ ...s, plan: s.plan.map((p, j) => (j === i ? { ...p, servings: Math.max(1, servings) } : p)) }));
  const remove = (i: number) => setState((s) => ({ ...s, plan: s.plan.filter((_, j) => j !== i) }));
  const add = (id: string) => {
    const r = RECIPE_MAP.get(id);
    if (r) setState((s) => ({ ...s, plan: [...s.plan, { recipeId: id, servings: r.servings }] }));
  };

  return (
    <div className="page">
      <h1>This week's plan</h1>
      <section className="card">
        {entries.length === 0 && <p className="muted">Add recipes to see what the week costs at each store.</p>}
        <ul className="plan-list">
          {plan.map((p, i) => {
            const r = RECIPE_MAP.get(p.recipeId);
            if (!r) return null;
            return (
              <li key={i}>
                <Link to={`/recipes/${r.id}`}>{r.name}</Link>
                <div className="stepper" aria-label="servings">
                  <button onClick={() => update(i, p.servings - 1)} aria-label="fewer servings">−</button>
                  <span>{p.servings} serv.</span>
                  <button onClick={() => update(i, p.servings + 1)} aria-label="more servings">+</button>
                </div>
                <button className="link danger" onClick={() => remove(i)}>Remove</button>
              </li>
            );
          })}
        </ul>
        <div className="row">
          <select value="" onChange={(e) => add(e.target.value)} aria-label="Add a recipe">
            <option value="">+ Add a recipe…</option>
            {RECIPES.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
          {plan.length > 0 && (
            <button className="link danger" onClick={() => setState((s) => ({ ...s, plan: [] }))}>
              Clear plan
            </button>
          )}
        </div>
      </section>

      {loading && <p className="muted">Loading prices…</p>}
      {!loading && !prices && <Empty>No price data yet. Run the weekly scrape (see README).</Empty>}

      {entries.length > 0 && prices && (
        <>
          <h2>Basket cost (whole packs)</h2>
          <StoreTotals
            totals={Object.fromEntries(priced.map((b) => [b.store, b.total]))}
            missing={Object.fromEntries(baskets.map((b) => [b.store, b.missing.length]))}
            note={(s) => {
              const b = baskets.find((x) => x.store === s)!;
              return b.substituted ? <div className="muted small">{b.substituted} substitution{b.substituted === 1 ? '' : 's'}</div> : null;
            }}
          />

          <h2>Shopping list</h2>
          <div className="seg" role="tablist">
            {STORES.map((s) => (
              <button key={s} className={view === s ? 'on' : ''} onClick={() => setView(s)}>
                {STORE_NAMES[s]}
              </button>
            ))}
          </div>
          {basket.missing.length > 0 && <p className="warn small">Not available at {STORE_NAMES[view]}: {basket.missing.join(', ')}</p>}
          <ul className="shop-list">
            {basket.lines.map((l) => (
              <li key={l.ingredient.id}>
                <div>
                  <strong>{l.ingredient.name}</strong>
                  <span className="muted"> · need {formatQty(l.baseQty, l.ingredient.unit)}</span>
                </div>
                <div className="shop-pick">
                  <span>
                    {l.packs} × {l.pick.product.url ? <a href={l.pick.product.url} target="_blank" rel="noreferrer">{l.pick.product.name}</a> : l.pick.product.name}
                  </span>
                  <span className="price">
                    {rand(l.cost)}
                    <span className="muted small"> ({rand(effectivePrice(l.pick.product, opts))} ea)</span>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
