/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chess Crypt — Appearance Cosmetics, Board Aura & Achievements UI
 *
 * Renders strictly inside the tabbed `#settingsModal` (`Appearance` & `Achievements` tabs)
 * across both Crypt and Trainer modes on all viewports (zero live-battle clutter).
 *
 * Zero inline styles (`style-src 'self'` strict CSP compliant). Uses semantic
 * `<progress>` bars and compact visual swatch grids designed to scale cleanly
 * across future Sectors II–IV.
 */

import { loc } from '../data/loc.js?v=1';
import {
  COSMETICS,
  COSMETIC_ORDER,
  BOARD_AURAS,
  BOARD_AURA_ORDER,
  getCosmetic,
  getBoardAura
} from '../data/cosmetics.js?v=5';
import { BADGES, BADGE_ORDER, getBadge } from '../data/badges.js?v=3';
import { SECTORS } from '../data/sectors.js?v=4';
import { BOSSES } from '../data/bosses.js?v=4';
import { RELICS, CURSED_SEAL_ORDER } from '../data/relics.js?v=4';
import { computeCrestTier, evaluateCampaignBadges } from '../adapters/achievement-bus.js?v=7';
import { t, getLocale } from '../i18n.js?v=49';

const SVG_NS = 'http://www.w3.org/2000/svg';
const VALID_COSMETIC_SLOTS = new Set(['board', 'pieces', 'aura']);

/**
 * Pure helper: resolve the active CSS `data-crest-tier` backlight value from
 * persisted `equippedCosmetics.aura` and unlocked achievement count.
 * - `'none'` (default): `'iron'` (clean obsidian frame, zero backlight)
 * - `'gilded'|'ashen'|'abyssal'`: returns chosen backlight if earned, else `'iron'`
 */
export function resolveActiveBoardAura(campaignState) {
  const unlockedCount = Array.isArray(campaignState?.unlockedBadges)
    ? campaignState.unlockedBadges.length
    : 0;
  const rawPref = campaignState?.equippedCosmetics?.aura;
  const auraPref = typeof rawPref === 'string' && rawPref.trim() ? rawPref.trim() : 'none';

  if (auraPref === 'none') {
    return 'iron';
  }

  const auraDef = getBoardAura(auraPref);
  if (auraDef && !auraDef.isDefault && unlockedCount >= auraDef.minBadges) {
    return auraDef.id;
  }
  return 'iron';
}

/**
 * Pure helper: resolve sanitized & ownership-verified equipped cosmetics
 * (`board`, `pieces`, `aura`, and CSS `crestTier`) so an edited/imported save
 * never applies or displays a locked cosmetic.
 */
export function resolveEquippedCosmetics(campaignState) {
  const unlockedCosmetics = new Set(
    Array.isArray(campaignState?.unlockedCosmetics)
      ? campaignState.unlockedCosmetics
      : ['pieces_classic', 'board_obsidian']
  );
  const rawBoard = campaignState?.equippedCosmetics?.board;
  const boardDef = getCosmetic(rawBoard);
  const board = (boardDef && boardDef.slot === 'board' && (boardDef.isDefault || unlockedCosmetics.has(boardDef.id)))
    ? boardDef.id
    : 'board_obsidian';

  const rawPieces = campaignState?.equippedCosmetics?.pieces;
  const piecesDef = getCosmetic(rawPieces);
  const pieces = (piecesDef && piecesDef.slot === 'pieces' && (piecesDef.isDefault || unlockedCosmetics.has(piecesDef.id)))
    ? piecesDef.id
    : 'pieces_classic';

  const crestTier = resolveActiveBoardAura(campaignState);
  const aura = crestTier === 'iron' ? 'none' : crestTier;

  return { board, pieces, aura, crestTier };
}

/**
 * Pure helper: validate and equip a Board Stone, Piece Finish, or Board Backlight.
 * Enforces unlock ownership for cosmetics and achievement-count thresholds for backlights.
 */
