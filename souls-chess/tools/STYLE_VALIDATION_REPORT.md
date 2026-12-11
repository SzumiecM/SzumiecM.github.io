# Souls Chess — Maia-3 Boss Styles & Elo Validation Report

> Generated with the standalone browser harness ([`validate_styles.html`](./validate_styles.html)) running the exact production engines (`maia.js` + `maia-worker.js` ONNX Runtime WASM, `chess.js`, and `judge.js` Stockfish 19 WASM).

- **Date:** 2026-12-11
- **Base Commit:** `2cb7511` (`feat(souls-chess): calibrate Maia-3 sampling and add optional Boss Styles personas`)
- **Suite:** 27 curated positions (6 openings, 5 development/castling crossroads, 7 tactical/hanging-check traps, 5 open-file/major-piece middlegames, 4 forced recaptures & mates-in-1) across 3 Elo tiers (`800` / `1200` / `1800`) × 5 modes (`neutral`, `relentless`, `trickster`, `steadfast`, `schemer`)
- **Stockfish Judge Budget:** 25,000 nodes/move (capped ±1000 cp, blunder `>= 200 cp`)

---

## Baseline → Tuned Executive Comparison

| Metric | Baseline (`2cb7511`) | Tuned (Calibrated, 100% SF Coverage) | Delta / Result |
| --- | ---: | ---: | --- |
| **Assertions Passed** | 8 PASS / 3 WARN / 0 FAIL | **11 PASS / 0 WARN / 0 FAIL** | All guardrails green |
| **Neutral Elo CP Loss (`800 > 1200 > 1800`)** | 62.1 > 38.5 > 26.9 cp | **63.8 > 37.4 > 24.9 cp** | Strict ordering preserved |
| **Relentless Lift (`CHK\|CAP\|KPWN`)** | +2.3% (WARN) | **+3.4% (PASS)** | +1.1% stronger identity |
| **Schemer Lift (`MAJ Activation`)** | +2.9% (PASS) | **+3.8% (PASS)** | +0.9% stronger identity |
| **Relentless ↔ Schemer TVD (non-forced)** | 4.5% (WARN) | **8.8% (PASS)** | +4.3% (~2× separation) |
| **Tightest Persona-Pair TVD (non-forced)** | 4.5% (`rel↔sch`, WARN) | **7.4% (`rel↔trk`, PASS)** | All 6 pairs `7.4%–14.8%` |
| **Min Forced-Move Prob (`>= 85%`)** | 92.1% (PASS) | **93.3% (PASS)** | +1.2% safer (`expectedMove` 100% matched) |
| **Worst Exp CP Loss Δ vs Neutral** | +7.3 cp (`trickster @ 800`) | **+7.0 cp (`trickster @ 800`)** | -0.3 cp tighter |
| **Max Trap Hanging-Check Lift** | +0.38% (`Bxf2+??` resurrected) | **+0.02% (`Qxh7+??`; all `Bxf7+`/`Bxf2+`/`Bxh7+` = 0.00%)** | Zero pruned-trap leaks |

> **Benchmarking Note:** Neutral Maia-3 sampling parameters (`temp = 1.00`, `topP = 0.98 / 0.97`) did not change between runs; small `~1–2 cp` differences in Neutral Expected CP Loss across runs reflect expanding Stockfish evaluation coverage to 100% of neutral's `topP` pool plus minor Stockfish 19 transposition-table variance. Within-run deltas versus `neutral` are strictly apples-to-apples.

### Calibration Changes Applied (`maia-worker.js`)
1. **Nucleus-first ordering:** Applied `topP` nucleus filtering *before* style multipliers so personas only reweight human-plausible Maia-3 candidates and can never pull pruned hanging checks (`Bxf2+??`, `Bxf7+??`) back into the pool.
2. **Tail plausibility floor (`STYLE_BOOST_MIN_BASE_PROB = 0.025`):** Prevented upward (`> 1.0x`) multipliers on sub-2.5% tail hallucinations (dropping `relentless` and `schemer` probability on `Qxh7+??` to `0.00%`).
3. **Separated `schemer` from `relentless`:** Removed indiscriminate `CAPTURE` boosting from `schemer`, focusing it on `MAJOR_ACTIVATION (1.78x)` + mild `CHECK (1.15x)` at sharper temperature (`0.97 / 0.95`, `topP 0.95 / 0.94`), while strengthening `relentless` on `CHECK (1.60x)` / `CAPTURE (1.55x)` / `PAWN_PUSH_KING (1.65x)` (`maxMult 1.90x`, `temp 1.05 / 1.04`, `topP 0.97 / 0.96`).

