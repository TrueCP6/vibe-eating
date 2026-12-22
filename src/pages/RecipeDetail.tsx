import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { posteriorModel, priorModel, timeQuartiles } from '../../shared/cookTime';
import { recipeNutrition } from '../../shared/nutrition';
import { cheapestStore, costRecipe } from '../../shared/pricing';
import { FODMAP_DOT_ORDER, FODMAP_FIELDS, FODMAP_LABELS, recipeFodmapSources, unmeasuredFodmaps } from '../../shared/fodmap';
import { FIBRE_INFO, FIBRE_TYPES, FODMAP_TYPES, recipeFibreSources, sumFibre } from '../../shared/fibre';
import type { Component } from '../../shared/recipes';
import type { IngredientDef } from '../../shared/types';
import { STORE_NAMES, STORES } from '../../shared/types';
import { RECIPE_UNITS, scaledAmount } from '../../shared/units';
import { Empty, FibreTable, FodmapDots, NutritionLine, StoreTotals } from '../components';
import { CookModeToggle } from '../lib/cookMode';
import { FIBRE_FILE, RECIPE_FIBRE, RECIPE_MAP, useCatalogue, useCheapestRecipes, usePriceOptions, usePrices } from '../lib/data';
import { rand } from '../lib/format';
import { setState, useAppState } from '../lib/store';

const formatComponent = (c: Component, scale: number, ingredientMap: Map<string, IngredientDef>) => {
  const ing = ingredientMap.get(c.ingredient);
  const amount = scaledAmount(c.amount, c.unit, scale, ing);
  const raw = c.amount * scale;
  const rounded = Math.abs(amount - raw) > 1e-9 ? ` [rounded up from ${+raw.toFixed(2)}]` : '';
  return `${+amount.toFixed(2)} ${RECIPE_UNITS[c.unit]?.label ?? c.unit} ${ing?.name ?? c.ingredient}${c.note ? ` (${c.note})` : ''}${rounded}`;
};

const minutes = (m: number) => {
  const r = Math.round(m);
  return r < 60 ? `${r} min` : `${Math.floor(r / 60)} h${r % 60 ? ` ${r % 60} min` : ''}`;
};
const minutesRange = (a: number, b: number) => (Math.round(b) < 60 ? `${Math.round(a)}–${Math.round(b)} min` : `${minutes(a)} – ${minutes(b)}`);
const today = () => new Date().toLocaleDateString('en-CA'); // yyyy-mm-dd, local time

/** A reference without its method notes: everything up to the DOI (and PMC id). */
const citation = (ref: string) => ref.match(/^.*?doi:\S+?(?=\.?(\s|$))(\s\(PMC\d+\))?/)?.[0] ?? ref;

