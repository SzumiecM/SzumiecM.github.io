/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chess Crypt — Interactive Layered Crypt Map & Pure Progression Logic
 *
 * Renders Sector I ("The Outer Nave") bottom-to-top (y: 87 -> 63 -> 38 -> 14):
 *  - Bottom Layer: Procedural gothic nave SVG cartography (`backdropImg: null`),
 *    1:1 swappable to an `<img>` backdrop when `sector.backdropImg` is provided.
 *  - Top Layer: Crisp vector SVG connecting paths + tiered interactive medallions
 *    (`threshold` / `side_crypt` / `warden` / crowned `lord`) with piece emblems,
 *    Elo tags, and 3 Completion Pips (`Slay`, `Shadow`, `Pure`).
 *  - Encounter Briefing Card: Desktop right rail / Mobile neat inline sheet.
 *
 * Zero inline styles (`style-src 'self'` strict CSP compliant).
 */

import { START_FEN } from '../chess.js?v=2';
import { loc } from '../data/loc.js?v=1';
import {
  SECTOR_ORDER,
  SECTORS,
  getSector,
  getOutgoingTargets,
  getIncomingSources,
  isNodeUnlocked,
  isSectorUnlocked,
  resolveActiveSectorId
} from '../data/sectors.js?v=4';
import { BOSSES, getBoss } from '../data/bosses.js?v=4';
import { RELICS, getRelic, isCursedSeal } from '../data/relics.js?v=4';
import { BADGES } from '../data/badges.js?v=3';
import { getCosmetic } from '../data/cosmetics.js?v=5';
import { evaluateCampaignBadges } from '../adapters/achievement-bus.js?v=8';
import { t, getLocale, getBossStyleMeta, pluralEn } from '../i18n.js?v=54';
import {
  CryptLoadoutBar,
  normalizeEquippedRelics,
  normalizeEquippedCursedSeal,
  hasEquippedRelic,
  isPureCryptVictory
} from './loadout-ui.js?v=22';
import { buildMimicCounterPlan } from './habit-profiler.js?v=6';
import {
  isScrollUnlocked,
  getScrollsForBoss
} from '../data/grimoire.js?v=2';

const SVG_NS = 'http://www.w3.org/2000/svg';
const MAP_W = 600;
const MAP_H = 740;
const MAX_CRYPT_FLASKS = 4;
const MAX_CRYPT_FORESIGHT = 3;

/**
 * Pure helper: compute total campaign pips earned across all registered Sectors
 * (e.g. X / 81 across Sectors I–IV) for the Sector IV Completion Crest.
 */
export function computeCampaignPipsTotal(
  campaignState = {},
  sectorsMap = SECTORS,
  sectorOrder = SECTOR_ORDER
) {
  const mastery = campaignState?.nodeMastery && typeof campaignState.nodeMastery === 'object'
    ? campaignState.nodeMastery
    : {};
  let earned = 0;
  let total = 0;
  let lordsSlain = 0;
  let sectorCount = 0;

  for (const secId of sectorOrder) {
    const sec = sectorsMap?.[secId];
    if (!sec || !Array.isArray(sec.nodes)) continue;
    sectorCount++;
    total += sec.nodes.length * 3;
    if (sec.lordNodeId && mastery[sec.lordNodeId]?.slain) {
      lordsSlain++;
    }
    for (const node of sec.nodes) {
      const m = mastery[node.id];
      if (!m) continue;
      if (m.slain) earned++;
      if (m.shadow) earned++;
      if (m.pure) earned++;
    }
  }

  return {
    earned,
    total,
    lordsSlain,
    allLordsSlain: sectorCount > 0 && lordsSlain === sectorCount
  };
}

/**
 * Pure helper: determine player color ('w' | 'b') for a Crypt encounter.
 * - `veil_of_shadows` Cursed Seal ALWAYS forces Black ('b') on any node.
 * - Shadow Rematch (once slain): plays opposite color of `firstClearColor`.
 *   (Unlocks White on Black-only Side Crypts like `ashen_ambush`.)
 * - Initial clear / normal Challenge: enforces fixed `colorBias` ('w'|'b'),
 *   or honors explicit `opts.playerColor` for 'random' bosses.
 */
export function resolveEncounterPlayerColor(boss, mastery = null, opts = {}, rng = Math.random) {
  if (opts.cursedSeal === 'veil_of_shadows') {
    return 'b';
  }

  const isShadow = Boolean(opts.shadowRematch && mastery?.slain);
  if (isShadow) {
    if (mastery?.firstClearColor === 'w') return 'b';
    if (mastery?.firstClearColor === 'b') return 'w';
    if (opts.playerColor === 'w' || opts.playerColor === 'b') return opts.playerColor;
    return boss?.colorBias === 'b' ? 'w' : 'b';
  }

  // Once both Slay and Shadow are conquered, players may freely choose any side (or Random coin flip)
  if (mastery?.slain && mastery?.shadow) {
    if (opts.playerColor === 'w' || opts.playerColor === 'b') return opts.playerColor;
    return rng() < 0.5 ? 'w' : 'b';
  }

  // Slain once (Shadow not yet earned): Rematch deterministically replays firstClearColor
  if (
    mastery?.slain &&
    !mastery?.shadow &&
    (mastery.firstClearColor === 'w' || mastery.firstClearColor === 'b')
  ) {
    return mastery.firstClearColor;
  }

  if (boss?.colorBias === 'w' || boss?.colorBias === 'b') {
    return boss.colorBias;
  }
  if (opts.playerColor === 'w' || opts.playerColor === 'b') {
    return opts.playerColor;
  }
  return rng() < 0.5 ? 'w' : 'b';
}

/**
 * Pure helper: resolve whether the Briefing Card should show the
 * [Rematch | Shadow] segmented toggle and whether entering counts as Shadow.
 * Under `veil_of_shadows`, side is forced to Black:
 *  - If `firstClearColor === 'b'`, Shadow requires White (impossible under Veil) -> hide toggle, `isShadow: false`.
 *  - If `firstClearColor === 'w'`, Shadow requires Black (guaranteed under Veil) -> hide toggle, `isShadow: true`.
 */
export function resolveBriefingShadowUiState(mastery = null, equippedCursedSeal = null, challengeMode = 'shadow') {
  const needsShadow = Boolean(mastery?.slain && !mastery?.shadow);
  if (!needsShadow) {
    return { needsShadow: false, showModeToggle: false, isShadow: false };
  }
  if (equippedCursedSeal === 'veil_of_shadows') {
    return {
      needsShadow: true,
      showModeToggle: false,
      isShadow: mastery?.firstClearColor === 'w'
    };
  }
  return {
    needsShadow: true,
    showModeToggle: true,
    isShadow: challengeMode === 'shadow'
  };
}

/**
 * Pure helper: construct an isolated Crypt encounter rule configuration.
 * Never mutates Trainer prefs (`chesscrypt_prefs_v1`).
 */
export function buildCryptEncounterConfig(boss, campaignState = {}, opts = {}, rng = Math.random) {
  if (!boss) return null;
  const mastery = campaignState?.nodeMastery?.[boss.id] || null;
  const rawSeal = opts.cursedSeal !== undefined
    ? opts.cursedSeal
    : campaignState?.equippedCursedSeal;
  const cursedSeal = normalizeEquippedCursedSeal(rawSeal, campaignState?.unlockedRelics);
  const isCursed = Boolean(cursedSeal);
  const isShadowRematch = cursedSeal === 'veil_of_shadows'
    ? Boolean(
      mastery?.slain &&
      (mastery?.firstClearColor === 'w'
        ? !mastery?.shadow
        : (mastery?.firstClearColor !== 'b' && opts.shadowRematch))
    )
    : Boolean(opts.shadowRematch && mastery?.slain);

  const playerColor = resolveEncounterPlayerColor(boss, mastery, {
    playerColor: opts.playerColor,
    shadowRematch: isShadowRematch,
    cursedSeal
  }, rng);
  const loadout = normalizeEquippedRelics(
    campaignState?.equippedRelics,
    campaignState?.unlockedRelics
  );
  const maxFlasks = Math.max(1, Math.min(MAX_CRYPT_FLASKS, Number(campaignState?.flaskMaxCharges) || 1));
  const flaskCap = cursedSeal === 'iron_vow'
    ? 0
    : (hasEquippedRelic(loadout, 'hourglass') ? maxFlasks : 0);

  const maxForesight = Math.max(1, Math.min(MAX_CRYPT_FORESIGHT, Number(campaignState?.foresightMaxCharges) || 1));
  const foresightCap = (cursedSeal === 'veil_of_shadows' || cursedSeal === 'iron_vow')
    ? 0
    : maxForesight;

  const startFen = typeof boss.startFen === 'string' && boss.startFen.trim()
    ? boss.startFen.trim()
    : START_FEN;

  const isMimic = Boolean(boss.isMimic || boss.aiMode === 'mimic');
  const mimicPlan = isMimic
    ? buildMimicCounterPlan(campaignState?.habitProfile, playerColor, opts.locale || getLocale())
    : null;
  const effectiveOpeningBook = startFen !== START_FEN
    ? null
    : (mimicPlan?.openingCounterBook?.length
      ? mimicPlan.openingCounterBook
      : (Array.isArray(boss.openingBook) && boss.openingBook.length > 0 ? boss.openingBook : null));
  const effectiveBossStyle = mimicPlan?.styleOverrides?.bossStyle || boss.styleProfile;

  return {
    sectorId: boss.sectorId || 'outer_nave',
    nodeId: boss.id,
    boss,
    startFen,
    bossElo: boss.elo,
    bossStyle: effectiveBossStyle,
    openingBook: effectiveOpeningBook,
    blunderFilterCp: boss.blunderFilterCp ?? null,
    mimicPlan,
    styleOverrides: mimicPlan?.styleOverrides || null,
    playerColor,
    isShadowRematch,
    cursedSeal,
    isCursed,
    hideVitalityBar: cursedSeal === 'veil_of_shadows',
    disableIronclad: cursedSeal === 'iron_vow',
    deathMode: 'blunder',
    flaskCap,
    foresightCap,
    bossStagger: hasEquippedRelic(loadout, 'seekers_lens'),
    showThreat: false,
    loadout,
    outcomeRecorded: false
  };
}

/**
 * Pure helper: apply Crypt Victory 3-pip mastery, OR-gate node unlocks,
 * Hourglass & Foresight Shard increments, Relic/Cosmetic drops, and Cursed Seal tracking.
 * Does NOT mutate the input `campaignState`.
 */