export function equipCosmeticInState(campaignState, slot, value) {
  const currentEq = {
    pieces: campaignState?.equippedCosmetics?.pieces || 'pieces_classic',
    board: campaignState?.equippedCosmetics?.board || 'board_obsidian',
    aura: typeof campaignState?.equippedCosmetics?.aura === 'string' && BOARD_AURAS[campaignState.equippedCosmetics.aura]
      ? campaignState.equippedCosmetics.aura
      : 'none',
    vfx: campaignState?.equippedCosmetics?.vfx || 'default'
  };

  if (!VALID_COSMETIC_SLOTS.has(slot)) {
    return { changed: false, equippedCosmetics: currentEq, reason: 'invalid_slot' };
  }

  if (slot === 'aura') {
    const auraDef = getBoardAura(value);
    if (!auraDef) {
      return { changed: false, equippedCosmetics: currentEq, reason: 'unknown' };
    }
    const unlockedCount = Array.isArray(campaignState?.unlockedBadges)
      ? campaignState.unlockedBadges.length
      : 0;
    if (!auraDef.isDefault && unlockedCount < auraDef.minBadges) {
      return { changed: false, equippedCosmetics: currentEq, reason: 'locked' };
    }
    if (currentEq.aura === auraDef.id) {
      return { changed: false, equippedCosmetics: currentEq, reason: 'unchanged' };
    }
    return {
      changed: true,
      equippedCosmetics: { ...currentEq, aura: auraDef.id },
      reason: 'equipped'
    };
  }

  const cosmetic = getCosmetic(value);
  if (!cosmetic || cosmetic.slot !== slot) {
    return { changed: false, equippedCosmetics: currentEq, reason: 'unknown' };
  }

  const unlocked = new Set(
    Array.isArray(campaignState?.unlockedCosmetics)
      ? campaignState.unlockedCosmetics
      : ['pieces_classic', 'board_obsidian']
  );
  if (!cosmetic.isDefault && !unlocked.has(cosmetic.id)) {
    return { changed: false, equippedCosmetics: currentEq, reason: 'locked' };
  }

  if (currentEq[slot] === cosmetic.id) {
    return { changed: false, equippedCosmetics: currentEq, reason: 'unchanged' };
  }

  return {
    changed: true,
    equippedCosmetics: { ...currentEq, [slot]: cosmetic.id },
    reason: 'equipped'
  };
}

/**
 * Pure helper: evaluate all campaign achievement predicates against active registries.
 * Seamlessly scales from Sector I (7 badges) to full 4-Sector campaign (19 badges).
 */
export function evaluateAllCampaignBadges(campaignState) {
  return evaluateCampaignBadges(campaignState, {
    sectors: SECTORS,
    bosses: BOSSES,
    relics: RELICS,
    badges: BADGES
  });
}

/**
 * Backward-compatible alias for Sector I & multi-sector badge evaluation.
 */
export function evaluateSectorOneBadges(campaignState) {
  return evaluateAllCampaignBadges(campaignState);
}

/**
 * Pure helper: determine whether the quiet Cursed Victories counter should render in the
 * Trophy Ledger (hidden until the player unlocks a Cursed Seal or earns a Cursed win).
 */
export function getCursedVictoriesSummary(campaignState) {
  const unlockedRelics = Array.isArray(campaignState?.unlockedRelics) ? campaignState.unlockedRelics : [];
  const hasCursedSeal = CURSED_SEAL_ORDER.some((id) => unlockedRelics.includes(id));
  const cursedWins = Math.max(0, Math.floor(Number(campaignState?.cursedWins) || 0));
  return {
    visible: hasCursedSeal || cursedWins > 0,
    cursedWins
  };
}

/**
 * Pure helper: compute next achievable Board Aura milestone from unlocked achievement count.
 * Only lists milestones achievable in the currently shipped badge catalog (Sector I: 3 & 6).
 */
export function getNextAuraMilestone(unlockedCount, totalAvailable = BADGE_ORDER.length) {
  const count = Number.isFinite(Number(unlockedCount)) ? Math.max(0, Math.floor(Number(unlockedCount))) : 0;
  const maxBadges = Math.max(0, Math.floor(Number(totalAvailable) || 0));
  const unlockableAuras = Object.values(BOARD_AURAS)
    .filter((a) => !a.isDefault && a.minBadges <= maxBadges)
    .sort((a, b) => a.minBadges - b.minBadges);

  const nextAura = unlockableAuras.find((a) => a.minBadges > count) || null;
  return {
    autoTier: computeCrestTier(count),
    nextAura,
    remaining: nextAura ? nextAura.minBadges - count : 0
  };
}

/**
 * Pure helper: format the non-blocking tarnished-gold achievement unlock toast.
 * If unlocking this achievement crossed a Board Aura threshold (`tierUpTo`),
 * appends a concise backlight-unlock callout!
 */
