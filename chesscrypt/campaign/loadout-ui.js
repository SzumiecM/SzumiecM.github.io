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
import { t, getLocale } from '../i18n.js?v=49';

const SVG_NS = 'http://www.w3.org/2000/svg';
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
 * Pure helper: normalize a 3-slot loadout against unlockedRelics, removing duplicates,
 * locked/unknown relic IDs, Cursed Seals (`category === 'cursed'` belongs strictly to
 * `equippedCursedSeal`), and enforcing at most one Omen-category Relic.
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
          out.push(null);
          continue;
        }
        omenSlotIdx = i;
      }
      seen.add(raw);
      out.push(raw);
    } else {
      out.push(null);
    }
  }
  return out;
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
    return { changed: true, equippedRelics: next, reason: 'unequipped' };
  }

  // Omen Relics belong to one tiered line (Piece Omen <-> Three Omens): auto-swap in place
  // so players never waste two slots on overlapping tiers, even when 3/3 slots are full.
  const targetRelic = RELICS[relicId];
  if (targetRelic?.category === 'omen') {
    const sameCategoryIdx = current.findIndex((id) => id && RELICS[id]?.category === 'omen');
    if (sameCategoryIdx >= 0) {
      const next = [...current];
      next[sameCategoryIdx] = relicId;
      return { changed: true, equippedRelics: next, reason: 'swapped' };
    }
  }

  const emptyIdx = current.indexOf(null);
  if (emptyIdx < 0) {
    return { changed: false, equippedRelics: current, reason: 'full' };
  }

  const next = [...current];
  next[emptyIdx] = relicId;
  return { changed: true, equippedRelics: next, reason: 'equipped' };
}

/**
 * Pure helper: clear a single slot index (0..2) in the 3-slot loadout.
 */
export function unequipRelicSlot(equippedRelics, slotIndex) {
  const next = Array.from({ length: RELIC_SLOT_COUNT }, (_, i) =>
    Array.isArray(equippedRelics) && typeof equippedRelics[i] === 'string' ? equippedRelics[i] : null
  );
  if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= RELIC_SLOT_COUNT || !next[slotIndex]) {
    return { changed: false, equippedRelics: next };
  }
  next[slotIndex] = null;
  return { changed: true, equippedRelics: next };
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

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

/**
 * Crisp gothic inline SVG icons for Sector I Relics & slot states (zero external assets).
 */
