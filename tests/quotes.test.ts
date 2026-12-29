import { describe, it, expect } from 'vitest';
import { QUOTES, moodOf, pickQuote } from '../src/quotes';

describe('quotes', () => {
  it('every quote is short, credited and used once', () => {
    const all = Object.values(QUOTES).flat();
    expect(new Set(all.map((q) => q.text)).size).toBe(all.length);
    for (const q of all) {
      expect(q.text.length).toBeLessThan(110);
      expect(q.by).not.toBe('');
    }
  });
  it('the same seed gives the same quote, but never twice in a row', () => {
    const a = pickQuote('any', 1234);
    expect(pickQuote('any', 1234)).toEqual(a);
    expect(pickQuote('any', 1234, a.text)).not.toEqual(a);
  });
  it('reaches every quote', () => {
    for (const mood of ['high', 'low', 'any'] as const) {
      const seen = new Set(Array.from({ length: 4000 }, (_, s) => pickQuote(mood, s * 7919).text));
      expect(seen.size).toBe(QUOTES[mood].length);
    }
  });
  it('mood follows the dice', () => {
    expect(moodOf('crit', [])).toBe('high');
    expect(moodOf('fumble', [])).toBe('low');
    expect(moodOf(undefined, [{ value: 6, sides: 6 }, { value: 6, sides: 6 }])).toBe('high');
    expect(moodOf(undefined, [{ value: 1, sides: 6 }])).toBe('low');
    expect(moodOf(undefined, [{ value: 3, sides: 6 }])).toBe('any');
  });
});
