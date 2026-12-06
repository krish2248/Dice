import { describe, it, expect } from 'vitest';
import { parse, roll, die, stream, distribution, probAtLeast, chiSquare, gammaQ, pointBuyEquivalent, NotationError } from '../src/dice/core';

describe('fair RNG', () => {
  it('chi-square on 100k d6 rolls is consistent with uniform (fixed seed)', () => {
    const next = stream(42);
    const c = Array(7).fill(0);
    for (let i = 0; i < 100_000; i++) c[die(next, 6)]++;
    const e = 100_000 / 6;
    const chi2 = c.slice(1).reduce((s, o) => s + (o - e) ** 2 / e, 0);
    expect(gammaQ(5 / 2, chi2 / 2)).toBeGreaterThan(0.01);
  });
  it('no modulo bias on a die that does not divide 2^32 (d7, 210k rolls)', () => {
    const next = stream(7);
    const c = Array(8).fill(0);
    for (let i = 0; i < 210_000; i++) c[die(next, 7)]++;
    const e = 30_000;
    const chi2 = c.slice(1).reduce((s, o) => s + (o - e) ** 2 / e, 0);
    expect(gammaQ(3, chi2 / 2)).toBeGreaterThan(0.01);
  });
  it('same seed, same roll (shareable)', () => {
    const e = parse('4d6kh3+2');
    expect(roll(e, 99).total).toBe(roll(e, 99).total);
  });
});

describe('notation parser', () => {
  it.each([
    ['2d6+3', 2, 6, 3],
    ['d20', 1, 20, 0],
    ['d%', 1, 100, 0],
    ['3d8 - 2', 3, 8, -2],
  ])('parses %s', (s, count, sides, k) => {
    const e = parse(s as string);
    const d = e.terms.find((t) => t.kind === 'dice')!;
    expect(d.kind === 'dice' && [d.count, d.sides]).toEqual([count, sides]);
    const c = e.terms.filter((t) => t.kind === 'const').reduce((a, t) => a + (t.kind === 'const' ? t.sign * t.value : 0), 0);
    expect(c).toBe(k);
  });
  it('advantage and disadvantage become 2d20 keep high/low', () => {
    const a = parse('1d20 adv').terms[0];
    const d = parse('d20 dis').terms[0];
    expect(a.kind === 'dice' && [a.count, a.keep?.which, a.keep?.n]).toEqual([2, 'high', 1]);
    expect(d.kind === 'dice' && [d.count, d.keep?.which]).toEqual([2, 'low']);
  });
  it('keep and drop variants', () => {
    const t = parse('4d6kh3').terms[0];
    expect(t.kind === 'dice' && t.keep).toEqual({ which: 'high', n: 3 });
    const u = parse('4d6dl1').terms[0];
    expect(u.kind === 'dice' && u.keep).toEqual({ which: 'high', n: 3 });
  });
  it('exploding dice', () => {
    const t = parse('3d6!').terms[0];
    expect(t.kind === 'dice' && t.explode).toBe(true);
  });
  it.each(['', '2x6', 'd', '0d6', '2d1', '101d6', '4d6kh5', 'd20++3', '5'])('rejects %s', (s) => {
    expect(() => parse(s)).toThrow(NotationError);
  });
  it('4d6kh3 keeps the three highest', () => {
    for (let s = 0; s < 50; s++) {
      const r = roll(parse('4d6kh3'), s);
      const vals = r.terms[0].dice.map((d) => d.value).sort((a, b) => b - a);
      expect(r.total).toBe(vals[0] + vals[1] + vals[2]);
      expect(r.terms[0].dice.filter((d) => d.kept)).toHaveLength(3);
    }
  });
});

describe('exact probability', () => {
  it('2d6 triangle', () => {
    const d = distribution(parse('2d6'));
    expect(d.pmf.get(7)).toBeCloseTo(6 / 36, 12);
    expect(d.pmf.get(2)).toBeCloseTo(1 / 36, 12);
    expect(d.mean).toBeCloseTo(7, 12);
  });
  it('1d20+4 with advantage, chance of 15+', () => {
    // need 11+ on the better of two d20: 1 - (10/20)^2 = 0.75
    expect(probAtLeast(distribution(parse('1d20 adv + 4')), 15)).toBeCloseTo(0.75, 12);
  });
  it('4d6 drop lowest mean is 12.2446', () => {
    expect(distribution(parse('4d6kh3')).mean).toBeCloseTo(12.2446, 4);
  });
  it('exploding d6 mean is 4.2 (= 3.5 × 6/5)', () => {
    expect(distribution(parse('1d6!')).mean).toBeCloseTo(4.2, 6);
  });
  it('probabilities sum to 1', () => {
    for (const s of ['3d8+2', '2d20kl1', 'd%', '2d10-1d4']) {
      const t = [...distribution(parse(s)).pmf.values()].reduce((a, b) => a + b, 0);
      expect(t).toBeCloseTo(1, 9);
    }
  });
});

describe('goodness of fit', () => {
  it('fair rolls pass, loaded rolls fail', () => {
    const d = distribution(parse('2d6'));
    const next = stream(3);
    const fair = Array.from({ length: 2000 }, () => die(next, 6) + die(next, 6));
    expect(chiSquare(fair, d)!.p).toBeGreaterThan(0.01);
    const loaded = Array.from({ length: 2000 }, (_, i) => (i % 3 === 0 ? 12 : die(next, 6) + die(next, 6)));
    expect(chiSquare(loaded, d)!.p).toBeLessThan(1e-6);
  });
  it('gammaQ matches known chi-square critical values', () => {
    expect(gammaQ(1 / 2, 3.841 / 2)).toBeCloseTo(0.05, 3);
    expect(gammaQ(10 / 2, 18.307 / 2)).toBeCloseTo(0.05, 3);
  });
});

describe('D&D helpers', () => {
  it('point-buy equivalent of the standard array is 27', () => {
    expect(pointBuyEquivalent([15, 14, 13, 12, 10, 8])).toBe(27);
    expect(pointBuyEquivalent([18, 10, 10, 10, 10, 10])).toBeNull();
  });
});
