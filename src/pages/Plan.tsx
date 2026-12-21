import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { PurchaseComparison } from '../../shared/optimizer';
import { recipeNutrition, scaleNutrients, sumNutrients } from '../../shared/nutrition';
import { comparePurchases } from '../../shared/optimizer';
import { effectivePrice } from '../../shared/pricing';
import { STORE_NAMES, STORES } from '../../shared/types';
import type { IngredientDef } from '../../shared/types';
import { formatQty, recipeQtyToBase, roundUpBase } from '../../shared/units';
import { Empty, NutritionLine } from '../components';
import { RECIPE_MAP, RECIPES, useCatalogue, usePriceOptions, usePrices } from '../lib/data';
import { ago, rand } from '../lib/format';
import { getHighs, STORE_TERMS } from '../lib/solver';
import { setState, useAppState } from '../lib/store';

/** "800 g", "1.2 L", "2" (items); "–" if a recipe unit can't be converted. */
const needLabel = (qty: number, ing: IngredientDef) => (qty > 0 ? formatQty(qty, ing.unit) : '–');

/** Basket: meals with servings; the optimiser runs over the whole basket at once. */
export default function BasketPage() {
  const { plan, have } = useAppState();
  const haveSet = useMemo(() => new Set(have), [have]);
  const { prices, loading } = usePrices();
  const opts = usePriceOptions();
  const { ingredientMap } = useCatalogue();
  const [result, setResult] = useState<PurchaseComparison>();
  const [error, setError] = useState<string>();
  const [solving, setSolving] = useState(false);

  const entries = useMemo(
    () =>
      plan.flatMap((p) => {
        const recipe = RECIPE_MAP.get(p.recipeId);
        return recipe ? [{ recipe, servings: p.servings }] : [];
      }),
    [plan],
  );

  // Ingredients the basket could use, with the total needed: what the recipes call for, then substitutes only.
  const tickable = useMemo(() => {
    const main = new Map<string, number>();
    const subs = new Map<string, number>();
    for (const { recipe, servings } of entries)
      for (const item of recipe.ingredients) {
        if (item.optional) continue;
        item.options.forEach((option, o) =>
          option.forEach((c) => {
            const ing = ingredientMap.get(c.ingredient);
            const raw = ing && recipeQtyToBase(c.amount * (servings / recipe.servings), c.unit, ing);
            const target = o === 0 ? main : subs;
            target.set(c.ingredient, (target.get(c.ingredient) ?? 0) + (raw ? roundUpBase(raw, ing) : 0));
          }),
        );
      }
    const list = (m: Map<string, number>) =>
      [...m].flatMap(([id, qty]) => {
        const ingredient = ingredientMap.get(id);
        return ingredient ? [{ ingredient, qty }] : [];
      }).sort((a, b) => a.ingredient.name.localeCompare(b.ingredient.name));
    return { main: list(main), subs: list(new Map([...subs].filter(([id]) => !main.has(id)))) };
  }, [entries, ingredientMap]);
  const toggleHave = (id: string) => setState((s) => ({ ...s, have: s.have.includes(id) ? s.have.filter((x) => x !== id) : [...s.have, id] }));
  const haveInBasket = [...tickable.main, ...tickable.subs].filter((i) => haveSet.has(i.ingredient.id)).length;

  useEffect(() => {
    if (!prices || !entries.length) {
      setResult(undefined);
      return;
    }
    let cancelled = false;
    setSolving(true);
    getHighs()
      .then((highs) => comparePurchases(entries, ingredientMap, prices, opts, STORE_TERMS, highs, haveSet))
      .then((r) => !cancelled && (setResult(r), setError(undefined)))
      .catch((e: Error) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setSolving(false));
    return () => {
      cancelled = true;
    };
  }, [entries, ingredientMap, prices, opts, haveSet]);

  const update = (i: number, servings: number) =>
    setState((s) => ({ ...s, plan: s.plan.map((p, j) => (j === i ? { ...p, servings: Math.max(1, servings) } : p)) }));
  const remove = (i: number) => setState((s) => ({ ...s, plan: s.plan.filter((_, j) => j !== i) }));
  const add = (id: string) => {
    const r = RECIPE_MAP.get(id);
    if (r) setState((s) => ({ ...s, plan: [...s.plan, { recipeId: id, servings: r.servings }] }));
  };

  const best = result?.best;
  const subs = best?.assignments.filter((a) => a.optionIndex > 0) ?? [];

  return (
    <div className="page">
      <h1>Basket</h1>
      <section className="card">
        {entries.length === 0 && <p className="muted">Add meals for the week. The cheapest way to order everything is worked out across the whole basket.</p>}
        <ul className="plan-list">
          {plan.map((p, i) => {
            const r = RECIPE_MAP.get(p.recipeId);
            if (!r) return null;
            return (
              <li key={i}>
                <div className="plan-name">
                  <Link to={`/recipes/${r.id}`}>{r.name}</Link>
                  <NutritionLine n={recipeNutrition(r, ingredientMap).perServing} suffix=" per serving" />
                </div>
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
        {entries.length > 0 && (
          <p className="small">
            Whole basket:{' '}
            <NutritionLine
              inline
              n={sumNutrients(entries.map(({ recipe, servings }) => scaleNutrients(recipeNutrition(recipe, ingredientMap).perServing, servings)))}
            />
          </p>
        )}
        <div className="row">
          <select value="" onChange={(e) => add(e.target.value)} aria-label="Add a meal">
            <option value="">+ Add a meal…</option>
            {RECIPES.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
          {plan.length > 0 && (
            <button className="link danger" onClick={() => setState((s) => ({ ...s, plan: [] }))}>
              Empty basket
            </button>
          )}
        </div>
      </section>

      {entries.length > 0 && (
        <section className="card">
          <h2>Already have</h2>
          <p className="muted small">Amounts are for the whole basket. Tick what you have enough of at home; it won't be bought and the cheapest order is worked out again.</p>
          <div className="have-list">
            {tickable.main.map(({ ingredient: i, qty }) => (
              <label key={i.id} className="have-item">
                <input type="checkbox" checked={haveSet.has(i.id)} onChange={() => toggleHave(i.id)} />
                <span className="have-name">{i.name}</span>
                <span className="have-qty">{needLabel(qty, i)}</span>
              </label>
            ))}
          </div>
          {tickable.subs.length > 0 && (
            <>
              <h3 className="small muted">Substitutes</h3>
              <div className="have-list">
                {tickable.subs.map(({ ingredient: i, qty }) => (
                  <label key={i.id} className="have-item">
                    <input type="checkbox" checked={haveSet.has(i.id)} onChange={() => toggleHave(i.id)} />
                    <span className="have-name">{i.name}</span>
                    <span className="have-qty">{needLabel(qty, i)}</span>
                  </label>
                ))}
              </div>
            </>
          )}
          {haveInBasket > 0 && (
            <button className="link danger" onClick={() => setState((s) => ({ ...s, have: [] }))}>
              Untick all
            </button>
          )}
        </section>
      )}

      {loading && <p className="muted">Loading prices…</p>}
      {!loading && !prices && <Empty>No price data yet. Run the weekly scrape (see README).</Empty>}
      {error && <p className="warn">Couldn't optimise: {error}</p>}
      {solving && !result && <p className="muted">Finding the cheapest way to order…</p>}

      {best && entries.length > 0 && (
        <>
          <h2>Cheapest way to order</h2>
          {best.feasible ? (
            <div className="card">
              <div className="store-amount">{rand(best.total)}</div>
              <p className="used-cost">
                Ingredients these meals use: <strong>{rand(best.usedCost)}</strong>
                {best.orders.some((o) => o.lines.some((l) => l.usedCost < l.cost - 0.005)) && (
                  <span className="muted small">
                    {' '}
                    · {rand(best.orders.reduce((a, o) => a + o.subtotal - o.usedCost, 0))} of bulk pantry items left over
                  </span>
                )}
              </p>
              <p className="muted small">
                {best.orders.map((o) => STORE_NAMES[o.store]).join(' + ')} · groceries {rand(best.orders.reduce((a, o) => a + o.subtotal, 0))} · delivery{' '}
                {rand(best.orders.reduce((a, o) => a + o.deliveryFee, 0))}
                {best.orders.some((o) => o.topUp > 0) && ` · top-up to minimum order ${rand(best.orders.reduce((a, o) => a + o.topUp, 0))}`}
              </p>
            </div>
          ) : (
            <p className="warn">No combination of stores can take this order (check minimum orders and item limits).</p>
          )}

          <p className="muted small">
            Out-of-stock products are skipped. Stock:{' '}
            {STORES.map((s) => {
              const st = prices?.stores[s];
              return `${STORE_NAMES[s]} ${st?.branch ? `(${st.branch}${st.stockCheckedAt ? `, ${ago(st.stockCheckedAt)}` : ''})` : '(not checked)'}`;
            }).join(' · ')}
          </p>

          <p className="muted small">
            Stores are chosen on what the meals use: pantry items that keep (oil, rice, spices…) come in the best-value pack, and only the amount used
            counts towards the choice. The total above is what you pay.
          </p>

          <h3>Compared with one store only</h3>
          <div className="store-totals">
            {STORES.map((s) => {
              const p = result!.singleStore[s];
              const o = p.orders[0];
              const noData = !prices?.stores[s]?.scrapedAt;
              return (
                <div key={s} className={`store-total store-${s}`}>
                  <div className="store-name">{STORE_NAMES[s]}</div>
                  <div className="store-amount">{noData || !o ? '–' : rand(p.total)}</div>
                  {noData && <div className="missing">No prices yet</div>}
                  {!noData && p.unavailable.length > 0 && <div className="missing">{p.unavailable.length} item{p.unavailable.length === 1 ? '' : 's'} not stocked</div>}
                  {o && <div className="muted small">meals use {rand(p.usedCost)}</div>}
                  {o && <div className="muted small">incl. {rand(o.deliveryFee)} delivery</div>}
                </div>
              );
            })}
          </div>

          {best.unavailable.length > 0 && <p className="warn small">Not available at any store: {best.unavailable.join(', ')}</p>}
          {subs.length > 0 && (
            <p className="muted small">
              Substitutions: {subs.map((a) => `${a.item} in ${a.recipe} (option ${a.optionIndex + 1} at ${STORE_NAMES[a.store]})`).join('; ')}
            </p>
          )}

          {best.orders.map((o) => (
            <section key={o.store}>
              <h2>
                {STORE_NAMES[o.store]} order · {rand(o.total)}
              </h2>
              <p className="muted small">
                {STORE_TERMS[o.store].service}: groceries {rand(o.subtotal)} + delivery {rand(o.deliveryFee)}
                {o.topUp > 0 && ` + add ${rand(o.topUp)} of other groceries to reach the ${rand(STORE_TERMS[o.store].minOrder)} minimum`}
              </p>
              <ul className="shop-list">
                {o.lines.map((l) => (
                  <li key={`${l.ingredient.id}-${l.pick.product.id}`}>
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
            </section>
          ))}
        </>
      )}
    </div>
  );
}
