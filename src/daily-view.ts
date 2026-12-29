// The "Daily odds" tab.
import { reportProgress, store, toast, todayKey } from './kit/kit';
import { dailyRounds, dailyStreak } from './dice/daily';

export function renderDaily(el: HTMLElement, gameId: string): void {
  const day = todayKey();
  const saved = store.get<{ day: string; picks: number[] }>('dice:daily', { day, picks: [] });
  const picks = saved.day === day ? saved.picks : [];
  const rounds = dailyRounds(day);
  const played = store.get<string[]>('dice:daily-days', []);
  const isRight = (i: number) => picks[i] === rounds[i].answer;
  const right = picks.filter((_, i) => isRight(i)).length;

  const round = (r: (typeof rounds)[number], i: number) => {
    const pick = picks[i];
    const done = pick !== undefined;
    const option = (o: { notation: string; p: number }, k: number) => {
      const cls = !done ? '' : k === r.answer ? ' right' : k === pick ? ' wrong' : '';
      const note = k === r.answer ? ' ✓ best' : k === pick ? ' ✗ your pick' : '';
      return `<button class="btn${cls}" data-pick="${k}"${done ? ' disabled' : ''}><b>${o.notation}</b>${done ? `<span class="tabular">${(o.p * 100).toFixed(1)}%${note}</span>` : ''}</button>`;
    };
    return `<fieldset class="daily-round"><legend>Round ${i + 1} of 3: roll at least <b>${r.target}</b></legend><div class="daily-opts">${r.options.map(option).join('')}</div></fieldset>`;
  };
  const status =
    picks.length === 3
      ? `${right} of 3 right. New rounds tomorrow.`
      : picks.length
        ? isRight(picks.length - 1) ? 'Right.' : 'Not this time.'
        : 'Three rounds a day, the same for everyone. The odds are exact.';

  el.innerHTML = `<div class="odds-head"><h3>Which roll is most likely to reach the target?</h3><span class="muted tabular">${day} · 🔥 ${dailyStreak(played, day)} day streak</span></div>
    ${rounds.slice(0, picks.length + 1).map(round).join('')}
    <p class="verdict" role="status">${status}</p>
    ${picks.length === 3 ? '<button class="btn btn-sm" id="daily-share">Copy result</button>' : ''}`;

  el.querySelectorAll<HTMLElement>('[data-pick]:not([disabled])').forEach((b) =>
    b.addEventListener('click', () => {
      picks.push(Number(b.dataset.pick));
      store.set('dice:daily', { day, picks });
      if (picks.length === 3) {
        const days = [...new Set([...played, day])].slice(-400);
        store.set('dice:daily-days', days);
        reportProgress(gameId, { dailyDone: day, streak: dailyStreak(days, day) });
      }
      renderDaily(el, gameId);
      (el.querySelector<HTMLElement>('[data-pick]:not([disabled])') ?? el.querySelector<HTMLElement>('#daily-share'))?.focus({ preventScroll: true });
    }),
  );
  el.querySelector('#daily-share')?.addEventListener('click', () => {
    const marks = picks.map((_, i) => (isRight(i) ? '🟩' : '🟥')).join('');
    void navigator.clipboard.writeText(`Dice daily odds ${day} ${marks}\n${location.origin}${location.pathname}#daily`).then(() => toast('Result copied'));
  });
}