export function formatBadgeUnlockToast(badgeId, locale = 'en', { tierUpTo = null } = {}) {
  const badge = getBadge(badgeId);
  if (!badge) return '';
  const isPl = String(locale || 'en').toLowerCase().startsWith('pl');
  const name = loc(badge.name, locale);
  const base = isPl ? `Osiągnięcie zdobyte · ${name}` : `Achievement Unlocked · ${name}`;

  if (tierUpTo && BOARD_AURAS[tierUpTo] && !BOARD_AURAS[tierUpTo].isDefault) {
    const auraName = loc(BOARD_AURAS[tierUpTo].name, locale);
    const auraNote = isPl
      ? `Odblokowano poświatę: ${auraName}`
      : `${auraName} Backlight unlocked`;
    return `${base} · ${auraNote}`;
  }

  return base;
}

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

/**
 * Crisp inline SVG icons for Crypt Achievements (Option 1 pure geometric primitives).
 */
export function createBadgeIconSvg(iconId) {
  const svg = svgEl('svg', {
    class: 'ach-badge-svg',
    viewBox: '0 0 20 20',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.6',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true'
  });

  if (iconId === 'sword') {
    svg.append(
      svgEl('path', { d: 'M14.8 3.2 16.8 5.2 9 13l-2-2 7.8-7.8Z', fill: 'currentColor', 'fill-opacity': '0.18' }),
      svgEl('path', { d: 'M6 10.5 9.5 14M5.4 14.6 3.5 16.5M4.4 13.6l2 2' })
    );
  } else if (iconId === 'hourglass') {
    svg.append(
      svgEl('path', { d: 'M5.5 3h9M5.5 17h9' }),
      svgEl('path', { d: 'M6.8 3v2.8c0 1.4.8 2.6 2 3.3L10 10l1.2-.9c1.2-.7 2-1.9 2-3.3V3', fill: 'currentColor', 'fill-opacity': '0.16' }),
      svgEl('path', { d: 'M13.2 17v-2.8c0-1.4-.8-2.6-2-3.3L10 10l-1.2.9c-1.2.7-2 1.9-2 3.3V17', fill: 'currentColor', 'fill-opacity': '0.24' })
    );
  } else if (iconId === 'moon') {
    svg.append(
      svgEl('path', {
        d: 'M13.4 4.2a6.2 6.2 0 1 0 2.4 11.4 5 5 0 1 1-2.4-11.4Z',
        fill: 'currentColor',
        'fill-opacity': '0.22'
      })
    );
  } else if (iconId === 'star') {
    svg.append(
      svgEl('polygon', {
        points: '10,2.6 12.2,7.3 17.3,8 13.6,11.5 14.5,16.6 10,14.1 5.5,16.6 6.4,11.5 2.7,8 7.8,7.3',
        fill: 'currentColor',
        'fill-opacity': '0.2'
      })
    );
  } else if (iconId === 'mirror') {
    svg.append(
      svgEl('ellipse', { cx: 10, cy: 10, rx: 5.5, ry: 7.2, fill: 'currentColor', 'fill-opacity': '0.14' }),
      svgEl('path', { d: 'M7.5 6.8 11.5 10.8M8.8 13.4l3.4-3.4' })
    );
  } else if (iconId === 'crown') {
    svg.append(
      svgEl('path', {
        d: 'M3.2 14.5 4.8 6.8l3.5 3.1L10 5.2l1.7 4.7 3.5-3.1 1.6 7.7H3.2Z',
        fill: 'currentColor',
        'fill-opacity': '0.22'
      }),
      svgEl('path', { d: 'M4 16.8h12' })
    );
  } else if (iconId === 'archive') {
    svg.append(
      svgEl('rect', { x: 4, y: 4, width: 12, height: 12, rx: 1.5, fill: 'currentColor', 'fill-opacity': '0.14' }),
      svgEl('polygon', { points: '10,6.2 13.8,10 10,13.8 6.2,10', fill: 'currentColor', 'fill-opacity': '0.24' }),
      svgEl('circle', { cx: 10, cy: 10, r: 1.2, fill: 'currentColor', stroke: 'none' })
    );
  } else if (iconId === 'oath') {
    svg.append(
      svgEl('circle', { cx: 10, cy: 10, r: 6.4, fill: 'currentColor', 'fill-opacity': '0.14' }),
      svgEl('polygon', { points: '10,4.8 14.4,10 10,15.2 5.6,10', fill: 'currentColor', 'fill-opacity': '0.22' }),
      svgEl('line', { x1: 10, y1: 7.4, x2: 10, y2: 12.6 })
    );
  } else {
    svg.append(
      svgEl('path', { d: 'M6.5 15.8C4 13.6 3.5 9.2 5.8 5.5M13.5 15.8c2.5-2.2 3-6.6.7-10.3' }),
      svgEl('path', { d: 'M6.5 15.8c1.2.8 2.4 1.1 3.5 1.1s2.3-.3 3.5-1.1' }),
      svgEl('circle', { cx: 10, cy: 9.5, r: 2.3, fill: 'currentColor', 'fill-opacity': '0.22' })
    );
  }

  return svg;
}

