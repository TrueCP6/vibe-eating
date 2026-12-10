/**
 * Cooking-time prediction: T = A·n + B (minutes for n servings), fitted by Bayesian linear regression.
 *
 * Model
 *   T_i = A·n_i + B + ε_i,   ε_i ~ Normal(0, σ²·m(n_i)²)
 *   m(n) = A₀·n + B₀  (the prior mean time, a fixed known function)
 *   (A, B) | σ² ~ Normal(μ₀, σ²·V₀),   σ² ~ InvGamma(a₀, b₀)
 *
 * The noise sd grows in proportion to the expected time (a 2-hour cook varies by more minutes than a 10-minute
 * one), so σ is a relative spread. Dividing each row by m(n_i) gives an ordinary linear model, so the
 * normal-inverse-gamma prior stays conjugate: the posterior is normal-inverse-gamma again, and the time for n
 * servings has a Student-t predictive distribution whose quartiles are what the app shows.
 *
 * Prior, from one published time T₀ for n₀ servings (prep P, cook C, total T₀):
 *   B₀ = T₀ − P/2 (cooking, oven and other non-chopping time, plus half the prep, don't grow with servings),
 *   A₀ = (P/2)/n₀ (the other half of the prep scales with the amount).
 *   The time at n₀ servings has prior sd σ·T₀, and B independently has sd σ·T₀ × 1.5 (so the split between them is loose).
 *   σ² ~ InvGamma(2, 0.0625): a typical relative spread of 25%, weakly held.
 */

export interface RecipeTime {
  prep: number;
  cook: number;
  total: number;
  /** No published time: estimated from the method. */
  estimated?: boolean;
}

export interface CookObservation {
  servings: number;
  minutes: number;
  /** ISO date (yyyy-mm-dd). */
  date: string;
}

type Vec2 = [number, number];
type Mat2 = [[number, number], [number, number]];

export interface TimeModel {
  mu: Vec2; // posterior mean of (A, B)
  V: Mat2; // posterior covariance of (A, B) / σ²
  a: number;
  b: number;
  /** Prior mean time as a function of servings (the noise scale). */
  m: (n: number) => number;
}

const PRIOR_A0 = 2;
const PRIOR_B0 = 0.0625; // E[σ²] = 0.0625 → σ ≈ 25%
const C_TOTAL = 1; // prior sd of the time at n₀ servings, in units of σ·T₀
const C_FIXED = 1.5; // prior sd of the fixed part B, in units of σ·T₀

export function priorModel(time: RecipeTime, baseServings: number): TimeModel {
  const T0 = Math.max(time.total, 1);
  const halfPrep = Math.min(time.prep, T0) / 2;
  const B0 = T0 - halfPrep;
  const A0 = halfPrep / baseServings;
  // Prior on (u, B) with u = A·n₀ + B independent of B; A = (u − B)/n₀.
  const su = (C_TOTAL * T0) ** 2;
  const sb = (C_FIXED * T0) ** 2;
  const n0 = baseServings;
  const V: Mat2 = [
    [(su + sb) / (n0 * n0), -sb / n0],
    [-sb / n0, sb],
  ];
  return { mu: [A0, B0], V, a: PRIOR_A0, b: PRIOR_B0, m: (n) => Math.max(A0 * n + B0, 1) };
}

const inv2 = ([[a, b], [c, d]]: Mat2): Mat2 => {
  const det = a * d - b * c;
  return [
    [d / det, -b / det],
    [-c / det, a / det],
  ];
};
const mulMV = ([[a, b], [c, d]]: Mat2, [x, y]: Vec2): Vec2 => [a * x + b * y, c * x + d * y];
const dot = (u: Vec2, v: Vec2) => u[0] * v[0] + u[1] * v[1];

/** Conjugate update of the prior with logged times. */
export function posteriorModel(prior: TimeModel, obs: CookObservation[]): TimeModel {
  const ok = obs.filter((o) => o.servings > 0 && o.minutes > 0);
  if (!ok.length) return prior;
  const P0 = inv2(prior.V);
  const P: Mat2 = [
    [P0[0][0], P0[0][1]],
    [P0[1][0], P0[1][1]],
  ];
  let xty: Vec2 = [0, 0];
  let yty = 0;
  for (const o of ok) {
    const w = prior.m(o.servings);
    const x: Vec2 = [o.servings / w, 1 / w];
    const y = o.minutes / w;
    P[0][0] += x[0] * x[0];
    P[0][1] += x[0] * x[1];
    P[1][0] += x[1] * x[0];
    P[1][1] += x[1] * x[1];
    xty = [xty[0] + x[0] * y, xty[1] + x[1] * y];
    yty += y * y;
  }
  const P0mu = mulMV(P0, prior.mu);
  const V = inv2(P);
  const mu = mulMV(V, [P0mu[0] + xty[0], P0mu[1] + xty[1]]);
  const a = prior.a + ok.length / 2;
  const b = prior.b + 0.5 * (yty + dot(prior.mu, P0mu) - dot(mu, mulMV(P, mu)));
  return { mu, V, a, b, m: prior.m };
}

/** Student-t predictive for the time for n servings: degrees of freedom, location and scale (minutes). */
export function predictive(model: TimeModel, n: number): { df: number; loc: number; scale: number } {
  const x: Vec2 = [n, 1];
  const w = model.m(n);
  const loc = dot(x, model.mu);
  const scale = Math.sqrt((model.b / model.a) * (w * w + dot(x, mulMV(model.V, x))));
  return { df: 2 * model.a, loc, scale };
}

// --- Student-t quantiles ---------------------------------------------------------------------------------

function logGamma(x: number): number {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x;
  const t = x + 5.5 - (x + 0.5) * Math.log(x + 5.5);
  let s = 1.000000000190015;
  for (const ci of c) s += ci / ++y;
  return -t + Math.log((2.5066282746310005 * s) / x);
}

function betacf(a: number, b: number, x: number): number {
  const EPS = 3e-14;
  const FPMIN = 1e-300;
  let c = 1;
  let d = 1 - ((a + b) * x) / (a + 1);
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 300; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((a + m2 - 1) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (a + b + m) * x) / ((a + m2) * (a + m2 + 1));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

/** Regularised incomplete beta I_x(a, b). */
function betaInc(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? (bt * betacf(a, b, x)) / a : 1 - (bt * betacf(b, a, 1 - x)) / b;
}

/** CDF of the standard Student-t with df degrees of freedom. */
export function tCdf(t: number, df: number): number {
  const tail = 0.5 * betaInc(df / (df + t * t), df / 2, 0.5);
  return t >= 0 ? 1 - tail : tail;
}

/** Quantile of the standard Student-t (bisection; p in (0, 1)). */
export function tQuantile(p: number, df: number): number {
  let lo = -1e3;
  let hi = 1e3;
  for (let i = 0; i < 200 && hi - lo > 1e-10; i++) {
    const mid = (lo + hi) / 2;
    if (tCdf(mid, df) < p) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** 1st and 3rd quartile of the predicted time (minutes) for n servings. */
export function timeQuartiles(model: TimeModel, n: number): { q1: number; median: number; q3: number } {
  const { df, loc, scale } = predictive(model, n);
  const z = tQuantile(0.75, df);
  return { q1: Math.max(loc - z * scale, 0), median: Math.max(loc, 0), q3: Math.max(loc + z * scale, 0) };
}
