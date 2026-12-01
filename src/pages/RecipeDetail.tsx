import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { cheapestStore, costLines, pickProduct, storeTotals } from '../../shared/pricing';
import { STORE_NAMES, STORES } from '../../shared/types';
import { RECIPE_UNITS } from '../../shared/units';
import { Empty, StoreTotals } from '../components';
import { dietClashes, INGREDIENT_MAP, usePriceOptions, usePrices } from '../lib/data';
import { rand } from '../lib/format';
import { setState, useAppState } from '../lib/store';

export default function RecipeDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const { recipes, settings } = useAppState();
  const { prices } = usePrices();
  const opts = usePriceOptions();
  const recipe = recipes.find((r) => r.id === id);
  const [servings, setServings] = useState(recipe?.servings ?? 1);

  const costs = useMemo(
    () => (recipe ? costLines(recipe.lines, INGREDIENT_MAP, prices, opts, servings / recipe.servings) : []),
    [recipe, prices, opts, servings],
  );
  if (!recipe) return <Empty>Recipe not found.</Empty>;

  const totals = storeTotals(costs);
  const clashes = dietClashes(recipe.lines.map((l) => l.ingredientId), settings.avoidTags, settings.avoidIngredients);

  return (
    <div className="page">
      <div className="page-head">
        <h1>{recipe.name}</h1>
        <div className="row">
          <Link className="btn ghost" to={`/recipes/${recipe.id}/edit`}>
            Edit
          </Link>
          <button
            className="btn"
            onClick={() => {
              setState((s) => ({ ...s, plan: [...s.plan, { recipeId: recipe.id, servings }] }));
              nav('/plan');
            }}
          >
            Add to plan
          </button>
        </div>
      </div>
      {clashes.length > 0 && <p className="warn">Clashes with your diet settings: {clashes.join(', ')}</p>}
      <div className="row">
        <span className="muted">Servings</span>
        <div className="stepper">
          <button onClick={() => setServings((s) => Math.max(1, s - 1))} aria-label="fewer servings">−</button>
          <span>{servings}</span>
          <button onClick={() => setServings((s) => s + 1)} aria-label="more servings">+</button>
        </div>
      </div>

      <h2>Cost of ingredients used</h2>
      <StoreTotals
        totals={Object.fromEntries(totals.filter((t) => t.missing.length < costs.length).map((t) => [t.store, t.total]))}
        missing={Object.fromEntries(totals.map((t) => [t.store, t.missing.length]))}
        note={(s) => <div className="muted small">{rand((totals.find((t) => t.store === s)?.total ?? 0) / servings)} / serving</div>}
      />

      <div className="table-wrap">
        <table className="cost-table">
          <thead>
            <tr>
              <th>Ingredient</th>
              {STORES.map((s) => (
                <th key={s} className="num">
                  {STORE_NAMES[s]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {costs.map((c, i) => {
              const best = cheapestStore(c.used);
              const u = RECIPE_UNITS[c.line.unit];
              return (
                <tr key={i}>
                  <td>
                    <div>{c.ingredient?.name ?? `Unknown: ${c.line.ingredientId}`}</div>
                    <div className="muted small">
                      {+(c.line.amount * (servings / recipe.servings)).toFixed(2)} {u?.label ?? c.line.unit}
                      {c.line.note ? ` · ${c.line.note}` : ''}
                    </div>
                  </td>
                  {STORES.map((s) => {
                    const pick = c.ingredient ? pickProduct(prices, c.ingredient, s, opts) : undefined;
                    return (
                      <td key={s} className={`num ${best === s ? 'best-cell' : ''}`} title={pick?.product.name}>
                        {rand(c.used[s])}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {recipe.method && (
        <>
          <h2>Method</h2>
          <p className="method">{recipe.method}</p>
        </>
      )}
    </div>
  );
}
