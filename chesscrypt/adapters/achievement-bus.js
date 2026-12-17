/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chess Crypt — Achievement & Milestone Badge Bus Adapter
 *
 * Persists unlocked milestone badges via `save-store.js`, computes progressive
 * Crest tier upgrades (`iron` -> `gilded` -> `ashen` -> `abyssal`), notifies UI
 * listeners on first-time unlocks, and exposes a clean Steamworks-ready external
 * sink hook (`registerExternalSink(fn)`) for Phase 4 desktop builds.
 */

import { defaultSaveStore } from './save-store.js?v=3';

export const CREST_TIERS = Object.freeze([
  Object.freeze({ id: 'iron', minBadges: 0 }),
  Object.freeze({ id: 'gilded', minBadges: 3 }),
  Object.freeze({ id: 'ashen', minBadges: 6 }),
  Object.freeze({ id: 'abyssal', minBadges: 10 })
]);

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
      tierUp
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
