import { describe, expect, it } from 'vitest';
import { dailyRounds, dailyStreak } from '../src/dice/daily';
import { distribution, parse } from '../src/dice/core';

describe('daily odds', () => {
  it('gives everyone the same three rounds on the same day', () => {
    expect(dailyRounds('2027-01-01')).toEqual(dailyRounds('2027-01-01'));
    expect(dailyRounds('2027-01-01')).not.toEqual(dailyRounds('2027-01-02'));
  });
  it('has one clear answer in every round for a whole year', () => {
    for (let i = 0; i < 365; i++) {
      const day = new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10);
      const rounds = dailyRounds(day);
      expect(rounds).toHaveLength(3);
      for (const r of rounds) {
        const best = r.options[r.answer].p;
        expect(r.options.every((o, k) => k === r.answer || best - o.p >= 0.03)).toBe(true);
      }
    }
  });
  it('only uses dice whose odds are exact', () => {
    for (let i = 0; i < 60; i++) for (const r of dailyRounds(`2027-02-${i}`)) for (const o of r.options) expect(distribution(parse(o.notation)).exact, o.notation).toBe(true);
  });
  it('counts a streak across months and forgives an unplayed today', () => {
    expect(dailyStreak(['2027-01-31', '2027-02-01', '2027-02-02'], '2027-02-02')).toBe(3);
    expect(dailyStreak(['2027-01-31', '2027-02-01'], '2027-02-02')).toBe(2);
    expect(dailyStreak(['2027-01-31'], '2027-02-02')).toBe(0);
  });
});
