/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chess Crypt — Relic Loadout UI & Pure Relic Predicates (Crypt-Exclusive)
 *
 * Exports:
 *  - Pure logic helpers (zero DOM dependency, unit-testable in Node):
 *      hasEquippedRelic, normalizeEquippedRelics, toggleEquipRelic,
 *      unequipRelicSlot, canTriggerIroncladSeal, generateThreeOmensCandidates,
 *      isPureCryptVictory
 *  - UI components (strict CSP compliant — zero inline styles):
 *      createRelicIconSvg, CryptLoadoutBar (3-slot Relic Loadout bar + Vault tray)
 */

import { loc } from '../data/loc.js?v=1';
import { RELICS, RELIC_ORDER, CURSED_SEAL_ORDER, getRelic, isCursedSeal } from '../data/relics.js?v=4';
import { t, getLocale } from '../i18n.js?v=65';
import { svgEl, appendHourglassIcon24, bindDialogDismiss } from '../ui-helpers.js?v=3';

export const RELIC_SLOT_COUNT = 3;
export const FOCUS_CENSOR_TARGET_STREAK = 6;
export const DREAD_BELL_MAX_MATE_MOVES = 3;

/**
 * Pure helper: check whether a given relicId is present in a 3-slot loadout array.
 */
export function hasEquippedRelic(loadout, relicId) {
  if (!Array.isArray(loadout) || !relicId) return false;
  return loadout.includes(relicId);
}

/**
 * Pure helper: compact equipped relics to the leftmost slots (`[A, B, null]`).
 */
export function compactEquippedRelics(loadout) {
  const filled = [];
  if (Array.isArray(loadout)) {
    for (const id of loadout) {
      if (typeof id === 'string' && id) {
        filled.push(id);
        if (filled.length >= RELIC_SLOT_COUNT) break;
      }
    }
  }
  while (filled.length < RELIC_SLOT_COUNT) filled.push(null);
  return filled;
}

/**
 * Pure helper: normalize a 3-slot loadout against unlockedRelics, removing duplicates,
 * locked/unknown relic IDs, Cursed Seals (`category === 'cursed'` belongs strictly to
 * `equippedCursedSeal`), enforcing at most one Omen-category Relic, and compacting
 * equipped Relics into the leftmost slots.
 */
export function normalizeEquippedRelics(equippedRelics, unlockedRelics = ['hourglass']) {
  const unlockedSet = new Set(Array.isArray(unlockedRelics) ? unlockedRelics : ['hourglass']);
  const seen = new Set();
  const out = [];
  let omenSlotIdx = -1;

  for (let i = 0; i < RELIC_SLOT_COUNT; i++) {
    const raw = Array.isArray(equippedRelics) ? equippedRelics[i] : null;
    if (
      typeof raw === 'string' &&
      RELICS[raw] &&
      RELICS[raw].category !== 'cursed' &&
      unlockedSet.has(raw) &&
      !seen.has(raw)
    ) {
      const relic = RELICS[raw];
      if (relic.category === 'omen') {
        if (omenSlotIdx >= 0) {
          const prevOmen = RELICS[out[omenSlotIdx]];
          if ((relic.tier || 0) > (prevOmen?.tier || 0)) {
            out[omenSlotIdx] = raw;
          }
          seen.add(raw);
          continue;
        }
        omenSlotIdx = out.length;
      }
      seen.add(raw);
      out.push(raw);
    }
  }
  return compactEquippedRelics(out);
}

/**
 * Pure helper: normalize the dedicated 1-slot Cursed Seal (`null | 'veil_of_shadows' | 'iron_vow'`)
 * against `unlockedRelics`.
 */
export function normalizeEquippedCursedSeal(equippedCursedSeal, unlockedRelics = []) {
  if (typeof equippedCursedSeal !== 'string') return null;
  const id = equippedCursedSeal.trim();
  if (!isCursedSeal(id)) return null;
  const unlockedSet = new Set(Array.isArray(unlockedRelics) ? unlockedRelics : []);
  return unlockedSet.has(id) ? id : null;
}

/**
 * Pure helper: toggle or switch the active 1-slot Cursed Seal.
 */
export function toggleEquipCursedSeal(equippedCursedSeal, unlockedRelics, sealId) {
  const current = normalizeEquippedCursedSeal(equippedCursedSeal, unlockedRelics);
  if (sealId === null || sealId === '') {
    return {
      changed: current !== null,
      equippedCursedSeal: null,
      reason: current !== null ? 'unequipped' : 'unchanged'
    };
  }
  if (!isCursedSeal(sealId)) {
    return { changed: false, equippedCursedSeal: current, reason: 'not_cursed' };
  }
  const unlockedSet = new Set(Array.isArray(unlockedRelics) ? unlockedRelics : []);
  if (!unlockedSet.has(sealId)) {
    return { changed: false, equippedCursedSeal: current, reason: 'locked' };
  }
  if (current === sealId) {
    return { changed: true, equippedCursedSeal: null, reason: 'unequipped' };
  }
  return { changed: true, equippedCursedSeal: sealId, reason: 'equipped' };
}

/**
 * Pure helper: returns true if a regular Relic is suppressed/incompatible under the
 * currently equipped Cursed Seal (`veil_of_shadows` or `iron_vow`).
 */
export function isRelicSuppressedByCursedSeal(relicId, cursedSealId) {
  if (!relicId || !cursedSealId) return false;
  const relic = RELICS[relicId];
  if (!relic || relic.category === 'cursed') return false;
  if (cursedSealId === 'veil_of_shadows') {
    // Disables Foresight -> Omen Relics & Censer of Focus have no effect
    return relic.category === 'omen' || relic.id === 'focus_censor';
  }
  if (cursedSealId === 'iron_vow') {
    // 0 Hourglasses, 0 Foresight, disables Ironclad Seal
    return (
      relic.id === 'hourglass' ||
      relic.id === 'ironclad_seal' ||
      relic.category === 'omen' ||
      relic.id === 'focus_censor'
    );
  }
  return false;
}

/**
 * Pure helper: format the exported Crypt PGN `[Event]` header, appending the active
 * Cursed Seal when present (e.g. `Chess Crypt (Iron Vow)` / `Chess Crypt (Veil of Shadows)`).
 */
export function buildCryptPgnEventHeader(cursedSealId = null, baseEvent = 'Chess Crypt') {
  const base = typeof baseEvent === 'string' && baseEvent.trim() ? baseEvent.trim() : 'Chess Crypt';
  if (!cursedSealId || !isCursedSeal(cursedSealId)) return base;
  const seal = RELICS[cursedSealId];
  const enName = seal?.name?.en;
  return enName ? `${base} (${enName})` : base;
}

/**
 * Pure helper: build a legal null-move FEN (same piece placement & castling, flip side-to-move,
 * clear en-passant target square to `-`) for Dread Bell's fast defendable mate-threat probe.
 */
