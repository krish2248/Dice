import { mountTheme } from './theme';
import { moodOf, pickQuote } from './quotes';
import { store, toast, tone, reportProgress, prefersReducedMotion } from './kit/kit';
import { parse, roll, distribution, probAtLeast, chiSquare, pointBuyEquivalent, modifier, NotationError, type RollResult, type Expr } from './dice/core';
import { renderDaily } from './daily-view';
import type { DiceScene, Material, DieSpec } from './dice/scene';

const GAME_ID = 'dice';
const app = document.getElementById('app')!;
mountTheme(app);
const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector(sel) as T;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

interface Prefs {
  material: Material;
  color: string;
  mode3d: boolean;
  trombone: boolean;
}
const prefs: Prefs = { material: 'resin', color: '#7a1220', mode3d: true, trombone: true, ...store.get<Partial<Prefs>>('dice:prefs', {}) };
const savePrefs = () => store.set('dice:prefs', prefs);

interface HistoryItem {
  notation: string;
  total: number;
  detail: string;
  seed: number;
  at: number;
  nat?: string;
}
let history = store.get<HistoryItem[]>('dice:history', []);
const observed = store.get<Record<string, number[]>>('dice:observed', {});

// ---------------------------------------------------------------- 3D scene (lazy)
let scene: DiceScene | null = null;
let sceneLoading: Promise<void> | null = null;
const tray = $('#tray');
const can3d = () => prefs.mode3d && !prefersReducedMotion();
async function ensureScene(): Promise<void> {
  if (scene || !can3d()) return;
  if (!sceneLoading)
    sceneLoading = import('./dice/scene').then((m) => {
      if (!m.DiceScene.supported()) {
        prefs.mode3d = false;
        toast('3D dice need WebGL — using 2D dice.');
        return;
      }
      scene = new m.DiceScene(tray);
      scene.material = prefs.material;
      scene.color = prefs.color;
      tray.classList.add('has-3d');
      impact = m.impactSound;
    });
  await sceneLoading;
}
let impact: (s: number) => void = () => {};

// ---------------------------------------------------------------- rolling
let rolling = false;
async function doRoll(notation: string, seed?: number): Promise<void> {
  if (rolling) return;
  let expr: Expr;
  try {
    expr = parse(notation);
  } catch (e) {
    if (e instanceof NotationError) {
      $('#notation-error').textContent = e.message;
      $('#notation').setAttribute('aria-invalid', 'true');
    }
    return;
  }
  $('#notation-error').textContent = '';
  $('#notation').removeAttribute('aria-invalid');
  rolling = true;
  document.body.dataset.rolling = '1';
  const res = roll(expr, seed);
  const specs = physicalSpecs(res);
  $('#result').classList.remove('show', 'crit', 'fumble');
  $('#quote').classList.remove('show');
  await ensureScene();
  if (scene && specs) {
    $('#tray-2d').hidden = true;
    await scene.roll(specs, res.seed, impact);
  } else await roll2d(res);
  showResult(res);
  rolling = false;
  delete document.body.dataset.rolling;
}

/** Dice we can show physically (≤ 10 standard dice). Others use the 2D tray. */
function physicalSpecs(res: RollResult): DieSpec[] | null {
  const specs: DieSpec[] = [];
  for (const t of res.terms) {
    if (t.term.kind !== 'dice') continue;
    const sides = t.term.sides;
    for (const d of t.dice) {
      if (t.term.explode && d.exploded) return null;
      if (sides === 100) {
        const v = d.value === 100 ? 0 : d.value;
        specs.push({ sides: 10, value: Math.floor(v / 10) * 10, tens: true }, { sides: 10, value: v % 10 === 0 ? 10 : v % 10 });
      } else if ([4, 6, 8, 10, 12, 20].includes(sides)) specs.push({ sides, value: d.value });
      else return null;
    }
  }
  return specs.length && specs.length <= 10 ? specs : null;
}

