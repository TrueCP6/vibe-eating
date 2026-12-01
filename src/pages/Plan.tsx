import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { buildBasket, effectivePrice } from '../../shared/pricing';
import type { StoreId } from '../../shared/types';
import { STORE_NAMES, STORES } from '../../shared/types';
import { formatQty } from '../../shared/units';
import { Empty, StoreTotals } from '../components';
import { INGREDIENT_MAP, usePriceOptions, usePrices } from '../lib/data';
import { rand } from '../lib/format';
import { setState, useAppState } from '../lib/store';

export default function PlanPage() {
  const { plan, recipes } = useAppState();
  const { prices, loading } = usePrices();
  const opts = usePriceOptions();
  const [view, setView] = useState<StoreId | 'split'>('split');
  const [adding, setAdding] = useState('');

  const recipeById = useMemo(() => new Map(recipes.map((r) => [r.id, r])), [recipes]);
  const items = plan.filter((p) => recipeById.has(p.recipeId));

  const basket = useMemo(() => {
    const lines = items.flatMap((p) => {
      const r = recipeById.get(p.recipeId)!;
      return r.lines.map((line) => ({ line, scale: p.servings / r.servings }));
    });
    return buildBasket(lines, INGREDIENT_MAP, prices, opts);
  }, [items, recipeById, prices, opts]);

  const totals: Partial<Record<StoreId, number>> = {};
  const missing: Partial<Record<StoreId, number>> = {};
  for (const s of STORES) {
    let t = 0;
    let m = 0;
    for (const b of basket) {
      const v = b.perStore[s];
      if (v) t += v.cost;
      else m++;
    }
    if (basket.length && m < basket.length) {
      totals[s] = t;
      missing[s] = m;
    }
  }
  const split = basket.map((b) => {
    let best: StoreId | undefined;
    for (const s of STORES) if (b.perStore[s] && (!best || b.perStore[s]!.cost < b.perStore[best]!.cost)) best = s;
    return { b, best };
  });
  const splitTotal = split.reduce((a, x) => a + (x.best ? x.b.perStore[x.best]!.cost : 0), 0);

  const update = (i: number, servings: number) =>
    setState((s) => ({ ...s, plan: s.plan.map((p, j) => (j === i ? { ...p, servings: Math.max(1, servings) } : p)) }));
  const remove = (i: number) => setState((s) => ({ ...s, plan: s.plan.filter((_, j) => j !== i) }));
  const add = (id: string) => {
    const r = recipeById.get(id);
    if (r) setState((s) => ({ ...s, plan: [...s.plan, { recipeId: id, servings: r.servings }] }));
    setAdding('');
  };

  return (
    <div className="page">
      <h1>This week's plan</h1>
      <section className="card">
        {items.length === 0 && <p className="muted">Add recipes to see what the week costs at each store.</p>}
        <ul className="plan-list">
          {plan.map((p, i) => {
            const r = recipeById.get(p.recipeId);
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
          <select value={adding} onChange={(e) => add(e.target.value)} aria-label="Add a recipe">
            <option value="">+ Add a recipe…</option>
            {recipes.map((r) => (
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

      {basket.length > 0 && prices && (
        <>
          <h2>Basket cost (whole packs)</h2>
          <StoreTotals totals={totals} missing={missing} />
          <p className="muted small">
            Split across stores: <strong>{rand(splitTotal)}</strong> buying each item wherever it's cheapest.
          </p>

          <h2>Shopping list</h2>
          <div className="seg" role="tablist">
            <button className={view === 'split' ? 'on' : ''} onClick={() => setView('split')}>
              Cheapest mix
            </button>
            {STORES.map((s) => (
              <button key={s} className={view === s ? 'on' : ''} onClick={() => setView(s)}>
                {STORE_NAMES[s]}
              </button>
            ))}
          </div>
          <ul className="shop-list">
            {split.map(({ b, best }) => {
              const s = view === 'split' ? best : view;
              const e = s ? b.perStore[s] : undefined;
              return (
                <li key={b.ingredient.id}>
                  <div>
                    <strong>{b.ingredient.name}</strong>
                    <span className="muted"> · need {formatQty(b.baseQty, b.ingredient.unit)}</span>
                  </div>
                  {e && s ? (
                    <div className="shop-pick">
                      <span>
                        {e.packs} × {e.pick.product.url ? <a href={e.pick.product.url} target="_blank" rel="noreferrer">{e.pick.product.name}</a> : e.pick.product.name}
                        {view === 'split' && <span className={`chip store-${s}`}>{STORE_NAMES[s]}</span>}
                      </span>
                      <span className="price">
                        {rand(e.cost)}
                        <span className="muted small"> ({rand(effectivePrice(e.pick.product, opts))} ea)</span>
                      </span>
                    </div>
                  ) : (
                    <div className="muted small">Not found at {s ? STORE_NAMES[s] : 'any store'}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