function createStatusMarkSvg(kind) {
  const svg = svgEl('svg', {
    class: 'app-tile-mark-svg',
    viewBox: '0 0 16 16',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.8',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true'
  });

  if (kind === 'check') {
    svg.append(svgEl('polyline', { points: '3.2 8.4 6.5 11.6 12.8 4.8' }));
  } else {
    svg.append(
      svgEl('rect', { x: 3.5, y: 7.4, width: 9, height: 6, rx: 1.5 }),
      svgEl('path', { d: 'M5.6 7.4V5.4a2.4 2.4 0 0 1 4.8 0v2' })
    );
  }
  return svg;
}

function createVisualSwatch(slot, itemId) {
  const swatch = document.createElement('span');
  swatch.className = `app-swatch app-swatch--${itemId}`;
  swatch.setAttribute('aria-hidden', 'true');

  if (slot === 'board') {
    for (let i = 0; i < 4; i++) {
      const cell = document.createElement('span');
      cell.className = i === 0 || i === 3 ? 'app-sq-light' : 'app-sq-dark';
      swatch.append(cell);
    }
  } else if (slot === 'pieces') {
    const wDot = document.createElement('span');
    wDot.className = 'app-piece-w';
    const bDot = document.createElement('span');
    bDot.className = 'app-piece-b';
    swatch.append(wDot, bDot);
  } else {
    const inner = document.createElement('span');
    inner.className = 'app-aura-core';
    if (itemId === 'none') {
      inner.textContent = '×';
    }
    swatch.append(inner);
  }
  return swatch;
}

function getAppearanceGroupMeta(slot) {
  if (slot === 'board') {
    return {
      slot: 'board',
      shortLabel: t('appearance.slotBoard'),
      title: t('appearance.boardLabel'),
      items: COSMETIC_ORDER.map((id) => COSMETICS[id]).filter((c) => c && c.slot === 'board')
    };
  }
  if (slot === 'pieces') {
    return {
      slot: 'pieces',
      shortLabel: t('appearance.slotPieces'),
      title: t('appearance.piecesLabel'),
      items: COSMETIC_ORDER.map((id) => COSMETICS[id]).filter((c) => c && c.slot === 'pieces')
    };
  }
  return {
    slot: 'aura',
    shortLabel: t('appearance.slotAura'),
    title: t('appearance.auraLabel'),
    items: BOARD_AURA_ORDER.map((id) => BOARD_AURAS[id]).filter(Boolean)
  };
}

/**
 * Render the compact 3-card Appearance launcher row (`Board` · `Pieces` · `Backlight`)
 * inside `#settingsModal` (`Appearance` tab) so Language, Interface, and Audio remain
 * immediately reachable without scrolling even on small mobile screens.
 */
export function renderAppearanceSection(containerEl, campaignState, { onOpenPicker } = {}) {
  if (!containerEl) return;
  const locale = getLocale();
  const eq = resolveEquippedCosmetics(campaignState);

  containerEl.replaceChildren();

  const row = document.createElement('div');
  row.className = 'appearance-slot-row';
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', t('settings.secAppearance'));

  for (const slot of ['board', 'pieces', 'aura']) {
    const group = getAppearanceGroupMeta(slot);
    const activeItem = group.items.find((it) => it.id === eq[slot]) || group.items[0];
    const activeName = activeItem ? loc(activeItem.name, locale) : '';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `appearance-slot-card appearance-slot-card--${slot}`;
    btn.dataset.appearanceSlot = slot;
    btn.setAttribute('aria-haspopup', 'dialog');
    btn.setAttribute('aria-label', t('appearance.openPickerAria', {
      slot: group.title,
      current: activeName
    }));

    const swatch = createVisualSwatch(slot, activeItem ? activeItem.id : eq[slot]);

    const labelEl = document.createElement('span');
    labelEl.className = 'appearance-slot-kicker';
    labelEl.textContent = group.shortLabel;

    const valEl = document.createElement('span');
    valEl.className = 'appearance-slot-value';
    valEl.textContent = activeName;

    btn.append(swatch, labelEl, valEl);

    if (typeof onOpenPicker === 'function') {
      btn.addEventListener('click', () => {
        onOpenPicker(slot);
      });
    }

    row.append(btn);
  }

  containerEl.append(row);
}