async function roll2d(res: RollResult): Promise<void> {
  const box = $('#tray-2d');
  box.hidden = false;
  const dice = res.terms.flatMap((t) => (t.term.kind === 'dice' ? t.dice.map((d) => ({ d, sides: (t.term as { sides: number }).sides })) : []));
  box.innerHTML = dice.map(({ d, sides }) => `<span class="die2d ${d.kept ? '' : 'dropped'}" data-sides="${sides}"><small>d${sides === 100 ? '%' : sides}</small><b>${d.value}</b></span>`).join('');
  if (!prefersReducedMotion()) {
    box.querySelectorAll('.die2d').forEach((el, i) => (el as HTMLElement).animate([{ transform: 'rotate(-200deg) scale(.4)', opacity: 0 }, { transform: 'rotate(10deg) scale(1.08)', opacity: 1, offset: 0.7 }, { transform: 'none' }], { duration: 450 + i * 60, easing: 'cubic-bezier(.2,.8,.3,1)' }));
    impact(20);
    await new Promise((r) => setTimeout(r, 500));
  }
}

function describeRoll(res: RollResult): string {
  return res.terms
    .map((t, i) => {
      const sign = i === 0 ? (t.subtotal < 0 ? '−' : '') : t.term.sign < 0 ? ' − ' : ' + ';
      if (t.term.kind === 'const') return `${sign}${t.term.value}`;
      const parts = t.dice.map((d) => `<span class="${d.kept ? 'kept' : 'dropped'}${d.exploded ? ' boom' : ''}">${d.value}</span>`).join(' ');
      return `${sign}${t.term.label} [${parts}]`;
    })
    .join('');
}

let lastQuote: string | undefined;
function showResult(res: RollResult): void {
  const r = $('#result');
  r.querySelector('.total')!.textContent = String(res.total);
  r.querySelector('.detail')!.innerHTML = `${esc(res.expr.source)} → ${describeRoll(res)}`;
  r.classList.add('show');
  const quote = pickQuote(moodOf(res.natural, res.terms.flatMap((t) => (t.term.kind === 'dice' ? t.dice.filter((d) => d.kept).map((d) => ({ value: d.value, sides: (t.term as { sides: number }).sides })) : []))), res.seed, lastQuote);
  lastQuote = quote.text;
  $('#quote blockquote').textContent = quote.text;
  $('#quote figcaption').textContent = quote.by;
  $('#quote').classList.add('show');
  $('#live').textContent = `Rolled ${res.expr.source}: ${res.total}. ${quote.text}`;
  if (res.natural === 'crit') {
    r.classList.add('crit');
    tray.classList.remove('shake');
    void tray.offsetWidth;
    tray.classList.add('shake', 'gold');
    setTimeout(() => tray.classList.remove('gold'), 1200);
    [523, 659, 784, 1047].forEach((f, i) => tone({ freq: f, dur: 0.4, type: 'triangle', gain: 0.15, delay: i * 0.07 }));
  } else if (res.natural === 'fumble') {
    r.classList.add('fumble');
    if (prefs.trombone) [392, 370, 349, 294].forEach((f, i) => tone({ freq: f, dur: i === 3 ? 0.9 : 0.35, type: 'sawtooth', gain: 0.07, delay: i * 0.38, slideTo: i === 3 ? 260 : undefined }));
  }
  const item: HistoryItem = { notation: res.expr.source, total: res.total, detail: describeRoll(res), seed: res.seed, at: Date.now(), nat: res.natural };
  history = [item, ...history].slice(0, 200);
  store.set('dice:history', history);
  const key = normalise(res.expr.source);
  (observed[key] ??= []).push(res.total);
  if (observed[key].length > 5000) observed[key].shift();
  store.set('dice:observed', observed);
  reportProgress(GAME_ID, { played: history.length, best: `Last roll ${res.expr.source} = ${res.total}` });
  history_();
  if (activeTab === 'odds') odds(res.expr.source);
  const url = new URL(location.href);
  url.hash = `#roll=${encodeURIComponent(res.expr.source)}&seed=${res.seed}`;
  $('#share').removeAttribute('disabled');
  $('#share').dataset.url = url.toString();
}

const normalise = (s: string) => s.toLowerCase().replace(/\s+/g, '');

