import { useRef, useState } from 'react';
import type { BaseUnit, IngredientDef } from '../../shared/types';
import { ALL_TAGS, INGREDIENTS } from '../lib/data';
import { getState, replaceState, resetState, setState, useAppState } from '../lib/store';

export default function SettingsPage() {
  const { settings } = useAppState();
  const file = useRef<HTMLInputElement>(null);
  const [newIng, setNewIng] = useState({ name: '', search: '', unit: 'g' as BaseUnit, include: '', exclude: '', tags: '' });
  const [copied, setCopied] = useState(false);
  const [banWord, setBanWord] = useState('');

  const setBlacklist = (update: (list: string[]) => string[]) => setState((s) => ({ ...s, settings: { ...s.settings, blacklist: update(s.settings.blacklist) } }));
  const addBan = () => {
    const w = banWord.trim().toLowerCase();
    if (w) setBlacklist((list) => (list.includes(w) ? list : [...list, w]));
    setBanWord('');
  };

  const toggle = (key: 'avoidTags' | 'avoidIngredients', v: string) =>
    setState((s) => {
      const list = s.settings[key];
      return { ...s, settings: { ...s.settings, [key]: list.includes(v) ? list.filter((x) => x !== v) : [...list, v] } };
    });

  const exportData = () => {
    const blob = new Blob([JSON.stringify(getState(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `vibe-eating-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const importData = async (f: File) => {
    try {
      const data = JSON.parse(await f.text());
      if (!data || data.version !== 1) throw new Error('not a backup file');
      replaceState(data);
      alert('Imported.');
    } catch (e) {
      alert(`Couldn't import: ${(e as Error).message}`);
    }
  };

  const split = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);
  const slug = newIng.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const def: IngredientDef = {
    id: slug,
    name: newIng.name,
    unit: newIng.unit,
    search: newIng.search || newIng.name,
    perishable: true,
    ...(newIng.include ? { include: split(newIng.include) } : {}),
    ...(newIng.exclude ? { exclude: split(newIng.exclude) } : {}),
    ...(newIng.tags ? { tags: split(newIng.tags) } : {}),
  };
  const snippet = JSON.stringify(def);
  const clash = INGREDIENTS.some((i) => i.id === slug);

  return (
    <div className="page">
      <h1>Settings</h1>

      <section className="card">
        <h2>Prices</h2>
        <label className="check">
          <input
            type="checkbox"
            checked={settings.usePromos}
            onChange={(e) => setState((s) => ({ ...s, settings: { ...s.settings, usePromos: e.target.checked } }))}
          />
          Use loyalty-card promo prices (Smart Shopper, Xtra Savings) when they're cheaper
        </label>
      </section>

      <section className="card">
        <h2>Blacklist</h2>
        <p className="muted small">Products mentioning one of these words are never picked or offered, at any store.</p>
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            addBan();
          }}
        >
          <input className="grow" value={banWord} onChange={(e) => setBanWord(e.target.value)} placeholder="palm oil" aria-label="Word to blacklist" />
          <button className="btn ghost" type="submit" disabled={!banWord.trim()}>
            Add
          </button>
        </form>
        {settings.blacklist.length > 0 && (
          <div className="chips">
            {settings.blacklist.map((w) => (
              <button key={w} className="chip toggle on" onClick={() => setBlacklist((list) => list.filter((x) => x !== w))} title="Remove from blacklist">
                {w} ×
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="card">
        <h2>My diet</h2>
        <p className="muted small">Recipes using these get flagged and hidden from the recipe list by default.</p>
        <h3>Avoid ingredient types</h3>
        <div className="chips">
          {ALL_TAGS.map((t) => (
            <button key={t} className={`chip toggle ${settings.avoidTags.includes(t) ? 'on' : ''}`} onClick={() => toggle('avoidTags', t)}>
              {t}
            </button>
          ))}
        </div>
        <h3>Avoid specific ingredients</h3>
        <div className="chips">
          {INGREDIENTS.map((i) => (
            <button key={i.id} className={`chip toggle ${settings.avoidIngredients.includes(i.id) ? 'on' : ''}`} onClick={() => toggle('avoidIngredients', i.id)}>
              {i.name}
            </button>
          ))}
        </div>
      </section>

      <section className="card">
        <h2>Tracked ingredients</h2>
        <p className="muted small">
          The weekly scrape searches every store for each ingredient in <code>data/ingredients.json</code>. Build an entry here, then add it to that file (or ask
          Claude to). It gets prices on the next scrape.
        </p>
        <div className="form">
          <div className="row">
            <label className="grow">
              Name
              <input value={newIng.name} onChange={(e) => setNewIng({ ...newIng, name: e.target.value })} placeholder="Coconut milk" />
            </label>
            <label>
              Measured in
              <select value={newIng.unit} onChange={(e) => setNewIng({ ...newIng, unit: e.target.value as BaseUnit })}>
                <option value="g">grams</option>
                <option value="ml">ml</option>
                <option value="ea">items</option>
              </select>
            </label>
          </div>
          <label>
            Search term
            <input value={newIng.search} onChange={(e) => setNewIng({ ...newIng, search: e.target.value })} placeholder="coconut milk tin" />
          </label>
          <div className="row">
            <label className="grow">
              Name must contain
              <input value={newIng.include} onChange={(e) => setNewIng({ ...newIng, include: e.target.value })} placeholder="coconut, milk" />
            </label>
            <label className="grow">
              Skip names containing
              <input value={newIng.exclude} onChange={(e) => setNewIng({ ...newIng, exclude: e.target.value })} placeholder="powder, drink, lite" />
            </label>
          </div>
          <label>
            Tags
            <input value={newIng.tags} onChange={(e) => setNewIng({ ...newIng, tags: e.target.value })} placeholder="pantry, dairy-free" />
          </label>
          {newIng.name && (
            <>
              {clash && <p className="warn small">An ingredient with id “{slug}” already exists.</p>}
              <pre className="snippet">{snippet}</pre>
              <button
                className="btn ghost"
                onClick={() => navigator.clipboard?.writeText(snippet).then(() => setCopied(true), () => undefined)}
              >
                {copied ? 'Copied' : 'Copy entry'}
              </button>
            </>
          )}
        </div>
      </section>

      <section className="card">
        <h2>Your data</h2>
        <p className="muted small">Your plan, pinned products and settings are stored on this device. Export a backup to move them to another device.</p>
        <div className="row">
          <button className="btn ghost" onClick={exportData}>
            Export backup
          </button>
          <button className="btn ghost" onClick={() => file.current?.click()}>
            Import backup
          </button>
          <input ref={file} type="file" accept="application/json" hidden onChange={(e) => e.target.files?.[0] && importData(e.target.files[0])} />
          <button className="link danger push-right" onClick={() => confirm('Reset your plan, pins and settings?') && resetState()}>
            Reset
          </button>
        </div>
      </section>
    </div>
  );
}
