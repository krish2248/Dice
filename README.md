# Dice Roller — 3D dice, D&D notation, exact odds

![Rolling a d20](docs/screenshot.png)

**Roll:** https://krish2248.github.io/Dice/

| Phone | Odds and fairness |
|---|---|
| <img src="docs/phone.png" width="260" alt="Four d20 on a phone"> | ![Odds chart](docs/odds.png) |

## Features
- **3D dice with real physics** (three.js + cannon-es): d4, d6, d8, d10, d12, d20 and d% (tens + units d10). They fall on torch-lit flagstones with a ring of carved runes; resin, metal or glow dice; any colour.
- **A line after every roll**: Gandalf, Yoda, Spock, Skyrim guards or the Dungeon Master, chosen by how the roll went. A natural 1 gets the quote it deserves. 48 quotes in [`src/quotes.ts`](src/quotes.ts), each with its source.
- **Fair by construction**: each roll draws a 32-bit seed from `crypto.getRandomValues`, turned into faces with rejection sampling (no modulo bias). The physics is simulated silently first; the fair number is then printed on whichever face lands up, and the recorded motion is played back.
- **Dice notation**: `2d6+3`, `1d20 adv`, `1d20 dis`, `4d6kh3` / `4d6dl1`, `d%`, exploding `3d6!`, mixed terms like `1d8+2d6-1`.
- **Daily odds**: three rounds a day, the same for everyone: pick the roll most likely to reach the target, then see the exact chances. Streaks and a shareable result.
- **Exact odds**: distributions computed by convolution (keep-highest by enumeration); "chance of at least N" calculator; chart of your own rolls against theory with a chi-square goodness-of-fit test and a plain-language verdict.
- **Tabletop tools**: history, presets grouped by character, D&D stat roller (6 × 4d6 drop lowest with point-buy equivalent), initiative tracker, shareable roll links that replay the exact same roll.
- Natural 20: gold flash + small shake; natural 1: sad trombone (toggle). 2D dice when motion is reduced or WebGL is unavailable.
- SEO pages with exact tables: [/dice/d20/](https://krish2248.github.io/Dice/dice/d20/), [/dice/2d6/](https://krish2248.github.io/Dice/dice/2d6/), [/dice/4d6-drop-lowest/](https://krish2248.github.io/Dice/dice/4d6-drop-lowest/).

## How a roll works
```mermaid
flowchart LR
  A[Notation<br/>4d6kh3] --> B[Random seed]
  B --> C[Fair numbers]
  B --> D[Silent physics run]
  C --> E[Number printed on<br/>the face that lands up]
  D --> E
  E --> F[Total and quote]
```

## Run
```bash
npm install
npm run dev
npm test   # 36 tests: quotes, daily rounds, RNG uniformity (χ² on 100k rolls, d7 modulo-bias check), parser, keep/drop, exact probabilities, χ² p-values, point buy
npm run build
```
MIT licence.