// ---------------------------------------------------------------- controls
const QUICK = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20', 'd%'];
$('#quick').innerHTML = QUICK.map((d) => `<button class="qd" data-d="${d}" aria-label="Roll one ${d}"><svg viewBox="0 0 40 40" aria-hidden="true">${diceIcon(d)}</svg><span>${d}</span></button>`).join('');
$('#quick').addEventListener('click', (e) => {
  const d = (e.target as HTMLElement).closest<HTMLElement>('[data-d]')?.dataset.d;
  if (!d) return;
  const n = Number(($('#count') as HTMLInputElement).value) || 1;
  const notation = `${n > 1 ? n : ''}${d}`;
  ($('#notation') as HTMLInputElement).value = notation;
  void doRoll(notation);
});
$('#roll-form').addEventListener('submit', (e) => {
  e.preventDefault();
  void doRoll(($('#notation') as HTMLInputElement).value);
});
document.querySelectorAll<HTMLButtonElement>('[data-example]').forEach((b) =>
  b.addEventListener('click', () => {
    ($('#notation') as HTMLInputElement).value = b.dataset.example!;
    void doRoll(b.dataset.example!);
  }),
);
$('#share').addEventListener('click', async () => {
  const url = $('#share').dataset.url;
  if (!url) return;
  if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ url, title: 'My dice roll' }).catch(() => {});
  else await navigator.clipboard.writeText(url).then(() => toast('Link copied — it replays this exact roll'));
});
window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement || e.ctrlKey || e.metaKey) return;
  if (e.key === 'r' || e.key === 'R' || e.key === ' ') {
    e.preventDefault();
    void doRoll(($('#notation') as HTMLInputElement).value || 'd20');
  }
});

const matSel = $('#material') as HTMLSelectElement;
const colorIn = $('#color') as HTMLInputElement;
const mode3d = $('#mode3d') as HTMLInputElement;
const tromb = $('#trombone') as HTMLInputElement;
matSel.value = prefs.material;
colorIn.value = prefs.color;
mode3d.checked = prefs.mode3d;
tromb.checked = prefs.trombone;
matSel.addEventListener('change', () => {
  prefs.material = matSel.value as Material;
  if (scene) scene.material = prefs.material;
  savePrefs();
});
colorIn.addEventListener('input', () => {
  prefs.color = colorIn.value;
  if (scene) scene.color = prefs.color;
  savePrefs();
});
mode3d.addEventListener('change', () => {
  prefs.mode3d = mode3d.checked;
  savePrefs();
  if (!prefs.mode3d && scene) {
    scene.dispose();
    scene = null;
    sceneLoading = null;
    tray.classList.remove('has-3d');
  }
});
tromb.addEventListener('change', () => {
  prefs.trombone = tromb.checked;
  savePrefs();
});

// ---------------------------------------------------------------- tabs
let activeTab = store.get('dice:tab', 'history');
const panels = ['daily', 'history', 'odds', 'presets', 'stats', 'initiative'];
document.querySelectorAll<HTMLButtonElement>('[role="tab"]').forEach((t) =>
  t.addEventListener('click', () => {
    activeTab = t.dataset.tab!;
    store.set('dice:tab', activeTab);
    renderTabs();
  }),
);
function renderTabs(): void {
  document.querySelectorAll<HTMLButtonElement>('[role="tab"]').forEach((t) => {
    const on = t.dataset.tab === activeTab;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
  });
  panels.forEach((p) => ($(`#panel-${p}`).hidden = p !== activeTab));
  if (activeTab === 'daily') renderDaily($('#panel-daily'), GAME_ID);
  if (activeTab === 'history') history_();
  if (activeTab === 'odds') odds(($('#notation') as HTMLInputElement).value || '2d6');
  if (activeTab === 'presets') presets();
  if (activeTab === 'initiative') initiative();
}

function history_(): void {
  const el = $('#panel-history');
  if (!history.length) {
    el.innerHTML = '<p class="muted">No rolls yet. Press <kbd>R</kbd> or <kbd>Space</kbd> to roll.</p>';
    return;
  }
  el.innerHTML = `<ol class="hist">${history
    .slice(0, 40)
    .map((h) => `<li class="${h.nat ?? ''}"><b class="tabular">${h.total}</b><span>${esc(h.notation)}</span><small>${h.detail}</small><button class="btn btn-sm btn-ghost" data-again="${esc(h.notation)}">Again</button></li>`)
    .join('')}</ol><button class="btn btn-sm" id="clear-hist">Clear history</button>`;
  el.querySelectorAll<HTMLElement>('[data-again]').forEach((b) => b.addEventListener('click', () => void doRoll(b.dataset.again!)));
  el.querySelector('#clear-hist')!.addEventListener('click', () => {
    history = [];
    store.set('dice:history', []);
    for (const k of Object.keys(observed)) delete observed[k];
    store.set('dice:observed', {});
    history_();
  });
}