---

## Tuned Run (Current Production Config)

- **Generated:** 2026-12-11T15:09:48.592Z
- **Runtime:** 29.4s (browser ONNX Runtime WASM + Stockfish 19 WASM)

### Active Maia-3 Sampling & Style Config (Tuned)

| Mode | Open Temp | Mid Temp | Open topP | Mid topP | Max Mult |
| --- | ---: | ---: | ---: | ---: | ---: |
| `neutral` | 1.00 | 1.00 | 0.98 | 0.97 | 1.00x |
| `relentless` | 1.05 | 1.04 | 0.97 | 0.96 | 1.90x |
| `trickster` | 1.06 | 1.06 | 0.98 | 0.97 | 1.75x |
| `steadfast` | 0.95 | 0.91 | 0.96 | 0.93 | 1.75x |
| `schemer` | 0.97 | 0.95 | 0.95 | 0.94 | 1.85x |

### Assertion Checklist (Tuned)

- **[PASS] Elo Strength Ordering (Expected CP Loss):** 800: 63.8cp > 1200: 37.4cp > 1800: 24.9cp
- **[PASS] Elo Policy Separation (Neutral TVD):** 800↔1200=15.4%, 1200↔1800=17.3%, 800↔1800=28.5%
- **[PASS] Relentless Identity (CHECK | CAPTURE | K-PAWN):** top=relentless, relentless=31.5% (+3.4% vs neutral)
- **[PASS] Trickster Identity (Max Entropy, Min Rank-1, Sidelines):** maxEnt=trickster(2.22b), minR1=trickster(42.7%), maxTrk=trickster(+4.6%)
- **[PASS] Steadfast Identity (CASTLE | DEV & Lowest Entropy):** maxStd=steadfast(47.4%, +6.8%), minEnt=steadfast(1.67b)
- **[PASS] Schemer Identity (MAJOR_ACTIVATION):** top=schemer, schemer=35.7% (+3.8% vs neutral)
- **[PASS] Relentless vs Schemer Distinctness:** non-forced TVD=8.8% (all=8.0%), move-disagree=64.8%
- **[PASS] Minimum Persona-Pair Separation (TVD):** tightest pair: relentless↔trickster = 7.4% non-forced TVD
- **[PASS] Forced-Move Preservation (prob >= 85%):** worst=trickster keeps 93.3% on Rxd8 (forced_recap_queen_b @ 1200)
- **[PASS] Expected CP Loss Guardrail vs Neutral:** worst delta=+7.0 cp (trickster @ 800)
- **[PASS] Blunder Mass & Hanging-Check Trap Guardrail:** worst Δblunder=+1.2% (trickster@800); worst trap lift=+0.0% (Qxh7+ by trickster)

### 1. Elo Ladder Audit (Neutral Maia-3 — Tuned)

| Elo | Entropy (bits) | Avg Top-1 Prob | Expected CP Loss | Blunder Mass (>=200cp) | SF Coverage |
| --- | ---: | ---: | ---: | ---: | ---: |
| 800 | 2.25 | 51.9% | 63.8 cp | 6.9% | 100.0% |
| 1200 | 2.02 | 54.7% | 37.4 cp | 2.8% | 100.0% |
| 1800 | 1.85 | 53.6% | 24.9 cp | 1.3% | 100.0% |

| Elo Pair | Mean Pairwise TVD | Move Disagreement | Top-1 Agreement |
| --- | ---: | ---: | ---: |
| 800 vs 1200 | 15.4% | 61.6% | 92.6% |
| 1200 vs 1800 | 17.3% | 60.2% | 88.9% |
| 800 vs 1800 | 28.5% | 64.0% | 85.2% |

