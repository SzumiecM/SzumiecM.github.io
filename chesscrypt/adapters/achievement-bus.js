/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chess Crypt — Achievement & Milestone Badge Bus Adapter
 *
 * Persists unlocked milestone badges via `save-store.js`, computes progressive
 * Crest tier upgrades (`iron` -> `gilded` -> `ashen` -> `abyssal`), notifies UI
 * listeners on first-time unlocks, and exposes a clean Steamworks-ready external
 * sink hook (`registerExternalSink(fn)`) for Phase 4 desktop builds.
 */

import { defaultSaveStore } from './save-store.js?v=8';

export const CREST_TIERS = Object.freeze([
  Object.freeze({ id: 'iron', minBadges: 0 }),
  Object.freeze({ id: 'gilded', minBadges: 3 }),
  Object.freeze({ id: 'ashen', minBadges: 6 }),
  Object.freeze({ id: 'abyssal', minBadges: 10 })
]);

const CANONICAL_LORD_IDS = Object.freeze([
  'mirror_wraith',
  'echo_of_bone',
  'drowned_regent',
  'abyssal_sovereign'
]);

const SECTOR_BADGE_IDS = Object.freeze({
  outer_nave: Object.freeze({
    cleared: 'outer_nave_cleared',
    master: 'outer_nave_master',
    sideCrypt: Object.freeze({ nodeId: 'ashen_ambush', badgeId: 'side_crypt_cleared' })
  }),
  ossuary: Object.freeze({
    cleared: 'ossuary_cleared',
    master: 'ossuary_master',
    sideCrypt: Object.freeze({ nodeId: 'crypt_gambit', badgeId: 'ossuary_side_crypt' })
  }),
  sunken_vault: Object.freeze({
    cleared: 'sunken_vault_cleared',
    master: 'sunken_vault_master',
    sideCrypt: Object.freeze({ nodeId: 'drowned_endgame', badgeId: 'sunken_side_crypt' })
  }),
  abyssal_sanctum: Object.freeze({
    cleared: 'crypt_conqueror',
    master: 'abyssal_sanctum_master',
    sideCrypt: null
  })
});

/**
 * Pure multi-sector achievement predicate helpers (usable across Sectors I–IV).
 */
export function sectorCleared(campaignState, sector) {
  if (!sector?.lordNodeId) return false;
  return Boolean(campaignState?.nodeMastery?.[sector.lordNodeId]?.slain);
}

export function sectorMaster(campaignState, sector) {
  if (!sector || !Array.isArray(sector.nodes) || sector.nodes.length === 0) return false;
  const mastery = campaignState?.nodeMastery || {};
  return sector.nodes.every((n) => {
    const m = mastery[n.id];
    return Boolean(m?.slain && m?.shadow && m?.pure);
  });
}

export function cursedVictor(campaignState) {
  if ((Number(campaignState?.cursedWins) || 0) > 0) return true;
  const mastery = campaignState?.nodeMastery && typeof campaignState.nodeMastery === 'object'
    ? campaignState.nodeMastery
    : {};
  return Object.values(mastery).some((m) => Boolean(m?.cursed));
}

export function cursedPure(campaignState) {
  return (Number(campaignState?.cursedPureWins) || 0) > 0;
}

export function ironLord(campaignState, sectorsMap = null) {
  const slainUnderIron = Array.isArray(campaignState?.ironVowLordsSlain)
    ? campaignState.ironVowLordsSlain
    : [];
  if (slainUnderIron.length === 0) return false;
  const lordIds = new Set(CANONICAL_LORD_IDS);
  if (sectorsMap && typeof sectorsMap === 'object') {
    for (const sec of Object.values(sectorsMap)) {
      if (sec?.lordNodeId) lordIds.add(sec.lordNodeId);
    }
  }
  return slainUnderIron.some((id) => lordIds.has(id));
}

export function cryptConqueror(campaignState, sectorsMap = null) {
  const mastery = campaignState?.nodeMastery || {};
  if (!mastery.abyssal_sovereign?.slain) return false;
  if (sectorsMap && typeof sectorsMap === 'object') {
    const sectors = Object.values(sectorsMap);
    if (sectors.length > 0 && !sectors.every((sec) => sectorCleared(campaignState, sec))) {
      return false;
    }
  }
  return true;
}

export function grandArchivist(campaignState, relicsMap = null) {
  if (!relicsMap || typeof relicsMap !== 'object') return false;
  const allRelicIds = Object.keys(relicsMap);
  if (allRelicIds.length === 0) return false;
  const unlocked = new Set(Array.isArray(campaignState?.unlockedRelics) ? campaignState.unlockedRelics : []);
  return allRelicIds.every((id) => unlocked.has(id));
}

