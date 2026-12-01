import type { ReactNode } from 'react';
import { cheapestStore } from '../shared/pricing';
import type { StoreId } from '../shared/types';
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
