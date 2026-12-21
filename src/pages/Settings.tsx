import { useRef, useState } from 'react';
import type { Settings } from '../lib/store';
import { getState, replaceState, resetState, setState, useAppState } from '../lib/store';

export default function SettingsPage() {
  const { settings } = useAppState();
  const file = useRef<HTMLInputElement>(null);
  const [banWord, setBanWord] = useState('');

  const setBlacklist = (update: (list: string[]) => string[]) => setState((s) => ({ ...s, settings: { ...s.settings, blacklist: update(s.settings.blacklist) } }));
  const addBan = () => {
    const w = banWord.trim().toLowerCase();
    if (w) setBlacklist((list) => (list.includes(w) ? list : [...list, w]));
    setBanWord('');
  };

  const set = (change: Partial<Settings>) => setState((s) => ({ ...s, settings: { ...s.settings, ...change } }));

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

  return (
    <div className="page">
      <h1>Settings</h1>

      <section className="card">
        <h2>Diet</h2>
        <label className="check">
          <input type="checkbox" checked={settings.lactoseFree} onChange={(e) => set({ lactoseFree: e.target.checked })} />
          <span>
            Lactose-free alternatives
            <span className="muted small setting-note">Only buy lactose-free milk, yoghurt and cheese. When off, ordinary dairy is allowed too and the cheapest is picked.</span>
          </span>
        </label>
        <label className="check">
          <input type="checkbox" checked={settings.showFodmaps} onChange={(e) => set({ showFodmaps: e.target.checked })} />
          <span>
            Show FODMAPs
            <span className="muted small setting-note">The coloured dots in the recipe list and on each recipe page.</span>
          </span>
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
          <input className="grow" value={banWord} onChange={(e) => setBanWord(e.target.value)} placeholder="Add a word" aria-label="Word to blacklist" />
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
        <h2>Prices</h2>
        <label className="check">
          <input type="checkbox" checked={settings.usePromos} onChange={(e) => set({ usePromos: e.target.checked })} />
          Use loyalty-card promo prices (Smart Shopper, Xtra Savings) when they're cheaper
        </label>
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