/**
 * Evaluate all multi-sector campaign achievement predicates against `campaignState`
 * and return the list of earned badge IDs present in `badgesMap` (when supplied).
 */
export function evaluateCampaignBadges(
  campaignState,
  {
    sectors = {},
    bosses = {},
    relics = {},
    badges = null
  } = {}
) {
  const mastery = campaignState?.nodeMastery && typeof campaignState.nodeMastery === 'object'
    ? campaignState.nodeMastery
    : {};
  const earned = new Set();

  let anySlain = false;
  let anyShadow = false;
  let anyPure = false;
  let anyMimicSlain = false;

  for (const [bossId, m] of Object.entries(mastery)) {
    if (!m || typeof m !== 'object') continue;
    if (m.slain) {
      anySlain = true;
      if (bosses[bossId]?.isMimic || bosses[bossId]?.aiMode === 'mimic' || bossId === 'mirror_wraith') {
        anyMimicSlain = true;
      }
    }
    if (m.shadow) anyShadow = true;
    if (m.pure) anyPure = true;
  }

  if (anySlain) earned.add('first_slay');
  if (anyShadow) earned.add('first_shadow');
  if (anyPure) earned.add('first_pure');
  if (anyMimicSlain) earned.add('mimic_defeated');

  for (const [sectorId, sector] of Object.entries(sectors || {})) {
    const mapCfg = SECTOR_BADGE_IDS[sectorId];
    if (mapCfg) {
      if (mapCfg.sideCrypt && mastery[mapCfg.sideCrypt.nodeId]?.slain) {
        earned.add(mapCfg.sideCrypt.badgeId);
      }
      if (sectorCleared(campaignState, sector)) {
        if (sectorId === 'abyssal_sanctum') {
          if (cryptConqueror(campaignState, sectors)) earned.add(mapCfg.cleared);
        } else {
          earned.add(mapCfg.cleared);
        }
      }
      if (sectorMaster(campaignState, sector)) {
        earned.add(mapCfg.master);
      }
    }
  }

  if (cryptConqueror(campaignState, sectors)) earned.add('crypt_conqueror');
  if (grandArchivist(campaignState, relics)) earned.add('grand_archivist');
  if (cursedVictor(campaignState)) earned.add('cursed_victor');
  if (cursedPure(campaignState)) earned.add('cursed_pure');
  if (ironLord(campaignState, sectors)) earned.add('iron_lord');

  const list = Array.from(earned);
  if (badges && typeof badges === 'object') {
    return list.filter((id) => Boolean(badges[id]));
  }
  return list;
}

/**
 * Compute progressive Crest visual tier from unlocked badge count.
 * 0-2 -> 'iron', 3-5 -> 'gilded', 6-9 -> 'ashen', 10+ -> 'abyssal'.
 */
export function computeCrestTier(unlockedCount) {
  const count = Number.isFinite(Number(unlockedCount)) ? Math.max(0, Math.floor(Number(unlockedCount))) : 0;
  let tier = CREST_TIERS[0].id;
  for (const entry of CREST_TIERS) {
    if (count >= entry.minBadges) {
      tier = entry.id;
    }
  }
  return tier;
}

export class AchievementBus {
  constructor(saveStore = defaultSaveStore) {
    this._saveStore = saveStore || defaultSaveStore;
    this._listeners = new Set();
    this._externalSinks = new Set();
  }

  /**
   * Return a shallow copy of unlocked badge IDs from persisted campaign state.
   */
  getUnlockedBadges() {
    const state = this._saveStore.loadCampaignState();
    return [...state.unlockedBadges];
  }

  /**
   * Check whether a badge ID has already been unlocked.
   */
  hasBadge(id) {
    if (typeof id !== 'string' || !id.trim()) return false;
    return this.getUnlockedBadges().includes(id.trim());
  }

  /**
   * Compute the current Crest tier from persisted unlocked badge count.
   */
  getCrestTier() {
    return computeCrestTier(this.getUnlockedBadges().length);
  }

  /**
   * Subscribe to newly unlocked badge events. Returns an unsubscribe function.
   */
  onUnlock(cb) {
    if (typeof cb !== 'function') return () => {};
    this._listeners.add(cb);
    return () => {
      this._listeners.delete(cb);
    };
  }

  /**
   * Register an external achievement sink (e.g. Steamworks `activateAchievement`).
   * Sink errors are isolated so they never disrupt local persistence or UI updates.
   * Returns an unsubscribe function.
   */
  registerExternalSink(fn) {
    if (typeof fn !== 'function') return () => {};
    this._externalSinks.add(fn);
    return () => {
      this._externalSinks.delete(fn);
    };
  }