export function buildNullMoveFen(fen) {
  if (typeof fen !== 'string' || !fen.trim()) return null;
  const parts = fen.trim().split(/\s+/);
  if (parts.length < 4) return null;
  const side = parts[1] === 'w' ? 'b' : parts[1] === 'b' ? 'w' : null;
  if (!side) return null;
  const board = parts[0];
  const castling = parts[2] || '-';
  const halfMove = parts[4] || '0';
  const fullMove = parts[5] || '1';
  return `${board} ${side} ${castling} - ${halfMove} ${fullMove}`;
}

/**
 * Pure helper: evaluate whether Dread Bell should toll on the player's turn.
 *  - Only triggers when `inCrypt` and `dread_bell` is equipped.
 *  - Tolls if unavoidable mate looms (`evalPlayer.mate < 0 && |mate| <= 3`).
 *  - Tolls if `!inCheck` and the null-move Stockfish probe detects a boss mate threat in `<= 3` moves.
 *  - Never reveals the defense.
 */
export function shouldTollDreadBell({
  inCrypt = false,
  loadout = null,
  inCheck = false,
  evalPlayer = null,
  nullMoveBossEval = null
} = {}) {
  if (!inCrypt || !hasEquippedRelic(loadout, 'dread_bell')) {
    return { toll: false, mateIn: null, kind: null };
  }
  const pMate = evalPlayer?.mate;
  if (pMate !== null && pMate !== undefined && pMate < 0 && Math.abs(pMate) <= DREAD_BELL_MAX_MATE_MOVES) {
    return { toll: true, mateIn: Math.abs(pMate), kind: 'unavoidable' };
  }
  if (!inCheck && nullMoveBossEval) {
    const bMate = nullMoveBossEval.mate;
    if (bMate !== null && bMate !== undefined && bMate > 0 && bMate <= DREAD_BELL_MAX_MATE_MOVES) {
      return { toll: true, mateIn: bMate, kind: 'threat' };
    }
  }
  return { toll: false, mateIn: null, kind: null };
}

/**
 * Pure helper: evaluate Censer of Focus progression after a clean player move.
 * Tracks consecutive clean moves ONLY once at least 1 Foresight charge is spent and
 * `foresightLeft < foresightCap`; at 6 clean moves restores +1 Foresight (max once per fight).
 */
export function evaluateFocusCensorStep({
  inCrypt = false,
  loadout = null,
  focusCensorUsed = false,
  focusCensorStreak = 0,
  foresightSpent = 0,
  foresightLeft = 0,
  foresightCap = 1
} = {}) {
  const used = Boolean(focusCensorUsed);
  if (!inCrypt || used || !hasEquippedRelic(loadout, 'focus_censor')) {
    return { triggered: false, nextStreak: 0, nextUsed: used, restored: 0 };
  }
  const cap = Number(foresightCap) || 0;
  const spent = Number(foresightSpent) || 0;
  const left = Number(foresightLeft) || 0;
  if (cap <= 0 || spent <= 0 || left >= cap) {
    return { triggered: false, nextStreak: 0, nextUsed: false, restored: 0 };
  }
  const nextStreak = Math.max(0, Math.floor(Number(focusCensorStreak) || 0)) + 1;
  if (nextStreak >= FOCUS_CENSOR_TARGET_STREAK) {
    return { triggered: true, nextStreak: 0, nextUsed: true, restored: 1 };
  }
  return { triggered: false, nextStreak, nextUsed: false, restored: 0 };
}

/**
 * Pure helper: compute minimum safe decision ply for Hourglass rewind so rewinding
 * on a boss-moves-first encounter (including `startFen`, Shadow Rematch, or `veil_of_shadows`)
 * stops at the player's first decision ply (`1`) instead of stalling on the boss's turn.
 */
export function getMinPlayerDecisionPly(startFen, playerColor) {
  const parts = typeof startFen === 'string' ? startFen.trim().split(/\s+/) : [];
  const startTurn = parts[1] === 'b' ? 'b' : 'w';
  return startTurn !== playerColor ? 1 : 0;
}

/**
 * Pure helper: equip or unequip an unlocked regular relic in the 3-slot loadout.
 * Rejects Cursed Seals (`category === 'cursed'`) cleanly.
 */
export function toggleEquipRelic(equippedRelics, unlockedRelics, relicId) {
  const current = normalizeEquippedRelics(equippedRelics, unlockedRelics);
  if (!relicId || !RELICS[relicId]) {
    return { changed: false, equippedRelics: current, reason: 'unknown' };
  }
  if (RELICS[relicId].category === 'cursed') {
    return { changed: false, equippedRelics: current, reason: 'cursed_slot_only' };
  }
  const unlockedSet = new Set(Array.isArray(unlockedRelics) ? unlockedRelics : []);
  if (!unlockedSet.has(relicId)) {
    return { changed: false, equippedRelics: current, reason: 'locked' };
  }

  const existingIdx = current.indexOf(relicId);
  if (existingIdx >= 0) {
    const next = [...current];
    next[existingIdx] = null;
    return { changed: true, equippedRelics: compactEquippedRelics(next), reason: 'unequipped' };
  }

  // Omen Relics belong to one tiered line (Piece Omen <-> Three Omens): auto-swap in place
  // so players never waste two slots on overlapping tiers, even when 3/3 slots are full.
  const targetRelic = RELICS[relicId];
  if (targetRelic?.category === 'omen') {
    const sameCategoryIdx = current.findIndex((id) => id && RELICS[id]?.category === 'omen');
    if (sameCategoryIdx >= 0) {
      const next = [...current];
      next[sameCategoryIdx] = relicId;
      return { changed: true, equippedRelics: compactEquippedRelics(next), reason: 'swapped' };
    }
  }

  const emptyIdx = current.indexOf(null);
  if (emptyIdx < 0) {
    return { changed: false, equippedRelics: current, reason: 'full' };
  }

  const next = [...current];
  next[emptyIdx] = relicId;
  return { changed: true, equippedRelics: compactEquippedRelics(next), reason: 'equipped' };
}

/**
 * Pure helper: clear a single slot index (0..2) and shift remaining equipped Relics left.
 */
export function unequipRelicSlot(equippedRelics, slotIndex) {
  const next = compactEquippedRelics(equippedRelics);
  if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= RELIC_SLOT_COUNT || !next[slotIndex]) {
    return { changed: false, equippedRelics: next };
  }
  next[slotIndex] = null;
  return { changed: true, equippedRelics: compactEquippedRelics(next) };
}

/**
 * Pure helper: Ironclad Seal (Tears of Denial) eligibility guard.
 * Fires AT MOST ONCE per Crypt fight, ONLY on a non-mate blunder,
 * and NEVER in Trainer mode or Cursed runs.
 */
