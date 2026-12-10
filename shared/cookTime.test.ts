import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { posteriorModel, priorModel, tQuantile, timeQuartiles } from './cookTime';
import { parseRecipe } from './recipes';

describe('Student-t quantiles', () => {
  it('matches tables', () => {
    expect(tQuantile(0.75, 4)).toBeCloseTo(0.7407, 3);
    expect(tQuantile(0.75, 1)).toBeCloseTo(1, 4);
    expect(tQuantile(0.975, 10)).toBeCloseTo(2.2281, 3);
    expect(tQuantile(0.75, 1e6)).toBeCloseTo(0.6745, 3);
  });
});

describe('cooking-time model', () => {
  const prior = priorModel({ prep: 20, cook: 40, total: 60 }, 4);

  it('centres the prior on the published time at the base servings', () => {
    const q = timeQuartiles(prior, 4);
    expect(q.median).toBeCloseTo(60, 6);
    expect(q.q1).toBeLessThan(60);
    expect(q.q3).toBeGreaterThan(60);
    // prior: half the prep scales with servings
    expect(timeQuartiles(prior, 8).median).toBeCloseTo(70, 6);
  });

  it('learns from logged times and narrows', () => {
    // true T = 5n + 30, noiseless
    const obs = [2, 4, 6, 8, 2, 4, 6, 8, 3, 5].map((n, i) => ({ servings: n, minutes: 5 * n + 30, date: `2026-12-${10 + i}` }));
    const post = posteriorModel(prior, obs);
    for (const n of [2, 6, 10]) {
      const q = timeQuartiles(post, n);
      expect(Math.abs(q.median - (5 * n + 30))).toBeLessThan(5);
    }
    const width = (m: typeof prior, n: number) => timeQuartiles(m, n).q3 - timeQuartiles(m, n).q1;
    expect(width(post, 4)).toBeLessThan(width(prior, 4) / 2);
  });

  it('moves towards a slower cook than published', () => {
    const post = posteriorModel(prior, [{ servings: 4, minutes: 90, date: '2026-12-10' }]);
    const m = timeQuartiles(post, 4).median;
    expect(m).toBeGreaterThan(65);
    expect(m).toBeLessThan(90);
  });

  it('ignores bad entries', () => {
    expect(posteriorModel(prior, [{ servings: 0, minutes: 10, date: '' }])).toBe(prior);
  });
});

describe('recipe times', () => {
  const files = readdirSync('data/recipes').filter((f) => f.endsWith('.yaml'));
  it.each(files)('%s has a time', (f) => {
    const r = parseRecipe(f.replace(/\.yaml$/, ''), readFileSync(`data/recipes/${f}`, 'utf8'));
    expect(r.time?.total).toBeGreaterThan(0);
  });
});