// ---------------------------------------------------------------- odds: distribution + chi-square + calculator
function odds(notation: string): void {
  const el = $('#panel-odds');
  let expr: Expr;
  try {
    expr = parse(notation);
  } catch {
    expr = parse('2d6');
  }
  const dist = distribution(expr);
  const obs = observed[normalise(expr.source)] ?? [];
  const keys = [...dist.pmf.keys()].sort((a, b) => a - b);
  const counts = new Map<number, number>();
  obs.forEach((v) => counts.set(v, (counts.get(v) ?? 0) + 1));
  const maxP = Math.max(...dist.pmf.values(), ...(obs.length ? [...counts.values()].map((c) => c / obs.length) : [0]));
  const shown = keys.length > 60 ? keys.filter((k) => dist.pmf.get(k)! > 1e-4) : keys;
  const W = 640;
  const H = 200;
  const bw = W / shown.length;
  const bars = shown
    .map((k, i) => {
      const p = dist.pmf.get(k)!;
      const o = obs.length ? (counts.get(k) ?? 0) / obs.length : 0;
      return `<g><rect class="theory" x="${i * bw + 1}" y="${H - (p / maxP) * H}" width="${Math.max(1, bw - 2)}" height="${(p / maxP) * H}"><title>${k}: ${(p * 100).toFixed(2)}% expected</title></rect>${obs.length ? `<rect class="obs" x="${i * bw + bw * 0.25}" y="${H - (o / maxP) * H}" width="${Math.max(1, bw * 0.5)}" height="${(o / maxP) * H}"><title>${k}: ${(o * 100).toFixed(1)}% of your ${obs.length} rolls</title></rect>` : ''}${shown.length <= 30 || i % Math.ceil(shown.length / 20) === 0 ? `<text x="${i * bw + bw / 2}" y="${H + 14}">${k}</text>` : ''}</g>`;
    })
    .join('');
  const chi = chiSquare(obs, dist);
  const verdict = !chi
    ? `Roll ${expr.source} at least 20 times to test your dice (you have ${obs.length}).`
    : chi.p < 0.01
      ? `These rolls look suspicious: χ²(${chi.df}) = ${chi.chi2.toFixed(1)}, p = ${chi.p < 0.001 ? '< 0.001' : chi.p.toFixed(3)}. With truly fair dice that happens less than 1% of the time — but it does happen.`
      : `Your dice look fair: χ²(${chi.df}) = ${chi.chi2.toFixed(1)}, p = ${chi.p.toFixed(2)} over ${obs.length} rolls.`;
  const target = Number(store.get('dice:target', Math.round(dist.mean)));
  el.innerHTML = `
    <div class="odds-head"><h3>${esc(expr.source)}</h3><span class="muted tabular">range ${dist.min}–${dist.max} · average ${dist.mean.toFixed(2)}${dist.exact ? '' : ' · approximate (simulated)'}</span></div>
    <figure class="chart"><svg viewBox="0 -6 ${W} ${H + 24}" role="img" aria-label="Expected distribution of ${esc(expr.source)}${obs.length ? ' with your rolls overlaid' : ''}">${bars}</svg>
      <figcaption><span class="key theory"></span> exact probability ${obs.length ? '<span class="key obs"></span> your rolls' : ''}</figcaption></figure>
    <p class="verdict">${verdict}</p>
    <form class="calc row" id="calc"><label>Chance of rolling at least <input type="number" id="target" value="${target}" class="tabular"></label><span class="calc-out tabular"></span></form>
    <p class="muted">Probabilities are computed exactly by convolving each die's distribution — no simulation${dist.exact ? '' : ' (except very large keep-highest pools, marked approximate)'}.</p>`;
  const out = el.querySelector<HTMLElement>('.calc-out')!;
  const upd = () => {
    const t = Number(el.querySelector<HTMLInputElement>('#target')!.value);
    store.set('dice:target', t);
    const p = probAtLeast(dist, t);
    out.innerHTML = `on ${esc(expr.source)}: <b>${(p * 100).toFixed(p > 0.999 || p < 0.001 ? 3 : 1)}%</b>${p > 0 && p < 1 ? ` (about 1 in ${(1 / p).toFixed(p > 0.5 ? 2 : 1)})` : ''}`;
  };
  el.querySelector('#target')!.addEventListener('input', upd);
  el.querySelector('#calc')!.addEventListener('submit', (e) => e.preventDefault());
  upd();
}
$('#notation').addEventListener('input', () => {
  if (activeTab !== 'odds') return;
  try {
    parse(($('#notation') as HTMLInputElement).value);
    odds(($('#notation') as HTMLInputElement).value);
  } catch {
    /* typing */
  }
});

