// Daily odds: three questions per day, the same for everyone. "Which roll is most likely to reach the target?"
import { parse, distribution, probAtLeast } from './core';
import { seeded, hashString } from '../kit/kit';

export interface Round {
  target: number;
  options: { notation: string; p: number }[];
  answer: number; // index of the most likely option
}

const POOL = ['1d20', '1d20 adv', '1d20 dis', '1d20+2', '2d6', '2d6+3', '3d6', '3d6+1', '4d6', '4d6kh3', '4d6kl3', '5d4', '3d4+4', '2d8', '2d8+2', '3d8', '2d10', '2d10+1', '2d12', '1d12+4', '1d12+1d6', '1d10+1d8', '1d8+2d6', '3d6!', '2d20kl1+4', '3d10kh2'];
// Gap between the best and the second-best option, in probability. Smaller is harder.
const LEVELS: [number, number][] = [[0.15, 0.4], [0.08, 0.15], [0.03, 0.08]];

const cache = new Map<string, ReturnType<typeof distribution>>();
const chance = (notation: string, target: number): number => {
  let d = cache.get(notation);
  if (!d) cache.set(notation, (d = distribution(parse(notation))));
  return probAtLeast(d, target);
};

export function dailyRounds(dateKey: string): Round[] {
  const rng = seeded(hashString(`dice-daily-${dateKey}`));
  const used = new Set<string>();
  return LEVELS.map(([lo, hi]) => {
    for (;;) {
      const target = 6 + Math.floor(rng() * 13);
      const picks = new Set<string>();
      while (picks.size < 3) picks.add(POOL[Math.floor(rng() * POOL.length)]);
      const options = [...picks].map((notation) => ({ notation, p: chance(notation, target) }));
      const [a, b] = options.map((o) => o.p).sort((x, y) => y - x);
      if (options.some((o) => used.has(o.notation) || o.p < 0.03 || o.p > 0.97)) continue;
      if (a - b < lo || a - b >= hi) continue;
      options.forEach((o) => used.add(o.notation));
      return { target, options, answer: options.findIndex((o) => o.p === a) };
    }
  });
}

/** Length of the run of consecutive days ending today (or yesterday, if today isn't played yet). */
export function dailyStreak(days: string[], today: string): number {
  const set = new Set(days);
  const d = new Date(`${today}T12:00:00Z`);
  const key = () => d.toISOString().slice(0, 10);
  if (!set.has(key())) d.setUTCDate(d.getUTCDate() - 1);
  let n = 0;
  for (; set.has(key()); n++) d.setUTCDate(d.getUTCDate() - 1);
  return n;
}
