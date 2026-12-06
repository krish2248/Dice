# CONTEXT — Dice

## What this is
3D dice roller + tabletop toolkit. Live: https://krish2248.github.io/Dice/

## History
- 2025-04: static page with dice images; forced 8-second loading screen; played a missing `sounds/dice-roll.mp3`; missing favicon; empty dice slot that JS removed together with the theme button it had just shown; Math.random, no history.
- 2026-12-06 rebuild (brief 06): Vite + TypeScript; removed loader and images; crypto RNG; notation parser; exact distributions; 3D physics dice; tools; SEO pages.

## Architecture
- `src/dice/core.ts` RNG (mulberry32 stream from a crypto seed + rejection sampling), parser, roller, exact PMFs, chi-square (gammaQ), point buy.
- `src/dice/scene.ts` three.js scene + cannon-es pre-simulation; label swap so the RNG's value lands on top; d4 uses vertex labels; d10 is a planar pentagonal trapezohedron (ring height 0.10557…).
- `src/main.ts` UI; `tools/seo-pages.mjs` generates `dice/<slug>/index.html` + sitemap/robots at build.
- Tests `tests/core.test.ts` (28). Browser e2e (outside repo) covered 3D init, d20/4d6kh3/d%/notation errors, share-link replay, tables/materials, bulk rolls + χ² verdict, P(2d6≥10)=16.7%, history, presets, stat roller, initiative, SEO pages, phone.

## Open items
- Arcade hub route `/play/dice`; more SEO pages (d4, d8, 3d6, advantage) are one entry each in tools/seo-pages.mjs.
- Exploding dice and non-standard dice (d3, d7…) use the 2D tray.