// ---------------------------------------------------------------- presets & characters
interface Preset {
  name: string;
  notation: string;
  character: string;
}
const DEFAULT_PRESETS: Preset[] = [
  { name: 'Longsword', notation: '1d8+3', character: 'Fighter' },
  { name: 'Attack (adv)', notation: '1d20 adv + 5', character: 'Fighter' },
  { name: 'Fireball', notation: '8d6', character: 'Wizard' },
  { name: 'Sneak attack', notation: '1d6+3d6', character: 'Rogue' },
];
function presets(): void {
  const list = store.get<Preset[]>('dice:presets', DEFAULT_PRESETS);
  const el = $('#panel-presets');
  const chars = [...new Set(list.map((p) => p.character || 'General'))];
  el.innerHTML = `${chars
    .map((c) => `<h3>${esc(c)}</h3><div class="presets">${list.map((p, i) => ((p.character || 'General') === c ? `<div class="preset"><button class="btn" data-run="${i}"><b>${esc(p.name)}</b><span>${esc(p.notation)}</span></button><button class="btn btn-ghost btn-sm" data-del="${i}" aria-label="Delete ${esc(p.name)}">✕</button></div>` : '')).join('')}</div>`)
    .join('')}
    <form class="row add-preset" id="add-preset"><input id="p-name" placeholder="Name (e.g. Greataxe)" required maxlength="30"><input id="p-not" placeholder="Dice (e.g. 1d12+4)" required maxlength="40"><input id="p-char" placeholder="Character" maxlength="30"><button class="btn btn-primary">Save preset</button></form>`;
  el.querySelectorAll<HTMLElement>('[data-run]').forEach((b) => b.addEventListener('click', () => {
    const p = list[Number(b.dataset.run)];
    ($('#notation') as HTMLInputElement).value = p.notation;
    void doRoll(p.notation);
  }));
  el.querySelectorAll<HTMLElement>('[data-del]').forEach((b) => b.addEventListener('click', () => {
    list.splice(Number(b.dataset.del), 1);
    store.set('dice:presets', list);
    presets();
  }));
  el.querySelector('#add-preset')!.addEventListener('submit', (e) => {
    e.preventDefault();
    const notation = (el.querySelector('#p-not') as HTMLInputElement).value;
    try {
      parse(notation);
    } catch (err) {
      return toast((err as Error).message);
    }
    list.push({ name: (el.querySelector('#p-name') as HTMLInputElement).value, notation, character: (el.querySelector('#p-char') as HTMLInputElement).value || 'General' });
    store.set('dice:presets', list);
    presets();
  });
}

// ---------------------------------------------------------------- D&D stat roller
$('#roll-stats').addEventListener('click', () => {
  const rows = Array.from({ length: 6 }, () => roll(parse('4d6kh3')));
  const scores = rows.map((r) => r.total);
  const pb = pointBuyEquivalent(scores);
  $('#stats-out').innerHTML = `<ol class="statrows">${rows
    .map((r) => `<li><b class="tabular">${r.total}</b><span class="tabular">(${modifier(r.total) >= 0 ? '+' : ''}${modifier(r.total)})</span><small>${r.terms[0].dice.map((d) => `<span class="${d.kept ? 'kept' : 'dropped'}">${d.value}</span>`).join(' ')}</small></li>`)
    .join('')}</ol>
    <p class="tabular">Total ${scores.reduce((a, b) => a + b, 0)} · modifiers ${scores.reduce((a, s) => a + modifier(s), 0) >= 0 ? '+' : ''}${scores.reduce((a, s) => a + modifier(s), 0)} · ${pb === null ? 'outside the 8–15 point-buy range (no exact equivalent)' : `worth <b>${pb}</b> point-buy points (standard is 27)`}</p>`;
});

