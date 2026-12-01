import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { cheapestStore, costLines, storeTotals } from '../../shared/pricing';
import { STORE_NAMES } from '../../shared/types';
import { Empty } from '../components';
import { dietClashes, INGREDIENT_MAP, usePriceOptions, usePrices } from '../lib/data';
import { rand } from '../lib/format';
import { useAppState } from '../lib/store';

export default function RecipesPage() {
  const { recipes, settings } = useAppState();
  const { prices } = usePrices();
  const opts = usePriceOptions();
  const [q, setQ] = useState('');
  const [hideClashes, setHideClashes] = useState(true);

  const rows = useMemo(
    () =>
      recipes.map((r) => {
        const totals = storeTotals(costLines(r.lines, INGREDIENT_MAP, prices, opts));
        const complete = Object.fromEntries(totals.filter((t) => !t.missing.length).map((t) => [t.store, t.total]));
        const best = cheapestStore(complete) ?? cheapestStore(Object.fromEntries(totals.map((t) => [t.store, t.total])));
        const bestTotal = totals.find((t) => t.store === best);
        const clashes = dietClashes(r.lines.map((l) => l.ingredientId), settings.avoidTags, settings.avoidIngredients);
        return { r, best, perServing: bestTotal ? bestTotal.total / r.servings : undefined, clashes };
      }),
    [recipes, prices, opts, settings],
  );

  const shown = rows
    .filter((x) => !hideClashes || x.clashes.length === 0)
    .filter((x) => !q || `${x.r.name} ${x.r.tags.join(' ')}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (a.perServing ?? 1e9) - (b.perServing ?? 1e9));
  const hidden = rows.filter((x) => x.clashes.length).length;

  return (
    <div className="page">
      <div className="page-head">
        <h1>Recipes</h1>
        <Link className="btn" to="/recipes/new">
          New recipe
        </Link>
      </div>
      <div className="row">
        <input type="search" placeholder="Search recipes or tags" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {hidden > 0 && (
        <label className="check small">
          <input type="checkbox" checked={hideClashes} onChange={(e) => setHideClashes(e.target.checked)} />
          Hide {hidden} recipe{hidden === 1 ? '' : 's'} that clash with my diet settings
        </label>
      )}
      {shown.length === 0 && <Empty>No recipes yet.</Empty>}
      <ul className="recipe-grid">
        {shown.map(({ r, best, perServing, clashes }) => (
          <li key={r.id}>
            <Link to={`/recipes/${r.id}`} className="recipe-card">
              <div className="recipe-name">{r.name}</div>
              <div className="tags">
                {r.tags.map((t) => (
                  <span key={t} className="chip">
                    {t}
                  </span>
                ))}
              </div>
              <div className="recipe-cost">
                <strong>{rand(perServing)}</strong>
                <span className="muted small"> / serving{best ? ` at ${STORE_NAMES[best]}` : ''}</span>
              </div>
              {clashes.length > 0 && <div className="warn small">Contains: {clashes.join(', ')}</div>}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