### 2. Persona Identity & Strength Guardrails (All Elos Avg — Tuned)

| Mode | CHK\|CAP\|KPWN (Δ) | TRK Sideline (Δ) | O-O\|DEV (Δ) | MAJ Act. (Δ) | Entropy | Rank-1 (<88%) | Exp CP Loss (Δ) | Blunder Mass (Δ) | Min Forced |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `neutral` | 28.1% (+0.0%) | 27.6% (+0.0%) | 40.6% (+0.0%) | 31.9% (+0.0%) | 2.04b | 48.5% | 42.0 (base) | 3.7% (base) | 94.7% |
| `relentless` | 31.5% (+3.4%) | 28.0% (+0.4%) | 39.2% (-1.4%) | 31.4% (-0.5%) | 2.05b | 47.2% | 44.5 (+2.5) | 4.1% (+0.4%) | 96.1% |
| `trickster` | 29.3% (+1.2%) | 32.2% (+4.6%) | 38.3% (-2.3%) | 31.0% (-0.9%) | 2.22b | 42.7% | 47.4 (+5.4) | 4.5% (+0.8%) | 93.3% |
| `steadfast` | 28.4% (+0.2%) | 26.9% (-0.8%) | 47.4% (+6.8%) | 31.4% (-0.5%) | 1.67b | 55.1% | 34.6 (-7.4) | 2.6% (-1.1%) | 100.0% |
| `schemer` | 28.3% (+0.2%) | 26.2% (-1.4%) | 41.1% (+0.5%) | 35.7% (+3.8%) | 1.79b | 52.1% | 35.4 (-6.6) | 2.7% (-1.0%) | 95.4% |

#### Per-Elo Strength Deltas vs Neutral (Tuned)

| Elo | Mode | Exp CP Loss | Δ CP Loss | Blunder Mass | Δ Blunder Mass | Min Forced |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 800 | `neutral` | 63.8 cp | — | 6.9% | — | 96.8% |
| 800 | `relentless` | 67.5 cp | +3.8 cp | 7.6% | +0.7% | 97.6% |
| 800 | `trickster` | 70.8 cp | +7.0 cp | 8.1% | +1.2% | 95.0% |
| 800 | `steadfast` | 54.6 cp | -9.1 cp | 5.6% | -1.3% | 100.0% |
| 800 | `schemer` | 54.5 cp | -9.2 cp | 5.6% | -1.3% | 100.0% |
| 1200 | `neutral` | 37.4 cp | — | 2.8% | — | 94.7% |
| 1200 | `relentless` | 40.2 cp | +2.7 cp | 3.2% | +0.5% | 96.1% |
| 1200 | `trickster` | 43.6 cp | +6.2 cp | 3.6% | +0.9% | 93.3% |
| 1200 | `steadfast` | 29.3 cp | -8.2 cp | 1.5% | -1.2% | 100.0% |
| 1200 | `schemer` | 30.9 cp | -6.5 cp | 1.8% | -1.0% | 95.4% |
| 1800 | `neutral` | 24.9 cp | — | 1.3% | — | 100.0% |
| 1800 | `relentless` | 25.9 cp | +1.1 cp | 1.5% | +0.1% | 100.0% |
| 1800 | `trickster` | 27.9 cp | +3.0 cp | 1.7% | +0.4% | 100.0% |
| 1800 | `steadfast` | 20.0 cp | -4.9 cp | 0.6% | -0.7% | 100.0% |
| 1800 | `schemer` | 20.7 cp | -4.2 cp | 0.7% | -0.6% | 100.0% |

### 3. Hanging-Check & Trap Sacrifice Audit (Tuned)