export function applyCryptVictoryProgression(
  campaignState,
  {
    sectorId = 'outer_nave',
    nodeId,
    bossOverride = null,
    playerColor,
    noHitEligible = false,
    flasksSpent = 0,
    relicsUsed = 0,
    cleanMoves = 0,
    judgeReady = true,
    isShadowRematch = false,
    cursedSeal = null
  }
) {
  const boss = bossOverride || getBoss(nodeId);
  if (!boss) {
    return { nextState: campaignState, summary: null };
  }

  const sector = getSector(sectorId || boss.sectorId);
  const prevMasteryMap = campaignState?.nodeMastery || {};
  const prev = prevMasteryMap[nodeId] || {
    slain: false,
    shadow: false,
    pure: false,
    firstClearColor: null,
    attempts: 0,
    bestStreak: 0
  };

  const resolvedColor = playerColor === 'b' ? 'b' : 'w';
  const activeCursedSeal = isCursedSeal(cursedSeal) ? cursedSeal : null;
  const wasSlain = Boolean(prev.slain);
  const firstClearColor = prev.firstClearColor === 'w' || prev.firstClearColor === 'b'
    ? prev.firstClearColor
    : resolvedColor;
  const earnedShadowNow = Boolean(
    wasSlain && (
      (prev.firstClearColor && resolvedColor !== prev.firstClearColor) ||
      (!prev.firstClearColor && isShadowRematch)
    )
  );
  // Cursed Seals NEVER break Pure Victory (`breaksPureWhenUsed: false`)
  const earnedPureNow = isPureCryptVictory({
    judgeReady,
    noHitEligible,
    flasksSpent,
    relicsUsed
  });

  const nextEntry = {
    slain: true,
    shadow: Boolean(prev.shadow || earnedShadowNow),
    pure: Boolean(prev.pure || earnedPureNow),
    ...(prev.cursed || activeCursedSeal ? { cursed: true } : {}),
    firstClearColor,
    attempts: Math.max(1, Number(prev.attempts) || 0),
    bestStreak: Math.max(Number(prev.bestStreak) || 0, Math.max(0, Math.floor(Number(cleanMoves) || 0)))
  };

  const newPips = [];
  if (!wasSlain) newPips.push('slain');
  if (!prev.shadow && nextEntry.shadow) newPips.push('shadow');
  if (!prev.pure && nextEntry.pure) newPips.push('pure');

  const nextNodeMastery = {
    ...prevMasteryMap,
    [nodeId]: nextEntry
  };

  // OR-gate outgoing node unlocks
  const unlockedNodesSet = new Set(Array.isArray(campaignState?.unlockedNodes) ? campaignState.unlockedNodes : sector.startingNodes);
  for (const startId of sector.startingNodes) unlockedNodesSet.add(startId);
  unlockedNodesSet.add(nodeId);

  const newlyUnlockedNodes = [];
  for (const targetId of getOutgoingTargets(sector.id, nodeId)) {
    if (!unlockedNodesSet.has(targetId)) {
      unlockedNodesSet.add(targetId);
      newlyUnlockedNodes.push(targetId);
    }
  }

  // Slay drops (idempotent)
  const slayReward = boss.rewards?.slay || {};
  let flaskMaxCharges = Math.max(1, Number(campaignState?.flaskMaxCharges) || 1);
  let flaskShardGained = 0;
  if (!wasSlain && Number(slayReward.flaskShard) > 0) {
    const nextCap = Math.min(MAX_CRYPT_FLASKS, flaskMaxCharges + Math.floor(Number(slayReward.flaskShard)));
    flaskShardGained = Math.max(0, nextCap - flaskMaxCharges);
    flaskMaxCharges = nextCap;
  }

  let foresightMaxCharges = Math.max(1, Math.min(MAX_CRYPT_FORESIGHT, Number(campaignState?.foresightMaxCharges) || 1));
  let foresightShardGained = 0;
  if (!wasSlain && Number(slayReward.foresightShard) > 0) {
    const nextFCap = Math.min(MAX_CRYPT_FORESIGHT, foresightMaxCharges + Math.floor(Number(slayReward.foresightShard)));
    foresightShardGained = Math.max(0, nextFCap - foresightMaxCharges);
    foresightMaxCharges = nextFCap;
  }

  const unlockedRelics = [...(Array.isArray(campaignState?.unlockedRelics) ? campaignState.unlockedRelics : ['hourglass'])];
  const newlyUnlockedRelics = [];
  if (slayReward.relicId && !unlockedRelics.includes(slayReward.relicId)) {
    unlockedRelics.push(slayReward.relicId);
    newlyUnlockedRelics.push(slayReward.relicId);
  }

  const unlockedCosmetics = [
    ...(Array.isArray(campaignState?.unlockedCosmetics) ? campaignState.unlockedCosmetics : ['pieces_classic', 'board_obsidian'])
  ];
  const newlyUnlockedCosmetics = [];
  if (slayReward.cosmeticId && !unlockedCosmetics.includes(slayReward.cosmeticId)) {
    unlockedCosmetics.push(slayReward.cosmeticId);
    newlyUnlockedCosmetics.push(slayReward.cosmeticId);
  }

  // Quiet Cursed Victory tracking (zero 4th map pip!)
  let cursedWins = Math.max(0, Math.floor(Number(campaignState?.cursedWins) || 0));
  let cursedPureWins = Math.max(0, Math.floor(Number(campaignState?.cursedPureWins) || 0));
  const prevSealWins = campaignState?.cursedSealWins || {};
  const cursedSealWins = {
    veil_of_shadows: Math.max(0, Math.floor(Number(prevSealWins.veil_of_shadows) || 0)),
    iron_vow: Math.max(0, Math.floor(Number(prevSealWins.iron_vow) || 0))
  };
  const ironVowLordsSlain = [
    ...(Array.isArray(campaignState?.ironVowLordsSlain) ? campaignState.ironVowLordsSlain : [])
  ];

  if (activeCursedSeal) {
    cursedWins += 1;
    cursedSealWins[activeCursedSeal] = (cursedSealWins[activeCursedSeal] || 0) + 1;
    if (earnedPureNow) {
      cursedPureWins += 1;
    }
    const isLord = nodeId === sector.lordNodeId || boss.tier === 'lord';
    if (activeCursedSeal === 'iron_vow' && isLord && !ironVowLordsSlain.includes(nodeId)) {
      ironVowLordsSlain.push(nodeId);
    }
  }

  const nextState = {
    ...campaignState,
    unlockedNodes: Array.from(unlockedNodesSet),
    nodeMastery: nextNodeMastery,
    flaskMaxCharges,
    foresightMaxCharges,
    unlockedRelics,
    unlockedCosmetics,
    cursedWins,
    cursedPureWins,
    cursedSealWins,
    ironVowLordsSlain
  };

  // Multi-sector achievement badge evaluation (via achievement-bus predicates)
  const earnedBadgeIds = evaluateCampaignBadges(nextState, {
    sectors: SECTORS,
    bosses: BOSSES,
    relics: RELICS,
    badges: BADGES
  });

  return {
    nextState,
    summary: {
      nodeId,
      boss,
      wasSlain,
      mastery: nextEntry,
      newPips,
      newlyUnlockedNodes,
      flaskShardGained,
      flaskMaxCharges,
      foresightShardGained,
      foresightMaxCharges,
      newlyUnlockedRelics,
      newlyUnlockedCosmetics,
      cursedSeal: activeCursedSeal,
      cursedWins,
      earnedBadgeIds
    }
  };
}

/**
 * Pure helper: resolve a boss's declared reward drops into displayable descriptors.
 * Boss Loot Card Hygiene (Stage B locked rule):
 *  - Strictly functional loot (`flaskShard`, `foresightShard`, `relicId` / Cursed Seal)
 *    and/or cosmetic loot (`cosmeticId`).
 *  - Never renders achievement badges (`badgeId`) or "Unlocks Next Sector / Key" pseudo-items.
 *  - Returns `[]` cleanly on path-opener bosses with `{}` rewards so the box is omitted.
 */
export function resolveBossRewardsList(boss, campaignState = {}, locale = 'en') {
  if (!boss?.rewards?.slay) return [];
  const slay = boss.rewards.slay;
  const mastery = campaignState?.nodeMastery?.[boss.id] || null;
  const unlockedRelics = Array.isArray(campaignState?.unlockedRelics) ? campaignState.unlockedRelics : [];
  const unlockedCosmetics = Array.isArray(campaignState?.unlockedCosmetics) ? campaignState.unlockedCosmetics : [];
  const items = [];

  if (slay.flaskShard) {
    items.push({
      kind: 'shard',
      id: 'flask_shard',
      name: t('crypt.rewardShardName', { n: slay.flaskShard }),
      detail: t('crypt.rewardShardDetail'),
      claimed: Boolean(mastery?.slain)
    });
  }

  if (slay.foresightShard) {
    items.push({
      kind: 'foresight_shard',
      id: 'foresight_shard',
      name: t('crypt.rewardForesightShardName', { n: slay.foresightShard }),
      detail: t('crypt.rewardForesightShardDetail'),
      claimed: Boolean(mastery?.slain)
    });
  }

  if (slay.relicId) {
    const relic = getRelic(slay.relicId);
    if (relic) {
      items.push({
        kind: relic.category === 'cursed' ? 'cursed_seal' : 'relic',
        id: relic.id,
        name: loc(relic.name, locale),
        detail: loc(relic.shortDesc, locale),
        claimed: unlockedRelics.includes(relic.id)
      });
    }
  }

  if (slay.cosmeticId) {
    const cos = getCosmetic(slay.cosmeticId);
    if (cos) {
      items.push({
        kind: 'cosmetic',
        id: cos.id,
        name: loc(cos.name, locale),
        detail: loc(cos.desc, locale),
        claimed: unlockedCosmetics.includes(cos.id)
      });
    }
  }

  return items;
}

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function createPieceEmblemSvg(pieceIcon) {
  const g = svgEl('g', {
    class: 'crypt-node-emblem',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.7',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round'
  });

  // Centered in 24x24 local coordinates, translated to (-12, -12)
  g.setAttribute('transform', 'translate(-12 -12)');

  if (pieceIcon === 'p') {
    g.append(
      svgEl('circle', { cx: 12, cy: 7.4, r: 3, fill: 'currentColor', 'fill-opacity': '0.18' }),
      svgEl('path', { d: 'M9 12.2h6M8 19.2h8l-1.4-7H9.4L8 19.2Z', fill: 'currentColor', 'fill-opacity': '0.16' }),
      svgEl('path', { d: 'M6.5 20.5h11' })
    );
  } else if (pieceIcon === 'n') {
    g.append(
      svgEl('path', {
        d: 'M7.5 20.5h9M8.5 18.5h7l-.7-3c1.6-1.2 2.5-3 2.5-5.2 0-2.8-1.9-4.7-4.7-5L11.2 4l-1.1 1.9C8 6.8 6.6 8.5 6.6 10.5c0 1.2.7 2 1.8 2 .9 0 1.6-.5 2.2-1.1l.4 1.5c-1.4 1-2.2 2.6-2.5 5.6Z',
        fill: 'currentColor',
        'fill-opacity': '0.17'
      })
    );
  } else if (pieceIcon === 'ambush') {
    // Crossed ambush blades + hourglass diamond sigil for Side Crypt
    g.append(
      svgEl('path', { d: 'M6 5h12M6 19h12' }),
      svgEl('path', { d: 'M8 5v3.4c0 1.3.7 2.4 1.8 3.1L12 12.8l2.2-1.3c1.1-.7 1.8-1.8 1.8-3.1V5', fill: 'currentColor', 'fill-opacity': '0.16' }),
      svgEl('path', { d: 'M16 19v-3.4c0-1.3-.7-2.4-1.8-3.1L12 11.2l-2.2 1.3c-1.1.7-1.8 1.8-1.8 3.1V19', fill: 'currentColor', 'fill-opacity': '0.2' })
    );
  } else if (pieceIcon === 'b') {
    g.append(
      svgEl('circle', { cx: 12, cy: 4.5, r: 1.3, fill: 'currentColor' }),
      svgEl('path', { d: 'M12 6.2c-2.8 1.8-4.2 4.3-4.2 7.1 0 1.4.6 2.5 1.5 3.2h5.4c.9-.7 1.5-1.8 1.5-3.2 0-2.8-1.4-5.3-4.2-7.1Z', fill: 'currentColor', 'fill-opacity': '0.17' }),
      svgEl('path', { d: 'M10.4 10.8h3.2M12 9.2v3.2M7.5 19.5h9' })
    );
  } else if (pieceIcon === 'r') {
    g.append(
      svgEl('path', { d: 'M7 5.5v3h2.2v-3h1.8v3h2v-3h1.8v3H17v-3' }),
      svgEl('path', { d: 'M7 8.5h10l-1 2.2v6.3l1.3 2.5H6.7L8 17v-6.3L7 8.5Z', fill: 'currentColor', 'fill-opacity': '0.17' }),
      svgEl('path', { d: 'M6 20.5h12' })
    );
  } else if (pieceIcon === 'q') {
    g.append(
      svgEl('path', { d: 'M5 8.5 8 15h8l3-6.5-4 3-3-5-3 5-4-3Z', fill: 'currentColor', 'fill-opacity': '0.18' }),
      svgEl('path', { d: 'M7.5 17.5h9M6.5 20h11' }),
      svgEl('circle', { cx: 12, cy: 4.6, r: 1, fill: 'currentColor', stroke: 'none' })
    );
  } else {
    // Sector Lord Mirror Wraith (Crowned Gothic Mirror & King Cross)
    g.append(
      svgEl('path', { d: 'M12 3.2 9.2 6.8 5.2 5.8l2 8.4h9.6l2-8.4-4 1L12 3.2Z', fill: 'currentColor', 'fill-opacity': '0.2' }),
      svgEl('path', { d: 'M7.2 17.2h9.6M6 20h12' }),
      svgEl('path', { d: 'M12 8.5v4.5M10 10.8h4' })
    );
  }

  return g;
}

function createStyleIconSvg(styleId) {
  const svg = svgEl('svg', {
    viewBox: '0 0 16 16',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.6',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true'
  });

  if (styleId === 'relentless') {
    svg.append(svgEl('path', {
      d: 'M8.7 1.8c.2 2-1.1 3.3-1.1 4.7 0 .9.6 1.5 1.4 1.5.9 0 1.5-.8 1.5-1.8 1.5 1.2 2.5 2.9 2.5 4.8A5 5 0 0 1 3 11c0-2.5 1.9-4.3 3.5-5.9.9-.9 1.9-2 2.2-3.3Z',
      fill: 'currentColor',
      'fill-opacity': '0.18'
    }));
  } else if (styleId === 'trickster') {
    svg.append(
      svgEl('path', {
        d: 'M1.6 5.6c2-.8 4.4-.2 6.4 1.2 2-1.4 4.4-2 6.4-1.2l-.6 3.5c-.4 1.9-2 2.8-3.6 2.5-.9-.2-1.6-.8-2.2-1.6-.6.8-1.3 1.4-2.2 1.6-1.6.3-3.2-.6-3.6-2.5l-.6-3.5Z',
        fill: 'currentColor',
        'fill-opacity': '0.18'
      }),
      svgEl('circle', { cx: 5.3, cy: 8.2, r: 1, fill: 'currentColor', stroke: 'none' }),
      svgEl('circle', { cx: 10.7, cy: 8.2, r: 1, fill: 'currentColor', stroke: 'none' })
    );
  } else if (styleId === 'steadfast') {
    svg.append(svgEl('path', {
      d: 'M8 1.8 13.2 4v3.8c0 3.2-2.2 5.4-5.2 6.4-3-1-5.2-3.2-5.2-6.4V4L8 1.8Z',
      fill: 'currentColor',
      'fill-opacity': '0.16'
    }));
  } else {
    svg.append(
      svgEl('path', {
        d: 'M1.6 8s2.4-4 6.4-4 6.4 4 6.4 4-2.4 4-6.4 4-6.4-4-6.4-4Z',
        fill: 'currentColor',
        'fill-opacity': '0.14'
      }),
      svgEl('circle', { cx: 8, cy: 8, r: 1.8, fill: 'currentColor', stroke: 'none' })
    );
  }
  return svg;
}

