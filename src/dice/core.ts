// Dice core: fair RNG, notation parser, roller, exact probability, goodness-of-fit.
// No DOM — shared by the app, the SEO pages and the tests.

// ---------------------------------------------------------------- randomness
/** mulberry32: a small, well-distributed 32-bit PRNG used to expand a crypto seed. */
export function stream(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0; // uint32
  };
}

export const cryptoSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0];

/** Unbiased integer in [1, sides]: rejection sampling, no modulo bias. */
export function die(next: () => number, sides: number): number {
  const limit = Math.floor(0x100000000 / sides) * sides;
  let x = next();
  while (x >= limit) x = next();
  return (x % sides) + 1;
}

// ---------------------------------------------------------------- notation
export interface DiceTerm {
  kind: 'dice';
  sign: 1 | -1;
  count: number;
  sides: number; // 100 for d%
  keep?: { which: 'high' | 'low'; n: number };
  explode?: boolean;
  label: string;
}
export interface ConstTerm {
  kind: 'const';
  sign: 1 | -1;
  value: number;
}
export type Term = DiceTerm | ConstTerm;
export interface Expr {
  terms: Term[];
  source: string;
}

export class NotationError extends Error {}

const MAX_DICE = 100;
const MAX_SIDES = 1000;

/**
 * Parses e.g. `2d6+3`, `1d20 adv`, `1d20 dis`, `4d6kh3`, `4d6dl1`, `d%`, `3d6!`, `2d8 + 1d6 - 1`.
 */
export function parse(input: string): Expr {
  let src = input.toLowerCase().replace(/\s+/g, '');
  if (!src) throw new NotationError('Type some dice, like 2d6+3');
  // advantage / disadvantage shorthands apply to a single d20
  const adv = /^(1?d20)(adv|advantage)$/.exec(src);
  const dis = /^(1?d20)(dis|disadvantage)$/.exec(src);
  if (adv) src = '2d20kh1';
  if (dis) src = '2d20kl1';
  src = src.replace(/(\d*)d20adv/, '2d20kh1').replace(/(\d*)d20dis/, '2d20kl1');
  const terms: Term[] = [];
  const re = /([+-]?)(?:(\d*)d(\d+|%)((?:kh|kl|dh|dl|k|d)\d+)?(!)?|(\d+))/y;
  let pos = 0;
  while (pos < src.length) {
    re.lastIndex = pos;
    const m = re.exec(src);
    if (!m || m.index !== pos || m[0] === '' || (terms.length && !m[1])) throw new NotationError(`I can't read "${input.trim()}" at “${src.slice(pos)}”`);
    const sign = m[1] === '-' ? -1 : 1;
    if (m[6] !== undefined) terms.push({ kind: 'const', sign, value: Number(m[6]) });
    else {
      const count = m[2] ? Number(m[2]) : 1;
      const sides = m[3] === '%' ? 100 : Number(m[3]);
      if (count < 1 || count > MAX_DICE) throw new NotationError(`Between 1 and ${MAX_DICE} dice, please`);
      if (sides < 2 || sides > MAX_SIDES) throw new NotationError(`Dice need between 2 and ${MAX_SIDES} sides`);
      const t: DiceTerm = { kind: 'dice', sign, count, sides, label: `${count}d${m[3] === '%' ? '%' : sides}` };
      if (m[4]) {
        const k = /^(kh|kl|dh|dl|k|d)(\d+)$/.exec(m[4])!;
        const n = Number(k[2]);
        const op = k[1] === 'k' ? 'kh' : k[1] === 'd' ? 'dl' : k[1];
        if (n < 1 || n >= count + (op.startsWith('k') ? 1 : 0)) throw new NotationError(`Can't ${op.startsWith('k') ? 'keep' : 'drop'} ${n} of ${count} dice`);
        t.keep = op === 'kh' ? { which: 'high', n } : op === 'kl' ? { which: 'low', n } : op === 'dl' ? { which: 'high', n: count - n } : { which: 'low', n: count - n };
        t.label += m[4];
      }
      if (m[5]) {
        if (sides < 2) throw new NotationError('Exploding dice need at least 2 sides');
        t.explode = true;
        t.label += '!';
      }
      terms.push(t);
    }
    pos = re.lastIndex;
  }
  if (!terms.some((t) => t.kind === 'dice')) throw new NotationError('Add at least one die, like d20');
  return { terms, source: input.trim() };
}

