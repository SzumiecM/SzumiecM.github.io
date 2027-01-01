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
import { SECTORS } from '../data/sectors.js?v=5';
import { BOSSES } from '../data/bosses.js?v=5';
import { RELICS, CURSED_SEAL_ORDER } from '../data/relics.js?v=4';
import { computeCrestTier, evaluateCampaignBadges } from '../adapters/achievement-bus.js?v=9';
import { t, getLocale } from '../i18n.js?v=64';
import { svgEl, createLockSvg, appendHourglassIcon24 } from '../ui-helpers.js?v=3';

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

/**
 * Crisp inline Tabler SVG icons (MIT) for Crypt Achievements.
 */
export function createBadgeIconSvg(iconId) {
  const svg = svgEl('svg', {
    class: 'ach-badge-svg',
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true'
  });

  if (iconId === 'sword') {
    // Tabler swords
    svg.append(
      svgEl('path', { d: 'M21 3v5l-11 9l-4 4l-3 -3l4 -4l9 -11l5 0' }),
      svgEl('path', { d: 'M5 13l6 6' }),
      svgEl('path', { d: 'M14.32 17.32l3.68 3.68l3 -3l-3.365 -3.365' }),
      svgEl('path', { d: 'M10 5.5l-2 -2.5h-5v5l3 2.5' })
    );
  } else if (iconId === 'hourglass') {
    appendHourglassIcon24(svg);
  } else if (iconId === 'moon') {
    // Tabler moon
    svg.append(
      svgEl('path', { d: 'M12 3c.132 0 .263 0 .393 0a7.5 7.5 0 0 0 7.92 12.446a9 9 0 1 1 -8.313 -12.454l0 .008' })
    );
  } else if (iconId === 'star') {
    // Tabler star
    svg.append(
      svgEl('path', { d: 'M12 17.75l-6.172 3.245l1.179 -6.873l-5 -4.867l6.9 -1l3.086 -6.253l3.086 6.253l6.9 1l-5 4.867l1.179 6.873l-6.158 -3.245' })
    );
  } else if (iconId === 'mirror') {
    // Tabler eye-dotted
    svg.append(
      svgEl('path', { d: 'M10 12a2 2 0 1 0 4 0a2 2 0 0 0 -4 0' }),
      svgEl('path', { d: 'M21 12h.01' }),
      svgEl('path', { d: 'M3 12h.01' }),
      svgEl('path', { d: 'M5 15h.01' }),
      svgEl('path', { d: 'M5 9h.01' }),
      svgEl('path', { d: 'M19 15h.01' }),
      svgEl('path', { d: 'M12 18h.01' }),
      svgEl('path', { d: 'M12 6h.01' }),
      svgEl('path', { d: 'M8 17h.01' }),
      svgEl('path', { d: 'M8 7h.01' }),
      svgEl('path', { d: 'M16 17h.01' }),
      svgEl('path', { d: 'M16 7h.01' }),
      svgEl('path', { d: 'M19 9h.01' })
    );
  } else if (iconId === 'crown') {
    // Tabler crown
    svg.append(
      svgEl('path', { d: 'M12 6l4 6l5 -4l-2 10h-14l-2 -10l5 4l4 -6' })
    );
  } else if (iconId === 'archive') {
    // Tabler treasure-chest
    svg.append(
      svgEl('path', { d: 'M4 19h16a1 1 0 0 0 1 -1v-9a4 4 0 0 0 -4 -4h-10a4 4 0 0 0 -4 4v9a1 1 0 0 0 1 1' }),
      svgEl('path', { d: 'M3 11h18' }),
      svgEl('path', { d: 'M16 5v14' }),
      svgEl('path', { d: 'M8 5v14' }),
      svgEl('path', { d: 'M12 11v2' })
    );
  } else if (iconId === 'oath') {
    // Tabler license
    svg.append(
      svgEl('path', { d: 'M15 21h-9a3 3 0 0 1 -3 -3v-1h10v2a2 2 0 0 0 4 0v-14a2 2 0 1 1 2 2h-2m2 -4h-11a3 3 0 0 0 -3 3v11' }),
      svgEl('path', { d: 'M9 7l4 0' }),
      svgEl('path', { d: 'M9 11l4 0' })
    );
  } else {
    // Tabler laurel-wreath
    svg.append(
      svgEl('path', { d: 'M6.436 8a8.6 8.6 0 0 0 -.436 2.727c0 4.017 2.686 7.273 6 7.273s6 -3.256 6 -7.273a8.6 8.6 0 0 0 -.436 -2.727' }),
      svgEl('path', { d: 'M14.5 21s-.682 -3 -2.5 -3s-2.5 3 -2.5 3' }),
      svgEl('path', { d: 'M18.52 5.23c.292 1.666 -1.02 2.77 -1.02 2.77s-1.603 -.563 -1.895 -2.23c-.292 -1.666 1.02 -2.77 1.02 -2.77s1.603 .563 1.895 2.23' }),
      svgEl('path', { d: 'M21.094 12.14c-1.281 1.266 -3.016 .76 -3.016 .76s-.454 -1.772 .828 -3.04c1.28 -1.266 3.016 -.76 3.016 -.76s.454 1.772 -.828 3.04' }),
      svgEl('path', { d: 'M17.734 18.826c-1.5 -.575 -1.734 -2.19 -1.734 -2.19s1.267 -1.038 2.767 -.462c1.5 .575 1.733 2.19 1.733 2.19s-1.267 1.038 -2.767 .462' }),
      svgEl('path', { d: 'M6.267 18.826c1.5 -.575 1.733 -2.19 1.733 -2.19s-1.267 -1.038 -2.767 -.462c-1.5 .575 -1.733 2.19 -1.733 2.19s1.267 1.038 2.767 .462' }),
      svgEl('path', { d: 'M2.906 12.14c1.281 1.266 3.016 .76 3.016 .76s.454 -1.772 -.828 -3.04c-1.281 -1.265 -3.016 -.76 -3.016 -.76s-.454 1.772 .828 3.04' }),
      svgEl('path', { d: 'M5.48 5.23c-.292 1.666 1.02 2.77 1.02 2.77s1.603 -.563 1.895 -2.23c.292 -1.666 -1.02 -2.77 -1.02 -2.77s-1.603 .563 -1.895 2.23' })
    );
  }

  return svg;
}

function createStatusMarkSvg(kind) {
  if (kind !== 'check') {
    return createLockSvg('app-tile-mark-svg');
  }
  const svg = svgEl('svg', {
    class: 'app-tile-mark-svg',
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true'
  });
  svg.append(svgEl('path', { d: 'M5 12l5 5l10 -10' }));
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
  const milestone = getNextAuraMilestone(sectorUnlockedCount, BADGE_ORDER.length);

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
      current: sectorUnlockedCount,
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