/**
 * Render the Appearance sub-popup selection list (unlocked + locked options) for a single slot.
 */
export function renderAppearancePickerPopup(
  { titleEl, bodyEl },
  slot,
  campaignState,
  { onEquipCosmetic } = {}
) {
  if (!bodyEl || !VALID_COSMETIC_SLOTS.has(slot)) return;
  const locale = getLocale();
  const state = campaignState || {};
  const unlockedCosmetics = new Set(
    Array.isArray(state.unlockedCosmetics)
      ? state.unlockedCosmetics
      : ['pieces_classic', 'board_obsidian']
  );
  const unlockedBadgeCount = Array.isArray(state.unlockedBadges) ? state.unlockedBadges.length : 0;
  const eq = resolveEquippedCosmetics(state);

  const group = getAppearanceGroupMeta(slot);
  if (titleEl) {
    titleEl.textContent = group.title;
  }

  bodyEl.replaceChildren();

  const list = document.createElement('div');
  list.className = 'appearance-picker-list';
  list.setAttribute('role', 'radiogroup');
  list.setAttribute('aria-label', group.title);

  for (const item of group.items) {
    // Hide unachievable future-tier backlights (e.g. abyssal at 10 badges while catalog has < 10)
    // unless already earned or catalog has enough badges to unlock it.
    if (slot === 'aura' && !item.isDefault && item.minBadges > BADGE_ORDER.length && unlockedBadgeCount < item.minBadges) {
      continue;
    }
    const isOwned = slot === 'aura'
      ? Boolean(item.isDefault || unlockedBadgeCount >= item.minBadges)
      : Boolean(item.isDefault || unlockedCosmetics.has(item.id));
    const isEquipped = eq[slot] === item.id;

    const option = document.createElement('button');
    option.type = 'button';
    option.className = [
      'appearance-picker-option',
      isOwned ? 'is-unlocked' : 'is-locked',
      isEquipped ? 'is-equipped' : ''
    ].filter(Boolean).join(' ');
    option.setAttribute('role', 'radio');
    option.setAttribute('aria-checked', String(isEquipped));
    option.disabled = !isOwned;
    option.dataset.cosmeticSlot = slot;
    option.dataset.cosmeticId = item.id;

    const swatch = createVisualSwatch(slot, item.id);

    const copy = document.createElement('span');
    copy.className = 'appearance-picker-copy';

    const nameRow = document.createElement('span');
    nameRow.className = 'appearance-picker-name-row';

    const nameEl = document.createElement('strong');
    nameEl.className = 'appearance-picker-name';
    nameEl.textContent = loc(item.name, locale);
    nameRow.append(nameEl);

    if (isEquipped || !isOwned) {
      const mark = document.createElement('span');
      mark.className = `app-tile-mark${isEquipped ? ' is-equipped' : ' is-locked'}`;
      mark.append(createStatusMarkSvg(isEquipped ? 'check' : 'lock'));
      nameRow.append(mark);
    }

    const descEl = document.createElement('span');
    descEl.className = 'appearance-picker-desc';
    if (slot === 'aura' && !isOwned) {
      descEl.textContent = t('appearance.auraLockedProgress', {
        current: unlockedBadgeCount,
        need: item.minBadges
      });
    } else {
      descEl.textContent = loc(item.desc, locale);
    }

    copy.append(nameRow, descEl);
    option.append(swatch, copy);

    if (isOwned && typeof onEquipCosmetic === 'function') {
      option.addEventListener('click', () => {
        onEquipCosmetic(slot, item.id);
      });
    }

    list.append(option);
  }

  bodyEl.append(list);
}

/**
 * Render the Achievements ledger inside `#settingsModal` (`Achievements` tab).
 * Shows compact progress toward the next Board Aura unlock + all 7 Sector I achievements.
 */