export interface DieRoll {
  value: number;
  kept: boolean;
  exploded?: boolean;
}
export interface TermRoll {
  term: Term;
  dice: DieRoll[];
  subtotal: number;
}
export interface RollResult {
  expr: Expr;
  seed: number;
  terms: TermRoll[];
  total: number;
  natural?: 'crit' | 'fumble'; // natural 20 / natural 1 on a single kept d20
}

export function roll(expr: Expr, seed = cryptoSeed()): RollResult {
  const next = stream(seed);
  const terms: TermRoll[] = expr.terms.map((term) => {
    if (term.kind === 'const') return { term, dice: [], subtotal: term.sign * term.value };
    const dice: DieRoll[] = [];
    for (let i = 0; i < term.count; i++) {
      let v = die(next, term.sides);
      let sum = v;
      let guard = 0;
      while (term.explode && v === term.sides && guard++ < 50) {
        v = die(next, term.sides);
        sum += v;
      }
      dice.push({ value: sum, kept: true, exploded: guard > 0 });
    }
    if (term.keep) {
      const order = dice.map((d, i) => ({ v: d.value, i })).sort((a, b) => (term.keep!.which === 'high' ? b.v - a.v : a.v - b.v));
      const keepIdx = new Set(order.slice(0, term.keep.n).map((o) => o.i));
      dice.forEach((d, i) => (d.kept = keepIdx.has(i)));
    }
    return { term, dice, subtotal: term.sign * dice.filter((d) => d.kept).reduce((s, d) => s + d.value, 0) };
  });
  const total = terms.reduce((s, t) => s + t.subtotal, 0);
  const res: RollResult = { expr, seed, terms, total };
  const d20 = terms.filter((t) => t.term.kind === 'dice' && t.term.sides === 20);
  if (d20.length === 1) {
    const kept = d20[0].dice.filter((d) => d.kept);
    if (kept.length === 1) res.natural = kept[0].value === 20 ? 'crit' : kept[0].value === 1 ? 'fumble' : undefined;
  }
  return res;
}

// ---------------------------------------------------------------- exact distributions
export type PMF = Map<number, number>;

function convolve(a: PMF, b: PMF): PMF {
  const out: PMF = new Map();
  for (const [x, p] of a) for (const [y, q] of b) out.set(x + y, (out.get(x + y) ?? 0) + p * q);
  return out;
}

function singleDie(sides: number, explode: boolean): PMF {
  const pmf: PMF = new Map();
  if (!explode) {
    for (let v = 1; v <= sides; v++) pmf.set(v, 1 / sides);
    return pmf;
  }
  // exploding: truncated once the remaining probability is negligible (< 1e-12)
  let base = 0;
  let p = 1;
  while (p > 1e-12) {
    for (let v = 1; v < sides; v++) pmf.set(base + v, (pmf.get(base + v) ?? 0) + p / sides);
    base += sides;
    p /= sides;
  }
  return pmf;
}

export interface Distribution {
  pmf: PMF;
  exact: boolean;
  min: number;
  max: number;
  mean: number;
}

/** Exact distribution of an expression (Monte Carlo fallback only for huge keep-highest pools). */
export function distribution(expr: Expr): Distribution {
  let pmf: PMF = new Map([[0, 1]]);
  let exact = true;
  for (const t of expr.terms) {
    let tp: PMF;
    if (t.kind === 'const') tp = new Map([[t.sign * t.value, 1]]);
    else if (!t.keep) {
      tp = new Map([[0, 1]]);
      const one = singleDie(t.sides, !!t.explode);
      for (let i = 0; i < t.count; i++) tp = convolve(tp, one);
    } else {
      tp = keepDistribution(t);
      if (Math.pow(t.sides, t.count) > 2e6) exact = false;
    }
    if (t.kind === 'dice' && t.sign === -1) tp = new Map([...tp].map(([k, v]) => [-k, v]));
    pmf = convolve(pmf, tp);
  }
  const keys = [...pmf.keys()];
  const mean = [...pmf].reduce((s, [k, p]) => s + k * p, 0);
  return { pmf, exact, min: Math.min(...keys), max: Math.max(...keys), mean };
}

