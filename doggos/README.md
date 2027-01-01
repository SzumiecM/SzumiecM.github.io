<div align="center">
  <br />
  <a href="https://szumiecm.github.io/doggos/">
    <img src="logo.svg" alt="Doggos Logo" width="100" height="100">
  </a>

  <h1 align="center">Doggos — Fair Treat-Belt Puzzle</h1>

  <p align="center">
    <strong>Zero Dependencies • Solver-Verified • Mobile-First PWA • Battery-Light SVG</strong>
  </p>
</div>

<br />

## Overview

**Doggos** is a fair, zero-dark-pattern mobile loop-boarding puzzle game built with pure Vanilla ES modules, semantic HTML5, CSS3, and procedural in-house SVGs. Every single campaign stage (`Levels 1–1000+`), Boss stage, Species Split stage, and Daily Doggo board is mathematically verified solvable by a deterministic solver before you play.

- **No timers, no hidden-info blockers, no ads, no paywall bowl nagging.**
- **12 Pet Classes from 6 Ultra-Vivid Hues × 2 Species:** Dogs eat **Standing Bones**; Cats eat **Standing Fishies**. Early stages (`L1–L5`) use 6 distinct hues, while Hard & Extra-Hard stages introduce **Same-Color Dog & Cat pairs** (e.g., Gold Corgi + Gold Cat) with distinct Cat-ear tile frames, whiskers, mini-food corner badges, and 12 dual-coded geometric emblems—plus a High-Contrast palette toggle.
- **Idiot-Proof Capacities:** Every regular pet eats strictly **4** snacks, Big Bosses eat **8**, and Mega Bosses eat **16**.
- **Crystal-Clear Pipes:** Single ordered top pipe (20 visible standing snacks) by default, plus the **Species Split Pipes** modifier (Left = Bones only, Right = Fish only — feeding a Dog pulls the next Bone; feeding a Cat pulls the next Fish).
- **iPhone & Android PWA ready:** Offline Service Worker, `viewport-fit=cover` safe-area layout, subtle Android haptics, `1×/2×` speed toggle, Battery Saver mode, and dynamic 180×180 `apple-touch-icon` hydration from `logo.svg`.

---

## Special Stages & Modifiers

- **Boss Stages (Every 5th Level):** Giant 2-cell Dog & Cat Bosses (*Big Boy Barnaby*, *Captain Whiskers*, *Duchess Purr*, etc.) with **8** or **16** snack appetites.
- **Same-Color Dogs & Cats (`L6+`):** Tracks both hue and species/shape — Gold Bones only feed Gold Corgis; Gold Fish only feed Gold Cats.
- **Species Split Pipes (`L6, L10, L14…`):** Left Pipe dispenses **Bones only** (advances when a Dog eats) and Right Pipe dispenses **Fish only** (advances when a Cat eats) for deep, zero-guesswork pipe control.
- **Variable Bowl Layouts:** Tight **3-Bowl Squeeze** Extra-Hard boards, classic **4-Bowl** stages, and massive **5-Bowl Mega Pack** `7×7` boards (up to 46 pets).
- **Key Pet & Fenced Gate:** A transparent padlock gate holds 1–2 fenced pets until the Key-Collar Pet finishes eating and departs.
- **Best Buddies (Leashed Pair):** Two adjacent pets clipped together by a leash—both must be clear and dispatch together into 2 open bowls.
- **Daily Doggo:** Deterministic calendar-date special stage (`YYYY-MM-DD`) with 7 rotating weekday themes and local streak tracking.

---

## Architecture

```text
doggos/
  index.html              # Mobile-first semantic HTML5, offline CSP, iOS PWA meta tags
  style.css               # Dark twilight mobile UI, 100dvh safe-area layout, reduced-motion
  logo.svg                # Standalone in-house vector icon
  manifest.webmanifest    # Standalone portrait PWA manifest
  sw.js                   # Offline-first shell Service Worker
  src/
    engine/
      config.js           # 12 Dog/Cat classes, 1..1000+ campaign curve, daily themes, solver budgets
      rng.js              # Seeded mulberry32 PRNG + shareable base36 seed codes
      sim.js              # Pure deterministic rules (DAG raycast, conservation, Species Pipes, closest-to-full, settle-before-loss)
      solver.js           # Canonical memoized guided DFS solver (sorted bay tuples, 1-ply unblock vision) + calibration bots
      generator.js        # Acyclic reverse-placed grid builder, topological burial bias, chunked queue synthesis, safe fallback
      worker.js           # ES module Web Worker prefetching Level N+1 (+ main-thread fallback)
    ui/
      svgTheme.js         # Procedural 12 Dog/Cat breeds, Cat-ear tile path, standing Bones/Fish, bold arrows, Web Audio synth
      render.js           # Pooled SVG renderer with continuously spinning belt, pet-to-bowl hops, and pipe slides
      app.js              # Touch/keyboard controls, Solver Hint, Restart, 1x/2x speed, haptics, localStorage, URL sync
```

---

## Difficulty Knobs (`src/engine/config.js`)

Edit `BREEDS`, `SOLVER_BUDGET`, and `getCampaignStageSpec()` to tune:
- `rows`, `cols`, `dogCount` (up to `7×7` / 46 pets), `colors` (`3..12` classes), `maxBays` (`3 / 4 / 5`)
- `ringCapacity` (`16–20` packed standing belt slots), `pipeMode` (`'single' | 'species'`)
- `window` (`W`, bounded chunk shuffle radius) and `burialBias` (pushes rim-pet finishing snacks behind interior blockers)
- `hasBoss`, `bossCapacity` (`8 | 16`), `bossSpecies`, `keyGates`, `buddyPairs`

---

## Shareable URL Parameters

- Campaign level & custom seed: `?level=30&seed=K4P9Z1`
- Specific Daily Doggo: `?daily=2026-12-31`

---

## Running the Zero-Dependency Verifier

From the repository root (or the `feat/doggos` worktree):

```bash
node tests/doggos/verify_levels.mjs
```

It verifies:
1. Exact class/bite conservation on levels `1..60`, endless samples up to `Level 1000`, and 7 days of Daily Doggos.
2. Topological acyclicity (spatial blockers + key locks + leashed buddies) and strict `4/8/16` capacities on every board.
3. Strict Bone/Fish separation on every `Species Split Pipes` stage.
4. Full step-by-step replay of every solver path through `sim.js` asserting `status === 'WON'` and zero leftover treats.
5. Dedicated unit tests for **settle-before-loss**, **closest-to-full boarding priority**, **same-color Dog vs. Cat non-crossover**, **Species Split Pipe refill routing**, **Key Gates**, **Best Buddies**, and **`×2` Mega-Fish**.
6. Per-band generation timing (median / p95), average `peakBayUsage`, random-bot win rate, and greedy-bot win rate.