export function canTriggerIroncladSeal({
  inCrypt = false,
  loadout = null,
  ironcladUsed = false,
  verdict = null,
  isCursed = false
} = {}) {
  if (!inCrypt || isCursed || ironcladUsed) return false;
  if (!hasEquippedRelic(loadout, 'ironclad_seal')) return false;
  if (!verdict || typeof verdict !== 'object') return false;
  // Forced-mate blunders are ALWAYS lethal — Tears of Denial cannot survive checkmate threats
  if (verdict.currMate !== null && verdict.currMate !== undefined && verdict.currMate < 0) {
    return false;
  }
  if (verdict.reason === 'mate') {
    return false;
  }
  return true;
}

/**
 * Pure helper: Three Omens candidate arrow generator.
 * Always includes Stockfish's `bestMoveUci` + up to 2 plausible distinct legal distractors
 * (preferring Maia's top candidates sorted by probability, falling back to distinct legal moves),
 * shuffled via Fisher-Yates so the player must genuinely calculate!
 * Degrades cleanly when fewer than 3 legal moves exist.
 */
export function generateThreeOmensCandidates({
  bestMoveUci,
  legalMoves = [],
  maiaCandidates = [],
  rng = Math.random
} = {}) {
  const normalizedBest = typeof bestMoveUci === 'string' ? bestMoveUci.trim().toLowerCase() : '';
  if (normalizedBest.length < 4 || !Array.isArray(legalMoves) || legalMoves.length === 0) {
    return [];
  }

  const legalUciList = [];
  const legalSet = new Set();
  for (const m of legalMoves) {
    const uci = typeof m === 'string' ? m.trim().toLowerCase() : String(m?.uci || '').trim().toLowerCase();
    if (uci.length >= 4 && !legalSet.has(uci)) {
      legalSet.add(uci);
      legalUciList.push(uci);
    }
  }

  if (!legalSet.has(normalizedBest)) {
    return [];
  }

  const chosen = [normalizedBest];
  const seenVisualPairs = new Set([normalizedBest.slice(0, 4)]);
  const seenUcis = new Set([normalizedBest]);

  const tryAdd = (uci, requireDistinctVisual = true) => {
    if (chosen.length >= 3) return;
    if (!legalSet.has(uci) || seenUcis.has(uci)) return;
    const visualKey = uci.slice(0, 4);
    if (requireDistinctVisual && seenVisualPairs.has(visualKey)) return;
    seenUcis.add(uci);
    seenVisualPairs.add(visualKey);
    chosen.push(uci);
  };

  // Pass 1: Plausible human distractors from Maia-3 sorted by probability descending
  if (Array.isArray(maiaCandidates) && maiaCandidates.length > 0) {
    const sortedMaia = maiaCandidates
      .filter((c) => c && typeof c.uci === 'string')
      .map((c) => ({ uci: c.uci.trim().toLowerCase(), prob: Number(c.prob) || 0 }))
      .sort((a, b) => b.prob - a.prob);

    for (const cand of sortedMaia) {
      if (chosen.length >= 3) break;
      tryAdd(cand.uci, true);
    }
  }

  // Pass 2: Distinct visual legal moves fallback (shuffled so distractors vary cleanly)
  if (chosen.length < 3) {
    const remaining = legalUciList.filter(
      (uci) => !seenUcis.has(uci) && !seenVisualPairs.has(uci.slice(0, 4))
    );
    for (let i = remaining.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = remaining[i];
      remaining[i] = remaining[j];
      remaining[j] = tmp;
    }
    for (const uci of remaining) {
      if (chosen.length >= 3) break;
      tryAdd(uci, true);
    }
  }

  // Shuffle final candidates via Fisher-Yates so bestMove is never pinned to index 0
  for (let i = chosen.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = chosen[i];
    chosen[i] = chosen[j];
    chosen[j] = tmp;
  }

  return chosen.map((uci) => ({
    uci,
    from: uci.slice(0, 2),
    to: uci.slice(2, 4)
  }));
}

/**
 * Pure helper: Pure Victory Pip #3 predicate.
 * Awards `pure: true` ONLY when Stockfish Judge verified the run, zero blunders occurred
 * (`noHitEligible`), zero Hourglasses were spent (`flasksSpent === 0`), and zero Relics
 * were activated (`relicsUsed === 0` — passive unspent Hourglass does not forfeit Pure).
 */
export function isPureCryptVictory({
  judgeReady = true,
  noHitEligible = false,
  flasksSpent = 0,
  relicsUsed = 0
} = {}) {
  return Boolean(
    judgeReady &&
    noHitEligible &&
    Number(flasksSpent) === 0 &&
    Number(relicsUsed) === 0
  );
}

/**
 * Crisp inline Tabler SVG icons (MIT) for Crypt Relics, Cursed Seals & empty slots.
 */