function createProceduralNaveBackdropGroup() {
  const g = svgEl('g', { class: 'crypt-backdrop-art', 'aria-hidden': 'true' });

  const defs = svgEl('defs');

  const stoneGrad = svgEl('radialGradient', { id: 'cryptStoneGlow', cx: '50%', cy: '48%', r: '62%' });
  stoneGrad.append(
    svgEl('stop', { offset: '0%', 'stop-color': '#1b191f', 'stop-opacity': '0.96' }),
    svgEl('stop', { offset: '62%', 'stop-color': '#111116', 'stop-opacity': '0.98' }),
    svgEl('stop', { offset: '100%', 'stop-color': '#09090c', 'stop-opacity': '1' })
  );

  const altarGlow = svgEl('radialGradient', { id: 'cryptAltarGlow', cx: '50%', cy: '14%', r: '30%' });
  altarGlow.append(
    svgEl('stop', { offset: '0%', 'stop-color': '#c69c4e', 'stop-opacity': '0.2' }),
    svgEl('stop', { offset: '55%', 'stop-color': '#8f6b2c', 'stop-opacity': '0.07' }),
    svgEl('stop', { offset: '100%', 'stop-color': '#09090c', 'stop-opacity': '0' })
  );

  const gateGlow = svgEl('radialGradient', { id: 'cryptGateGlow', cx: '50%', cy: '90%', r: '36%' });
  gateGlow.append(
    svgEl('stop', { offset: '0%', 'stop-color': '#c69c4e', 'stop-opacity': '0.13' }),
    svgEl('stop', { offset: '100%', 'stop-color': '#09090c', 'stop-opacity': '0' })
  );

  const ambushGlow = svgEl('radialGradient', { id: 'cryptAmbushGlow', cx: '18%', cy: '63%', r: '18%' });
  ambushGlow.append(
    svgEl('stop', { offset: '0%', 'stop-color': '#9f2a33', 'stop-opacity': '0.18' }),
    svgEl('stop', { offset: '100%', 'stop-color': '#09090c', 'stop-opacity': '0' })
  );

  defs.append(stoneGrad, altarGlow, gateGlow, ambushGlow);
  g.append(defs);

  // Base stone canvas + ambient altar/gate/ambush light pools
  g.append(
    svgEl('rect', { x: 0, y: 0, width: MAP_W, height: MAP_H, fill: 'url(#cryptStoneGlow)' }),
    svgEl('rect', { x: 0, y: 0, width: MAP_W, height: MAP_H, fill: 'url(#cryptAltarGlow)' }),
    svgEl('rect', { x: 0, y: 0, width: MAP_W, height: MAP_H, fill: 'url(#cryptGateGlow)' }),
    svgEl('rect', { x: 0, y: 0, width: MAP_W, height: MAP_H, fill: 'url(#cryptAmbushGlow)' })
  );

  // Subtle flagstone nave grid
  const grid = svgEl('g', { class: 'crypt-art-grid' });
  for (let y = 80; y < MAP_H; y += 64) {
    grid.append(svgEl('line', { x1: 36, y1: y, x2: MAP_W - 36, y2: y }));
  }
  for (let x = 90; x < MAP_W; x += 84) {
    grid.append(svgEl('line', { x1: x, y1: 42, x2: x, y2: MAP_H - 36 }));
  }
  g.append(grid);

  // Gothic pointed nave arches & vault ribs framing the vertical ascent
  const arches = svgEl('g', { class: 'crypt-art-arch' });
  arches.append(
    // Outer cathedral wall arch
    svgEl('path', { d: 'M 44 714 L 44 260 Q 44 108 300 42 Q 556 108 556 260 L 556 714' }),
    // Inner nave arch
    svgEl('path', { d: 'M 98 708 L 98 286 Q 98 152 300 84 Q 502 152 502 286 L 502 708' }),
    // Central spine & altar choir ribs
    svgEl('path', { d: 'M 300 66 L 300 710' }),
    svgEl('path', { d: 'M 98 540 Q 210 470 300 470 Q 390 470 502 540' }),
    svgEl('path', { d: 'M 98 370 Q 210 296 300 296 Q 390 296 502 370' }),
    // Left Side Crypt alcove arch
    svgEl('path', { d: 'M 44 532 Q 66 408 158 418 Q 204 426 210 508' }),
    // Right Bastion alcove arch
    svgEl('path', { d: 'M 556 532 Q 534 408 442 418 Q 396 426 390 508' }),
    // Threshold floor steps at bottom gate
    svgEl('line', { x1: 120, y1: 694, x2: 480, y2: 694 }),
    svgEl('line', { x1: 156, y1: 706, x2: 444, y2: 706 })
  );
  g.append(arches);

  // Gothic compass rose / rose window filigree centered behind Choir Inquisitor
  const rose = svgEl('g', { class: 'crypt-art-rose', transform: 'translate(300 281)' });
  rose.append(
    svgEl('circle', { cx: 0, cy: 0, r: 94 }),
    svgEl('circle', { cx: 0, cy: 0, r: 64 }),
    svgEl('circle', { cx: 0, cy: 0, r: 30 }),
    svgEl('path', { d: 'M 0 -108 L 0 108 M -108 0 L 108 0 M -74 -74 L 74 74 M 74 -74 L -74 74' }),
    svgEl('polygon', { points: '0,-106 8,-78 0,-66 -8,-78' }),
    svgEl('polygon', { points: '0,106 8,78 0,66 -8,78' }),
    svgEl('polygon', { points: '-106,0 -78,8 -66,0 -78,-8' }),
    svgEl('polygon', { points: '106,0 78,8 66,0 78,-8' })
  );
  g.append(rose);

  // Small cardinal compass ornament in bottom-right corner
  const compass = svgEl('g', { class: 'crypt-art-compass', transform: 'translate(534 676)' });
  compass.append(
    svgEl('circle', { cx: 0, cy: 0, r: 22 }),
    svgEl('path', { d: 'M 0 -28 L 5 -5 L 28 0 L 5 5 L 0 28 L -5 5 L -28 0 L -5 -5 Z' }),
    svgEl('circle', { cx: 0, cy: 0, r: 3.5 })
  );
  g.append(compass);

  // Tarnished-gold cartography border frame + corner studs
  const frame = svgEl('g', { class: 'crypt-art-frame' });
  frame.append(
    svgEl('rect', { x: 14, y: 14, width: MAP_W - 28, height: MAP_H - 28, rx: 12 }),
    svgEl('rect', { x: 22, y: 22, width: MAP_W - 44, height: MAP_H - 44, rx: 8 })
  );
  for (const [cx, cy] of [[22, 22], [MAP_W - 22, 22], [22, MAP_H - 22], [MAP_W - 22, MAP_H - 22]]) {
    frame.append(svgEl('circle', { cx, cy, r: 4 }));
  }
  g.append(frame);

  return g;
}

/**
 * Sector II ("The Ossuary") — Inverted Bone Chalice procedural SVG cartography.
 * Charred Umber canvas (#100e0d -> #090808), Pale Bone rib-vault arcs, stacked
 * lateral ossuary alcoves, and geometric reliquary diamond behind Lord (50, 14).
 */
function createProceduralOssuaryBackdropGroup() {
  const g = svgEl('g', { class: 'crypt-backdrop-art crypt-backdrop-art--ossuary', 'aria-hidden': 'true' });

  const defs = svgEl('defs');

  const stoneGrad = svgEl('linearGradient', { id: 'cryptOssuaryBg', x1: '0%', y1: '0%', x2: '0%', y2: '100%' });
  stoneGrad.append(
    svgEl('stop', { offset: '0%', 'stop-color': '#14110f', 'stop-opacity': '1' }),
    svgEl('stop', { offset: '52%', 'stop-color': '#100e0d', 'stop-opacity': '1' }),
    svgEl('stop', { offset: '100%', 'stop-color': '#090808', 'stop-opacity': '1' })
  );

  const lordGlow = svgEl('radialGradient', { id: 'cryptOssuaryLordGlow', cx: '50%', cy: '14%', r: '32%' });
  lordGlow.append(
    svgEl('stop', { offset: '0%', 'stop-color': '#d8b97a', 'stop-opacity': '0.18' }),
    svgEl('stop', { offset: '58%', 'stop-color': '#9c8668', 'stop-opacity': '0.06' }),
    svgEl('stop', { offset: '100%', 'stop-color': '#090808', 'stop-opacity': '0' })
  );

  const gateGlow = svgEl('radialGradient', { id: 'cryptOssuaryGateGlow', cx: '50%', cy: '88%', r: '30%' });
  gateGlow.append(
    svgEl('stop', { offset: '0%', 'stop-color': '#e7dfd0', 'stop-opacity': '0.11' }),
    svgEl('stop', { offset: '100%', 'stop-color': '#090808', 'stop-opacity': '0' })
  );

  const sideGlow = svgEl('radialGradient', { id: 'cryptOssuarySideGlow', cx: '84%', cy: '41%', r: '18%' });
  sideGlow.append(
    svgEl('stop', { offset: '0%', 'stop-color': '#a83c42', 'stop-opacity': '0.18' }),
    svgEl('stop', { offset: '100%', 'stop-color': '#090808', 'stop-opacity': '0' })
  );

  defs.append(stoneGrad, lordGlow, gateGlow, sideGlow);
  g.append(defs);

  g.append(
    svgEl('rect', { x: 0, y: 0, width: MAP_W, height: MAP_H, fill: 'url(#cryptOssuaryBg)' }),
    svgEl('rect', { x: 0, y: 0, width: MAP_W, height: MAP_H, fill: 'url(#cryptOssuaryLordGlow)' }),
    svgEl('rect', { x: 0, y: 0, width: MAP_W, height: MAP_H, fill: 'url(#cryptOssuaryGateGlow)' }),
    svgEl('rect', { x: 0, y: 0, width: MAP_W, height: MAP_H, fill: 'url(#cryptOssuarySideGlow)' })
  );

  // Catacomb stone courses
  const grid = svgEl('g', { class: 'crypt-art-grid' });
  for (let y = 76; y < MAP_H - 40; y += 58) {
    grid.append(svgEl('line', { x1: 38, y1: y, x2: MAP_W - 38, y2: y }));
  }
  g.append(grid);

  // Pointed catacomb rib-vault arcs & stacked lateral ossuary niche alcoves
  const arches = svgEl('g', { class: 'crypt-art-arch' });
  arches.append(
    // Inverted Bone Chalice outer vault ribs rising from the single base gate
    svgEl('path', { d: 'M 300 694 Q 158 588 86 430 Q 48 310 92 174 Q 168 82 300 44' }),
    svgEl('path', { d: 'M 300 694 Q 442 588 514 430 Q 552 310 508 174 Q 432 82 300 44' }),
    // Inner pointed bone ribs
    svgEl('path', { d: 'M 300 658 Q 204 548 156 392 Q 134 268 300 104' }),
    svgEl('path', { d: 'M 300 658 Q 396 548 444 392 Q 466 268 300 104' }),
    // Transverse catacomb rib spans
    svgEl('path', { d: 'M 94 522 Q 300 444 506 522' }),
    svgEl('path', { d: 'M 90 342 Q 300 264 510 342' }),
    // Base entry plinth under Bone Sentry (50, 88)
    svgEl('line', { x1: 186, y1: 696, x2: 414, y2: 696 }),
    svgEl('line', { x1: 218, y1: 708, x2: 382, y2: 708 })
  );

  // Stacked lateral ossuary niche alcoves along left and right margins
  for (const alcoveY of [186, 290, 394, 498, 602]) {
    arches.append(
      svgEl('path', { d: `M 36 ${alcoveY + 52} L 36 ${alcoveY + 14} Q 36 ${alcoveY} 56 ${alcoveY} Q 76 ${alcoveY} 76 ${alcoveY + 14} L 76 ${alcoveY + 52} Z` }),
      svgEl('path', { d: `M 524 ${alcoveY + 52} L 524 ${alcoveY + 14} Q 524 ${alcoveY} 544 ${alcoveY} Q 564 ${alcoveY} 564 ${alcoveY + 14} L 564 ${alcoveY + 52} Z` })
    );
  }
  g.append(arches);

  // Geometric reliquary diamond behind Sector II Lord (50, 14) -> (300, 103.6)
  const reliquary = svgEl('g', { class: 'crypt-art-rose', transform: 'translate(300 104)' });
  reliquary.append(
    svgEl('polygon', { points: '0,-76 76,0 0,76 -76,0' }),
    svgEl('polygon', { points: '0,-54 54,0 0,54 -54,0' }),
    svgEl('rect', { x: -38, y: -38, width: 76, height: 76 }),
    svgEl('line', { x1: 0, y1: -86, x2: 0, y2: 86 }),
    svgEl('line', { x1: -86, y1: 0, x2: 86, y2: 0 })
  );
  g.append(reliquary);

  // Minimal reliquary compass ornament in bottom-right
  const compass = svgEl('g', { class: 'crypt-art-compass', transform: 'translate(534 676)' });
  compass.append(
    svgEl('polygon', { points: '0,-20 20,0 0,20 -20,0' }),
    svgEl('path', { d: 'M 0 -26 L 0 26 M -26 0 L 26 0' }),
    svgEl('circle', { cx: 0, cy: 0, r: 3.5 })
  );
  g.append(compass);

  const frame = svgEl('g', { class: 'crypt-art-frame' });
  frame.append(
    svgEl('rect', { x: 14, y: 14, width: MAP_W - 28, height: MAP_H - 28, rx: 12 }),
    svgEl('rect', { x: 22, y: 22, width: MAP_W - 44, height: MAP_H - 44, rx: 8 })
  );
  for (const [cx, cy] of [[22, 22], [MAP_W - 22, 22], [22, MAP_H - 22], [MAP_W - 22, MAP_H - 22]]) {
    frame.append(svgEl('circle', { cx, cy, r: 4 }));
  }
  g.append(frame);

  return g;
}

/**
 * Sector III ("The Sunken Vault") — Braided Flooded Delta procedural SVG cartography.
 * Abyssal Slate-Teal canvas (#091114 -> #060b0e), fluted treasury columns, quiet
 * horizontal tide waterlines & depth rings, and octagonal submerged seal behind Lord.
 */