  /**
   * Idempotently unlock a badge by ID.
   * Persists via SaveStore, upgrades `equippedBadgeTier` when thresholds are crossed,
   * and fires `onUnlock` callbacks + external sinks ONLY on the first unlock.
   */
  unlockBadge(id, meta = {}) {
    if (typeof id !== 'string' || !id.trim()) {
      return {
        unlocked: false,
        alreadyUnlocked: false,
        error: 'Invalid badge id'
      };
    }

    const badgeId = id.trim();
    const state = this._saveStore.loadCampaignState();
    const existing = state.unlockedBadges;

    if (existing.includes(badgeId)) {
      return {
        unlocked: false,
        alreadyUnlocked: true,
        id: badgeId,
        totalUnlocked: existing.length,
        tier: computeCrestTier(existing.length),
        tierUp: false
      };
    }

    const prevTier = computeCrestTier(existing.length);
    const nextBadges = [...existing, badgeId];
    const nextTier = computeCrestTier(nextBadges.length);
    const tierUp = nextTier !== prevTier;

    this._saveStore.saveCampaignState({
      unlockedBadges: nextBadges,
      equippedBadgeTier: nextTier
    });

    const event = {
      id: badgeId,
      meta: meta && typeof meta === 'object' ? { ...meta } : {},
      unlockedAt: Date.now(),
      totalUnlocked: nextBadges.length,
      prevTier,
      tier: nextTier,
      tierUp,
      batchIndex: 0,
      batchSize: 1,
      isLastInBatch: true
    };

    for (const listener of [...this._listeners]) {
      try {
        listener(event);
      } catch {
        // Isolate UI listener errors
      }
    }

    for (const sink of [...this._externalSinks]) {
      try {
        sink(badgeId, event);
      } catch {
        // Isolate external sink errors (e.g. Steamworks offline/unavailable)
      }
    }

    return {
      unlocked: true,
      alreadyUnlocked: false,
      ...event
    };
  }

  /**
   * Idempotently unlock multiple badges in a single SaveStore write.
   * Fires `onUnlock` listeners and external sinks only for newly unlocked badges,
   * tagging each event with `batchIndex`, `batchSize`, and `isLastInBatch` so UI
   * listeners can perform one batched refresh instead of N sequential rebuilds.
   */
  unlockBadges(ids, meta = {}) {
    if (!ids || typeof ids[Symbol.iterator] !== 'function') return [];
    const state = this._saveStore.loadCampaignState();
    const existing = state.unlockedBadges;
    const seen = new Set(existing);
    const toUnlock = [];
    for (const raw of ids) {
      if (typeof raw !== 'string') continue;
      const badgeId = raw.trim();
      if (!badgeId || seen.has(badgeId)) continue;
      seen.add(badgeId);
      toUnlock.push(badgeId);
    }
    if (toUnlock.length === 0) return [];

    const prevTier = computeCrestTier(existing.length);
    const nextBadges = [...existing, ...toUnlock];
    const nextTier = computeCrestTier(nextBadges.length);
    const tierUp = nextTier !== prevTier;
    const unlockedAt = Date.now();

    this._saveStore.saveCampaignState({
      unlockedBadges: nextBadges,
      equippedBadgeTier: nextTier
    });

    const events = toUnlock.map((badgeId, idx) => ({
      id: badgeId,
      meta: meta && typeof meta === 'object' ? { ...meta } : {},
      unlockedAt,
      totalUnlocked: nextBadges.length,
      prevTier,
      tier: nextTier,
      tierUp: tierUp && idx === toUnlock.length - 1,
      batchIndex: idx,
      batchSize: toUnlock.length,
      isLastInBatch: idx === toUnlock.length - 1
    }));

    for (const event of events) {
      for (const listener of [...this._listeners]) {
        try {
          listener(event);
        } catch {
          // Isolate UI listener errors
        }
      }
      for (const sink of [...this._externalSinks]) {
        try {
          sink(event.id, event);
        } catch {
          // Isolate external sink errors
        }
      }
    }

    return events.map((event) => ({
      unlocked: true,
      alreadyUnlocked: false,
      ...event
    }));
  }
}

export function createAchievementBus(saveStore) {
  return new AchievementBus(saveStore);
}

export const defaultAchievementBus = new AchievementBus(defaultSaveStore);

export function unlockBadge(id, meta) {
  return defaultAchievementBus.unlockBadge(id, meta);
}

export function getUnlockedBadges() {
  return defaultAchievementBus.getUnlockedBadges();
}

export function onUnlock(cb) {
  return defaultAchievementBus.onUnlock(cb);
}

export function registerExternalSink(fn) {
  return defaultAchievementBus.registerExternalSink(fn);
}