export function createRelicIconSvg(iconId) {
  const svg = svgEl('svg', {
    class: 'relic-icon-svg',
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true'
  });

  if (iconId === 'hourglass') {
    appendHourglassIcon24(svg);
  } else if (iconId === 'omen_piece') {
    // Tabler moon-stars
    svg.append(
      svgEl('path', { d: 'M12 3c.132 0 .263 0 .393 0a7.5 7.5 0 0 0 7.92 12.446a9 9 0 1 1 -8.313 -12.454l0 .008' }),
      svgEl('path', { d: 'M17 4a2 2 0 0 0 2 2a2 2 0 0 0 -2 2a2 2 0 0 0 -2 -2a2 2 0 0 0 2 -2' }),
      svgEl('path', { d: 'M19 11h2m-1 -1v2' })
    );
  } else if (iconId === 'omen_three') {
    // Tabler sparkles
    svg.append(
      svgEl('path', { d: 'M16 18a2 2 0 0 1 2 2a2 2 0 0 1 2 -2a2 2 0 0 1 -2 -2a2 2 0 0 1 -2 2m0 -12a2 2 0 0 1 2 2a2 2 0 0 1 2 -2a2 2 0 0 1 -2 -2a2 2 0 0 1 -2 2m-7 12a6 6 0 0 1 6 -6a6 6 0 0 1 -6 -6a6 6 0 0 1 -6 6a6 6 0 0 1 6 6' })
    );
  } else if (iconId === 'lens') {
    // Tabler eye-search
    svg.append(
      svgEl('path', { d: 'M10 12a2 2 0 1 0 4 0a2 2 0 0 0 -4 0' }),
      svgEl('path', { d: 'M12 18c-.328 0 -.652 -.017 -.97 -.05c-3.172 -.332 -5.85 -2.315 -8.03 -5.95c2.4 -4 5.4 -6 9 -6c3.465 0 6.374 1.853 8.727 5.558' }),
      svgEl('path', { d: 'M15 18a3 3 0 1 0 6 0a3 3 0 1 0 -6 0' }),
      svgEl('path', { d: 'M20.2 20.2l1.8 1.8' })
    );
  } else if (iconId === 'seal') {
    // Tabler shield-chevron
    svg.append(
      svgEl('path', { d: 'M12 3a12 12 0 0 0 8.5 3a12 12 0 0 1 -8.5 15a12 12 0 0 1 -8.5 -15a12 12 0 0 0 8.5 -3' }),
      svgEl('path', { d: 'M4 14l8 -3l8 3' })
    );
  } else if (iconId === 'bell') {
    // Tabler bell
    svg.append(
      svgEl('path', { d: 'M10 5a2 2 0 1 1 4 0a7 7 0 0 1 4 6v3a4 4 0 0 0 2 3h-16a4 4 0 0 0 2 -3v-3a7 7 0 0 1 4 -6' }),
      svgEl('path', { d: 'M9 17v1a3 3 0 0 0 6 0v-1' })
    );
  } else if (iconId === 'censor') {
    // Tabler candle
    svg.append(
      svgEl('path', { d: 'M9 21h6v-10a1 1 0 0 0 -1 -1h-4a1 1 0 0 0 -1 1l0 10' }),
      svgEl('path', { d: 'M12 2l1.465 1.638a2 2 0 1 1 -3.015 .099l1.55 -1.737' })
    );
  } else if (iconId === 'veil') {
    // Tabler eye-closed
    svg.append(
      svgEl('path', { d: 'M21 9c-2.4 2.667 -5.4 4 -9 4c-3.6 0 -6.6 -1.333 -9 -4' }),
      svgEl('path', { d: 'M3 15l2.5 -3.8' }),
      svgEl('path', { d: 'M21 14.976l-2.492 -3.776' }),
      svgEl('path', { d: 'M9 17l.5 -4' }),
      svgEl('path', { d: 'M15 17l-.5 -4' })
    );
  } else if (iconId === 'iron_vow') {
    // Tabler heart-broken
    svg.append(
      svgEl('path', { d: 'M19.5 12.572l-7.5 7.428l-7.5 -7.428a5 5 0 1 1 7.5 -6.566a5 5 0 1 1 7.5 6.572' }),
      svgEl('path', { d: 'M12 6l-2 4l4 3l-2 4v3' })
    );
  } else {
    // Tabler circle-dashed (empty Relic / Cursed Seal slot)
    svg.append(
      svgEl('path', { d: 'M8.56 3.69a9 9 0 0 0 -2.92 1.95' }),
      svgEl('path', { d: 'M3.69 8.56a9 9 0 0 0 -.69 3.44' }),
      svgEl('path', { d: 'M3.69 15.44a9 9 0 0 0 1.95 2.92' }),
      svgEl('path', { d: 'M8.56 20.31a9 9 0 0 0 3.44 .69' }),
      svgEl('path', { d: 'M15.44 20.31a9 9 0 0 0 2.92 -1.95' }),
      svgEl('path', { d: 'M20.31 15.44a9 9 0 0 0 .69 -3.44' }),
      svgEl('path', { d: 'M20.31 8.56a9 9 0 0 0 -1.95 -2.92' }),
      svgEl('path', { d: 'M15.44 3.69a9 9 0 0 0 -3.44 -.69' })
    );
  }

  return svg;
}

/**
 * Pure helper: build tooltip text for an acquired Relic.
 */
function buildRelicTooltip(relic, { flaskMaxCharges, locale }) {
  if (!relic) return t('crypt.loadoutEmptyTitle');
  const title = loc(relic.name, locale);
  const desc = loc(relic.desc, locale);
  if (relic.id === 'hourglass') {
    return `${title} (×${flaskMaxCharges}) — ${desc}`;
  }
  return `${title} — ${desc}`;
}

/**
 * Slim single-row Relic Loadout Dock with inline Relic inspection popover,
 * paired with a single-screen Hollow Knight charm-bench `<dialog id="loadoutModal">`:
 *  - Top bar: 3 left-compacted Relic notches (+ Crimson Cursed Oath notch when unlocked).
 *    Tapping any equipped notch immediately unequips it and shifts remaining relics left.
 *  - Below: Remaining (unequipped) Relics + Cursed Seals. Tapping any available Relic
 *    immediately jumps it into the leftmost free notch above (zero duplicate cards, zero sub-popups).
 */
export class CryptLoadoutBar {
  constructor(containerEl, { onChangeLoadout, onChangeCursedSeal } = {}) {
    this.containerEl = containerEl;
    this.onChangeLoadout = onChangeLoadout || (() => {});
    this.onChangeCursedSeal = onChangeCursedSeal || (() => {});
    this.campaignState = null;
    this._modalBound = false;
    this._dockDismissBound = false;
    this._dockPopover = null; // null | { kind: 'relic', slotIndex: number, relicId: string } | { kind: 'cursed', sealId: string }
  }

  _getModalEls() {
    if (typeof document === 'undefined') return {};
    return {
      dialog: document.getElementById('loadoutModal'),
      body: document.getElementById('loadoutModalBody'),
      btnCloseX: document.getElementById('btnCloseLoadoutX'),
      btnClose: document.getElementById('btnCloseLoadout')
    };
  }