function createProceduralSunkenVaultBackdropGroup() {
  const g = svgEl('g', { class: 'crypt-backdrop-art crypt-backdrop-art--sunken_vault', 'aria-hidden': 'true' });

  const defs = svgEl('defs');

  const stoneGrad = svgEl('linearGradient', { id: 'cryptSunkenBg', x1: '0%', y1: '0%', x2: '0%', y2: '100%' });
  stoneGrad.append(
    svgEl('stop', { offset: '0%', 'stop-color': '#0c161a', 'stop-opacity': '1' }),
    svgEl('stop', { offset: '50%', 'stop-color': '#091114', 'stop-opacity': '1' }),
    svgEl('stop', { offset: '100%', 'stop-color': '#060b0e', 'stop-opacity': '1' })
  );

  const lordGlow = svgEl('radialGradient', { id: 'cryptSunkenLordGlow', cx: '50%', cy: '14%', r: '32%' });
  lordGlow.append(
    svgEl('stop', { offset: '0%', 'stop-color': '#74baae', 'stop-opacity': '0.18' }),
    svgEl('stop', { offset: '54%', 'stop-color': '#dfb968', 'stop-opacity': '0.07' }),
    svgEl('stop', { offset: '100%', 'stop-color': '#060b0e', 'stop-opacity': '0' })
  );

  const basinGlow = svgEl('radialGradient', { id: 'cryptSunkenBasinGlow', cx: '42%', cy: '65%', r: '34%' });
  basinGlow.append(
    svgEl('stop', { offset: '0%', 'stop-color': '#5ca29a', 'stop-opacity': '0.11' }),
    svgEl('stop', { offset: '100%', 'stop-color': '#060b0e', 'stop-opacity': '0' })
  );

  const sideGlow = svgEl('radialGradient', { id: 'cryptSunkenSideGlow', cx: '84%', cy: '65%', r: '18%' });
  sideGlow.append(
    svgEl('stop', { offset: '0%', 'stop-color': '#a83c42', 'stop-opacity': '0.16' }),
    svgEl('stop', { offset: '100%', 'stop-color': '#060b0e', 'stop-opacity': '0' })
  );

  defs.append(stoneGrad, lordGlow, basinGlow, sideGlow);
  g.append(defs);

  g.append(
    svgEl('rect', { x: 0, y: 0, width: MAP_W, height: MAP_H, fill: 'url(#cryptSunkenBg)' }),
    svgEl('rect', { x: 0, y: 0, width: MAP_W, height: MAP_H, fill: 'url(#cryptSunkenLordGlow)' }),
    svgEl('rect', { x: 0, y: 0, width: MAP_W, height: MAP_H, fill: 'url(#cryptSunkenBasinGlow)' }),
    svgEl('rect', { x: 0, y: 0, width: MAP_W, height: MAP_H, fill: 'url(#cryptSunkenSideGlow)' })
  );

  // Quiet horizontal tide waterlines spanning the flooded treasury
  const grid = svgEl('g', { class: 'crypt-art-grid' });
  for (let y = 112; y < MAP_H - 36; y += 38) {
    grid.append(svgEl('line', { x1: 78, y1: y, x2: MAP_W - 78, y2: y }));
  }
  g.append(grid);

  // Fluted treasury columns on margins & concentric submerged depth rings
  const arches = svgEl('g', { class: 'crypt-art-arch' });
  // Left fluted column + capital/plinth
  arches.append(
    svgEl('rect', { x: 38, y: 54, width: 34, height: 14 }),
    svgEl('rect', { x: 38, y: 676, width: 34, height: 16 }),
    svgEl('line', { x1: 44, y1: 68, x2: 44, y2: 676 }),
    svgEl('line', { x1: 55, y1: 68, x2: 55, y2: 676 }),
    svgEl('line', { x1: 66, y1: 68, x2: 66, y2: 676 }),
    // Right fluted column + capital/plinth
    svgEl('rect', { x: MAP_W - 72, y: 54, width: 34, height: 14 }),
    svgEl('rect', { x: MAP_W - 72, y: 676, width: 34, height: 16 }),
    svgEl('line', { x1: MAP_W - 66, y1: 68, x2: MAP_W - 66, y2: 676 }),
    svgEl('line', { x1: MAP_W - 55, y1: 68, x2: MAP_W - 55, y2: 676 }),
    svgEl('line', { x1: MAP_W - 44, y1: 68, x2: MAP_W - 44, y2: 676 }),
    // Submerged aqueduct vault header & stepped threshold
    svgEl('path', { d: 'M 72 162 Q 300 42 528 162' }),
    svgEl('line', { x1: 72, y1: 692, x2: 528, y2: 692 }),
    // Concentric depth rings rippling around central sunken basin
    svgEl('circle', { cx: 252, cy: 481, r: 82 }),
    svgEl('circle', { cx: 252, cy: 481, r: 128 }),
    svgEl('circle', { cx: 252, cy: 481, r: 174 })
  );
  g.append(arches);

  // Octagonal submerged seal behind Sector III Lord (50, 14) -> (300, 104)
  const seal = svgEl('g', { class: 'crypt-art-rose', transform: 'translate(300 104)' });
  seal.append(
    svgEl('polygon', { points: '-32,-76 32,-76 76,-32 76,32 32,76 -32,76 -76,32 -76,-32' }),
    svgEl('polygon', { points: '-22,-54 22,-54 54,-22 54,22 22,54 -22,54 -54,22 -54,-22' }),
    svgEl('circle', { cx: 0, cy: 0, r: 36 }),
    svgEl('path', { d: 'M 0 -84 L 0 84 M -84 0 L 84 0 M -58 -58 L 58 58 M 58 -58 L -58 58' })
  );
  g.append(seal);

  // Minimal depth compass in bottom-right
  const compass = svgEl('g', { class: 'crypt-art-compass', transform: 'translate(534 676)' });
  compass.append(
    svgEl('circle', { cx: 0, cy: 0, r: 20 }),
    svgEl('circle', { cx: 0, cy: 0, r: 11 }),
    svgEl('path', { d: 'M 0 -26 L 0 26 M -26 0 L 26 0' })
  );
  g.append(compass);

  const frame = svgEl('g', { class: 'crypt-art-frame' });
  frame.append(
    svgEl('rect', { x: 14, y: 14, width: MAP_W - 28, height: MAP_H - 28, rx: 12 }),
    svgEl('rect', { x: 22, y: 22, width: MAP_W - 44, height: MAP_H - 44, rx: 8 })
  );
  for (const [cx, cy] of [[22, 22], [MAP_W - 22, 22], [22, MAP_H - 22], [MAP_W - 22, MAP_H - 22]]) {
    frame.append(svgEl('circle', { cx, cy, r: 4 }));
  }
  g.append(frame);

  return g;
}

/**
 * Sector IV ("The Abyssal Sanctum") — Hourglass Throne Spire procedural SVG cartography.
 * Obsidian-Violet canvas (#0d0914 -> #07050b), steep lancet nave rays converging on
 * throne dais, stepped altar base, and eclipsing double-ring celestial rose behind Final Lord.
 */
function createProceduralAbyssalSanctumBackdropGroup() {
  const g = svgEl('g', { class: 'crypt-backdrop-art crypt-backdrop-art--abyssal_sanctum', 'aria-hidden': 'true' });

  const defs = svgEl('defs');

  const stoneGrad = svgEl('linearGradient', { id: 'cryptAbyssalBg', x1: '0%', y1: '0%', x2: '0%', y2: '100%' });
  stoneGrad.append(
    svgEl('stop', { offset: '0%', 'stop-color': '#130d1e', 'stop-opacity': '1' }),
    svgEl('stop', { offset: '48%', 'stop-color': '#0d0914', 'stop-opacity': '1' }),
    svgEl('stop', { offset: '100%', 'stop-color': '#07050b', 'stop-opacity': '1' })
  );

  const throneGlow = svgEl('radialGradient', { id: 'cryptAbyssalThroneGlow', cx: '50%', cy: '14%', r: '36%' });
  throneGlow.append(
    svgEl('stop', { offset: '0%', 'stop-color': '#e5c273', 'stop-opacity': '0.2' }),
    svgEl('stop', { offset: '44%', 'stop-color': '#b08ee8', 'stop-opacity': '0.13' }),
    svgEl('stop', { offset: '100%', 'stop-color': '#07050b', 'stop-opacity': '0' })
  );

  const crucibleGlow = svgEl('radialGradient', { id: 'cryptAbyssalCrucibleGlow', cx: '50%', cy: '63%', r: '28%' });
  crucibleGlow.append(
    svgEl('stop', { offset: '0%', 'stop-color': '#9c78d6', 'stop-opacity': '0.11' }),
    svgEl('stop', { offset: '100%', 'stop-color': '#07050b', 'stop-opacity': '0' })
  );

  const sideGlow = svgEl('radialGradient', { id: 'cryptAbyssalSideGlow', cx: '20%', cy: '39%', r: '18%' });
  sideGlow.append(
    svgEl('stop', { offset: '0%', 'stop-color': '#b0344c', 'stop-opacity': '0.18' }),
    svgEl('stop', { offset: '100%', 'stop-color': '#07050b', 'stop-opacity': '0' })
  );

  defs.append(stoneGrad, throneGlow, crucibleGlow, sideGlow);
  g.append(defs);

  g.append(
    svgEl('rect', { x: 0, y: 0, width: MAP_W, height: MAP_H, fill: 'url(#cryptAbyssalBg)' }),
    svgEl('rect', { x: 0, y: 0, width: MAP_W, height: MAP_H, fill: 'url(#cryptAbyssalThroneGlow)' }),
    svgEl('rect', { x: 0, y: 0, width: MAP_W, height: MAP_H, fill: 'url(#cryptAbyssalCrucibleGlow)' }),
    svgEl('rect', { x: 0, y: 0, width: MAP_W, height: MAP_H, fill: 'url(#cryptAbyssalSideGlow)' })
  );

  // Subtle sanctum radial & horizontal floor lines
  const grid = svgEl('g', { class: 'crypt-art-grid' });
  for (let y = 120; y < MAP_H - 60; y += 68) {
    grid.append(svgEl('line', { x1: 42, y1: y, x2: MAP_W - 42, y2: y }));
  }
  g.append(grid);

  // Steep lancet nave rays converging on throne dais + Hourglass spire waist + stepped altar base
  const arches = svgEl('g', { class: 'crypt-art-arch' });
  arches.append(
    // Steep outer lancet spire rays
    svgEl('line', { x1: 54, y1: 684, x2: 300, y2: 36 }),
    svgEl('line', { x1: 546, y1: 684, x2: 300, y2: 36 }),
    svgEl('line', { x1: 126, y1: 696, x2: 300, y2: 52 }),
    svgEl('line', { x1: 474, y1: 696, x2: 300, y2: 52 }),
    // Hourglass spire waist crossing behind central Obsidian Matriarch (300, 466)
    svgEl('path', { d: 'M 86 672 L 244 466 L 106 184 Q 300 58 494 184 L 356 466 L 514 672' }),
    // Central throne spine
    svgEl('line', { x1: 300, y1: 104, x2: 300, y2: 684 }),
    // Stepped obsidian altar base
    svgEl('line', { x1: 112, y1: 672, x2: 488, y2: 672 }),
    svgEl('line', { x1: 86, y1: 686, x2: 514, y2: 686 }),
    svgEl('line', { x1: 60, y1: 700, x2: 540, y2: 700 })
  );
  g.append(arches);

  // Eclipsing double-ring celestial rose behind Final Lord (50, 14) -> (300, 104)
  const rose = svgEl('g', { class: 'crypt-art-rose', transform: 'translate(300 104)' });
  rose.append(
    svgEl('circle', { cx: 0, cy: 0, r: 84 }),
    svgEl('circle', { cx: 0, cy: -8, r: 62 }),
    svgEl('circle', { cx: 0, cy: 0, r: 42 }),
    svgEl('polygon', { points: '0,-92 14,-50 0,-36 -14,-50' }),
    svgEl('polygon', { points: '0,92 14,50 0,36 -14,50' }),
    svgEl('polygon', { points: '-92,0 -50,14 -36,0 -50,-14' }),
    svgEl('polygon', { points: '92,0 50,14 36,0 50,-14' }),
    svgEl('path', { d: 'M -64 -64 L 64 64 M 64 -64 L -64 64' })
  );
  g.append(rose);

  // Eclipse star ornament in bottom-right
  const compass = svgEl('g', { class: 'crypt-art-compass', transform: 'translate(534 676)' });
  compass.append(
    svgEl('circle', { cx: 0, cy: 0, r: 21 }),
    svgEl('circle', { cx: 0, cy: -4, r: 12 }),
    svgEl('polygon', { points: '0,-26 4,-4 26,0 4,4 0,26 -4,4 -26,0 -4,-4' })
  );
  g.append(compass);

  const frame = svgEl('g', { class: 'crypt-art-frame' });
  frame.append(
    svgEl('rect', { x: 14, y: 14, width: MAP_W - 28, height: MAP_H - 28, rx: 12 }),
    svgEl('rect', { x: 22, y: 22, width: MAP_W - 44, height: MAP_H - 44, rx: 8 })
  );
  for (const [cx, cy] of [[22, 22], [MAP_W - 22, 22], [22, MAP_H - 22], [MAP_W - 22, MAP_H - 22]]) {
    frame.append(svgEl('polygon', { points: `${cx},${cy - 5} ${cx + 5},${cy} ${cx},${cy + 5} ${cx - 5},${cy}` }));
  }
  g.append(frame);

  return g;
}

function createProceduralSectorBackdropGroup(sectorId) {
  if (sectorId === 'ossuary') return createProceduralOssuaryBackdropGroup();
  if (sectorId === 'sunken_vault') return createProceduralSunkenVaultBackdropGroup();
  if (sectorId === 'abyssal_sanctum') return createProceduralAbyssalSanctumBackdropGroup();
  return createProceduralNaveBackdropGroup();
}

