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

**Doggos** is a fair, zero-dark-pattern mobile loop-boarding puzzle game built with pure Vanilla ES modules, semantic HTML5, CSS3, and procedural in-house SVGs. Every single campaign stage, Boss Stage, Fish Market modifier, and Daily Doggo board is mathematically verified solvable with `K = 4` bowls before you play.

- **No timers, no hidden-info blockers, no ads, no paywall bowl nagging.**
- **Dual-coded for colorblind safety:** Every breed has a distinct color, distinct dog silhouette (Corgi, Husky, Poodle, Beagle, Shiba, Dalmatian), and distinct geometric emblem stamped on both collars and treats—plus a High-Contrast palette toggle.
- **iPhone & Android PWA ready:** Offline Service Worker, `viewport-fit=cover` safe-area layout, and dynamic 180×180 `apple-touch-icon` hydration from `logo.svg` for crisp iOS Home Screen installation.

---

## Special Stages & Modifiers

- **Boss Stages (Every 5th Level):** Giant 2-cell Boss Dogs (*Big Boy Barnaby*, *Captain Chonkers*, *Sir Woofington*, etc.) with 8–12 bite appetites and a wider kennel blocker footprint.
- **Fish Market & `×2` Mega-Fish:** Treats switch to plump Fishies; featured-color fish arrive as golden `×2` Mega-Fish (2 bites each, strictly paired with even-capacity dogs for exact bite conservation) in schooling clumps.
- **Key Dog & Fenced Gate:** A transparent padlock gate holds 1–2 fenced doggos until the Key-Collar Dog finishes eating and departs.
- **Best Buddies (Leashed Pair):** Two adjacent doggos clipped together by a leash—both must be clear and dispatch together into 2 open bowls.
- **Daily Doggo:** Deterministic calendar-date special stage (`YYYY-MM-DD`) with rotating weekday modifiers and local streak tracking.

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
      config.js           # Tunable difficulty bands, sawtooth waves, bosses, daily schedule
      rng.js              # Seeded mulberry32 PRNG + shareable base36 seed codes
      sim.js              # Pure deterministic rules (DAG raycast, conservation, closest-to-full, settle-before-loss)
      solver.js           # Canonical memoized guided DFS solver (sorted bay tuples) + calibration bots
      generator.js        # Acyclic reverse-placed grid builder, key-jitter window shuffle, safe fallback
      worker.js           # ES module Web Worker prefetching Level N+1 (+ main-thread fallback)
    ui/
      svgTheme.js         # Procedural dog breeds, bones/fish/biscuits, dual-coded emblems, Web Audio synth
      render.js           # Pooled SVG renderer with adaptive battery-saving rAF (24fps idle, 15s auto-sleep)
      app.js              # Touch/keyboard controls, Undo, Solver Hint, Chill/Classic, localStorage, URL sync
```

---

## Difficulty Knobs (`src/engine/config.js`)

Edit `DIFFICULTY_BANDS`, `SOLVER_BUDGET`, and `getCampaignStageSpec()` to tune:
- `rows`, `cols`, `dogCount`, `colors`, `capacities` (capped at `6×6` and `6` colors for crisp `>= 44px` mobile touch targets)
- `ringCapacity` (`16`–`22`) and `window` (`W`, bounded key-jitter shuffle radius)
- `clumpChance` (schooling bursts on Fish Market & higher stages)
- `hasBoss`, `bossCapacity`, `megaFish`, `keyGates`, `buddyPairs`

---

## Shareable URL Parameters

- Campaign level & custom seed: `?level=12&seed=K4P9Z1`
- Specific Daily Doggo: `?daily=2026-12-30`

---

## Running the Zero-Dependency Verifier

From the repository root (or this branch worktree):

```bash
node tests/doggos/verify_levels.mjs
```

It verifies:
1. Exact color/bite conservation on levels `1..60`, random higher seeds, and 7 days of Daily Doggos.
2. Topological acyclicity (spatial blockers + key locks + leashed buddies) on every board.
3. Full step-by-step replay of every solver path through `sim.js` asserting `status === 'WON'` and zero leftover treats.
4. Dedicated unit tests for **settle-before-loss** and **closest-to-full boarding priority** (including oldest-docked tie-breaking and `×2` Mega-Fish conservation).
5. Per-band generation timing (median / p95), average `peakBayUsage`, random-bot win rate, and greedy-bot win rate.
