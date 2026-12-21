import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { recipeNutrition } from '../../shared/nutrition';
import { cheapestStore, costRecipe } from '../../shared/pricing';
import { STORE_NAMES } from '../../shared/types';
import { Empty, FodmapDots, NutritionLine } from '../components';
import { RECIPES, useCatalogue, usePriceOptions, usePrices } from '../lib/data';
import { rand } from '../lib/format';
import { useAppState } from '../lib/store';

export default function RecipesPage() {
  const { settings } = useAppState();
  const { prices } = usePrices();
  const opts = usePriceOptions();
  const { ingredientMap, recipeFodmaps, fodmapMax } = useCatalogue();
  const [q, setQ] = useState('');

  const rows = useMemo(
    () =>
      RECIPES.map((r) => {
        const costs = costRecipe(r, ingredientMap, prices, opts);
        const complete = Object.fromEntries(costs.filter((c) => !c.missing.length).map((c) => [c.store, c.total]));
        const best = cheapestStore(complete);
        const total = costs.find((c) => c.store === best)?.total;
        return { r, best, nutrition: recipeNutrition(r, ingredientMap).perServing, perServing: total !== undefined ? total / r.servings : undefined };
      }),
    [prices, opts, ingredientMap],
  );

  const shown = rows
    .filter((x) => !q || `${x.r.name} ${x.r.tags.join(' ')}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (a.perServing ?? 1e9) - (b.perServing ?? 1e9));

  return (
    <div className="page">
      <h1>Recipes</h1>
      <div className="row">
        <input type="search" placeholder="Search recipes or tags" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {shown.length === 0 && <Empty>No recipes. Add YAML files to data/recipes/.</Empty>}
      <ul className="recipe-grid">
        {shown.map(({ r, best, perServing, nutrition }) => (
          <li key={r.id}>
            <Link to={`/recipes/${r.id}`} className="recipe-card">
              <div className="recipe-title">
                <div className="recipe-name">{r.name}</div>
                {settings.showFodmaps && <FodmapDots f={recipeFodmaps.get(r.id)!} max={fodmapMax} />}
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
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
