import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { recipeNutrition } from '../../shared/nutrition';
import { cheapestStore, costRecipe } from '../../shared/pricing';
import { FODMAP_DOT_ORDER, FODMAP_LABELS } from '../../shared/fodmap';
import type { Component } from '../../shared/recipes';
import { STORE_NAMES, STORES } from '../../shared/types';
import { RECIPE_UNITS, scaledAmount } from '../../shared/units';
import { Empty, FodmapDots, fodmapColour, NutritionLine, StoreTotals } from '../components';
import { dietClashes, FODMAP_MAX, INGREDIENT_MAP, RECIPE_FODMAPS, RECIPE_MAP, usePriceOptions, usePrices } from '../lib/data';
import { rand } from '../lib/format';
import { setState, useAppState } from '../lib/store';

const fmt = (c: Component, scale: number) => {
  const ing = INGREDIENT_MAP.get(c.ingredient);
  const amount = scaledAmount(c.amount, c.unit, scale, ing);
  const raw = c.amount * scale;
  const rounded = Math.abs(amount - raw) > 1e-9 ? ` [rounded up from ${+raw.toFixed(2)}]` : '';
  return `${+amount.toFixed(2)} ${RECIPE_UNITS[c.unit]?.label ?? c.unit} ${ing?.name ?? c.ingredient}${c.note ? ` (${c.note})` : ''}${rounded}`;
};

export default function RecipeDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const { settings } = useAppState();
  const { prices } = usePrices();
  const opts = usePriceOptions();
  const recipe = id ? RECIPE_MAP.get(id) : undefined;
  const [servings, setServings] = useState(recipe?.servings ?? 1);
  const costs = useMemo(() => (recipe ? costRecipe(recipe, INGREDIENT_MAP, prices, opts, servings) : []), [recipe, prices, opts, servings]);
  const nutrition = useMemo(() => (recipe ? recipeNutrition(recipe, INGREDIENT_MAP) : undefined), [recipe]);
  if (!recipe || !nutrition) return <Empty>Recipe not found.</Empty>;

  const scale = servings / recipe.servings;
  const ids = recipe.ingredients.flatMap((i) => i.options[0].map((c) => c.ingredient));
  const clashes = dietClashes(ids, settings.avoidTags, settings.avoidIngredients);
  const fodmaps = RECIPE_FODMAPS.get(recipe.id)!;
  const partial = FODMAP_DOT_ORDER.filter((k) => fodmaps[k].unknown.length).map((k) => `${FODMAP_LABELS[k]} unknown for ${fodmaps[k].unknown.join(', ')}`);

  return (
    <div className="page">
      <div className="page-head">
        <h1>{recipe.name}</h1>
        <button
          className="btn"
          onClick={() => {
            setState((s) => ({ ...s, plan: [...s.plan, { recipeId: recipe.id, servings }] }));
            nav('/basket');
          }}
        >
          Add to basket
        </button>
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

      <h2>Per serving</h2>
      <NutritionLine n={nutrition.perServing} full />
      <p className="muted small">
        From USDA FoodData Central values per ingredient, for the recipe as written ({recipe.servings} serving{recipe.servings === 1 ? '' : 's'}; first choices, not
        substitutions{recipe.ingredients.some((i) => i.optional) ? ', without optional extras' : ''}).
        {nutrition.missing.length > 0 && ` Not counted: ${nutrition.missing.join(', ')}.`}
      </p>

      <h3>FODMAPs per serving</h3>
      <FodmapDots f={fodmaps} max={FODMAP_MAX} labelled />
      <p className="muted small">
        Colour runs from none
        <span className="fodmap-scale" style={{ background: `linear-gradient(to right, ${[0, 0.25, 0.5, 0.75, 1].map(fodmapColour).join(', ')})` }} />
        to the most of each FODMAP in any one recipe, not to recommended limits.
        {partial.length > 0 && ` A dashed ring and "≥" mean some values are unknown, so the amount is at least that: ${partial.join('; ')}.`}
      </p>

      <h2>Cost of ingredients used</h2>
      <StoreTotals
        totals={Object.fromEntries(costs.filter((c) => c.missing.length < recipe.ingredients.length).map((c) => [c.store, c.total]))}
        missing={Object.fromEntries(costs.map((c) => [c.store, c.missing.length]))}
        note={(s) => {
          const c = costs.find((x) => x.store === s)!;
          return c.substituted ? <div className="muted small">{c.substituted} substitution{c.substituted === 1 ? '' : 's'}</div> : null;
        }}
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
            {recipe.ingredients.map((item, i) => {
              const best = cheapestStore(Object.fromEntries(costs.map((c) => [c.store, c.items[i]?.cost])));
              return (
                <tr key={i}>
                  <td>
                    <div>{item.options[0].map((c) => fmt(c, scale)).join(' + ')}</div>
                    {item.options.slice(1).map((opt, o) => (
                      <div key={o} className="muted small">
                        sub {o + 1}: {opt.map((c) => fmt(c, scale)).join(' + ')}
                      </div>
                    ))}
                    {item.note && <div className="muted small">{item.note}</div>}
                  </td>
                  {costs.map((c) => {
                    const r = c.items[i];
                    return (
                      <td key={c.store} className={`num ${best === c.store ? 'best-cell' : ''}`} title={r?.components.map((x) => x.pick.product.name).join(', ')}>
                        {rand(r?.cost)}
                        {r && r.optionIndex > 0 && <div className="small warn-text">sub {r.optionIndex}</div>}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <h2>Instructions</h2>
      <ol className="method">
        {recipe.instructions.map((s, i) => (
          <li key={i}>{s}</li>
        ))}
      </ol>
      {recipe.notes && <p className="muted">{recipe.notes}</p>}
    </div>
  );
}
