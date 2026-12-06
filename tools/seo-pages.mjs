// Generates static SEO pages with exact probability tables: /dice/d20/, /dice/2d6/, /dice/4d6-drop-lowest/
// (and a sitemap). Each page links into the roller with the notation pre-filled.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const SITE = 'https://krish2248.github.io/Dice/';
const enumerate = (count, sides, keep = count) => {
  const pmf = new Map();
  const total = sides ** count;
  const v = Array(count).fill(1);
  for (let n = 0; n < total; n++) {
    const s = [...v].sort((a, b) => b - a).slice(0, keep).reduce((a, b) => a + b, 0);
    pmf.set(s, (pmf.get(s) ?? 0) + 1 / total);
    for (let i = 0; i < count; i++) {
      if (v[i] < sides) { v[i]++; break; }
      v[i] = 1;
    }
  }
  return pmf;
};
const PAGES = [
  {
    slug: 'd20', notation: 'd20', title: 'd20 probability — chances of each roll on a 20-sided die', h1: 'd20 probabilities',
    pmf: enumerate(1, 20),
    body: `<p>A fair d20 gives every number from 1 to 20 the same 5% chance. The average roll is 10.5. In D&amp;D 5e a natural 20 (5%) is a critical hit and a natural 1 (5%) an automatic miss on attacks.</p>
      <p>With <b>advantage</b> you roll two d20s and keep the higher: your chance of a natural 20 rises to 9.75%, and the average to about 13.82. With disadvantage the average falls to about 7.18. <a href="../../#roll=1d20%20adv&amp;seed=1">Roll 1d20 with advantage</a>.</p>`,
    atLeast: true,
  },
  {
    slug: '2d6', notation: '2d6', title: '2d6 probability table — odds of every total from 2 to 12', h1: '2d6 probabilities',
    pmf: enumerate(2, 6),
    body: `<p>Two six-sided dice make a triangle: 7 is the most likely total (6 of 36 ways, 16.67%), 2 and 12 the least likely (1 in 36 each, 2.78%). That's why 7 matters so much in Catan and craps. The average is exactly 7.</p>`,
    atLeast: true,
  },
  {
    slug: '4d6-drop-lowest', notation: '4d6kh3', title: '4d6 drop lowest — ability score odds for D&D', h1: '4d6 drop the lowest',
    pmf: enumerate(4, 6, 3),
    body: `<p>The classic way to roll D&amp;D ability scores: roll four d6, ignore the lowest, add the other three. Scores range from 3 to 18, the most common result is 13 (about 13.3%), and the average is about 12.24 — higher than 3d6's 10.5. An 18 comes up about 1.6% of the time; at least one 18 in a set of six is about 9.3%.</p>
      <p>The <a href="../../">stat roller</a> rolls all six at once and tells you what the array is worth in point-buy.</p>`,
    atLeast: true,
  },
];
for (const p of PAGES) {
  const keys = [...p.pmf.keys()].sort((a, b) => a - b);
  const max = Math.max(...p.pmf.values());
  let tail = 1;
  const rows = keys.map((k) => {
    const pr = p.pmf.get(k);
    const row = `<tr><td>${k}</td><td>${(pr * 100).toFixed(2)}%</td><td>${(tail * 100).toFixed(2)}%</td><td><span class="seo-bar" style="width:${Math.round((pr / max) * 120)}px"></span></td></tr>`;
    tail -= pr;
    return row;
  });
  const mean = keys.reduce((s, k) => s + k * p.pmf.get(k), 0);
  const html = `<!doctype html>
<html lang="en" data-theme="neon">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${p.title}</title>
<meta name="description" content="${p.h1}: exact chance of every result, chance of rolling at least each number, and the average (${mean.toFixed(2)}). Roll ${p.notation} online with 3D dice.">
<link rel="canonical" href="${SITE}dice/${p.slug}/">
<link rel="icon" href="../../favicon.svg" type="image/svg+xml">
<script>try{var t=JSON.parse(localStorage.getItem('dice:theme')||localStorage.getItem('arcade:theme')||'null');if(t)document.documentElement.dataset.theme=t}catch(e){}</script>
</head>
<body>
<div id="app"><main>
<nav><a href="../../">← Dice roller</a></nav>
<article class="article">
<h1>${p.h1}</h1>
${p.body}
<p><a class="btn btn-primary" href="../../#roll=${encodeURIComponent(p.notation)}&amp;seed=${(Date.now() >>> 0) % 100000}">Roll ${p.notation} now</a></p>
<h2>Exact probability table</h2>
<table class="seo-table"><thead><tr><th>Result</th><th>Exactly</th><th>At least</th><th></th></tr></thead><tbody>${rows.join('')}</tbody></table>
<p class="muted">Average: ${mean.toFixed(4)}. Computed by enumerating every outcome.</p>
</article></main></div>
<script type="module" src="/src/seo.ts"></script>
</body></html>`;
  mkdirSync(path.join(ROOT, 'dice', p.slug), { recursive: true });
  writeFileSync(path.join(ROOT, 'dice', p.slug, 'index.html'), html);
}
const urls = ['', ...PAGES.map((p) => `dice/${p.slug}/`)];
writeFileSync(path.join(ROOT, 'public', 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((u) => `<url><loc>${SITE}${u}</loc></url>`).join('')}</urlset>\n`);
writeFileSync(path.join(ROOT, 'public', 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${SITE}sitemap.xml\n`);
console.log(`wrote ${PAGES.length} SEO pages`);