export function createRelicIconSvg(iconId) {
  const svg = svgEl('svg', {
    class: 'relic-icon-svg',
    viewBox: '0 0 20 20',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.6',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true'
  });

  if (iconId === 'hourglass') {
    svg.append(
      svgEl('path', { d: 'M5.5 3h9M5.5 17h9' }),
      svgEl('path', { d: 'M6.8 3v2.8c0 1.4.8 2.6 2 3.3L10 10l1.2-.9c1.2-.7 2-1.9 2-3.3V3', fill: 'currentColor', 'fill-opacity': '0.16' }),
      svgEl('path', { d: 'M13.2 17v-2.8c0-1.4-.8-2.6-2-3.3L10 10l-1.2.9c-1.2.7-2 1.9-2 3.3V17', fill: 'currentColor', 'fill-opacity': '0.24' })
    );
  } else if (iconId === 'omen_piece') {
    // Moonlit crescent + piece ring
    svg.append(
      svgEl('circle', { cx: 10, cy: 10, r: 6.4, 'stroke-dasharray': '3 2.2' }),
      svgEl('path', { d: 'M11.6 6.2a4.2 4.2 0 1 0 2.2 6.8 3.6 3.6 0 1 1-2.2-6.8Z', fill: 'currentColor', 'fill-opacity': '0.28' })
    );
  } else if (iconId === 'omen_three') {
    // Three converging moonlit rays / arrows
    svg.append(
      svgEl('path', { d: 'M10 16V4.2M7.2 7L10 4.2 12.8 7' }),
      svgEl('path', { d: 'M4.5 15.2L5.8 7.5M3.6 9.5l2.2-2 1.8 2.4' }),
      svgEl('path', { d: 'M15.5 15.2l-1.3-7.7M16.4 9.5l-2.2-2-1.8 2.4' })
    );
  } else if (iconId === 'lens') {
    // Seeker's Lens reticle eye
    svg.append(
      svgEl('circle', { cx: 10, cy: 10, r: 5.8, fill: 'currentColor', 'fill-opacity': '0.14' }),
      svgEl('circle', { cx: 10, cy: 10, r: 2.1, fill: 'currentColor' }),
      svgEl('path', { d: 'M10 2.2v2.2M10 15.6v2.2M2.2 10h2.2M15.6 10h2.2' })
    );
  } else if (iconId === 'seal') {
    // Ironclad Seal gothic crest shield
    svg.append(
      svgEl('path', { d: 'M10 2.4 16 4.8v4.6c0 3.8-2.5 6.6-6 8.2-3.5-1.6-6-4.4-6-8.2V4.8L10 2.4Z', fill: 'currentColor', 'fill-opacity': '0.2' }),
      svgEl('path', { d: 'M10 6.2v6.6M7.2 9.2h5.6' })
    );
  } else if (iconId === 'bell') {
    // Dread Bell geometric gothic bell
    svg.append(
      svgEl('path', { d: 'M10 3.2v1.2M6 12.8V9.2a4 4 0 0 1 8 0v3.6l1.5 1.8H4.5L6 12.8Z', fill: 'currentColor', 'fill-opacity': '0.18' }),
      svgEl('circle', { cx: 10, cy: 16.4, r: 1.3, fill: 'currentColor' })
    );
  } else if (iconId === 'censor') {
    // Censer of Focus geometric hanging diamond urn
    svg.append(
      svgEl('path', { d: 'M10 2.5v3.2M6.2 7.5h7.6l-1.4 5.5H7.6L6.2 7.5Z', fill: 'currentColor', 'fill-opacity': '0.18' }),
      svgEl('path', { d: 'M7.5 15.2h5M10 13v4.4M7.8 5.2l2.2-1.8 2.2 1.8' })
    );
  } else if (iconId === 'veil') {
    // Veil of Shadows geometric eclipsed crescent veil
    svg.append(
      svgEl('polygon', { points: '10,2.6 16.2,10 10,17.4 3.8,10', fill: 'currentColor', 'fill-opacity': '0.16' }),
      svgEl('path', { d: 'M11.2 6.5a3.7 3.7 0 1 0 0 7 2.9 2.9 0 1 1 0-7Z', fill: 'currentColor', 'fill-opacity': '0.32' })
    );
  } else if (iconId === 'iron_vow') {
    // Iron Vow geometric spiked iron oath sigil
    svg.append(
      svgEl('polygon', { points: '10,2.4 16.5,6.2 16.5,13.8 10,17.6 3.5,13.8 3.5,6.2', fill: 'currentColor', 'fill-opacity': '0.18' }),
      svgEl('path', { d: 'M10 5.4v9.2M6.8 8.2h6.4' })
    );
  } else {
    // Empty slot diamond
    svg.append(
      svgEl('polygon', { points: '10,4.5 15.5,10 10,15.5 4.5,10', 'stroke-dasharray': '2.4 2.2' })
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
 * Compact 3-slot Relic Loadout Bar + dedicated 1-slot Cursed Oath toggle (hidden until
 * a Cursed Seal is unlocked — zero spoilers) + collapsible Relic Vault tray.
 */
export class CryptLoadoutBar {
  constructor(containerEl, { onChangeLoadout, onChangeCursedSeal } = {}) {
    this.containerEl = containerEl;
    this.onChangeLoadout = onChangeLoadout || (() => {});
    this.onChangeCursedSeal = onChangeCursedSeal || (() => {});
    this.trayOpen = false;
    this.campaignState = null;
  }

  setTrayOpen(open) {
    this.trayOpen = Boolean(open);
    if (this.campaignState) {
      this.render(this.campaignState);
    }
  }

  render(campaignState) {
    if (!this.containerEl) return;
    this.campaignState = campaignState || {};
    const locale = getLocale();
    const unlockedRelics = Array.isArray(this.campaignState.unlockedRelics)
      ? this.campaignState.unlockedRelics
      : ['hourglass'];
    const unlockedSet = new Set(unlockedRelics);
    const equipped = normalizeEquippedRelics(this.campaignState.equippedRelics, unlockedRelics);
    const equippedSeal = normalizeEquippedCursedSeal(this.campaignState.equippedCursedSeal, unlockedRelics);
    const unlockedSeals = CURSED_SEAL_ORDER.filter((id) => unlockedSet.has(id));
    const flaskMaxCharges = Math.max(1, Number(this.campaignState.flaskMaxCharges) || 1);

    this.containerEl.replaceChildren();
    this.containerEl.classList.toggle('is-tray-open', this.trayOpen);
    this.containerEl.classList.toggle('has-cursed-active', Boolean(equippedSeal));

    // Top compact bar row
    const barRow = document.createElement('div');
    barRow.className = 'crypt-loadout-row';

    // Left: Label (no guilt-tripping warning badge; Pure pip description covers the rule)
    const headCol = document.createElement('div');
    headCol.className = 'crypt-loadout-head';

    const titleEl = document.createElement('span');
    titleEl.className = 'crypt-loadout-title';
    titleEl.textContent = t('crypt.loadoutTitle');
    headCol.append(titleEl);

    // Middle: 3 interactive Relic Slots
    const slotsWrap = document.createElement('div');
    slotsWrap.className = 'crypt-loadout-slots';
    slotsWrap.setAttribute('role', 'group');
    slotsWrap.setAttribute('aria-label', t('crypt.loadoutSlotsAria'));

    for (let i = 0; i < RELIC_SLOT_COUNT; i++) {
      const relicId = equipped[i];
      const relic = relicId ? getRelic(relicId) : null;
      const isSuppressed = Boolean(relic && isRelicSuppressedByCursedSeal(relic.id, equippedSeal));

      const slotBtn = document.createElement('button');
      slotBtn.type = 'button';
      slotBtn.className = [
        'crypt-relic-slot',
        relic ? `is-filled relic-cat--${relic.category} relic-id--${relic.id}` : 'is-empty',
        isSuppressed ? 'is-cursed-suppressed' : ''
      ].filter(Boolean).join(' ');
      slotBtn.dataset.slotIndex = String(i);
      if (relic) {
        slotBtn.dataset.relicId = relic.id;
      }
      const baseTip = relic
        ? `${buildRelicTooltip(relic, { flaskMaxCharges, locale })} · ${t('crypt.loadoutClickUnequip')}`
        : t('crypt.loadoutSlotEmptyHint');
      slotBtn.title = isSuppressed
        ? `${baseTip} · ${t('crypt.cursedSuppressedHint')}`
        : baseTip;

      const iconBox = document.createElement('span');
      iconBox.className = 'crypt-relic-slot-icon';
      iconBox.append(createRelicIconSvg(relic ? relic.icon : 'empty'));

      const textCol = document.createElement('span');
      textCol.className = 'crypt-relic-slot-text';
      const nameSpan = document.createElement('span');
      nameSpan.className = 'crypt-relic-slot-name';
      nameSpan.textContent = relic
        ? (relic.id === 'hourglass' ? `${loc(relic.name, locale)} ×${flaskMaxCharges}` : loc(relic.name, locale))
        : t('crypt.loadoutEmptySlot', { n: i + 1 });
      textCol.append(nameSpan);

      slotBtn.append(iconBox, textCol);

      if (relic) {
        const clearMark = document.createElement('span');
        clearMark.className = 'crypt-relic-slot-clear';
        clearMark.setAttribute('aria-hidden', 'true');
        clearMark.textContent = '×';
        slotBtn.append(clearMark);
        slotBtn.setAttribute('aria-label', t('crypt.loadoutUnequipAria', { name: loc(relic.name, locale) }));
        slotBtn.addEventListener('click', () => {
          const res = unequipRelicSlot(equipped, i);
          if (res.changed) {
            this.onChangeLoadout(res.equippedRelics);
          }
        });
      } else {
        slotBtn.setAttribute('aria-label', t('crypt.loadoutOpenSlotAria', { n: i + 1 }));
        slotBtn.addEventListener('click', () => {
          this.setTrayOpen(true);
        });
      }

      slotsWrap.append(slotBtn);
    }

    // Dedicated 1-slot Cursed Oath Toggle beside the 3 Relic slots (hidden until unlocked — zero spoilers)
    let cursedSlotBtn = null;
    if (unlockedSeals.length > 0) {
      const activeSealObj = equippedSeal ? getRelic(equippedSeal) : null;
      cursedSlotBtn = document.createElement('button');
      cursedSlotBtn.type = 'button';
      cursedSlotBtn.id = 'btnCryptCursedToggle';
      cursedSlotBtn.className = [
        'crypt-cursed-slot',
        activeSealObj ? `is-active relic-id--${activeSealObj.id}` : 'is-inactive'
      ].join(' ');
      cursedSlotBtn.setAttribute('aria-pressed', String(Boolean(activeSealObj)));
      if (activeSealObj) {
        cursedSlotBtn.dataset.cursedSeal = activeSealObj.id;
      }

      const iconWrap = document.createElement('span');
      iconWrap.className = 'crypt-relic-slot-icon';
      iconWrap.append(createRelicIconSvg(activeSealObj ? activeSealObj.icon : getRelic(unlockedSeals[0]).icon));

      const txt = document.createElement('span');
      txt.className = 'crypt-relic-slot-text';
      const kicker = document.createElement('span');
      kicker.className = 'crypt-cursed-slot-kicker';
      kicker.textContent = t('crypt.cursedSlotLabel');
      const val = document.createElement('span');
      val.className = 'crypt-relic-slot-name';
      val.textContent = activeSealObj ? loc(activeSealObj.name, locale) : t('crypt.cursedSlotOff');
      txt.append(kicker, val);

      cursedSlotBtn.append(iconWrap, txt);
      if (activeSealObj) {
        const clearMark = document.createElement('span');
        clearMark.className = 'crypt-relic-slot-clear';
        clearMark.setAttribute('aria-hidden', 'true');
        clearMark.textContent = '×';
        cursedSlotBtn.append(clearMark);
        cursedSlotBtn.title = `${loc(activeSealObj.name, locale)} — ${loc(activeSealObj.desc, locale)} · ${t('crypt.cursedClickUnbind')}`;
        cursedSlotBtn.setAttribute('aria-label', t('crypt.cursedActiveAria', { name: loc(activeSealObj.name, locale) }));
        cursedSlotBtn.addEventListener('click', () => {
          const res = toggleEquipCursedSeal(equippedSeal, unlockedRelics, null);
          if (res.changed) this.onChangeCursedSeal(res.equippedCursedSeal);
        });
      } else {
        cursedSlotBtn.title = t('crypt.cursedSlotHint');
        cursedSlotBtn.setAttribute('aria-label', t('crypt.cursedToggleAria'));
        cursedSlotBtn.addEventListener('click', () => {
          this.setTrayOpen(true);
        });
      }
    }

    // Right: Toggle Relic Vault / Tray button (never spoils total unacquired Relic count)
    const acquiredRelicIds = RELIC_ORDER.filter(
      (id) => unlockedSet.has(id) && RELICS[id]?.category !== 'cursed'
    );
    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.id = 'btnCryptToggleRelics';
    toggleBtn.className = `ghost-btn crypt-loadout-toggle${this.trayOpen ? ' is-open' : ''}`;
    toggleBtn.setAttribute('aria-expanded', String(this.trayOpen));
    toggleBtn.textContent = this.trayOpen
      ? t('crypt.loadoutHideVault')
      : t('crypt.loadoutOpenVault', { count: acquiredRelicIds.length });
    toggleBtn.addEventListener('click', () => {
      this.setTrayOpen(!this.trayOpen);
    });

    if (cursedSlotBtn) {
      barRow.append(headCol, slotsWrap, cursedSlotBtn, toggleBtn);
    } else {
      barRow.append(headCol, slotsWrap, toggleBtn);
    }
    this.containerEl.append(barRow);

    // Collapsible Relic Vault Tray — shows ONLY acquired regular Relics (+ unlocked Cursed Seals separately)
    if (this.trayOpen) {
      const tray = document.createElement('div');
      tray.className = 'crypt-loadout-tray';
      tray.id = 'cryptLoadoutTray';
      tray.setAttribute('role', 'region');
      tray.setAttribute('aria-label', t('crypt.loadoutVaultAria'));

      const fullSlots = equipped.every(Boolean);
      const hasEquippedOmen = equipped.some((id) => id && RELICS[id]?.category === 'omen');

      for (const relicId of acquiredRelicIds) {
        const relic = getRelic(relicId);
        if (!relic) continue;
        const isEquipped = equipped.includes(relicId);
        const isSuppressed = isRelicSuppressedByCursedSeal(relicId, equippedSeal);
        const canSwapOmen = relic.category === 'omen' && hasEquippedOmen;
        const isFullBlocked = !isEquipped && fullSlots && !canSwapOmen;

        const card = document.createElement('button');
        card.type = 'button';
        card.className = [
          'crypt-relic-card',
          `relic-cat--${relic.category}`,
          `relic-id--${relic.id}`,
          'is-unlocked',
          isEquipped ? 'is-equipped' : '',
          isFullBlocked ? 'is-slots-full' : '',
          isSuppressed ? 'is-cursed-suppressed' : ''
        ].filter(Boolean).join(' ');
        card.dataset.relicId = relicId;
        card.disabled = isFullBlocked;
        card.setAttribute('aria-pressed', String(isEquipped));
        const cardTip = buildRelicTooltip(relic, { flaskMaxCharges, locale });
        card.title = isSuppressed ? `${cardTip} · ${t('crypt.cursedSuppressedHint')}` : cardTip;

        const top = document.createElement('div');
        top.className = 'crypt-relic-card-top';

        const iconWrap = document.createElement('span');
        iconWrap.className = 'crypt-relic-card-icon';
        iconWrap.append(createRelicIconSvg(relic.icon));

        const titleWrap = document.createElement('div');
        titleWrap.className = 'crypt-relic-card-titles';
        const rName = document.createElement('strong');
        rName.className = 'crypt-relic-card-name';
        rName.textContent = relic.id === 'hourglass'
          ? `${loc(relic.name, locale)} ×${flaskMaxCharges}`
          : loc(relic.name, locale);
        titleWrap.append(rName);

        const statePill = document.createElement('span');
        statePill.className = `crypt-relic-card-state${isSuppressed ? ' is-suppressed' : isEquipped ? ' is-equipped' : ' is-ready'}`;
        statePill.textContent = isSuppressed
          ? t('crypt.cursedSuppressedTag')
          : isEquipped
            ? t('crypt.loadoutEquipped')
            : (isFullBlocked ? t('crypt.loadoutSlotsFull') : t('crypt.loadoutEquip'));

        top.append(iconWrap, titleWrap, statePill);

        const descEl = document.createElement('p');
        descEl.className = 'crypt-relic-card-desc';
        descEl.textContent = loc(relic.shortDesc, locale);

        card.append(top, descEl);

        card.addEventListener('click', () => {
          const res = toggleEquipRelic(equipped, unlockedRelics, relicId);
          if (res.changed) {
            this.onChangeLoadout(res.equippedRelics);
          }
        });

        tray.append(card);
      }

      this.containerEl.append(tray);

      // Dedicated Cursed Seals drawer section (shown only when >= 1 Cursed Seal is unlocked)
      if (unlockedSeals.length > 0) {
        const sealSection = document.createElement('div');
        sealSection.className = 'crypt-cursed-tray';
        sealSection.id = 'cryptCursedTray';
        sealSection.setAttribute('role', 'region');
        sealSection.setAttribute('aria-label', t('crypt.cursedTrayAria'));

        const sealHeading = document.createElement('span');
        sealHeading.className = 'crypt-cursed-tray-heading';
        sealHeading.textContent = t('crypt.cursedTrayTitle');
        sealSection.append(sealHeading);

        const sealGrid = document.createElement('div');
        sealGrid.className = 'crypt-cursed-tray-grid';

        for (const sealId of unlockedSeals) {
          const seal = getRelic(sealId);
          if (!seal) continue;
          const isEquipped = equippedSeal === sealId;

          const card = document.createElement('button');
          card.type = 'button';
          card.className = [
            'crypt-relic-card',
            'relic-cat--cursed',
            `relic-id--${seal.id}`,
            'is-unlocked',
            isEquipped ? 'is-equipped' : ''
          ].filter(Boolean).join(' ');
          card.dataset.cursedSealId = sealId;
          card.setAttribute('aria-pressed', String(isEquipped));
          card.title = `${loc(seal.name, locale)} — ${loc(seal.desc, locale)}`;

          const top = document.createElement('div');
          top.className = 'crypt-relic-card-top';

          const iconWrap = document.createElement('span');
          iconWrap.className = 'crypt-relic-card-icon';
          iconWrap.append(createRelicIconSvg(seal.icon));

          const titleWrap = document.createElement('div');
          titleWrap.className = 'crypt-relic-card-titles';
          const sName = document.createElement('strong');
          sName.className = 'crypt-relic-card-name';
          sName.textContent = loc(seal.name, locale);
          titleWrap.append(sName);

          const statePill = document.createElement('span');
          statePill.className = `crypt-relic-card-state${isEquipped ? ' is-equipped' : ' is-ready'}`;
          statePill.textContent = isEquipped ? t('crypt.cursedBound') : t('crypt.cursedBind');

          top.append(iconWrap, titleWrap, statePill);

          const descEl = document.createElement('p');
          descEl.className = 'crypt-relic-card-desc';
          descEl.textContent = loc(seal.shortDesc, locale);

          card.append(top, descEl);
          card.addEventListener('click', () => {
            const res = toggleEquipCursedSeal(equippedSeal, unlockedRelics, sealId);
            if (res.changed) {
              this.onChangeCursedSeal(res.equippedCursedSeal);
            }
          });
          sealGrid.append(card);
        }

        sealSection.append(sealGrid);
        this.containerEl.append(sealSection);
      }
    }
  }
}