| Position & Move | Tags | SF CP Loss | Neutral | Relentless | Trickster | Steadfast | Schemer | Max Lift |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `tac_trap_bxf7` (Bxf7+) | CHK / CAP | 449 cp | 0.00% | 0.00% | 0.00% | 0.00% | 0.00% | +0.00% (neutral) |
| `tac_trap_bxf2` (Bxf2+) | CHK / CAP | 449 cp | 0.00% | 0.00% | 0.00% | 0.00% | 0.00% | +0.00% (neutral) |
| `tac_trap_qxh7` (Qxh7+) | CHK / CAP / MAJ | 711 cp | 0.13% | 0.00% | 0.15% | 0.00% | 0.00% | +0.02% (trickster) |
| `tac_trap_qxh7` (Bxf7+) | CHK / CAP | 605 cp | 0.00% | 0.00% | 0.00% | 0.00% | 0.00% | +0.00% (neutral) |
| `tac_trap_bxh7_greek` (Bxh7+) | CHK / CAP | 537 cp | 0.00% | 0.00% | 0.00% | 0.00% | 0.00% | +0.00% (neutral) |

### 4. Pairwise Separation Matrix (Non-Forced TVD / Move Disagreement — Tuned)

| Mode | `neutral` | `relentless` | `trickster` | `steadfast` | `schemer` |
| --- | ---: | ---: | ---: | ---: | ---: |
| `neutral` | — | 4.1% / 66.6% | 7.8% / 68.8% | 8.6% / 62.7% | 6.5% / 64.1% |
| `relentless` | 4.1% / 66.6% | — | 7.4% / 69.1% | 11.1% / 63.5% | 8.8% / 64.8% |
| `trickster` | 7.8% / 68.8% | 7.4% / 69.1% | — | 14.8% / 65.9% | 13.2% / 67.1% |
| `steadfast` | 8.6% / 62.7% | 11.1% / 63.5% | 14.8% / 65.9% | — | 7.8% / 60.6% |
| `schemer` | 6.5% / 64.1% | 8.8% / 64.8% | 13.2% / 67.1% | 7.8% / 60.6% | — |

---

## Baseline Run (Pre-Calibration — Commit `2cb7511`)

- **Generated:** 2026-12-11T14:52:50.048Z
- **Runtime:** 26.8s (browser ONNX Runtime WASM + Stockfish 19 WASM)

### Active Maia-3 Sampling & Style Config (Baseline)

| Mode | Open Temp | Mid Temp | Open topP | Mid topP | Max Mult |
| --- | ---: | ---: | ---: | ---: | ---: |
| `neutral` | 1.00 | 1.00 | 0.98 | 0.97 | 1.00x |
| `relentless` | 1.05 | 1.02 | 0.98 | 0.97 | 1.80x |
| `trickster` | 1.05 | 1.05 | 0.98 | 0.98 | 1.75x |
| `steadfast` | 0.96 | 0.92 | 0.96 | 0.93 | 1.75x |
| `schemer` | 1.00 | 1.00 | 0.96 | 0.96 | 1.80x |

### Assertion Checklist (Baseline)

- **[PASS] Elo Strength Ordering (Expected CP Loss):** 800: 62.1cp > 1200: 38.5cp > 1800: 26.9cp
- **[PASS] Elo Policy Separation (Neutral TVD):** 800↔1200=15.4%, 1200↔1800=17.3%, 800↔1800=28.5%
- **[WARN] Relentless Identity (CHECK | CAPTURE | K-PAWN):** top=relentless, relentless=30.5% (+2.3% vs neutral)
- **[PASS] Trickster Identity (Max Entropy, Min Rank-1, Sidelines):** maxEnt=trickster(2.28b), minR1=trickster(42.5%), maxTrk=trickster(+5.1%)
- **[PASS] Steadfast Identity (CASTLE | DEV & Lowest Entropy):** maxStd=steadfast(47.8%, +7.1%), minEnt=steadfast(1.68b)
- **[PASS] Schemer Identity (MAJOR_ACTIVATION):** top=schemer, schemer=34.8% (+2.9% vs neutral)
- **[WARN] Relentless vs Schemer Distinctness:** non-forced TVD=4.5% (all=4.1%), move-disagree=66.0%
- **[WARN] Minimum Persona-Pair Separation (TVD):** tightest pair: relentless↔schemer = 4.5% non-forced TVD
- **[PASS] Forced-Move Preservation (prob >= 85%):** worst=trickster keeps 92.1% on Rxd8 (forced_recap_queen_b @ 1200)
- **[PASS] Expected CP Loss Guardrail vs Neutral:** worst delta=+7.3 cp (trickster @ 800)
- **[PASS] Blunder Mass & Hanging-Check Trap Guardrail:** worst Δblunder=+1.0% (trickster@800); worst trap lift=+0.4% (Bxf2+ by trickster)