export default function RecipeDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const { settings, cookLog } = useAppState();
  const { prices } = usePrices();
  const opts = usePriceOptions();
  const { ingredientMap, fodmapFile, recipeFodmaps } = useCatalogue();
  const { fodmapMax } = useCheapestRecipes();
  const fmt = (c: Component, scale: number) => formatComponent(c, scale, ingredientMap);
  const recipe = id ? RECIPE_MAP.get(id) : undefined;
  const [servings, setServings] = useState(recipe?.servings ?? 1);
  const [logServings, setLogServings] = useState('');
  const [logMinutes, setLogMinutes] = useState('');
  const log = (recipe && cookLog?.[recipe.id]) ?? [];
  const timeModel = useMemo(() => (recipe?.time ? posteriorModel(priorModel(recipe.time, recipe.servings), log) : undefined), [recipe, log]);
  const costs = useMemo(() => (recipe ? costRecipe(recipe, ingredientMap, prices, opts, servings) : []), [recipe, ingredientMap, prices, opts, servings]);
  const nutrition = useMemo(() => (recipe ? recipeNutrition(recipe, ingredientMap) : undefined), [recipe, ingredientMap]);
  if (!recipe || !nutrition) return <Empty>Recipe not found.</Empty>;

  const scale = servings / recipe.servings;
  const quartiles = timeModel && timeQuartiles(timeModel, servings);
  const addLog = () => {
    const n = Number(logServings || servings);
    const k = Number(logMinutes);
    if (!(n > 0 && k > 0)) return;
    setState((s) => ({ ...s, cookLog: { ...s.cookLog, [recipe.id]: [...(s.cookLog?.[recipe.id] ?? []), { servings: n, minutes: k, date: today() }] } }));
    setLogServings('');
    setLogMinutes('');
  };
  const removeLog = (i: number) =>
    setState((s) => ({ ...s, cookLog: { ...s.cookLog, [recipe.id]: (s.cookLog?.[recipe.id] ?? []).filter((_, j) => j !== i) } }));
  const fodmaps = recipeFodmaps.get(recipe.id)!;
  // With the dots hidden, the fructans and GOS still count towards the fibre, so their sources stay.
  const fodmapSources = recipeFodmapSources(recipe, fodmapFile, settings.showFodmaps ? FODMAP_FIELDS : FODMAP_TYPES).filter((r) => r !== 'composition');
  const fibre = RECIPE_FIBRE.get(recipe.id)!;
  const fibreTotal = sumFibre(fibre);
  const fibreSources = recipeFibreSources(recipe, FIBRE_FILE).filter((r) => r !== 'composition' && r !== 'fodmap' && r !== 'split');
  const fibrePartial = FIBRE_TYPES.filter((t) => fibre[t].unknown.length).map((t) => `${FIBRE_INFO[t].label} unknown for ${fibre[t].unknown.join(', ')}`);
  const unmeasured = unmeasuredFodmaps(recipe, ingredientMap, fodmapFile);
  const partial = FODMAP_DOT_ORDER.filter((k) => fodmaps[k].unknown.length).map((k) => `${FODMAP_LABELS[k]} unknown for ${fodmaps[k].unknown.join(', ')}`);

  return (
    <div className="page">
      <div className="page-head">
        <h1>{recipe.name}</h1>
        <CookModeToggle />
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
      <div className="row">
        <span className="muted">Servings</span>
        <div className="stepper">
          <button onClick={() => setServings((s) => Math.max(1, s - 1))} aria-label="fewer servings">−</button>
          <span>{servings}</span>
          <button onClick={() => setServings((s) => s + 1)} aria-label="more servings">+</button>
        </div>
      </div>
      {quartiles && (
        <div className="row">
          <span className="muted">Time (Q1–Q3)</span>
          <strong>{minutesRange(quartiles.q1, quartiles.q3)}</strong>
        </div>
      )}

      <h2>Per serving</h2>
      <NutritionLine n={nutrition.perServing} full suffix={` · ${fibreTotal.unknown.length ? '≥ ' : ''}${Math.round(fibreTotal.g)} g fibre`} />
      {settings.showFodmaps && (
        <>
          <h3>FODMAPs per serving</h3>
          <FodmapDots f={fodmaps} max={fodmapMax} labelled />
        </>
      )}
      <h2>Cost of ingredients used</h2>
      <StoreTotals
        totals={Object.fromEntries(costs.filter((c) => c.missing.length < recipe.ingredients.length).map((c) => [c.store, c.total]))}
        missing={Object.fromEntries(costs.map((c) => [c.store, c.missing.length]))}
        note={(s) => {
          const c = costs.find((x) => x.store === s)!;
          return c.substituted ? <div className="warn-text small">{c.substituted} substitution{c.substituted === 1 ? '' : 's'}</div> : null;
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

      <h2>Times cooked</h2>
      <form
        className="row cook-log-form"
        onSubmit={(e) => {
          e.preventDefault();
          addLog();
        }}
      >
        <input type="number" min="1" step="any" inputMode="decimal" placeholder={String(servings)} value={logServings} onChange={(e) => setLogServings(e.target.value)} aria-label="servings cooked" />
        <span className="muted">servings in</span>
        <input type="number" min="1" step="any" inputMode="numeric" value={logMinutes} onChange={(e) => setLogMinutes(e.target.value)} aria-label="minutes taken" required />
        <span className="muted">min</span>
        <button className="btn" type="submit">
          Log
        </button>
      </form>
      {log.length > 0 && (
        <ul className="cook-log">
          {log.map((o, i) => (
            <li key={i}>
              <span className="muted">{o.date}</span> {o.servings} serving{o.servings === 1 ? '' : 's'} in {minutes(o.minutes)}
              <button className="link-btn" onClick={() => removeLog(i)} aria-label="delete this time">
                ×
              </button>
            </li>
          ))}
        </ul>
      )}

      <h2>Fibre</h2>
      <FibreTable f={fibre} servings={servings} />

      <footer className="sources muted small">
        <p>
          Nutrition{settings.showFodmaps && ' and FODMAPs'} {settings.showFodmaps ? 'are' : 'is'} per serving of the recipe as written ({recipe.servings} serving{recipe.servings === 1 ? '' : 's'}; first choices
          {recipe.ingredients.some((i) => i.optional) ? ', without optional extras' : ''}).
          {nutrition.missing.length > 0 && ` Nutrition leaves out ${nutrition.missing.join(', ')}.`}
          {settings.showFodmaps && ' FODMAP amounts are a lower and an upper bound.'}
          {settings.showFodmaps && unmeasured.length > 0 && ` No measurement was found for some FODMAPs in ${unmeasured.join(', ')}, so those upper bounds are the most there is room for and usually far too high.`}
          {settings.showFodmaps && partial.length > 0 && ` "≥" marks a FODMAP amount that is a lower bound: ${partial.join('; ')}.`}
          {fibrePartial.length > 0 && ` "≥" marks a fibre amount that is a lower bound: ${fibrePartial.join('; ')}.`}
        </p>
        {recipe.time && (
          <p>
            Time: prep {recipe.time.prep} min, cook {recipe.time.cook} min, total {recipe.time.total} min for {recipe.servings} servings, {recipe.time.estimated ? 'estimated from the method' : 'as published'}
            {!recipe.time.estimated && recipe.source?.startsWith('http') ? (
              <>
                {' '}
                (<a href={recipe.source}>{new URL(recipe.source).hostname.replace(/^www\./, '')}</a>)
              </>
            ) : null}
            , updated by {log.length} logged time{log.length === 1 ? '' : 's'}.
          </p>
        )}
        <p>Nutrition: USDA FoodData Central, SR Legacy (2018).</p>
        <p>Fibre: fructans and GOS as {settings.showFodmaps ? 'for FODMAPs' : 'listed below'}, plus:</p>
        <ul>
          {fibreSources.map((r) => (
            <li key={r}>{r === 'usda' ? 'USDA FoodData Central, SR Legacy (2018), total dietary fibre.' : FIBRE_FILE.references[r]}</li>
          ))}
        </ul>
        <p>{settings.showFodmaps ? 'FODMAPs' : 'Fructans and GOS'}:</p>
        <ul>
          {fodmapSources.map((r) => (
            <li key={r}>{r === 'usda' ? 'USDA FoodData Central, SR Legacy (2018).' : citation(fodmapFile.references[r])}</li>
          ))}
        </ul>
      </footer>
    </div>
  );
}