function keepDistribution(t: DiceTerm): PMF {
  const out: PMF = new Map();
  const total = Math.pow(t.sides, t.count);
  if (total <= 2e6 && !t.explode) {
    const vals = new Array(t.count).fill(1);
    for (let n = 0; n < total; n++) {
      const sorted = [...vals].sort((a, b) => (t.keep!.which === 'high' ? b - a : a - b));
      const s = sorted.slice(0, t.keep!.n).reduce((a, b) => a + b, 0);
      out.set(s, (out.get(s) ?? 0) + 1 / total);
      for (let i = 0; i < t.count; i++) {
        if (vals[i] < t.sides) {
          vals[i]++;
          break;
        }
        vals[i] = 1;
      }
    }
    return out;
  }
  const N = 200_000;
  const next = stream(12345);
  for (let i = 0; i < N; i++) {
    const r = roll({ terms: [{ ...t, sign: 1 }], source: '' }, next()).total;
    out.set(r, (out.get(r) ?? 0) + 1 / N);
  }
  return out;
}

export function probAtLeast(d: Distribution, target: number): number {
  let p = 0;
  for (const [k, v] of d.pmf) if (k >= target) p += v;
  return Math.min(1, p);
}

// ---------------------------------------------------------------- goodness of fit
/** Regularized upper incomplete gamma Q(a, x) (Numerical Recipes gammq). */
export function gammaQ(a: number, x: number): number {
  if (x <= 0) return 1;
  const gln = lnGamma(a);
  if (x < a + 1) {
    let sum = 1 / a;
    let del = sum;
    let ap = a;
    for (let n = 0; n < 500; n++) {
      ap++;
      del *= x / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * 1e-14) break;
    }
    return 1 - sum * Math.exp(-x + a * Math.log(x) - gln);
  }
  let b = x + 1 - a;
  let c = 1 / 1e-300;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 500; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c;
    if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-14) break;
  }
  return Math.exp(-x + a * Math.log(x) - gln) * h;
}

function lnGamma(x: number): number {
  const g = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x;
  const tmp = x + 5.5 - (x + 0.5) * Math.log(x + 5.5);
  let ser = 1.000000000190015;
  for (const c of g) ser += c / ++y;
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

/**
 * Chi-square goodness of fit of observed totals against an exact distribution.
 * Sparse tails are pooled so every bin expects at least 5 counts.
 */
export function chiSquare(observed: number[], dist: Distribution): { chi2: number; df: number; p: number; bins: number } | null {
  const n = observed.length;
  if (n < 20) return null;
  const counts = new Map<number, number>();
  observed.forEach((v) => counts.set(v, (counts.get(v) ?? 0) + 1));
  const keys = [...dist.pmf.keys()].sort((a, b) => a - b);
  const bins: { e: number; o: number }[] = [];
  let cur = { e: 0, o: 0 };
  for (const k of keys) {
    cur.e += dist.pmf.get(k)! * n;
    cur.o += counts.get(k) ?? 0;
    if (cur.e >= 5) {
      bins.push(cur);
      cur = { e: 0, o: 0 };
    }
  }
  if (cur.e > 0) {
    if (bins.length) {
      bins[bins.length - 1].e += cur.e;
      bins[bins.length - 1].o += cur.o;
    } else bins.push(cur);
  }
  if (bins.length < 2) return null;
  const chi2 = bins.reduce((s, b) => s + (b.o - b.e) ** 2 / b.e, 0);
  const df = bins.length - 1;
  return { chi2, df, p: gammaQ(df / 2, chi2 / 2), bins: bins.length };
}

// ---------------------------------------------------------------- D&D helpers
/** 5e point-buy cost of a score (8..15); scores outside that range have no point-buy equivalent. */
export const POINT_BUY: Record<number, number> = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };
export function pointBuyEquivalent(scores: number[]): number | null {
  let total = 0;
  for (const s of scores) {
    if (s < 8 || s > 15) return null;
    total += POINT_BUY[s];
  }
  return total;
}
export const modifier = (score: number): number => Math.floor((score - 10) / 2);
