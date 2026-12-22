import { useState } from 'react';
import { Link } from 'react-router-dom';
import { STORE_NAMES } from '../../shared/types';
import { Empty, FodmapDots, NutritionLine } from '../components';
import { useCheapestRecipes } from '../lib/data';
import { rand } from '../lib/format';
import { useAppState } from '../lib/store';

export default function RecipesPage() {
  const { settings } = useAppState();
  const { recipes, fodmapMax } = useCheapestRecipes();
  const [q, setQ] = useState('');

  const shown = recipes
    .filter((x) => !q || `${x.recipe.name} ${x.recipe.tags.join(' ')}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (a.perServing ?? 1e9) - (b.perServing ?? 1e9));

  return (
    <div className="page">
      <h1>Recipes</h1>
      <div className="row">
        <input type="search" placeholder="Search recipes or tags" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {shown.length === 0 && <Empty>No recipes. Add YAML files to data/recipes/.</Empty>}
      <ul className="recipe-grid">
        {shown.map(({ recipe: r, store, perServing, nutrition, fodmaps }) => (
          <li key={r.id}>
            <Link to={`/recipes/${r.id}`} className="recipe-card">
              <div className="recipe-title">
                <div className="recipe-name">{r.name}</div>
                {settings.showFodmaps && <FodmapDots f={fodmaps} max={fodmapMax} />}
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
                <span className="muted small"> / serving{store ? ` at ${STORE_NAMES[store]}` : ' (no store has everything)'}</span>
              </div>
              <NutritionLine n={nutrition} />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
