<div align="center">
  <br />
  <a href="https://szumiecm.github.io/doggos/">
    <img src="logo.svg" alt="Doggos Logo" width="100" height="100">
  </a>

  <h1 align="center">Doggos — Fair Treat-Belt Puzzle</h1>

  <p align="center">
    <strong>Zero Dependencies • Solver-Verified • Mobile-First PWA • Hybrid SVG &amp; Sprite-Atlas Canvas</strong>
  </p>
</div>

<br />

## Overview

**Doggos** is a fair, zero-dark-pattern mobile loop-boarding puzzle game built with pure Vanilla ES modules, semantic HTML5, CSS3, and procedural in-house SVGs. Every unlimited incremental level (`Level 1 → ∞`) is mathematically verified solvable by a deterministic solver before you play.

- **No timers, no hidden-info blockers, no ads, no paywall bowl nagging.**
- **12 Pet Classes from 6 Ultra-Vivid Hues × 2 Species:** Dogs eat **Standing Bones**; Cats eat **Standing Fishies**. Early stages (`L1–L5`) use 6 distinct hues, while Hard & Extra-Hard stages introduce **Same-Color Dog & Cat pairs** (e.g., Gold Corgi + Gold Cat) with distinct Cat-ear tile frames, whiskers, mini-food corner badges, and 12 dual-coded geometric emblems.
- **Idiot-Proof Capacities:** Regular pets eat **4**, Big Bosses eat **8**, and Mega Bosses eat **16**.
- **Crystal-Clear Pipes:** Single ordered top pipe (20 visible standing snacks) by default, plus the **Species Split Pipes** modifier (Left = Bones only, Right = Fish only — feeding a Dog pulls the next Bone; feeding a Cat pulls the next Fish).
- **Clean Mobile-First UX:** Unlimited incremental level flow, live completion bar, free solver-backed **Hint**, native pull-to-refresh, `1×/2×` speed toggle, lockable/shareable board seeds in Settings, subtle Android haptics, Battery Saver mode, and full iPhone/Android PWA support.

---

## Special Stages & Modifiers

- **Boss Stages (Every 5th Level):** Giant 2-cell Dog & Cat Bosses (*Big Boy Barnaby*, *Captain Whiskers*, *Duchess Purr*, etc.) with **8** or **16** snack appetites.
- **Same-Color Dogs & Cats (`L6+`):** Tracks both hue and species/shape — Gold Bones only feed Gold Corgis; Gold Fish only feed Gold Cats.
- **Species Split Pipes (`L6, L10, L14…`):** Left Pipe dispenses **Bones only** (advances when a Dog eats) and Right Pipe dispenses **Fish only** (advances when a Cat eats) for deep, zero-guesswork pipe control.
- **Variable Bowl Layouts:** Tight **3-Bowl Squeeze** Extra-Hard boards, classic **4-Bowl** stages, and massive **5-Bowl Mega Pack** `7×7` boards (up to 46 pets).
- **Key Pet & Fenced Gate:** A transparent padlock gate holds 1–2 fenced pets until the Key-Collar Pet finishes eating and departs.
- **Best Buddies (Leashed Pair):** Two adjacent pets clipped together by a leash—both must be clear and dispatch together into 2 open bowls.

---

## Architecture

```text
doggos/
  index.html              # Mobile-first semantic HTML5, offline CSP, iOS PWA meta tags
  style.css               # Dark twilight mobile UI, pull-to-refresh, 100dvh safe-area layout
  logo.svg                # Standalone in-house vector icon
  manifest.webmanifest    # Standalone portrait PWA manifest
  sw.js                   # Network-first offline-capable Service Worker
  src/
    engine/
      config.js           # 12 Dog/Cat classes, unlimited incremental curve, solver budgets
      rng.js              # Seeded mulberry32 PRNG + shareable base36 seed codes
      sim.js              # Pure deterministic rules (DAG raycast, conservation, Species Pipes, closest-to-full, settle-before-loss)
      solver.js           # Canonical memoized guided DFS solver (sorted bay tuples, 1-ply unblock vision) + calibration bots
      generator.js        # Acyclic reverse-placed grid builder, topological burial bias, chunked queue synthesis, safe fallback
      worker.js           # ES module Web Worker prefetching Level N+1 (+ main-thread fallback)
    ui/
      svgTheme.js         # Procedural 12 Dog/Cat breeds, Cat-ear tile path, bold arrows, Key badge, Web Audio synth
      spriteAtlas.js      # Procedural DPR-sharp Canvas2D sprite atlas (12 standing snacks + 24 Dog/Cat portraits)
      render.js           # 4-layer zero-overlap renderer (event-driven pipe + opaque belt strip + static SVG yard + on-demand FX canvas)
      app.js              # Touch/keyboard controls, mid-game cache, Solver Hint, Restart, Seed lock/share, 1x/2x speed, haptics, localStorage
```

---

## Shareable URL Parameters

- Specific level & locked seed: `?level=30&seed=K4P9Z1`

---

## Running the Zero-Dependency Verifier

From the repository root (or the `feat/doggos` worktree):

```bash
node tests/doggos/verify_levels.mjs
```

It verifies:
1. Exact class/bite conservation on levels `1..60` plus unlimited endless samples (`L75..L2500`).
2. Topological acyclicity (spatial blockers + key locks + leashed buddies) and strict `4/8/16` capacities on every board.
3. Strict Bone/Fish separation on every `Species Split Pipes` stage.
4. Full step-by-step replay of every solver path through `sim.js` asserting `status === 'WON'` and zero leftover treats.
5. Dedicated unit tests for **settle-before-loss**, **closest-to-full boarding priority**, **same-color Dog vs. Cat non-crossover**, **Species Split Pipe refill routing**, **Key Gates**, **Best Buddies**, and **`×2` Mega-Fish**.
6. Per-band generation timing (median / p95), average `peakBayUsage`, random-bot win rate, and greedy-bot win rate.
