import { useState } from 'react';
import { cheapestStore, effectivePrice, ingredientBlacklistHit, matchesIngredient, pickProduct, pricePerBase, productBlacklistHit } from '../../shared/pricing';
import type { IngredientDef, StoreId } from '../../shared/types';
import { STORE_NAMES, STORES } from '../../shared/types';
import { unitPriceLabel } from '../../shared/units';
import { Empty } from '../components';
import { useCatalogue, useHistory, usePriceOptions, usePrices } from '../lib/data';
import { ago, rand } from '../lib/format';
import { setState, useAppState } from '../lib/store';

export default function PricesPage() {
  const { prices, loading } = usePrices();
  const history = useHistory();
  const opts = usePriceOptions();
  const { ingredients } = useCatalogue();
  const { settings } = useAppState();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string>();

  if (loading) return <p className="muted page">Loading prices…</p>;
  if (!prices) return <Empty>No price data yet. Run the weekly scrape (see README).</Empty>;

  const dates = Object.keys(history).sort();
  const prevDay = dates.length > 1 ? history[dates[dates.length - 2]] : undefined;

  const pin = (ing: IngredientDef, store: StoreId, productId?: string) =>
    setState((s) => {
      const pins = { ...s.pins, [ing.id]: { ...s.pins[ing.id] } };
      if (productId) pins[ing.id][store] = productId;
      else delete pins[ing.id][store];
      return { ...s, pins };
    });

  const wins: Partial<Record<StoreId, number>> = {};
  const rows = ingredients.filter((i) => !ingredientBlacklistHit(i, opts.blacklist) && (!q || i.name.toLowerCase().includes(q.toLowerCase()))).map((ing) => {
    const picks = Object.fromEntries(STORES.map((s) => [s, pickProduct(prices, ing, s, opts)]));
    const best = cheapestStore(Object.fromEntries(STORES.map((s) => [s, picks[s]?.perBase])));
    if (best) wins[best] = (wins[best] ?? 0) + 1;
    return { ing, picks, best };
  });

  return (
    <div className="page">
      <h1>Prices</h1>
      <div className="status-row">
        {STORES.map((s) => {
          const st = prices.stores[s];
          return (
            <div key={s} className={`status store-${s} ${st?.ok ? '' : 'bad'}`}>
              <strong>{STORE_NAMES[s]}</strong>
              <span className="small">{st?.ok ? `updated ${ago(st.scrapedAt)}` : st?.scrapedAt ? `failed; data from ${ago(st.scrapedAt)}` : 'no data'}</span>
              <span className="small muted">{st?.branch ? `stock: ${st.branch}${st.stockCheckedAt ? `, ${ago(st.stockCheckedAt)}` : ''}` : 'stock: not checked'}</span>
              <span className="small muted">cheapest on {wins[s] ?? 0} items</span>
            </div>
          );
        })}
      </div>
      <input type="search" placeholder="Filter ingredients" value={q} onChange={(e) => setQ(e.target.value)} />
      <p className="muted small">
        Price per kg / L / item for the cheapest matching product. {opts.usePromos ? 'Including' : 'Excluding'} loyalty-card promos. Tap a row to choose a
        different product.
      </p>
      <ul className="price-list">
        {rows.map(({ ing, picks, best }) => (
          <li key={ing.id} className={open === ing.id ? 'open' : ''}>
            <button className="price-row" onClick={() => setOpen(open === ing.id ? undefined : ing.id)} aria-expanded={open === ing.id}>
              <span className="ing-name">{ing.name}</span>
              {STORES.map((s) => {
                const p = picks[s];
                // The history is of lactose-free products, so ordinary dairy has nothing to compare with.
                const prev = !settings.lactoseFree && ing.regular ? undefined : prevDay?.[ing.id]?.[s];
                const change = p && prev ? (p.perBase - prev) / prev : 0;
                return (
                  <span key={s} className={`cell ${best === s ? 'best-cell' : ''}`}>
                    <span className="cell-store">{STORE_NAMES[s]}</span>
                    {p ? unitPriceLabel(p.perBase, ing.unit) : '–'}
                    {p?.pinned && <span title="pinned"> 📌</span>}
                    {Math.abs(change) >= 0.03 && <span className={change > 0 ? 'up' : 'down'}>{change > 0 ? ' ▲' : ' ▼'}</span>}
                  </span>
                );
              })}
            </button>
            {open === ing.id && (
              <div className="candidates">
                {STORES.map((s) => {
                  // Only products that count as this ingredient, are in stock and aren't blacklisted.
                  const matching = (prices.ingredients[ing.id]?.[s] ?? []).filter((p) => matchesIngredient(p, ing) && p.inStock !== false);
                  const list = matching.filter((p) => !productBlacklistHit(p, opts.blacklist));
                  const hidden = matching.length - list.length;
                  const chosen = picks[s]?.product.id;
                  return (
                    <div key={s} className="cand-store">
                      <h3>
                        {STORE_NAMES[s]}
                        {opts.pins[ing.id]?.[s] && (
                          <button className="link small" onClick={() => pin(ing, s)}>
                            reset to auto
                          </button>
                        )}
                      </h3>
                      {list.length === 0 && <p className="muted small">No matching products in stock.</p>}
                      {hidden > 0 && <p className="muted small">{hidden} blacklisted product{hidden > 1 ? 's' : ''} hidden.</p>}
                      <ul>
                        {list.map((p) => {
                          const per = pricePerBase(p, ing, opts);
                          return (
                            <li key={p.id} className={p.id === chosen ? 'chosen' : ''}>
                              <button className="link" onClick={() => pin(ing, s, p.id)} disabled={per === undefined} title={per === undefined ? 'Pack size unknown' : 'Use this product'}>
                                {p.id === chosen ? '●' : '○'}
                              </button>
                              <span className="grow">
                                {p.url ? (
                                  <a href={p.url} target="_blank" rel="noreferrer">
                                    {p.name}
                                  </a>
                                ) : (
                                  p.name
                                )}
                                {p.promo && <span className="chip promo">{p.promo}</span>}
                              </span>
                              <span className="num">
                                {rand(effectivePrice(p, opts))}
                                {p.wasPrice && <s className="muted small"> {rand(p.wasPrice)}</s>}
                              </span>
                              <span className="num muted small">{per !== undefined ? unitPriceLabel(per, ing.unit) : 'size?'}</span>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  );
                })}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