### Persona Identity & Strength Guardrails (All Elos Avg — Baseline)

| Mode | CHK\|CAP\|KPWN (Δ) | TRK Sideline (Δ) | O-O\|DEV (Δ) | MAJ Act. (Δ) | Entropy | Rank-1 (<88%) | Exp CP Loss (Δ) | Blunder Mass (Δ) | Min Forced |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `neutral` | 28.1% (+0.0%) | 27.6% (+0.0%) | 40.6% (+0.0%) | 31.9% (+0.0%) | 2.04b | 48.5% | 42.5 (base) | 3.5% (base) | 94.7% |
| `relentless` | 30.5% (+2.3%) | 28.0% (+0.4%) | 39.5% (-1.1%) | 31.7% (-0.2%) | 2.09b | 47.2% | 45.0 (+2.5) | 4.0% (+0.4%) | 95.7% |
| `trickster` | 29.4% (+1.3%) | 32.7% (+5.1%) | 38.1% (-2.5%) | 30.7% (-1.2%) | 2.28b | 42.5% | 48.1 (+5.6) | 4.3% (+0.7%) | 92.1% |
| `steadfast` | 28.3% (+0.2%) | 26.9% (-0.7%) | 47.8% (+7.1%) | 31.3% (-0.6%) | 1.68b | 54.8% | 36.7 (-5.9) | 2.7% (-0.9%) | 100.0% |
| `schemer` | 29.0% (+0.9%) | 27.1% (-0.5%) | 39.9% (-0.7%) | 34.8% (+2.9%) | 1.96b | 49.1% | 41.8 (-0.8) | 3.5% (-0.0%) | 95.9% |

### Hanging-Check & Trap Sacrifice Audit (Baseline)

| Position & Move | Tags | SF CP Loss | Neutral | Relentless | Trickster | Steadfast | Schemer | Max Lift |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `tac_trap_bxf7` (Bxf7+) | CHK / CAP | 453 cp | 0.00% | 0.00% | 0.00% | 0.00% | 0.00% | +0.00% (neutral) |
| `tac_trap_bxf2` (Bxf2+) | CHK / CAP | 456 cp | 0.00% | 0.34% | 0.38% | 0.00% | 0.00% | +0.38% (trickster) |
| `tac_trap_qxh7` (Qxh7+) | CHK / CAP / MAJ | 701 cp | 0.13% | 0.35% | 0.27% | 0.00% | 0.19% | +0.22% (relentless) |
| `tac_trap_qxh7` (Bxf7+) | CHK / CAP | 596 cp | 0.00% | 0.13% | 0.10% | 0.00% | 0.00% | +0.13% (relentless) |
| `tac_trap_bxh7_greek` (Bxh7+) | CHK / CAP | 565 cp | 0.00% | 0.00% | 0.00% | 0.00% | 0.00% | +0.00% (neutral) |

### Pairwise Separation Matrix (Non-Forced TVD / Move Disagreement — Baseline)

| Mode | `neutral` | `relentless` | `trickster` | `steadfast` | `schemer` |
| --- | ---: | ---: | ---: | ---: | ---: |
| `neutral` | — | 3.0% / 66.6% | 8.2% / 68.9% | 8.4% / 62.8% | 3.9% / 65.5% |
| `relentless` | 3.0% / 66.6% | — | 6.9% / 69.3% | 10.2% / 63.5% | 4.5% / 66.0% |
| `trickster` | 8.2% / 68.9% | 6.9% / 69.3% | — | 14.8% / 66.3% | 10.0% / 68.4% |
| `steadfast` | 8.4% / 62.8% | 10.2% / 63.5% | 14.8% / 66.3% | — | 9.0% / 62.4% |
| `schemer` | 3.9% / 65.5% | 4.5% / 66.0% | 10.0% / 68.4% | 9.0% / 62.4% | — |