function buildEdgePathD(fromNode, toNode, isSidePath = false) {
  const x1 = (fromNode.x / 100) * MAP_W;
  const y1 = (fromNode.y / 100) * MAP_H;
  const x2 = (toNode.x / 100) * MAP_W;
  const y2 = (toNode.y / 100) * MAP_H;

  if (Math.abs(x1 - x2) < 1) {
    return `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  }

  const midY = (y1 + y2) / 2;
  if (isSidePath && Math.abs(x2 - x1) < 120) {
    const rawCtrlX = x2 < x1 ? Math.min(x1, x2) - 22 : Math.max(x1, x2) + 22;
    const ctrlX = Math.max(28, Math.min(MAP_W - 28, rawCtrlX));
    return `M ${x1.toFixed(1)} ${y1.toFixed(1)} Q ${ctrlX.toFixed(1)} ${midY.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  }

  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${x1.toFixed(1)} ${midY.toFixed(1)}, ${x2.toFixed(1)} ${midY.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}

function createGrimoireBookSvg(className = 'cb-grimoire-icon') {
  const svg = svgEl('svg', {
    class: className,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true'
  });
  svg.append(
    svgEl('path', { d: 'M2 5.5A2.5 2.5 0 0 1 4.5 3H11v17H4.5A2.5 2.5 0 0 0 2 22.5z' }),
    svgEl('path', { d: 'M22 5.5A2.5 2.5 0 0 0 19.5 3H13v17h6.5a2.5 2.5 0 0 1 2.5 2.5z' })
  );
  return svg;
}

export class CryptMapView {
  constructor(rootEl, { onEnterFight, onChangeLoadout, onChangeCursedSeal, onSelectSector, onOpenGrimoire } = {}) {
    this.rootEl = rootEl;
    this.onEnterFight = onEnterFight || (() => {});
    this.onChangeLoadout = onChangeLoadout || (() => {});
    this.onChangeCursedSeal = onChangeCursedSeal || (() => {});
    this.onSelectSector = onSelectSector || (() => {});
    this.onOpenGrimoire = onOpenGrimoire || (() => {});

    this.sectorId = 'outer_nave';
    this.campaignState = null;
    this.selectedNodeId = null;
    this.challengeMode = 'challenge'; // 'challenge' | 'shadow'
    this.selectedColor = 'random';    // 'random' | 'w' | 'b'
    this._mounted = false;
    this._dom = {};
    this.loadoutBar = null;
  }

  _pickDefaultSelectedNode(sector, state) {
    if (state?.activeCryptRun?.nodeId && sector.nodes.some((n) => n.id === state.activeCryptRun.nodeId)) {
      return state.activeCryptRun.nodeId;
    }
    const unlocked = state?.unlockedNodes || sector.startingNodes;
    const mastery = state?.nodeMastery || {};
    const firstUnslainOpen = sector.nodes.find(
      (n) => isNodeUnlocked(sector.id, n.id, unlocked, mastery) && !mastery[n.id]?.slain
    );
    if (firstUnslainOpen) return firstUnslainOpen.id;
    return sector.lordNodeId || sector.startingNodes[0];
  }

  _defaultChallengeModeForNode(nodeId) {
    const m = this.campaignState?.nodeMastery?.[nodeId];
    return Boolean(m?.slain && !m?.shadow) ? 'shadow' : 'challenge';
  }

  selectNode(nodeId, { scrollBriefingOnMobile = false } = {}) {
    const sector = getSector(this.sectorId);
    if (!sector.nodes.some((n) => n.id === nodeId)) return;
    const changed = this.selectedNodeId !== nodeId;
    this.selectedNodeId = nodeId;
    if (changed) {
      this.challengeMode = this._defaultChallengeModeForNode(nodeId);
      this.selectedColor = 'random';
    }
    const nodeEls = this._dom.mapSvg?.querySelectorAll?.('.crypt-node[data-node-id]');
    if (nodeEls && nodeEls.length === sector.nodes.length) {
      for (const el of nodeEls) {
        const isSel = el.dataset.nodeId === nodeId;
        el.classList.toggle('is-selected', isSel);
        el.setAttribute('aria-pressed', String(isSel));
      }
    } else {
      this._renderMapSvg();
    }
    this._renderBriefingCard();
    if (scrollBriefingOnMobile && typeof window !== 'undefined' && window.innerWidth < 960) {
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      this._dom.briefingCard?.scrollIntoView?.({
        block: 'nearest',
        behavior: reduced ? 'auto' : 'smooth'
      });
    }
  }

  render(campaignState, { sectorId = null, focusNodeId = null } = {}) {
    if (!this.rootEl) return;
    this.campaignState = campaignState;
    this.sectorId = resolveActiveSectorId(campaignState, { requestedSectorId: sectorId });
    const sector = getSector(this.sectorId);

    if (focusNodeId && sector.nodes.some((n) => n.id === focusNodeId)) {
      this.selectedNodeId = focusNodeId;
      this.challengeMode = this._defaultChallengeModeForNode(focusNodeId);
      this.selectedColor = 'random';
    } else if (!this.selectedNodeId || !sector.nodes.some((n) => n.id === this.selectedNodeId)) {
      this.selectedNodeId = this._pickDefaultSelectedNode(sector, campaignState);
      this.challengeMode = this._defaultChallengeModeForNode(this.selectedNodeId);
      this.selectedColor = 'random';
    }

    if (!this._mounted) {
      this._buildShell();
      this._mounted = true;
    }

    this.rootEl.dataset.sectorTheme = sector.id;
    if (this._dom.layoutWrap) this._dom.layoutWrap.dataset.sectorTheme = sector.id;
    if (this._dom.mapCanvas) this._dom.mapCanvas.dataset.sectorTheme = sector.id;

    this._renderSectorSwitcher();
    this._renderHeader();
    this.loadoutBar?.render(this.campaignState);
    this._renderSectorTeaser();
    this._renderMapSvg();
    this._renderBriefingCard();
  }

  _buildShell() {
    this.rootEl.replaceChildren();

    const wrap = document.createElement('div');
    wrap.className = 'crypt-layout';

    // Multi-Sector Switcher Strip (dynamically built from SECTOR_ORDER / SECTORS)
    const sectorSwitcher = document.createElement('nav');
    sectorSwitcher.className = 'crypt-sector-switcher';
    sectorSwitcher.id = 'cryptSectorSwitcher';
    sectorSwitcher.setAttribute('aria-label', t('crypt.sectorSwitcherAria'));

    // Top Sector Header Strip
    const header = document.createElement('section');
    header.className = 'crypt-header-strip';

    const titleGroup = document.createElement('div');
    titleGroup.className = 'crypt-header-titles';
    const eyebrow = document.createElement('p');
    eyebrow.className = 'crypt-sector-eyebrow';
    const title = document.createElement('h2');
    title.className = 'crypt-sector-title';
    title.id = 'cryptSectorTitle';
    titleGroup.append(eyebrow, title);

    const metrics = document.createElement('div');
    metrics.className = 'crypt-metrics-bar';

    const makeMetric = (idAttr) => {
      const pill = document.createElement('div');
      pill.className = 'crypt-metric-chip';
      const lbl = document.createElement('span');
      lbl.className = 'crypt-metric-chip-label';
      const val = document.createElement('strong');
      val.className = 'crypt-metric-chip-val';
      if (idAttr) val.id = idAttr;
      pill.append(lbl, val);
      return { pill, lbl, val };
    };

    const mPips = makeMetric('cryptMetricPips');
    metrics.append(mPips.pill);

    const rightControls = document.createElement('div');
    rightControls.className = 'crypt-header-right';
    rightControls.append(metrics);

    header.append(titleGroup, rightControls);

    // Compact 3-slot Relic Loadout Bar + dedicated Cursed Oath toggle + collapsible Vault Tray
    const loadoutBarEl = document.createElement('section');
    loadoutBarEl.className = 'crypt-loadout-bar';
    loadoutBarEl.id = 'cryptLoadoutBar';
    this.loadoutBar = new CryptLoadoutBar(loadoutBarEl, {
      onChangeLoadout: (nextEquipped) => this.onChangeLoadout(nextEquipped),
      onChangeCursedSeal: (nextSeal) => this.onChangeCursedSeal(nextSeal)
    });

    // Main 2-column Workspace (Map Canvas + Briefing Rail)
    const workspace = document.createElement('div');
    workspace.className = 'crypt-workspace';

    // Left: Layered Map Stage
    const mapStage = document.createElement('section');
    mapStage.className = 'crypt-map-stage';

    const teaser = document.createElement('div');
    teaser.className = 'crypt-sector-teaser';
    teaser.id = 'cryptSectorTeaser';

    const mapCanvas = document.createElement('div');
    mapCanvas.className = 'crypt-map-canvas';

    const backdropImgEl = document.createElement('img');
    backdropImgEl.className = 'crypt-map-backdrop-img hidden';
    backdropImgEl.alt = '';
    backdropImgEl.setAttribute('aria-hidden', 'true');

    const mapSvg = svgEl('svg', {
      class: 'crypt-map-svg',
      viewBox: `0 0 ${MAP_W} ${MAP_H}`,
      preserveAspectRatio: 'xMidYMid meet',
      role: 'group'
    });

    mapCanvas.append(backdropImgEl, mapSvg);

    const legend = document.createElement('div');
    legend.className = 'crypt-map-legend';
    mapStage.append(teaser, mapCanvas, legend);

    // Right: Encounter Briefing Card (Desktop side panel / Mobile inline sheet)
    const briefingCard = document.createElement('aside');
    briefingCard.className = 'crypt-briefing-card';
    briefingCard.id = 'cryptBriefingCard';

    workspace.append(mapStage, briefingCard);
    wrap.append(sectorSwitcher, header, loadoutBarEl, workspace);
    this.rootEl.append(wrap);

    this._dom = {
      layoutWrap: wrap,
      sectorSwitcher,
      eyebrow,
      title,
      mPips,
      loadoutBarEl,
      teaser,
      mapCanvas,
      backdropImgEl,
      mapSvg,
      legend,
      briefingCard
    };
  }

  _renderSectorSwitcher() {
    const nav = this._dom.sectorSwitcher;
    if (!nav) return;
    const locale = getLocale();
    const state = this.campaignState || {};
    nav.replaceChildren();
    nav.setAttribute('aria-label', t('crypt.sectorSwitcherAria'));

    // Hide the strip only if there's nothing to switch yet AND no multi-sector entries exist
    if (SECTOR_ORDER.length <= 1) {
      nav.classList.add('hidden');
      return;
    }
    nav.classList.remove('hidden');

    const makeLockIcon = () => {
      const icon = svgEl('svg', {
        class: 'crypt-sector-pill-lock',
        viewBox: '0 0 16 16',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '1.6',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'aria-hidden': 'true'
      });
      icon.append(
        svgEl('rect', { x: 3.5, y: 7.4, width: 9, height: 6, rx: 1.4 }),
        svgEl('path', { d: 'M5.6 7.4V5.3a2.4 2.4 0 0 1 4.8 0v2.1' })
      );
      return icon;
    };

    for (const secId of SECTOR_ORDER) {
      const sec = SECTORS[secId];
      if (!sec) continue;
      const unlocked = isSectorUnlocked(sec, state, SECTORS);
      const isActive = sec.id === this.sectorId;
      const hasActiveRun = state.activeCryptRun?.sectorId === sec.id;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = [
        'crypt-sector-pill',
        unlocked ? 'is-unlocked' : 'is-locked',
        isActive ? 'is-active' : '',
        hasActiveRun ? 'has-active-run' : ''
      ].filter(Boolean).join(' ');
      btn.dataset.sectorId = sec.id;
      btn.disabled = !unlocked;
      btn.setAttribute('aria-current', isActive ? 'page' : 'false');

      const romanEl = document.createElement('span');
      romanEl.className = 'crypt-sector-pill-roman';
      romanEl.textContent = sec.roman;
      btn.append(romanEl);

      if (unlocked) {
        const nameEl = document.createElement('span');
        nameEl.className = 'crypt-sector-pill-name';
        nameEl.textContent = loc(sec.name, locale);
        btn.append(nameEl);
        btn.title = `${t('crypt.sectorPrefix')} ${sec.roman} · ${loc(sec.name, locale)} (${sec.eloLabel})`;
        btn.setAttribute('aria-label', `${t('crypt.sectorPrefix')} ${sec.roman}: ${loc(sec.name, locale)}`);
        btn.addEventListener('click', () => {
          if (sec.id !== this.sectorId) {
            this.selectedNodeId = null;
            this.onSelectSector(sec.id);
          }
        });
      } else {
        // Minimal locked pill: Roman numeral + lock icon + unlock tooltip (zero spoilers!)
        btn.append(makeLockIcon());
        const reqLordId = sec.unlockRequirement?.lordSlain;
        const reqBoss = reqLordId ? getBoss(reqLordId) : null;
        const reqTip = reqBoss
          ? t('crypt.sectorLockedByBoss', { roman: sec.roman, boss: loc(reqBoss.name, locale) })
          : t('crypt.sectorLockedGeneric', { roman: sec.roman });
        btn.title = reqTip;
        btn.setAttribute('aria-label', reqTip);
      }

      nav.append(btn);
    }
  }

  _renderHeader() {
    const locale = getLocale();
    const sector = getSector(this.sectorId);
    const state = this.campaignState || {};
    const mastery = state.nodeMastery || {};

    let earnedPips = 0;
    const totalPips = sector.nodes.length * 3;
    for (const node of sector.nodes) {
      const m = mastery[node.id];
      if (!m) continue;
      if (m.slain) earnedPips++;
      if (m.shadow) earnedPips++;
      if (m.pure) earnedPips++;
    }

    this._dom.eyebrow.textContent = `${t('crypt.sectorPrefix')} ${sector.roman} · ${sector.eloLabel}`;
    this._dom.title.textContent = loc(sector.name, locale);
    this._dom.mPips.lbl.textContent = t('crypt.metricPips');
    this._dom.mPips.val.textContent = `${earnedPips}/${totalPips}`;

    // Bottom pip legend
    const leg = this._dom.legend;
    leg.replaceChildren();
    const legendItems = [
      { cls: 'pip-slain', label: t('crypt.pipSlay') },
      { cls: 'pip-shadow', label: t('crypt.pipShadow') },
      { cls: 'pip-pure', label: t('crypt.pipPure') }
    ];
    for (const item of legendItems) {
      const span = document.createElement('span');
      span.className = 'crypt-legend-item';
      const dot = document.createElement('span');
      dot.className = `crypt-legend-pip ${item.cls}`;
      dot.setAttribute('aria-hidden', 'true');
      const txt = document.createElement('span');
      txt.textContent = item.label;
      span.append(dot, txt);
      leg.append(span);
    }
  }

  _renderSectorTeaser() {
    const locale = getLocale();
    const sector = getSector(this.sectorId);
    const teaserData = sector.nextSectorTeaser;
    const el = this._dom.teaser;
    el.replaceChildren();
    el.classList.remove('hidden', 'is-unsealed', 'crypt-completion-crest', 'is-conquered', 'is-mastered');

    // Final Sector (Sector IV): Dignified Campaign Mastery / Completion Crest (X / 81)
    if (!teaserData) {
      const totals = computeCampaignPipsTotal(this.campaignState, SECTORS, SECTOR_ORDER);
      const finalLordSlain = Boolean(this.campaignState?.nodeMastery?.[sector.lordNodeId]?.slain);
      const isMastered = totals.total > 0 && totals.earned >= totals.total;

      el.classList.add('crypt-completion-crest');
      if (finalLordSlain) el.classList.add('is-conquered');
      if (isMastered) el.classList.add('is-mastered');

      const crestIcon = svgEl('svg', {
        class: 'crypt-teaser-icon crypt-crest-icon',
        viewBox: '0 0 16 16',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '1.5',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'aria-hidden': 'true'
      });
      crestIcon.append(
        svgEl('polygon', {
          points: '2.2,12 3.6,5.2 6.6,7.8 8,3.2 9.4,7.8 12.4,5.2 13.8,12',
          fill: 'currentColor',
          'fill-opacity': '0.2'
        }),
        svgEl('line', { x1: 3, y1: 13.8, x2: 13, y2: 13.8 })
      );

      const label = document.createElement('span');
      label.className = 'crypt-teaser-label';
      label.textContent = t('crypt.completionCrestLabel');

      const pips = document.createElement('strong');
      pips.className = 'crypt-crest-pips';
      pips.id = 'cryptCampaignPips';
      pips.textContent = `${totals.earned} / ${totals.total}`;

      const status = document.createElement('span');
      status.className = 'crypt-teaser-status';
      status.textContent = isMastered
        ? t('crypt.completionCrestMastered')
        : finalLordSlain
          ? t('crypt.completionCrestConquered')
          : t('crypt.completionCrestFinal');

      el.title = t('crypt.completionCrestHint');
      el.append(crestIcon, label, pips, status);
      return;
    }

    const lordSlain = Boolean(this.campaignState?.nodeMastery?.[sector.lordNodeId]?.slain);
    const canJump = Boolean(lordSlain && teaserData.id && SECTORS[teaserData.id]);
    el.classList.toggle('is-unsealed', lordSlain);

    const icon = svgEl('svg', {
      class: 'crypt-teaser-icon',
      viewBox: '0 0 16 16',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': '1.6',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'aria-hidden': 'true'
    });
    if (lordSlain) {
      icon.append(
        svgEl('rect', { x: 3, y: 7.5, width: 10, height: 6.5, rx: 1.5 }),
        svgEl('path', { d: 'M5.5 7.5V5.2a2.5 2.5 0 0 1 4.8-1' })
      );
    } else {
      icon.append(
        svgEl('rect', { x: 3, y: 7.5, width: 10, height: 6.5, rx: 1.5 }),
        svgEl('path', { d: 'M5.5 7.5V5.2a2.5 2.5 0 0 1 5 0v2.3' })
      );
    }

    const label = document.createElement('span');
    label.className = 'crypt-teaser-label';
    label.textContent = `${t('crypt.sectorPrefix')} ${teaserData.roman} · ${loc(teaserData.name, locale)}`;

    const elo = document.createElement('span');
    elo.className = 'crypt-teaser-elo';
    elo.textContent = teaserData.eloLabel;

    const status = document.createElement('span');
    status.className = 'crypt-teaser-status';
    status.textContent = lordSlain ? t('crypt.teaserUnsealed') : t('crypt.teaserSealed');

    el.title = loc(lordSlain ? teaserData.unsealedHint : teaserData.lockedHint, locale);
    if (canJump) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'crypt-teaser-jump-btn';
      btn.dataset.targetSectorId = teaserData.id;
      btn.append(icon, label, elo, status);
      btn.addEventListener('click', () => {
        this.selectedNodeId = null;
        this.onSelectSector(teaserData.id);
      });
      el.append(btn);
    } else {
      el.append(icon, label, elo, status);
    }
  }

  _renderMapSvg() {
    const locale = getLocale();
    const sector = getSector(this.sectorId);
    const state = this.campaignState || {};
    const unlockedNodes = state.unlockedNodes || sector.startingNodes;
    const masteryMap = state.nodeMastery || {};
    const activeRunNodeId = state.activeCryptRun?.nodeId || null;

    const svg = this._dom.mapSvg;
    svg.setAttribute('aria-label', `${loc(sector.name, locale)} — ${sector.eloLabel}`);
    svg.replaceChildren();

    // Bottom layer: swappable image OR per-sector procedural gothic SVG cartography
    if (sector.backdropImg) {
      this._dom.backdropImgEl.src = sector.backdropImg;
      this._dom.backdropImgEl.classList.remove('hidden');
    } else {
      this._dom.backdropImgEl.classList.add('hidden');
      this._dom.backdropImgEl.removeAttribute('src');
      svg.append(createProceduralSectorBackdropGroup(sector.id));
    }

    const nodeById = new Map(sector.nodes.map((n) => [n.id, n]));

    // Middle layer: connecting paths (locked = dim dashed, open = bone, cleared = tarnished gold)
    const edgesGroup = svgEl('g', { class: 'crypt-edges-layer', 'aria-hidden': 'true' });
    for (const edge of sector.edges) {
      const fromNode = nodeById.get(edge.from);
      const toNode = nodeById.get(edge.to);
      if (!fromNode || !toNode) continue;

      const fromSlain = Boolean(masteryMap[edge.from]?.slain);
      const toSlain = Boolean(masteryMap[edge.to]?.slain);
      const toUnlocked = isNodeUnlocked(sector.id, edge.to, unlockedNodes, masteryMap);

      let edgeState = 'locked';
      if (fromSlain && toSlain) {
        edgeState = 'cleared';
      } else if (fromSlain && toUnlocked) {
        edgeState = 'open';
      }

      const d = buildEdgePathD(fromNode, toNode, edge.isSidePath);

      if (edgeState !== 'locked') {
        edgesGroup.append(svgEl('path', {
          d,
          class: `crypt-edge-glow crypt-edge-glow--${edgeState}`
        }));
      }

      const edgeClasses = [
        'crypt-edge',
        `crypt-edge--${edgeState}`,
        edge.isSidePath ? 'crypt-edge--side' : ''
      ].filter(Boolean).join(' ');

      edgesGroup.append(svgEl('path', { d, class: edgeClasses }));
    }
    svg.append(edgesGroup);

    // Top layer: interactive tiered node medallions
    const nodesGroup = svgEl('g', { class: 'crypt-nodes-layer' });
    for (const node of sector.nodes) {
      const boss = BOSSES[node.id];
      if (!boss) continue;

      const cx = (node.x / 100) * MAP_W;
      const cy = (node.y / 100) * MAP_H;
      const unlocked = isNodeUnlocked(sector.id, node.id, unlockedNodes, masteryMap);
      const mastery = masteryMap[node.id] || { slain: false, shadow: false, pure: false, firstClearColor: null };
      const isSelected = this.selectedNodeId === node.id;
      const isInProgress = activeRunNodeId === node.id;

      const stateClass = !unlocked
        ? 'is-locked'
        : mastery.slain
          ? 'is-slain'
          : 'is-open';

      const nodeClasses = [
        'crypt-node',
        `crypt-node--${node.tier}`,
        stateClass,
        isSelected ? 'is-selected' : '',
        isInProgress ? 'is-active-run' : ''
      ].filter(Boolean).join(' ');

      const bossName = loc(boss.name, locale);
      const statusText = !unlocked
        ? t('crypt.statusLocked')
        : isInProgress
          ? t('crypt.statusInProgress')
          : mastery.slain
            ? t('crypt.statusSlain')
            : t('crypt.statusOpen');

      const g = svgEl('g', {
        class: nodeClasses,
        transform: `translate(${cx.toFixed(1)} ${cy.toFixed(1)})`,
        role: 'button',
        tabindex: '0',
        'data-node-id': node.id,
        'aria-pressed': String(isSelected),
        'aria-label': `${bossName}, ${boss.elo} Elo — ${statusText}`
      });

      // Invisible generous hit area for comfortable mobile touch targets
      g.append(svgEl('circle', { cx: 0, cy: 0, r: 44, class: 'crypt-node-hit' }));

      // Selection halo ring
      const haloR = node.tier === 'lord' ? 42 : node.tier === 'warden' ? 36 : 33;
      g.append(svgEl('circle', { cx: 0, cy: 0, r: haloR, class: 'crypt-node-halo' }));

      // Tiered medallion body geometry
      if (node.tier === 'lord') {
        // Crowned Sector Lord medallion with gothic spire crest
        g.append(
          svgEl('path', {
            d: 'M -17 -32 L -10 -46 L -3 -36 L 0 -50 L 3 -36 L 10 -46 L 17 -32 Z',
            class: 'crypt-node-crown'
          }),
          svgEl('circle', { cx: 0, cy: 0, r: 34, class: 'crypt-node-outer' }),
          svgEl('circle', { cx: 0, cy: 0, r: 28, class: 'crypt-node-inner' })
        );
      } else if (node.tier === 'side_crypt') {
        // Diamond / rotated-shield Side Crypt medallion
        g.append(
          svgEl('polygon', { points: '0,-33 33,0 0,33 -33,0', class: 'crypt-node-outer' }),
          svgEl('polygon', { points: '0,-26 26,0 0,26 -26,0', class: 'crypt-node-inner' })
        );
      } else if (node.tier === 'warden') {
        // Octagonal gothic Warden medallion
        g.append(
          svgEl('polygon', {
            points: '-13,-29 13,-29 29,-13 29,13 13,29 -13,29 -29,13 -29,-13',
            class: 'crypt-node-outer'
          }),
          svgEl('circle', { cx: 0, cy: 0, r: 23, class: 'crypt-node-inner' })
        );
      } else {
        // Threshold forged circular medallion
        g.append(
          svgEl('circle', { cx: 0, cy: 0, r: 27, class: 'crypt-node-outer' }),
          svgEl('circle', { cx: 0, cy: 0, r: 21.5, class: 'crypt-node-inner' })
        );
      }

      // Piece emblem inside medallion
      g.append(createPieceEmblemSvg(boss.pieceIcon));

      // Small Elo pill at top-right rim of medallion
      const eloX = node.tier === 'lord' ? 30 : 25;
      const eloY = node.tier === 'lord' ? -24 : -21;
      const eloGroup = svgEl('g', { class: 'crypt-node-elo-pill', transform: `translate(${eloX} ${eloY})` });
      eloGroup.append(
        svgEl('rect', { x: -20, y: -9, width: 40, height: 18, rx: 9 }),
        Object.assign(svgEl('text', { x: 0, y: 4, 'text-anchor': 'middle' }), { textContent: String(boss.elo) })
      );
      g.append(eloGroup);

      // 3 Completion Pips (Slay, Shadow, Pure) below medallion
      const pipY = node.tier === 'lord' ? 43 : node.tier === 'side_crypt' ? 40 : 37;
      const pipsG = svgEl('g', { class: 'crypt-node-pips', transform: `translate(0 ${pipY})` });
      const pipSpecs = [
        { x: -13, cls: 'pip-slain', filled: Boolean(mastery.slain) },
        { x: 0,   cls: 'pip-shadow', filled: Boolean(mastery.shadow) },
        { x: 13,  cls: 'pip-pure', filled: Boolean(mastery.pure) }
      ];
      for (const p of pipSpecs) {
        pipsG.append(svgEl('polygon', {
          points: `${p.x},-4.5 ${p.x + 4.5},0 ${p.x},4.5 ${p.x - 4.5},0`,
          class: `crypt-pip ${p.cls}${p.filled ? ' is-filled' : ''}`
        }));
      }
      g.append(pipsG);

      // Boss name plate below pips (dark pill backdrop ensures legibility over future .webp art too)
      const labelY = pipY + 19;
      const nameChars = Math.max(8, bossName.length);
      const pillW = Math.min(168, Math.max(92, nameChars * 7.2 + 18));
      const minLabelDx = 28 + pillW / 2 - cx;
      const maxLabelDx = MAP_W - 28 - pillW / 2 - cx;
      const labelDx = Math.max(minLabelDx, Math.min(maxLabelDx, 0));
      const labelG = svgEl('g', {
        class: 'crypt-node-label-group',
        transform: `translate(${labelDx.toFixed(1)} ${labelY})`
      });
      labelG.append(
        svgEl('rect', { x: -(pillW / 2), y: -11, width: pillW, height: 21, rx: 6, class: 'crypt-node-label-bg' }),
        Object.assign(svgEl('text', { x: 0, y: 3.5, 'text-anchor': 'middle', class: 'crypt-node-label-text' }), {
          textContent: bossName
        })
      );
      g.append(labelG);

      // Interaction handlers
      g.addEventListener('click', () => {
        this.selectNode(node.id, { scrollBriefingOnMobile: true });
      });
      g.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this.selectNode(node.id, { scrollBriefingOnMobile: true });
        }
      });

      nodesGroup.append(g);
    }
    svg.append(nodesGroup);
  }

  _renderBriefingCard() {
    const locale = getLocale();
    const sector = getSector(this.sectorId);
    const state = this.campaignState || {};
    const boss = getBoss(this.selectedNodeId) || getBoss(sector.startingNodes[0]);
    const card = this._dom.briefingCard;
    if (!boss || !card) return;

    card.replaceChildren();
    card.setAttribute('aria-label', `${loc(boss.name, locale)} — ${t('crypt.briefingAria')}`);

    const unlocked = isNodeUnlocked(sector.id, boss.id, state.unlockedNodes, state.nodeMastery);
    const mastery = state.nodeMastery?.[boss.id] || {
      slain: false,
      shadow: false,
      pure: false,
      firstClearColor: null,
      attempts: 0,
      bestStreak: 0
    };
    const activeRunForThisNode = state.activeCryptRun?.nodeId === boss.id ? state.activeCryptRun : null;
    const isInProgress = Boolean(activeRunForThisNode);
    const otherActiveNode = state.activeCryptRun?.nodeId && state.activeCryptRun.nodeId !== boss.id
      ? getBoss(state.activeCryptRun.nodeId)
      : null;

    if (!mastery.slain && this.challengeMode === 'shadow') {
      this.challengeMode = 'challenge';
    }

    // 1. Top Meta Badges Row (Tier + Elo + Status)
    const topMeta = document.createElement('div');
    topMeta.className = 'cb-meta-row';

    const tierKeyMap = {
      threshold: 'crypt.tierThreshold',
      side_crypt: 'crypt.tierSideCrypt',
      warden: 'crypt.tierWarden',
      lord: 'crypt.tierLord'
    };
    const tierBadge = document.createElement('span');
    tierBadge.className = `cb-tier-badge cb-tier--${boss.tier}`;
    tierBadge.textContent = t(tierKeyMap[boss.tier] || 'crypt.tierWarden');

    const eloPill = document.createElement('span');
    eloPill.className = 'cb-elo-pill';
    eloPill.textContent = `${boss.elo} Elo`;

    const statusBadge = document.createElement('span');
    statusBadge.className = `cb-status-pill ${
      !unlocked ? 'is-locked' : isInProgress ? 'is-active' : mastery.slain ? 'is-slain' : 'is-open'
    }`;
    statusBadge.textContent = !unlocked
      ? t('crypt.statusLocked')
      : isInProgress
        ? t('crypt.statusInProgress')
        : mastery.slain
          ? t('crypt.statusSlain')
          : t('crypt.statusOpen');

    topMeta.append(tierBadge, eloPill, statusBadge);
    card.append(topMeta);

    // 2. Boss Identity Header
    const head = document.createElement('div');
    head.className = 'cb-identity';

    const emblemWrap = document.createElement('div');
    emblemWrap.className = `cb-emblem cb-emblem--${boss.tier}`;
    const emblemSvg = svgEl('svg', { viewBox: '-16 -16 32 32', 'aria-hidden': 'true' });
    emblemSvg.append(createPieceEmblemSvg(boss.pieceIcon));
    emblemWrap.append(emblemSvg);

    const nameCol = document.createElement('div');
    nameCol.className = 'cb-name-col';
    const nameEl = document.createElement('h3');
    nameEl.className = 'cb-boss-name';
    nameEl.textContent = loc(boss.name, locale);
    const titleEl = document.createElement('p');
    titleEl.className = 'cb-boss-title';
    titleEl.textContent = loc(boss.title, locale);
    nameCol.append(nameEl, titleEl);

    head.append(emblemWrap, nameCol);
    card.append(head);

    // 3. Style & Mimic Trait Row
    const styleMeta = getBossStyleMeta(boss.styleProfile, boss.genderPl, locale);
    const traitsRow = document.createElement('div');
    traitsRow.className = 'cb-traits-row';
    if (styleMeta) {
      const styleChip = document.createElement('span');
      styleChip.className = `boss-style-pill boss-style-pill-labeled style-${styleMeta.id}`;
      styleChip.title = styleMeta.desc;
      styleChip.append(createStyleIconSvg(styleMeta.id));
      const styleLabel = document.createElement('span');
      styleLabel.className = 'boss-style-label';
      styleLabel.textContent = styleMeta.label;
      styleChip.append(styleLabel);
      traitsRow.append(styleChip);
    }
    if (boss.isMimic) {
      const mimicChip = document.createElement('span');
      mimicChip.className = 'cb-trait-pill cb-trait-mimic';
      mimicChip.textContent = t('crypt.mimicTag');
      traitsRow.append(mimicChip);
    }
    if (boss.isSideCrypt) {
      const sideChip = document.createElement('span');
      sideChip.className = 'cb-trait-pill cb-trait-side';
      sideChip.textContent = t('crypt.optionalDetour');
      traitsRow.append(sideChip);
    }
    if (traitsRow.childNodes.length > 0) {
      card.append(traitsRow);
    }

    // 4. Atmospheric Lore Intro Line
    const lore = document.createElement('p');
    lore.className = 'cb-lore';
    lore.textContent = `“${loc(boss.introLine, locale)}”`;
    card.append(lore);

    // 4a. Contextual Grimoire Scroll Chips (unlocked Boss Briefing Cards only)
    if (unlocked) {
      const matchingScrolls = getScrollsForBoss(boss.id)
        .filter((s) => isScrollUnlocked(s.id, state));
      if (matchingScrolls.length > 0) {
        const grimRow = document.createElement('div');
        grimRow.className = 'cb-grimoire-row';
        const grimLabel = document.createElement('span');
        grimLabel.className = 'cb-grimoire-label';
        grimLabel.append(createGrimoireBookSvg('cb-grimoire-icon'));
        const grimLabelTxt = document.createElement('span');
        grimLabelTxt.textContent = t('grimoire.briefingLabel');
        grimLabel.append(grimLabelTxt);
        grimRow.append(grimLabel);

        for (const scroll of matchingScrolls) {
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'cb-grimoire-chip';
          chip.dataset.scrollId = scroll.id;
          const dot = document.createElement('span');
          dot.className = `side-dot ${scroll.side === 'w' ? 'side-dot-white' : 'side-dot-black'}`;
          dot.setAttribute('aria-hidden', 'true');
          const txt = document.createElement('span');
          txt.textContent = loc(scroll.name, locale);
          chip.append(dot, txt);
          chip.addEventListener('click', () => this.onOpenGrimoire(scroll.id));
          grimRow.append(chip);
        }
        card.append(grimRow);
      }
    }

    // 4b. Adaptive Mimic Habit Read Callout (inside scrollable Encounter Briefing Card)
    if (boss.isMimic || boss.aiMode === 'mimic') {
      const previewColor =
        this.challengeMode === 'shadow' && mastery.slain
          ? (mastery.firstClearColor === 'w' ? 'b' : 'w')
          : (this.selectedColor === 'w' || this.selectedColor === 'b' ? this.selectedColor : 'w');
      const mimicPlan = buildMimicCounterPlan(state.habitProfile, previewColor, locale);

      const calloutBox = document.createElement('div');
      calloutBox.className = `cb-mimic-callout${mimicPlan.adapted ? ' is-adapted' : ''}`;
      const calloutTag = document.createElement('span');
      calloutTag.className = 'cb-mimic-callout-tag';
      calloutTag.textContent = mimicPlan.adapted
        ? t('crypt.mimicReadAdapted')
        : t('crypt.mimicReadStudying');
      const calloutBody = document.createElement('p');
      calloutBody.className = 'cb-mimic-callout-text';
      calloutBody.textContent = mimicPlan.calloutText;
      calloutBox.append(calloutTag, calloutBody);
      card.append(calloutBox);
    }

    // 5. 3-Pip Mastery Status
    const pipsSection = document.createElement('div');
    pipsSection.className = 'cb-section';
    const pipsHeading = document.createElement('div');
    pipsHeading.className = 'cb-section-head';
    const pipsTitle = document.createElement('span');
    pipsTitle.className = 'cb-section-label';
    pipsTitle.textContent = t('crypt.masteryLabel');
    const attemptsSpan = document.createElement('span');
    attemptsSpan.className = 'cb-attempts-meta';
    if (mastery.attempts > 0) {
      attemptsSpan.textContent = t('crypt.attemptsMeta', {
        n: mastery.attempts,
        unit: pluralEn(mastery.attempts, 'attempt', 'attempts')
      });
    }
    pipsHeading.append(pipsTitle, attemptsSpan);

    const pipsGrid = document.createElement('div');
    pipsGrid.className = 'cb-pips-grid';

    const shadowTargetColor = mastery.firstClearColor === 'w'
      ? t('crypt.colorBlack')
      : mastery.firstClearColor === 'b'
        ? t('crypt.colorWhite')
        : null;
    const shadowHint = mastery.shadow
      ? t('crypt.pipShadowDone')
      : shadowTargetColor
        ? t('crypt.pipShadowWinAs', { color: shadowTargetColor })
        : t('crypt.pipShadowHint');

    const pipCards = [
      {
        cls: 'pip-slain',
        earned: Boolean(mastery.slain),
        label: t('crypt.pipSlay'),
        hint: mastery.slain
          ? t('crypt.pipSlayDone', {
            color: mastery.firstClearColor === 'b' ? t('crypt.colorBlack') : t('crypt.colorWhite')
          })
          : t('crypt.pipSlayHint')
      },
      {
        cls: 'pip-shadow',
        earned: Boolean(mastery.shadow),
        label: t('crypt.pipShadow'),
        hint: shadowHint
      },
      {
        cls: 'pip-pure',
        earned: Boolean(mastery.pure),
        label: t('crypt.pipPure'),
        hint: mastery.pure ? t('crypt.pipPureDone') : t('crypt.pipPureHint')
      }
    ];

    for (const item of pipCards) {
      const el = document.createElement('div');
      el.className = `cb-pip-card ${item.cls}${item.earned ? ' is-earned' : ''}`;
      el.title = item.hint;
      const top = document.createElement('div');
      top.className = 'cb-pip-top';
      const gem = document.createElement('span');
      gem.className = `cb-pip-gem ${item.cls}${item.earned ? ' is-earned' : ''}`;
      gem.setAttribute('aria-hidden', 'true');
      const lbl = document.createElement('span');
      lbl.className = 'cb-pip-name';
      lbl.textContent = item.label;
      top.append(gem, lbl);

      const sub = document.createElement('span');
      sub.className = 'cb-pip-hint';
      sub.textContent = item.hint;
      el.append(top, sub);
      pipsGrid.append(el);
    }

    pipsSection.append(pipsHeading, pipsGrid);
    card.append(pipsSection);

    // 6. Reward Drops
    const rewards = resolveBossRewardsList(boss, state, locale);
    if (rewards.length > 0) {
      const rewSec = document.createElement('div');
      rewSec.className = 'cb-section';
      const rewLbl = document.createElement('span');
      rewLbl.className = 'cb-section-label';
      rewLbl.textContent = t('crypt.rewardsLabel');
      const rewList = document.createElement('ul');
      rewList.className = 'cb-rewards-list';

      const kindLabelMap = {
        shard: 'crypt.dropKindShard',
        foresight_shard: 'crypt.dropKindForesightShard',
        relic: 'crypt.dropKindRelic',
        cursed_seal: 'crypt.dropKindCursedSeal',
        cosmetic: 'crypt.dropKindCosmetic'
      };

      for (const r of rewards) {
        const li = document.createElement('li');
        li.className = `cb-reward-item cb-reward--${r.kind}${r.claimed ? ' is-claimed' : ''}`;

        const info = document.createElement('div');
        info.className = 'cb-reward-info';
        const kindEl = document.createElement('span');
        kindEl.className = 'cb-reward-kind';
        kindEl.textContent = t(kindLabelMap[r.kind] || 'crypt.dropKindRelic');
        const rName = document.createElement('strong');
        rName.className = 'cb-reward-name';
        rName.textContent = r.name;
        const rDesc = document.createElement('span');
        rDesc.className = 'cb-reward-desc';
        rDesc.textContent = r.detail;
        info.append(kindEl, rName, rDesc);

        const tag = document.createElement('span');
        tag.className = `cb-reward-state${r.claimed ? ' is-claimed' : ''}`;
        tag.textContent = r.claimed ? t('crypt.rewardClaimed') : t('crypt.rewardDrop');

        li.append(info, tag);
        rewList.append(li);
      }
      rewSec.append(rewLbl, rewList);
      card.append(rewSec);
    }

    // 7. Crypt Rules Isolation Summary + Side / Challenge Selector + CTA
    const actionSec = document.createElement('div');
    actionSec.className = 'cb-action-section';

    if (!unlocked) {
      const predNames = getIncomingSources(sector.id, boss.id)
        .map((pid) => BOSSES[pid] ? loc(BOSSES[pid].name, locale) : pid);
      const lockMsg = document.createElement('p');
      lockMsg.className = 'cb-lock-note';
      lockMsg.textContent = predNames.length > 1
        ? t('crypt.unlockOrGate', { a: predNames[0], b: predNames[1] })
        : t('crypt.unlockSingle', { boss: predNames[0] || '' });

      const lockedBtn = document.createElement('button');
      lockedBtn.type = 'button';
      lockedBtn.className = 'primary-btn cb-enter-btn';
      lockedBtn.disabled = true;
      lockedBtn.textContent = t('crypt.statusLocked');
      actionSec.append(lockMsg, lockedBtn);
      card.append(actionSec);
      return;
    }

    // Shared Crypt Rules Strip builder (used for both locked paused runs and new encounters)
    const buildRulesStrip = (loadout, flasksCount, foresightCount = 1, ironcladUsed = false, cursedSealId = null) => {
      const rulesMeta = document.createElement('p');
      rulesMeta.className = 'cb-rules-strip';
      const baseRules = t('crypt.rulesSummary', {
        flasks: flasksCount,
        foresight: foresightCount
      });
      const ruleExtras = [];
      if (cursedSealId) {
        const seal = getRelic(cursedSealId);
        if (seal) ruleExtras.push(loc(seal.name, locale));
      }
      if (hasEquippedRelic(loadout, 'seekers_lens')) {
        ruleExtras.push(t('crypt.rulesStaggerOn'));
      }
      if (hasEquippedRelic(loadout, 'ironclad_seal') && !ironcladUsed && cursedSealId !== 'iron_vow') {
        ruleExtras.push(t('crypt.rulesIroncladOn'));
      }
      if (hasEquippedRelic(loadout, 'dread_bell')) {
        ruleExtras.push(t('crypt.rulesDreadBellOn'));
      }
      if (hasEquippedRelic(loadout, 'focus_censor') && foresightCount > 0) {
        ruleExtras.push(t('crypt.rulesFocusCensorOn'));
      }
      rulesMeta.textContent = ruleExtras.length > 0
        ? `${baseRules} · ${ruleExtras.join(' · ')}`
        : baseRules;
      return rulesMeta;
    };

    if (activeRunForThisNode) {
      const activeNote = document.createElement('p');
      activeNote.className = 'cb-active-note';
      activeNote.textContent = t('crypt.activeRunResumeNote');
      const lockedLoadout = normalizeEquippedRelics(
        Array.isArray(activeRunForThisNode.loadout) ? activeRunForThisNode.loadout : state.equippedRelics,
        state.unlockedRelics
      );
      const lockedCursedSeal = normalizeEquippedCursedSeal(
        activeRunForThisNode.cursedSeal,
        state.unlockedRelics
      );
      const hasHourglass = hasEquippedRelic(lockedLoadout, 'hourglass');
      const savedRunCap = Number(activeRunForThisNode.runFlaskCap);
      const defaultFlaskCap = lockedCursedSeal === 'iron_vow'
        ? 0
        : (hasHourglass ? Math.max(1, Math.min(MAX_CRYPT_FLASKS, Number(state.flaskMaxCharges) || 1)) : 0);
      const flaskCap = lockedCursedSeal === 'iron_vow'
        ? 0
        : (hasHourglass
          ? (Number.isFinite(savedRunCap) && savedRunCap >= 1 && savedRunCap <= MAX_CRYPT_FLASKS
            ? Math.floor(savedRunCap)
            : defaultFlaskCap)
          : 0);
      const savedFlasksSpent = Number(activeRunForThisNode.flasksSpent);
      const flasksSpent = Number.isFinite(savedFlasksSpent) && savedFlasksSpent >= 0
        ? Math.floor(savedFlasksSpent)
        : 0;
      const lockedFlasks = Math.max(0, flaskCap - flasksSpent);

      const savedFCap = Number(activeRunForThisNode.runForesightCap);
      const defaultFCap = lockedCursedSeal ? 0 : Math.max(1, Math.min(MAX_CRYPT_FORESIGHT, Number(state.foresightMaxCharges) || 1));
      const foresightCap = lockedCursedSeal
        ? 0
        : (Number.isFinite(savedFCap) && savedFCap >= 0 && savedFCap <= MAX_CRYPT_FORESIGHT
          ? Math.floor(savedFCap)
          : defaultFCap);
      const savedFLeft = Number(activeRunForThisNode.foresightLeft);
      const savedForesightSpent = Number(activeRunForThisNode.foresightSpent);
      const foresightSpent = Number.isFinite(savedForesightSpent) && savedForesightSpent >= 0
        ? Math.floor(savedForesightSpent)
        : 0;
      const lockedForesight = lockedCursedSeal
        ? 0
        : (Number.isFinite(savedFLeft) && savedFLeft >= 0
          ? Math.min(foresightCap, Math.floor(savedFLeft))
          : Math.max(0, foresightCap - foresightSpent));
      const lockedRules = buildRulesStrip(
        lockedLoadout,
        lockedFlasks,
        lockedForesight,
        Boolean(activeRunForThisNode.ironcladUsed),
        lockedCursedSeal
      );
      const resumeBtn = document.createElement('button');
      resumeBtn.type = 'button';
      resumeBtn.className = 'primary-btn cb-enter-btn';
      resumeBtn.textContent = t('crypt.resumeFight');
      resumeBtn.addEventListener('click', () => {
        this.onEnterFight(boss.id, { resume: true });
      });
      actionSec.append(activeNote, lockedRules, resumeBtn);
      card.append(actionSec);
      return;
    }

    const equippedCursedSeal = normalizeEquippedCursedSeal(state.equippedCursedSeal, state.unlockedRelics);

    // Option A: Single-control encounter flow (zero redundant side pickers)
    // - Before Slay: follow boss's curated rule (Random coin flip or Black-only Ambush).
    // - Slain, Shadow unearned: single [Challenge | Shadow Rematch] toggle (defaults to Shadow),
    //   unless Veil of Shadows forces Black (locks Shadow off when firstClearColor==='b' or on when 'w').
    // - Both Slay + Shadow earned: unlock free [Random | White | Black] side picker to chase Pure.
    const bothSidesConquered = Boolean(mastery.slain && mastery.shadow);
    const shadowUi = resolveBriefingShadowUiState(mastery, equippedCursedSeal, this.challengeMode);
    const needsShadow = shadowUi.needsShadow;
    if (!shadowUi.showModeToggle && !shadowUi.isShadow && this.challengeMode === 'shadow') {
      this.challengeMode = 'challenge';
    }

    const isShadow = shadowUi.isShadow;
    const hasFirstColor = mastery.firstClearColor === 'w' || mastery.firstClearColor === 'b';
    const clearedColorLabel = mastery.firstClearColor === 'w'
      ? t('crypt.colorWhite')
      : mastery.firstClearColor === 'b'
        ? t('crypt.colorBlack')
        : null;
    const oppColorLabel = mastery.firstClearColor === 'w'
      ? t('crypt.colorBlack')
      : mastery.firstClearColor === 'b'
        ? t('crypt.colorWhite')
        : t('crypt.colorOpposite');

    if (shadowUi.showModeToggle) {
      const modeRow = document.createElement('div');
      modeRow.className = 'cb-mode-row';
      const modeLbl = document.createElement('span');
      modeLbl.className = 'cb-section-label';
      modeLbl.textContent = t('crypt.encounterModeLabel');

      const seg = document.createElement('div');
      seg.className = 'segmented segmented-sm cb-mode-segmented';
      seg.setAttribute('role', 'radiogroup');
      seg.setAttribute('aria-label', t('crypt.encounterModeLabel'));

      const btnChal = document.createElement('button');
      btnChal.type = 'button';
      btnChal.className = `seg-btn${this.challengeMode === 'challenge' ? ' active' : ''}`;
      btnChal.setAttribute('role', 'radio');
      btnChal.setAttribute('aria-checked', String(this.challengeMode === 'challenge'));
      btnChal.textContent = hasFirstColor
        ? `${t('crypt.modeRematch')} · ${clearedColorLabel}`
        : t('crypt.modeChallenge');
      btnChal.addEventListener('click', () => {
        this.challengeMode = 'challenge';
        this._renderBriefingCard();
      });

      const btnShadow = document.createElement('button');
      btnShadow.type = 'button';
      btnShadow.className = `seg-btn${this.challengeMode === 'shadow' ? ' active' : ''}`;
      btnShadow.setAttribute('role', 'radio');
      btnShadow.setAttribute('aria-checked', String(this.challengeMode === 'shadow'));
      btnShadow.textContent = `${t('crypt.modeShadowShort')} · ${oppColorLabel}`;
      btnShadow.addEventListener('click', () => {
        this.challengeMode = 'shadow';
        this._renderBriefingCard();
      });

      seg.append(btnChal, btnShadow);
      modeRow.append(modeLbl, seg);
      actionSec.append(modeRow);
    }

    // Concise Side Rule or Unlocked Mastered Side Picker
    const sideNote = document.createElement('div');
    sideNote.className = 'cb-side-row';

    if (equippedCursedSeal === 'veil_of_shadows') {
      const info = document.createElement('p');
      info.className = 'cb-rule-pill cb-rule-pill--ambush';
      info.textContent = t('crypt.veilForcesBlackRule');
      sideNote.append(info);
    } else if (bothSidesConquered) {
      const sideLbl = document.createElement('span');
      sideLbl.className = 'cb-section-label';
      sideLbl.textContent = t('crypt.masteredSideLabel');

      const sideSeg = document.createElement('div');
      sideSeg.className = 'segmented segmented-sm side-segmented cb-side-segmented';
      sideSeg.setAttribute('role', 'radiogroup');
      sideSeg.setAttribute('aria-label', t('crypt.masteredSideLabel'));

      const sideOpts = [
        { val: 'random', dot: 'side-dot-random', label: t('settings.sideRandom') },
        { val: 'w', dot: 'side-dot-white', label: t('settings.sideWhite') },
        { val: 'b', dot: 'side-dot-black', label: t('settings.sideBlack') }
      ];
      for (const opt of sideOpts) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `seg-btn${this.selectedColor === opt.val ? ' active' : ''}`;
        b.setAttribute('role', 'radio');
        b.setAttribute('aria-checked', String(this.selectedColor === opt.val));
        const dot = document.createElement('span');
        dot.className = `side-dot ${opt.dot}`;
        dot.setAttribute('aria-hidden', 'true');
        const sp = document.createElement('span');
        sp.textContent = opt.label;
        b.append(dot, sp);
        b.addEventListener('click', () => {
          this.selectedColor = opt.val;
          this._renderBriefingCard();
        });
        sideSeg.append(b);
      }
      sideNote.append(sideLbl, sideSeg);
    } else if (isShadow) {
      const info = document.createElement('p');
      info.className = 'cb-rule-pill';
      info.textContent = t('crypt.shadowSideRule', { color: oppColorLabel });
      sideNote.append(info);
    } else if (needsShadow && hasFirstColor) {
      const info = document.createElement('p');
      info.className = boss.colorBias === 'b' ? 'cb-rule-pill cb-rule-pill--ambush' : 'cb-rule-pill';
      info.textContent = t('crypt.rematchSideRule', { color: clearedColorLabel });
      sideNote.append(info);
    } else if (boss.colorBias === 'b') {
      const info = document.createElement('p');
      info.className = 'cb-rule-pill cb-rule-pill--ambush';
      info.textContent = t('crypt.blackOnlyRule');
      sideNote.append(info);
    } else if (boss.colorBias === 'w') {
      const info = document.createElement('p');
      info.className = 'cb-rule-pill cb-rule-pill--ambush';
      info.textContent = t('crypt.whiteOnlyRule');
      sideNote.append(info);
    } else {
      const info = document.createElement('p');
      info.className = 'cb-rule-pill';
      info.textContent = needsShadow
        ? t('crypt.randomRuleSlain', { color: oppColorLabel })
        : t('crypt.randomSideRule');
      sideNote.append(info);
    }
    actionSec.append(sideNote);

    // Compact Crypt Rules Strip (reflects active top Relic Loadout + Cursed Seal without duplicating slots)
    const equippedNow = normalizeEquippedRelics(state.equippedRelics, state.unlockedRelics);
    const activeFlasks = equippedCursedSeal === 'iron_vow'
      ? 0
      : (hasEquippedRelic(equippedNow, 'hourglass')
        ? Math.max(1, Math.min(MAX_CRYPT_FLASKS, Number(state.flaskMaxCharges) || 1))
        : 0);
    const activeForesight = equippedCursedSeal
      ? 0
      : Math.max(1, Math.min(MAX_CRYPT_FORESIGHT, Number(state.foresightMaxCharges) || 1));
    const rulesMeta = buildRulesStrip(equippedNow, activeFlasks, activeForesight, false, equippedCursedSeal);
    actionSec.append(rulesMeta);

    if (otherActiveNode) {
      const warn = document.createElement('p');
      warn.className = 'cb-other-run-note';
      warn.textContent = t('crypt.otherRunActive', { boss: loc(otherActiveNode.name, locale) });
      actionSec.append(warn);
    }

    const enterBtn = document.createElement('button');
    enterBtn.type = 'button';
    enterBtn.className = 'primary-btn cb-enter-btn';
    enterBtn.id = 'btnCryptEnterFight';
    enterBtn.textContent = isShadow ? t('crypt.enterShadowFight') : t('crypt.enterFight');
    enterBtn.addEventListener('click', () => {
      const opts = {
        shadowRematch: isShadow,
        playerColor: bothSidesConquered && (this.selectedColor === 'w' || this.selectedColor === 'b')
          ? this.selectedColor
          : undefined
      };
      this.onEnterFight(boss.id, opts);
    });
    actionSec.append(enterBtn);

    card.append(actionSec);
  }
}