export function renderAchievementsSection(containerEl, campaignState) {
  if (!containerEl) return;
  const locale = getLocale();
  const state = campaignState || {};
  const unlockedList = Array.isArray(state.unlockedBadges) ? state.unlockedBadges : [];
  const unlockedSet = new Set(unlockedList);
  const sectorUnlockedCount = BADGE_ORDER.filter((id) => unlockedSet.has(id)).length;
  const milestone = getNextAuraMilestone(unlockedList.length, BADGE_ORDER.length);

  containerEl.replaceChildren();

  // 1. Compact Achievement Progress & Next Board Aura Unlock Card
  const summary = document.createElement('div');
  summary.className = 'ach-summary-card';

  const summaryTop = document.createElement('div');
  summaryTop.className = 'ach-summary-top';

  const titleEl = document.createElement('strong');
  titleEl.className = 'ach-summary-title';
  titleEl.textContent = t('achievements.heading');

  const countEl = document.createElement('span');
  countEl.className = 'ach-summary-count';
  countEl.textContent = `${sectorUnlockedCount}/${BADGE_ORDER.length}`;

  summaryTop.append(titleEl, countEl);

  const progress = document.createElement('progress');
  progress.className = 'ach-progress';
  progress.max = BADGE_ORDER.length;
  progress.value = sectorUnlockedCount;
  progress.setAttribute('aria-label', t('achievements.progressAria', {
    earned: sectorUnlockedCount,
    total: BADGE_ORDER.length
  }));

  const hintEl = document.createElement('p');
  hintEl.className = 'ach-summary-hint';
  if (milestone.nextAura) {
    hintEl.textContent = t('achievements.nextAuraHint', {
      current: unlockedList.length,
      need: milestone.nextAura.minBadges,
      aura: loc(milestone.nextAura.name, locale)
    });
  } else {
    hintEl.textContent = t('achievements.allSectorAurasHint');
  }

  summary.append(summaryTop, progress, hintEl);

  // Quiet Cursed Victories counter (zero 4th map pip; hidden until a Cursed Seal is unlocked or won)
  const cursedSummary = getCursedVictoriesSummary(state);
  if (cursedSummary.visible) {
    const cursedRow = document.createElement('div');
    cursedRow.className = 'ach-cursed-row';
    cursedRow.id = 'achCursedWinsRow';
    const cursedLabel = document.createElement('span');
    cursedLabel.className = 'ach-cursed-label';
    cursedLabel.textContent = t('achievements.cursedVictories');
    const cursedVal = document.createElement('strong');
    cursedVal.className = 'ach-cursed-val';
    cursedVal.id = 'achCursedWinsCount';
    cursedVal.textContent = String(cursedSummary.cursedWins);
    cursedRow.append(cursedLabel, cursedVal);
    summary.append(cursedRow);
  }

  containerEl.append(summary);

  // 2. All Campaign Achievements Grid
  const grid = document.createElement('div');
  grid.className = 'ach-badge-grid';
  grid.setAttribute('role', 'list');
  grid.setAttribute('aria-label', t('achievements.listAria'));

  for (const badgeId of BADGE_ORDER) {
    const badge = BADGES[badgeId];
    if (!badge) continue;
    const earned = unlockedSet.has(badgeId);

    const card = document.createElement('div');
    card.className = `ach-badge-card${earned ? ' is-earned' : ' is-locked'}`;
    card.setAttribute('role', 'listitem');
    card.dataset.badgeId = badgeId;

    const iconBox = document.createElement('span');
    iconBox.className = 'ach-badge-icon';
    iconBox.append(createBadgeIconSvg(badge.icon));

    const info = document.createElement('div');
    info.className = 'ach-badge-info';

    const nameRow = document.createElement('div');
    nameRow.className = 'ach-badge-name-row';
    const nameEl = document.createElement('strong');
    nameEl.className = 'ach-badge-name';
    nameEl.textContent = loc(badge.name, locale);

    const statusEl = document.createElement('span');
    statusEl.className = `ach-badge-status${earned ? ' is-earned' : ''}`;
    statusEl.textContent = earned ? t('achievements.statusEarned') : t('achievements.statusLocked');
    nameRow.append(nameEl, statusEl);

    const descEl = document.createElement('p');
    descEl.className = 'ach-badge-desc';
    descEl.textContent = loc(badge.desc, locale);

    info.append(nameRow, descEl);
    card.append(iconBox, info);
    grid.append(card);
  }

  containerEl.append(grid);
}
