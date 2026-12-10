import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { recipeNutrition } from '../../shared/nutrition';
import { cheapestStore, costRecipe } from '../../shared/pricing';
import { STORE_NAMES } from '../../shared/types';
import { Empty, FodmapDots, NutritionLine } from '../components';
import { dietClashes, FODMAP_MAX, INGREDIENT_MAP, RECIPE_FODMAPS, RECIPES, usePriceOptions, usePrices } from '../lib/data';
import { rand } from '../lib/format';
import { useAppState } from '../lib/store';

export default function RecipesPage() {
  const { settings } = useAppState();
  const { prices } = usePrices();
  const opts = usePriceOptions();
  const [q, setQ] = useState('');
  const [hideClashes, setHideClashes] = useState(true);

  const rows = useMemo(
    () =>
      RECIPES.map((r) => {
        const costs = costRecipe(r, INGREDIENT_MAP, prices, opts);
        const complete = Object.fromEntries(costs.filter((c) => !c.missing.length).map((c) => [c.store, c.total]));
        const best = cheapestStore(complete);
        const total = costs.find((c) => c.store === best)?.total;
        const ids = r.ingredients.map((i) => i.options[0].map((c) => c.ingredient)).flat();
        return { r, best, nutrition: recipeNutrition(r, INGREDIENT_MAP).perServing, perServing: total !== undefined ? total / r.servings : undefined, clashes: dietClashes(ids, settings.avoidTags, settings.avoidIngredients) };
      }),
    [prices, opts, settings],
  );

  const shown = rows
    .filter((x) => !hideClashes || x.clashes.length === 0)
    .filter((x) => !q || `${x.r.name} ${x.r.tags.join(' ')}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (a.perServing ?? 1e9) - (b.perServing ?? 1e9));
  const hidden = rows.filter((x) => x.clashes.length).length;

  return (
    <div className="page">
      <h1>Recipes</h1>
      <div className="row">
        <input type="search" placeholder="Search recipes or tags" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {hidden > 0 && (
        <label className="check small">
          <input type="checkbox" checked={hideClashes} onChange={(e) => setHideClashes(e.target.checked)} />
          Hide {hidden} recipe{hidden === 1 ? '' : 's'} that clash with my diet settings
        </label>
      )}
      {shown.length === 0 && <Empty>No recipes. Add YAML files to data/recipes/.</Empty>}
      <ul className="recipe-grid">
        {shown.map(({ r, best, perServing, nutrition, clashes }) => (
          <li key={r.id}>
            <Link to={`/recipes/${r.id}`} className="recipe-card">
              <div className="recipe-title">
                <div className="recipe-name">{r.name}</div>
                <FodmapDots f={RECIPE_FODMAPS.get(r.id)!} max={FODMAP_MAX} />
              </div>
              <div className="tags">
                {r.tags.map((t) => (
                  <span key={t} className="chip">
                    {t}
                  </span>
                ))}
              </div>
              <div className="recipe-cost">
                <strong>{rand(perServing)}</strong>
                <span className="muted small"> / serving{best ? ` at ${STORE_NAMES[best]}` : ' (no store has everything)'}</span>
              </div>
              <NutritionLine n={nutrition} />
              {clashes.length > 0 && <div className="warn small">Contains: {clashes.join(', ')}</div>}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