  _ensureDockDismissBound() {
    if (this._dockDismissBound || typeof document === 'undefined') return;
    this._dockDismissBound = true;
    document.addEventListener('pointerdown', (e) => {
      if (!this._dockPopover) return;
      if (this.containerEl && this.containerEl.contains(e.target)) return;
      this.closeDockPopover();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this._dockPopover) {
        this.closeDockPopover({ restoreFocus: true });
      }
    });
  }

  _ensureModalBound() {
    if (this._modalBound) return;
    const { dialog, btnCloseX, btnClose } = this._getModalEls();
    if (!dialog) return;
    this._modalBound = true;
    const closeFn = () => this.closeModal();
    btnCloseX?.addEventListener('click', closeFn);
    btnClose?.addEventListener('click', closeFn);
    bindDialogDismiss(dialog, closeFn);
  }

  closeDockPopover({ restoreFocus = false } = {}) {
    if (!this._dockPopover) return;
    const prev = this._dockPopover;
    this._dockPopover = null;
    const pop = this.containerEl?.querySelector('#cryptDockRelicPopover');
    if (pop) pop.remove();
    this._syncDockExpandedAttrs();
    if (restoreFocus && this.containerEl) {
      const sel = prev.kind === 'cursed'
        ? '.crypt-cursed-dock-chip'
        : `.crypt-relic-slot[data-slot-index="${prev.slotIndex}"]`;
      this.containerEl.querySelector(sel)?.focus();
    }
  }

  _syncDockExpandedAttrs() {
    if (!this.containerEl) return;
    for (const btn of this.containerEl.querySelectorAll('.crypt-relic-slot[aria-expanded]')) {
      const isCursed = btn.classList.contains('crypt-cursed-dock-chip');
      const expanded = Boolean(
        this._dockPopover && (
          (isCursed && this._dockPopover.kind === 'cursed') ||
          (!isCursed && this._dockPopover.kind === 'relic' && String(this._dockPopover.slotIndex) === btn.dataset.slotIndex)
        )
      );
      btn.setAttribute('aria-expanded', String(expanded));
    }
  }

  _toggleDockPopover(nextState) {
    const same = this._dockPopover &&
      this._dockPopover.kind === nextState.kind &&
      (nextState.kind === 'cursed' || this._dockPopover.slotIndex === nextState.slotIndex);
    if (same) {
      this.closeDockPopover();
      return;
    }
    this._dockPopover = nextState;
    this._renderDockPopover();
    this._syncDockExpandedAttrs();
  }

  _renderDockPopover() {
    if (!this.containerEl) return;
    const existing = this.containerEl.querySelector('#cryptDockRelicPopover');
    if (existing) existing.remove();
    if (!this._dockPopover) return;

    const {
      locale,
      unlockedRelics,
      equipped,
      equippedSeal,
      flaskMaxCharges
    } = this._getLoadoutModel();

    let item = null;
    let isCursed = false;
    let isSuppressed = false;
    let slotIndex = null;

    if (this._dockPopover.kind === 'cursed') {
      if (!equippedSeal) {
        this._dockPopover = null;
        return;
      }
      item = getRelic(equippedSeal);
      isCursed = true;
    } else {
      slotIndex = this._dockPopover.slotIndex;
      const relicId = equipped[slotIndex];
      if (!relicId) {
        this._dockPopover = null;
        return;
      }
      item = getRelic(relicId);
      isSuppressed = Boolean(item && isRelicSuppressedByCursedSeal(item.id, equippedSeal));
    }

    if (!item) {
      this._dockPopover = null;
      return;
    }

    const pop = document.createElement('div');
    pop.id = 'cryptDockRelicPopover';
    pop.className = [
      'boss-style-popover',
      'crypt-dock-popover',
      isCursed ? 'is-cursed' : ''
    ].filter(Boolean).join(' ');
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-labelledby', 'cryptDockPopoverName');

    const head = document.createElement('div');
    head.className = 'bsp-head';

    const titleRow = document.createElement('div');
    titleRow.className = 'brp-title-row';

    const iconWrap = document.createElement('span');
    iconWrap.className = `brp-icon relic-cat--${item.category} relic-id--${item.id}`;
    iconWrap.setAttribute('aria-hidden', 'true');
    iconWrap.append(createRelicIconSvg(item.icon));

    const summary = document.createElement('div');
    summary.className = 'bsp-active-summary';

    const kicker = document.createElement('span');
    kicker.className = 'bsp-kicker';
    kicker.textContent = isCursed ? t('crypt.dropKindCursedSeal') : t('crypt.dropKindRelic');

    const nameEl = document.createElement('span');
    nameEl.id = 'cryptDockPopoverName';
    nameEl.className = 'bsp-boss-full';
    nameEl.textContent = item.id === 'hourglass'
      ? `${loc(item.name, locale)} ×${flaskMaxCharges}`
      : loc(item.name, locale);

    summary.append(kicker, nameEl);
    titleRow.append(iconWrap, summary);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'bsp-close';
    closeBtn.setAttribute('aria-label', t('crypt.dockCloseAria'));
    closeBtn.textContent = '✕';
    closeBtn.addEventListener('click', () => this.closeDockPopover({ restoreFocus: true }));

    head.append(titleRow, closeBtn);
    pop.append(head);

    const descEl = document.createElement('p');
    descEl.className = 'brp-desc';
    descEl.textContent = loc(item.desc, locale);
    pop.append(descEl);

    if (isCursed) {
      const statusEl = document.createElement('p');
      statusEl.className = 'brp-status';
      statusEl.textContent = t('crypt.battleRelicStatusCursed');
      pop.append(statusEl);
    } else if (isSuppressed) {
      const statusEl = document.createElement('p');
      statusEl.className = 'brp-status is-spent';
      statusEl.textContent = t('crypt.cursedSuppressedHint');
      pop.append(statusEl);
    } else if (item.id === 'hourglass') {
      const statusEl = document.createElement('p');
      statusEl.className = 'brp-status';
      statusEl.textContent = t('crypt.dockHourglassCap', { cap: flaskMaxCharges });
      pop.append(statusEl);
    }

    const foot = document.createElement('div');
    foot.className = 'crypt-dock-popover-foot';

    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'ghost-btn crypt-dock-pop-btn';
    openBtn.dataset.dockAction = 'loadout';
    openBtn.textContent = t('crypt.dockLoadoutBtn');
    openBtn.addEventListener('click', () => {
      this.closeDockPopover();
      this.openModal();
    });

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'ghost-btn ghost-danger crypt-dock-pop-btn';
    removeBtn.dataset.dockAction = isCursed ? 'unbind-cursed' : 'unequip';
    removeBtn.textContent = isCursed ? t('crypt.dockUnbindBtn') : t('crypt.dockUnequipBtn');
    removeBtn.addEventListener('click', () => {
      this.closeDockPopover();
      if (isCursed) {
        const res = toggleEquipCursedSeal(equippedSeal, unlockedRelics, null);
        if (res.changed) this.onChangeCursedSeal(res.equippedCursedSeal);
      } else {
        const res = unequipRelicSlot(equipped, slotIndex);
        if (res.changed) this.onChangeLoadout(res.equippedRelics);
      }
    });

    foot.append(openBtn, removeBtn);
    pop.append(foot);

    this.containerEl.append(pop);
  }

  openModal() {
    const { dialog } = this._getModalEls();
    if (!dialog) return;
    this.closeDockPopover();
    this._ensureModalBound();
    this._renderModalBody();
    if (!dialog.open && typeof dialog.showModal === 'function') {
      dialog.showModal();
    }
  }

  closeModal() {
    this.closeDockPopover();
    const { dialog } = this._getModalEls();
    if (dialog?.open && typeof dialog.close === 'function') {
      dialog.close();
    }
  }

  setTrayOpen(open) {
    if (open) {
      this.openModal();
    } else {
      this.closeModal();
    }
  }

  _getLoadoutModel() {
    const state = this.campaignState || {};
    const locale = getLocale();
    const unlockedRelics = Array.isArray(state.unlockedRelics)
      ? state.unlockedRelics
      : ['hourglass'];
    const unlockedSet = new Set(unlockedRelics);
    const equipped = normalizeEquippedRelics(state.equippedRelics, unlockedRelics);
    const equippedSeal = normalizeEquippedCursedSeal(state.equippedCursedSeal, unlockedRelics);
    const unlockedSeals = CURSED_SEAL_ORDER.filter((id) => unlockedSet.has(id));
    const acquiredRelicIds = RELIC_ORDER.filter(
      (id) => unlockedSet.has(id) && RELICS[id]?.category !== 'cursed'
    );
    const hasUnequippedRelics = acquiredRelicIds.some((id) => !equipped.includes(id));
    const flaskMaxCharges = Math.max(1, Number(state.flaskMaxCharges) || 1);
    return {
      locale,
      unlockedRelics,
      equipped,
      equippedSeal,
      unlockedSeals,
      acquiredRelicIds,
      hasUnequippedRelics,
      flaskMaxCharges
    };
  }

  render(campaignState) {
    if (!this.containerEl) return;
    this.campaignState = campaignState || {};
    this._ensureDockDismissBound();
    this._ensureModalBound();

    const {
      locale,
      equipped,
      equippedSeal,
      acquiredRelicIds,
      hasUnequippedRelics,
      flaskMaxCharges
    } = this._getLoadoutModel();

    this.containerEl.replaceChildren();
    this.containerEl.classList.toggle('has-cursed-active', Boolean(equippedSeal));

    // Slim single-row dock: 3 left-compacted icon chips (+ active Cursed Oath icon chip) + Loadout (N) button
    const dockRow = document.createElement('div');
    dockRow.className = 'crypt-loadout-dock';

    const slotsWrap = document.createElement('div');
    slotsWrap.className = 'crypt-loadout-dock-slots';
    slotsWrap.setAttribute('role', 'group');
    slotsWrap.setAttribute('aria-label', t('crypt.loadoutSlotsAria'));

    for (let i = 0; i < RELIC_SLOT_COUNT; i++) {
      const relicId = equipped[i];
      const relic = relicId ? getRelic(relicId) : null;
      const isSuppressed = Boolean(relic && isRelicSuppressedByCursedSeal(relic.id, equippedSeal));

      if (relic) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = [
          'crypt-relic-slot',
          'is-filled',
          `relic-cat--${relic.category}`,
          `relic-id--${relic.id}`,
          isSuppressed ? 'is-cursed-suppressed' : ''
        ].filter(Boolean).join(' ');
        chip.dataset.slotIndex = String(i);
        chip.dataset.relicId = relic.id;
        chip.setAttribute('aria-haspopup', 'dialog');
        chip.setAttribute('aria-expanded', 'false');
        const baseTip = buildRelicTooltip(relic, { flaskMaxCharges, locale });
        chip.title = isSuppressed
          ? `${baseTip} · ${t('crypt.cursedSuppressedHint')}`
          : baseTip;
        chip.setAttribute('aria-label', t('crypt.loadoutSlotInspectAria', { name: loc(relic.name, locale) }));

        const iconBox = document.createElement('span');
        iconBox.className = 'crypt-relic-slot-icon';
        iconBox.append(createRelicIconSvg(relic.icon));
        chip.append(iconBox);

        if (relic.id === 'hourglass') {
          const badge = document.createElement('span');
          badge.className = 'crypt-relic-slot-badge';
          badge.textContent = `×${flaskMaxCharges}`;
          chip.append(badge);
        }

        chip.addEventListener('click', (e) => {
          e.stopPropagation();
          this._toggleDockPopover({ kind: 'relic', slotIndex: i, relicId: relic.id });
        });
        slotsWrap.append(chip);
      } else if (hasUnequippedRelics) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'crypt-relic-slot is-empty';
        chip.dataset.slotIndex = String(i);
        chip.title = t('crypt.loadoutSlotEmptyHint');
        chip.setAttribute('aria-label', t('crypt.loadoutOpenSlotAria'));

        const iconBox = document.createElement('span');
        iconBox.className = 'crypt-relic-slot-icon';
        iconBox.append(createRelicIconSvg('empty'));
        chip.append(iconBox);

        chip.addEventListener('click', () => this.openModal());
        slotsWrap.append(chip);
      } else {
        const inert = document.createElement('span');
        inert.className = 'crypt-relic-slot is-empty is-inert';
        inert.dataset.slotIndex = String(i);
        inert.setAttribute('aria-hidden', 'true');
        inert.title = t('crypt.loadoutEmptyInert');

        const iconBox = document.createElement('span');
        iconBox.className = 'crypt-relic-slot-icon';
        iconBox.append(createRelicIconSvg('empty'));
        inert.append(iconBox);
        slotsWrap.append(inert);
      }
    }

    // Active Cursed Oath icon chip in dock (shown ONLY when a Cursed Oath is actively bound)
    if (equippedSeal) {
      const activeSealObj = getRelic(equippedSeal);
      if (activeSealObj) {
        const cursedChip = document.createElement('button');
        cursedChip.type = 'button';
        cursedChip.className = `crypt-relic-slot crypt-cursed-dock-chip is-active relic-id--${activeSealObj.id}`;
        cursedChip.dataset.cursedSeal = activeSealObj.id;
        cursedChip.setAttribute('aria-haspopup', 'dialog');
        cursedChip.setAttribute('aria-expanded', 'false');
        cursedChip.title = `${loc(activeSealObj.name, locale)} — ${loc(activeSealObj.desc, locale)}`;
        cursedChip.setAttribute('aria-label', t('crypt.cursedDockAria', { name: loc(activeSealObj.name, locale) }));

        const iconBox = document.createElement('span');
        iconBox.className = 'crypt-relic-slot-icon';
        iconBox.append(createRelicIconSvg(activeSealObj.icon));
        cursedChip.append(iconBox);

        cursedChip.addEventListener('click', (e) => {
          e.stopPropagation();
          this._toggleDockPopover({ kind: 'cursed', sealId: activeSealObj.id });
        });
        slotsWrap.append(cursedChip);
      }
    }

    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.id = 'btnCryptToggleRelics';
    openBtn.className = 'ghost-btn crypt-loadout-toggle';
    openBtn.setAttribute('aria-haspopup', 'dialog');
    openBtn.setAttribute('aria-controls', 'loadoutModal');
    openBtn.textContent = t('crypt.loadoutOpenVault', { count: acquiredRelicIds.length });
    openBtn.addEventListener('click', () => this.openModal());

    dockRow.append(slotsWrap, openBtn);
    this.containerEl.append(dockRow);

    if (this._dockPopover) {
      this._renderDockPopover();
      this._syncDockExpandedAttrs();
    }

    // Keep open modal synchronized live after equip/unequip/locale changes
    const { dialog } = this._getModalEls();
    if (dialog?.open) {
      this._renderModalBody();
    }
  }

  _renderModalBody() {
    const { body, btnClose } = this._getModalEls();
    if (!body) return;
    const {
      locale,
      unlockedRelics,
      equipped,
      equippedSeal,
      unlockedSeals,
      acquiredRelicIds,
      flaskMaxCharges
    } = this._getLoadoutModel();

    // Preserve keyboard focus across live re-renders inside #loadoutModalBody
    let focusHint = null;
    const activeEl = typeof document !== 'undefined' ? document.activeElement : null;
    if (activeEl && body.contains(activeEl)) {
      if (activeEl.id === 'btnCryptCursedToggle') {
        focusHint = { kind: 'cursed-notch', sealId: activeEl.dataset.cursedSeal || null };
      } else if (activeEl.classList.contains('crypt-bench-notch')) {
        focusHint = {
          kind: 'notch',
          slotIndex: Number(activeEl.dataset.slotIndex),
          relicId: activeEl.dataset.relicId || null
        };
      } else if (activeEl.dataset.relicId) {
        focusHint = { kind: 'avail-relic', relicId: activeEl.dataset.relicId };
      } else if (activeEl.dataset.cursedSealId) {
        focusHint = { kind: 'avail-cursed', sealId: activeEl.dataset.cursedSealId };
      }
    }

    body.replaceChildren();

    const equippedCount = equipped.filter(Boolean).length;
    const hasCursedUnlocked = unlockedSeals.length > 0;
    const activeSealObj = equippedSeal ? getRelic(equippedSeal) : null;

    // 1. Top Equipped Bar (Hollow Knight bench: 3 left-compacted Relic notches + optional Crimson Cursed notch)
    //    Clicking any filled notch immediately deselects it and shifts remaining Relics left.
    const topSec = document.createElement('section');
    topSec.className = 'crypt-modal-section crypt-bench-equipped-sec';

    const topHeading = document.createElement('h3');
    topHeading.className = 'crypt-modal-section-title';
    topHeading.textContent = t('crypt.loadoutSlotsCount', {
      equipped: equippedCount,
      total: RELIC_SLOT_COUNT
    });
    topSec.append(topHeading);

    const notchRow = document.createElement('div');
    notchRow.className = `crypt-bench-notches${hasCursedUnlocked ? ' has-cursed-notch' : ''}`;
    notchRow.setAttribute('role', 'group');
    notchRow.setAttribute('aria-label', t('crypt.loadoutSlotsAria'));

    for (let i = 0; i < RELIC_SLOT_COUNT; i++) {
      const relicId = equipped[i];
      const relic = relicId ? getRelic(relicId) : null;
      const isSuppressed = Boolean(relic && isRelicSuppressedByCursedSeal(relic.id, equippedSeal));

      if (relic) {
        const notch = document.createElement('button');
        notch.type = 'button';
        notch.className = [
          'crypt-bench-notch',
          'is-filled',
          `relic-cat--${relic.category}`,
          `relic-id--${relic.id}`,
          isSuppressed ? 'is-cursed-suppressed' : ''
        ].filter(Boolean).join(' ');
        notch.dataset.slotIndex = String(i);
        notch.dataset.relicId = relic.id;
        const baseTip = `${buildRelicTooltip(relic, { flaskMaxCharges, locale })} · ${t('crypt.loadoutClickUnequip')}`;
        notch.title = isSuppressed ? `${baseTip} · ${t('crypt.cursedSuppressedHint')}` : baseTip;
        notch.setAttribute('aria-label', t('crypt.loadoutUnequipAria', { name: loc(relic.name, locale) }));

        const clearX = document.createElement('span');
        clearX.className = 'crypt-bench-notch-x';
        clearX.setAttribute('aria-hidden', 'true');
        clearX.textContent = '×';

        const iconBox = document.createElement('span');
        iconBox.className = 'crypt-bench-notch-icon';
        iconBox.append(createRelicIconSvg(relic.icon));

        const nameEl = document.createElement('span');
        nameEl.className = 'crypt-bench-notch-name';
        nameEl.textContent = relic.id === 'hourglass'
          ? `${loc(relic.name, locale)} ×${flaskMaxCharges}`
          : loc(relic.name, locale);

        notch.append(clearX, iconBox, nameEl);
        notch.addEventListener('click', () => {
          const res = unequipRelicSlot(equipped, i);
          if (res.changed) {
            this.onChangeLoadout(res.equippedRelics);
          }
        });
        notchRow.append(notch);
      } else {
        const emptyNotch = document.createElement('div');
        emptyNotch.className = 'crypt-bench-notch is-empty';
        emptyNotch.dataset.slotIndex = String(i);
        emptyNotch.setAttribute('aria-hidden', 'true');

        const iconBox = document.createElement('span');
        iconBox.className = 'crypt-bench-notch-icon';
        iconBox.append(createRelicIconSvg('empty'));

        emptyNotch.append(iconBox);
        notchRow.append(emptyNotch);
      }
    }

    // Dedicated Crimson Cursed Oath Notch on the right of the top bench bar (hidden until unlocked)
    if (hasCursedUnlocked) {
      const divider = document.createElement('span');
      divider.className = 'crypt-bench-divider';
      divider.setAttribute('aria-hidden', 'true');
      notchRow.append(divider);

      if (activeSealObj) {
        const cursedNotch = document.createElement('button');
        cursedNotch.type = 'button';
        cursedNotch.id = 'btnCryptCursedToggle';
        cursedNotch.className = `crypt-bench-notch crypt-bench-cursed-notch is-filled is-active relic-id--${activeSealObj.id}`;
        cursedNotch.dataset.cursedSeal = activeSealObj.id;
        cursedNotch.title = `${loc(activeSealObj.name, locale)} — ${loc(activeSealObj.desc, locale)} · ${t('crypt.cursedClickUnbind')}`;
        cursedNotch.setAttribute('aria-label', t('crypt.cursedActiveAria', { name: loc(activeSealObj.name, locale) }));

        const clearX = document.createElement('span');
        clearX.className = 'crypt-bench-notch-x';
        clearX.setAttribute('aria-hidden', 'true');
        clearX.textContent = '×';

        const iconBox = document.createElement('span');
        iconBox.className = 'crypt-bench-notch-icon';
        iconBox.append(createRelicIconSvg(activeSealObj.icon));

        const nameEl = document.createElement('span');
        nameEl.className = 'crypt-bench-notch-name';
        nameEl.textContent = loc(activeSealObj.name, locale);

        cursedNotch.append(clearX, iconBox, nameEl);
        cursedNotch.addEventListener('click', () => {
          const res = toggleEquipCursedSeal(equippedSeal, unlockedRelics, null);
          if (res.changed) this.onChangeCursedSeal(res.equippedCursedSeal);
        });
        notchRow.append(cursedNotch);
      } else {
        const emptyCursed = document.createElement('div');
        emptyCursed.id = 'btnCryptCursedToggle';
        emptyCursed.className = 'crypt-bench-notch crypt-bench-cursed-notch is-empty';
        emptyCursed.setAttribute('aria-hidden', 'true');

        const iconBox = document.createElement('span');
        iconBox.className = 'crypt-bench-notch-icon';
        iconBox.append(createRelicIconSvg('empty'));

        const labelEl = document.createElement('span');
        labelEl.className = 'crypt-bench-notch-name';
        labelEl.textContent = t('crypt.cursedSlotLabel');

        emptyCursed.append(iconBox, labelEl);
        notchRow.append(emptyCursed);
      }
    }

    topSec.append(notchRow);
    body.append(topSec);

    // 2. Remaining (Unequipped) Relics — clicking equips into the leftmost free upper notch
    const availableSec = document.createElement('section');
    availableSec.className = 'crypt-modal-section';

    const availHeading = document.createElement('h3');
    availHeading.className = 'crypt-modal-section-title';
    availHeading.textContent = t('crypt.loadoutAvailableLabel');
    availableSec.append(availHeading);

    const availList = document.createElement('div');
    availList.id = 'cryptLoadoutTray';
    availList.className = 'crypt-bench-list';
    availList.setAttribute('role', 'region');
    availList.setAttribute('aria-label', t('crypt.loadoutVaultAria'));

    const availableIds = acquiredRelicIds.filter((id) => !equipped.includes(id));
    const slotsFull = equippedCount >= RELIC_SLOT_COUNT;
    const equippedOmenId = equipped.find((id) => id && RELICS[id]?.category === 'omen') || null;
    const equippedOmenRelic = equippedOmenId ? getRelic(equippedOmenId) : null;

    for (const relicId of availableIds) {
      const relic = getRelic(relicId);
      if (!relic) continue;
      const isSuppressed = isRelicSuppressedByCursedSeal(relicId, equippedSeal);
      const isOmenSwap = Boolean(relic.category === 'omen' && equippedOmenRelic);
      const isDisabled = slotsFull && !isOmenSwap;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = [
        'crypt-bench-item',
        `relic-cat--${relic.category}`,
        `relic-id--${relic.id}`,
        isOmenSwap ? 'is-omen-swap' : '',
        isDisabled ? 'is-slots-full' : '',
        isSuppressed ? 'is-cursed-suppressed' : ''
      ].filter(Boolean).join(' ');
      btn.dataset.relicId = relicId;
      btn.disabled = isDisabled;

      const iconWrap = document.createElement('span');
      iconWrap.className = 'crypt-relic-card-icon';
      iconWrap.append(createRelicIconSvg(relic.icon));

      const copy = document.createElement('span');
      copy.className = 'crypt-bench-item-copy';

      const top = document.createElement('span');
      top.className = 'crypt-bench-item-top';

      const nameEl = document.createElement('strong');
      nameEl.className = 'crypt-relic-card-name';
      nameEl.textContent = relic.id === 'hourglass'
        ? `${loc(relic.name, locale)} ×${flaskMaxCharges}`
        : loc(relic.name, locale);
      top.append(nameEl);

      if (isSuppressed) {
        const pill = document.createElement('span');
        pill.className = 'crypt-relic-card-state is-suppressed';
        pill.textContent = t('crypt.cursedSuppressedTag');
        top.append(pill);
      } else if (isOmenSwap) {
        const pill = document.createElement('span');
        pill.className = 'crypt-relic-card-state is-omen-replace';
        pill.textContent = `⇄ ${loc(equippedOmenRelic.name, locale)}`;
        top.append(pill);
      }

      const descEl = document.createElement('span');
      descEl.className = 'crypt-relic-card-desc';
      descEl.textContent = loc(relic.desc, locale);

      copy.append(top, descEl);
      btn.append(iconWrap, copy);

      btn.addEventListener('click', () => {
        const res = toggleEquipRelic(equipped, unlockedRelics, relicId);
        if (res.changed) {
          this.onChangeLoadout(res.equippedRelics);
        }
      });

      availList.append(btn);
    }

    if (availableIds.length === 0) {
      const emptyNote = document.createElement('p');
      emptyNote.className = 'crypt-bench-empty-note';
      emptyNote.textContent = t('crypt.loadoutAllEquipped');
      availList.append(emptyNote);
    }

    availableSec.append(availList);
    body.append(availableSec);

    // 3. Remaining (Unequipped) Cursed Seals right underneath (hidden until unlocked)
    if (hasCursedUnlocked) {
      const remainingSeals = unlockedSeals.filter((id) => id !== equippedSeal);
      if (remainingSeals.length > 0) {
        const sealSec = document.createElement('section');
        sealSec.id = 'cryptCursedTray';
        sealSec.className = 'crypt-modal-section crypt-cursed-tray';
        sealSec.setAttribute('role', 'region');
        sealSec.setAttribute('aria-label', t('crypt.cursedTrayAria'));

        const sealHeading = document.createElement('h3');
        sealHeading.className = 'crypt-cursed-tray-heading';
        sealHeading.textContent = t('crypt.cursedTrayTitle');
        sealSec.append(sealHeading);

        const sealList = document.createElement('div');
        sealList.className = 'crypt-bench-list';

        for (const sealId of remainingSeals) {
          const seal = getRelic(sealId);
          if (!seal) continue;

          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `crypt-bench-item relic-cat--cursed relic-id--${seal.id}`;
          btn.dataset.cursedSealId = sealId;

          const iconWrap = document.createElement('span');
          iconWrap.className = 'crypt-relic-card-icon';
          iconWrap.append(createRelicIconSvg(seal.icon));

          const copy = document.createElement('span');
          copy.className = 'crypt-bench-item-copy';

          const top = document.createElement('span');
          top.className = 'crypt-bench-item-top';

          const nameEl = document.createElement('strong');
          nameEl.className = 'crypt-relic-card-name';
          nameEl.textContent = loc(seal.name, locale);
          top.append(nameEl);

          if (activeSealObj) {
            const swapPill = document.createElement('span');
            swapPill.className = 'crypt-relic-card-state is-cursed-swap';
            swapPill.textContent = `⇄ ${loc(activeSealObj.name, locale)}`;
            top.append(swapPill);
          }

          const descEl = document.createElement('span');
          descEl.className = 'crypt-relic-card-desc';
          descEl.textContent = loc(seal.desc, locale);

          copy.append(top, descEl);
          btn.append(iconWrap, copy);

          btn.addEventListener('click', () => {
            const res = toggleEquipCursedSeal(equippedSeal, unlockedRelics, sealId);
            if (res.changed) {
              this.onChangeCursedSeal(res.equippedCursedSeal);
            }
          });

          sealList.append(btn);
        }

        sealSec.append(sealList);
        body.append(sealSec);
      }
    }

    if (focusHint) {
      let nextTarget = null;
      if (focusHint.kind === 'notch') {
        nextTarget =
          body.querySelector(`button.crypt-bench-notch[data-slot-index="${focusHint.slotIndex}"]`) ||
          body.querySelector(`button.crypt-bench-notch[data-slot-index="${Math.max(0, focusHint.slotIndex - 1)}"]`) ||
          (focusHint.relicId ? body.querySelector(`#cryptLoadoutTray button[data-relic-id="${focusHint.relicId}"]`) : null);
      } else if (focusHint.kind === 'cursed-notch') {
        nextTarget =
          (focusHint.sealId ? body.querySelector(`#cryptCursedTray button[data-cursed-seal-id="${focusHint.sealId}"]`) : null) ||
          body.querySelector('#cryptCursedTray button');
      } else if (focusHint.kind === 'avail-relic') {
        nextTarget =
          body.querySelector(`button.crypt-bench-notch[data-relic-id="${focusHint.relicId}"]`) ||
          body.querySelector('#cryptLoadoutTray button:not(:disabled)');
      } else if (focusHint.kind === 'avail-cursed') {
        nextTarget = body.querySelector('button#btnCryptCursedToggle');
      }
      (nextTarget || btnClose)?.focus?.();
    }
  }
}
