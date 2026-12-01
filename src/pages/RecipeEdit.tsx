import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import type { RecipeLine } from '../../shared/pricing';
import { RECIPE_UNITS } from '../../shared/units';
import { INGREDIENTS } from '../lib/data';
import type { Recipe } from '../lib/store';
import { newId, setState, useAppState } from '../lib/store';

const blankLine = (): RecipeLine => ({ ingredientId: INGREDIENTS[0]?.id ?? '', amount: 100, unit: 'g' });

export default function RecipeEdit() {
  const { id } = useParams();
  const nav = useNavigate();
  const { recipes } = useAppState();
  const existing = recipes.find((r) => r.id === id);
  const [draft, setDraft] = useState<Recipe>(
    existing ?? { id: newId(), name: '', servings: 2, tags: [], lines: [blankLine()], method: '' },
  );
  const [tagText, setTagText] = useState(draft.tags.join(', '));

  const setLine = (i: number, patch: Partial<RecipeLine>) =>
    setDraft((d) => ({ ...d, lines: d.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) }));

  const save = () => {
    const r: Recipe = {
      ...draft,
      name: draft.name.trim() || 'Untitled recipe',
      tags: tagText.split(',').map((t) => t.trim()).filter(Boolean),
      lines: draft.lines.filter((l) => l.ingredientId && l.amount > 0),
    };
    setState((s) => ({ ...s, recipes: existing ? s.recipes.map((x) => (x.id === r.id ? r : x)) : [...s.recipes, r] }));
    nav(`/recipes/${r.id}`, { replace: true });
  };

  const del = () => {
    if (!existing || !confirm(`Delete “${existing.name}”?`)) return;
    setState((s) => ({ ...s, recipes: s.recipes.filter((x) => x.id !== existing.id), plan: s.plan.filter((p) => p.recipeId !== existing.id) }));
    nav('/recipes', { replace: true });
  };

  return (
    <div className="page">
      <h1>{existing ? 'Edit recipe' : 'New recipe'}</h1>
      <div className="form card">
        <label>
          Name
          <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="e.g. Coconut chickpea curry" />
        </label>
        <div className="row">
          <label className="grow">
            Servings
            <input type="number" min={1} value={draft.servings} onChange={(e) => setDraft({ ...draft, servings: Math.max(1, +e.target.value || 1) })} />
          </label>
          <label className="grow">
            Tags (comma separated)
            <input value={tagText} onChange={(e) => setTagText(e.target.value)} placeholder="dinner, low-FODMAP" />
          </label>
        </div>

        <fieldset>
          <legend>Ingredients</legend>
          {draft.lines.map((l, i) => (
            <div key={i} className="line-row">
              <select value={l.ingredientId} onChange={(e) => setLine(i, { ingredientId: e.target.value })} aria-label="ingredient">
                {INGREDIENTS.map((ing) => (
                  <option key={ing.id} value={ing.id}>
                    {ing.name}
                  </option>
                ))}
              </select>
              <input type="number" min={0} step="any" value={l.amount} onChange={(e) => setLine(i, { amount: +e.target.value })} aria-label="amount" />
              <select value={l.unit} onChange={(e) => setLine(i, { unit: e.target.value })} aria-label="unit">
                {Object.entries(RECIPE_UNITS).map(([k, u]) => (
                  <option key={k} value={k}>
                    {u.label}
                  </option>
                ))}
              </select>
              <input value={l.note ?? ''} onChange={(e) => setLine(i, { note: e.target.value || undefined })} placeholder="note" aria-label="note" />
              <button className="link danger" onClick={() => setDraft((d) => ({ ...d, lines: d.lines.filter((_, j) => j !== i) }))} aria-label="remove ingredient">
                ✕
              </button>
            </div>
          ))}
          <button className="btn ghost" onClick={() => setDraft((d) => ({ ...d, lines: [...d.lines, blankLine()] }))}>
            + Ingredient
          </button>
          <p className="muted small">Missing an ingredient? Add it to the tracked list in Settings → Tracked ingredients.</p>
        </fieldset>

        <label>
          Method
          <textarea rows={6} value={draft.method} onChange={(e) => setDraft({ ...draft, method: e.target.value })} />
        </label>
        <div className="row">
          <button className="btn" onClick={save}>
            Save
          </button>
          <button className="btn ghost" onClick={() => nav(-1)}>
            Cancel
          </button>
          {existing && (
            <button className="link danger push-right" onClick={del}>
              Delete recipe
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