// ---------------------------------------------------------------- initiative tracker
interface Combatant {
  name: string;
  mod: number;
  roll?: number;
}
function initiative(): void {
  const list = store.get<Combatant[]>('dice:init', []);
  const el = $('#panel-initiative');
  const sorted = [...list].sort((a, b) => (b.roll ?? -99) - (a.roll ?? -99) || b.mod - a.mod);
  el.innerHTML = `
    <form class="row" id="add-c"><input id="c-name" placeholder="Name" required maxlength="24"><label>Init. modifier <input id="c-mod" type="number" value="0" class="tabular" style="width:5em"></label><button class="btn">Add</button></form>
    <ol class="init">${sorted.map((c) => `<li><b class="tabular">${c.roll ?? '–'}</b><span>${esc(c.name)}</span><small class="tabular">${c.mod >= 0 ? '+' : ''}${c.mod}</small><button class="btn btn-ghost btn-sm" data-rm="${esc(c.name)}" aria-label="Remove ${esc(c.name)}">✕</button></li>`).join('')}</ol>
    <div class="row"><button class="btn btn-primary" id="roll-init" ${list.length ? '' : 'disabled'}>Roll initiative for everyone</button><button class="btn btn-ghost" id="clear-init">Clear</button></div>`;
  el.querySelector('#add-c')!.addEventListener('submit', (e) => {
    e.preventDefault();
    list.push({ name: (el.querySelector('#c-name') as HTMLInputElement).value, mod: Number((el.querySelector('#c-mod') as HTMLInputElement).value) || 0 });
    store.set('dice:init', list);
    initiative();
  });
  el.querySelectorAll<HTMLElement>('[data-rm]').forEach((b) => b.addEventListener('click', () => {
    store.set('dice:init', list.filter((c) => c.name !== b.dataset.rm));
    initiative();
  }));
  el.querySelector('#roll-init')!.addEventListener('click', () => {
    list.forEach((c) => (c.roll = roll(parse(`1d20${c.mod >= 0 ? '+' : ''}${c.mod}`)).total));
    store.set('dice:init', list);
    initiative();
  });
  el.querySelector('#clear-init')!.addEventListener('click', () => {
    store.set('dice:init', []);
    initiative();
  });
}

function diceIcon(d: string): string {
  const s = 'fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"';
  switch (d) {
    case 'd4': return `<path d="M20 4L36 34H4Z" ${s}/>`;
    case 'd6': return `<rect x="6" y="6" width="28" height="28" rx="4" ${s}/>`;
    case 'd8': return `<path d="M20 3L36 20L20 37L4 20Z" ${s}/><path d="M4 20H36" ${s}/>`;
    case 'd10': return `<path d="M20 3L36 17L20 37L4 17Z" ${s}/><path d="M4 17L20 23L36 17M20 23V37" ${s}/>`;
    case 'd12': return `<path d="M20 3L35 13L30 33H10L5 13Z" ${s}/>`;
    case 'd20': return `<path d="M20 3L36 12V28L20 37L4 28V12Z" ${s}/><path d="M20 3L10 25H30Z M4 12L10 25 M36 12L30 25 M10 25L20 37L30 25" ${s}/>`;
    default: return `<circle cx="14" cy="20" r="10" ${s}/><circle cx="27" cy="20" r="10" ${s}/>`;
  }
}

// ---------------------------------------------------------------- boot
const openDaily = () => {
  if (location.hash !== '#daily') return;
  activeTab = 'daily';
  renderTabs();
  $('#panel-daily').scrollIntoView({ block: 'center' });
};
addEventListener('hashchange', openDaily);
renderTabs();
openDaily();
const m = location.hash.match(/roll=([^&]+)&seed=(\d+)/);
if (m) {
  const notation = decodeURIComponent(m[1]);
  ($('#notation') as HTMLInputElement).value = notation;
  $('#shared-note').hidden = false;
  void doRoll(notation, Number(m[2]));
} else if (!history.length) $('#result').classList.remove('show');
// warm the 3D scene up after first paint so the first roll is instant
// Load three.js + physics on the first sign of a real visitor (pointer, touch, key, scroll) rather
// than during page load, so the first paint and first input stay fast. Rolling also loads it.
if (can3d()) {
  const intents = ['pointermove', 'pointerdown', 'touchstart', 'keydown', 'scroll', 'wheel'] as const;
  const go = () => {
    intents.forEach((t) => removeEventListener(t, go));
    void ensureScene();
  };
  intents.forEach((t) => addEventListener(t, go, { once: true, passive: true }));
}
