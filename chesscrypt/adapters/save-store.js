/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chess Crypt — Versioned Save Store Adapter
 *
 * Manages the forward-compatible `chesscrypt_campaign_v1` schema (`schemaVersion: 1`)
 * alongside existing Trainer localStorage keys (`chesscrypt_prefs_v1`,
 * `chesscrypt_stats_v1`, `chesscrypt_active_run_v1`) with strict JSON backup
 * export/import and safe rollback.
 *
 * Designed as a thin storage facade so Phase 4 (Tauri / Steam Cloud) can swap
 * the backing storage without changing any frontend call sites.
 */

export const CAMPAIGN_SCHEMA_VERSION = 1;
export const BACKUP_FORMAT = 'chesscrypt-save-backup';
export const MAX_IMPORT_BYTES = 512 * 1024; // 512 KB safety cap

export const STORAGE_KEYS = Object.freeze({
  prefs: 'chesscrypt_prefs_v1',
  stats: 'chesscrypt_stats_v1',
  activeRun: 'chesscrypt_active_run_v1',
  campaign: 'chesscrypt_campaign_v1'
});

const ALL_KEY_VALUES = Object.freeze(Object.values(STORAGE_KEYS));
const VALID_MODES = new Set(['trainer', 'crypt']);
const VALID_CREST_TIERS = new Set(['iron', 'gilded', 'ashen', 'abyssal']);
const VALID_BOARD_AURAS = new Set(['none', 'gilded', 'ashen', 'abyssal']);
const IMPORT_BOARD_AURAS = new Set(['none', 'auto', 'gilded', 'ashen', 'abyssal']);
const VALID_CURSED_SEALS = new Set(['veil_of_shadows', 'iron_vow']);
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const RELIC_SLOTS = 3;
const MAX_FORESIGHT_CHARGES = 3;

function isPlainObject(val) {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function isSafeKey(k) {
  return typeof k === 'string' && k.length > 0 && !UNSAFE_KEYS.has(k);
}

function deepClone(val) {
  if (val === null || typeof val !== 'object') return val;
  if (Array.isArray(val)) return val.map(deepClone);
  const out = {};
  for (const [k, v] of Object.entries(val)) {
    if (!isSafeKey(k)) continue;
    out[k] = deepClone(v);
  }
  return out;
}

function sanitizeStringList(list, fallback = []) {
  if (!Array.isArray(list)) return [...fallback];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

function sanitizeCountRecord(obj, maxEntries = 32) {
  if (!isPlainObject(obj)) return {};
  const out = {};
  let count = 0;
  for (const [k, v] of Object.entries(obj)) {
    if (count >= maxEntries) break;
    if (!isSafeKey(k) || !k.trim()) continue;
    const n = Number(v);
    if (Number.isFinite(n) && n >= 0) {
      out[k] = Math.floor(n);
      count++;
    }
  }
  return out;
}

function sanitizeNodeMastery(raw) {
  if (!isPlainObject(raw)) return {};
  const out = {};
  for (const [bossId, entry] of Object.entries(raw)) {
    if (!isSafeKey(bossId) || !bossId.trim() || !isPlainObject(entry)) continue;
    const attempts = Number(entry.attempts);
    const bestStreak = Number(entry.bestStreak);
    const rawColor = entry.firstClearColor;
    const firstClearColor = rawColor === 'w' || rawColor === 'b' ? rawColor : null;
    out[bossId] = {
      slain: Boolean(entry.slain),
      shadow: Boolean(entry.shadow),
      pure: Boolean(entry.pure),
      ...(entry.cursed ? { cursed: true } : {}),
      firstClearColor,
      attempts: Number.isFinite(attempts) && attempts > 0 ? Math.floor(attempts) : 0,
      bestStreak: Number.isFinite(bestStreak) && bestStreak > 0 ? Math.floor(bestStreak) : 0
    };
  }
  return out;
}

function sanitizeHabitProfile(raw) {
  const src = isPlainObject(raw) ? raw : {};
  const castleSrc = isPlainObject(src.castleSide) ? src.castleSide : {};
  const nonNegInt = (n) => {
    const v = Number(n);
    return Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0;
  };
  const nonNegNum = (n) => {
    const v = Number(n);
    return Number.isFinite(v) && v >= 0 ? v : 0;
  };
  const rate = Number(src.earlyQueenTradeRate);

  const games = nonNegInt(src.games);
  const sanitized = {
    games,
    openingsW: sanitizeCountRecord(src.openingsW, 24),
    openingsB: sanitizeCountRecord(src.openingsB, 24),
    castleSide: {
      k: Math.min(games, nonNegInt(castleSrc.k)),
      q: Math.min(games, nonNegInt(castleSrc.q)),
      none: Math.min(games, nonNegInt(castleSrc.none))
    },
    avgCastleMove: nonNegNum(src.avgCastleMove),
    earlyQueenTradeRate: Number.isFinite(rate) ? Math.max(0, Math.min(1, rate)) : 0
  };

  // Forward-compatible rolling history window (used by Phase 2B-3 habit-profiler.js)
  if (Array.isArray(src.recent)) {
    sanitized.recent = src.recent
      .filter((item) => isPlainObject(item))
      .slice(-12)
      .map((item) => deepClone(item));
  }
  const aggRate = Number(src.captureAggressionRate);
  if (Number.isFinite(aggRate) && aggRate >= 0 && aggRate <= 1) {
    sanitized.captureAggressionRate = aggRate;
  }

  return sanitized;
}

export function createDefaultCampaignState() {
  return {
    schemaVersion: CAMPAIGN_SCHEMA_VERSION,
    activeMode: 'trainer',
    lastSectorId: 'outer_nave',
    unlockedNodes: ['hollow_pawn', 'crypt_knight'],
    nodeMastery: {},
    flaskMaxCharges: 1,
    foresightMaxCharges: 1,
    unlockedRelics: ['hourglass'],
    equippedRelics: ['hourglass', null, null],
    equippedCursedSeal: null,
    cursedWins: 0,
    cursedPureWins: 0,
    cursedSealWins: {
      veil_of_shadows: 0,
      iron_vow: 0
    },
    ironVowLordsSlain: [],
    unlockedCosmetics: ['pieces_classic', 'board_obsidian'],
    equippedCosmetics: {
      pieces: 'pieces_classic',
      board: 'board_obsidian',
      aura: 'none',
      vfx: 'default'
    },
    unlockedBadges: [],
    equippedBadgeTier: 'iron',
    habitProfile: {
      games: 0,
      openingsW: {},
      openingsB: {},
      castleSide: { k: 0, q: 0, none: 0 },
      avgCastleMove: 0,
      earlyQueenTradeRate: 0
    },
    activeCryptRun: null
  };
}

export function sanitizeCampaignState(raw) {
  const def = createDefaultCampaignState();
  const src = isPlainObject(raw) ? raw : {};

  const activeMode = VALID_MODES.has(src.activeMode) ? src.activeMode : def.activeMode;
  const lastSectorId =
    typeof src.lastSectorId === 'string' && src.lastSectorId.trim()
      ? src.lastSectorId.trim()
      : def.lastSectorId;

  const unlockedNodes = Array.isArray(src.unlockedNodes)
    ? sanitizeStringList(src.unlockedNodes, def.unlockedNodes)
    : [...def.unlockedNodes];

  const flaskRaw = Number(src.flaskMaxCharges);
  const flaskMaxCharges =
    Number.isFinite(flaskRaw) && flaskRaw >= 1 && flaskRaw <= 6
      ? Math.floor(flaskRaw)
      : def.flaskMaxCharges;

  const foresightRaw = Number(src.foresightMaxCharges);
  const foresightMaxCharges =
    Number.isFinite(foresightRaw) && foresightRaw >= 1 && foresightRaw <= MAX_FORESIGHT_CHARGES
      ? Math.floor(foresightRaw)
      : def.foresightMaxCharges;

  const unlockedRelics = Array.isArray(src.unlockedRelics)
    ? sanitizeStringList(src.unlockedRelics, def.unlockedRelics)
    : [...def.unlockedRelics];

  let equippedRelics;
  if (Array.isArray(src.equippedRelics)) {
    equippedRelics = [];
    for (let i = 0; i < RELIC_SLOTS; i++) {
      const slot = src.equippedRelics[i];
      const cleanSlot = typeof slot === 'string' && slot.trim() ? slot.trim() : null;
      // Cursed Seals belong strictly to `equippedCursedSeal`, never the 3 regular Relic slots
      equippedRelics.push(cleanSlot && !VALID_CURSED_SEALS.has(cleanSlot) ? cleanSlot : null);
    }
  } else {
    equippedRelics = [...def.equippedRelics];
  }

  const rawSeal = typeof src.equippedCursedSeal === 'string' ? src.equippedCursedSeal.trim() : '';
  const equippedCursedSeal =
    VALID_CURSED_SEALS.has(rawSeal) && unlockedRelics.includes(rawSeal)
      ? rawSeal
      : null;

  const cursedWinsRaw = Number(src.cursedWins);
  const cursedWins = Number.isFinite(cursedWinsRaw) && cursedWinsRaw >= 0
    ? Math.floor(cursedWinsRaw)
    : 0;

  const cursedPureWinsRaw = Number(src.cursedPureWins);
  const cursedPureWins = Number.isFinite(cursedPureWinsRaw) && cursedPureWinsRaw >= 0
    ? Math.floor(cursedPureWinsRaw)
    : 0;

  const sealWinsSrc = isPlainObject(src.cursedSealWins) ? src.cursedSealWins : {};
  const nonNegInt = (n) => {
    const v = Number(n);
    return Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0;
  };
  const cursedSealWins = {
    veil_of_shadows: nonNegInt(sealWinsSrc.veil_of_shadows),
    iron_vow: nonNegInt(sealWinsSrc.iron_vow)
  };

  const ironVowLordsSlain = Array.isArray(src.ironVowLordsSlain)
    ? sanitizeStringList(src.ironVowLordsSlain, [])
    : [];

  const unlockedCosmetics = Array.isArray(src.unlockedCosmetics)
    ? sanitizeStringList(src.unlockedCosmetics, def.unlockedCosmetics)
    : [...def.unlockedCosmetics];

  const eqCos = isPlainObject(src.equippedCosmetics) ? src.equippedCosmetics : {};
  const equippedCosmetics = {
    pieces:
      typeof eqCos.pieces === 'string' && eqCos.pieces.trim()
        ? eqCos.pieces.trim()
        : def.equippedCosmetics.pieces,
    board:
      typeof eqCos.board === 'string' && eqCos.board.trim()
        ? eqCos.board.trim()
        : def.equippedCosmetics.board,
    aura:
      typeof eqCos.aura === 'string' && VALID_BOARD_AURAS.has(eqCos.aura.trim())
        ? eqCos.aura.trim()
        : def.equippedCosmetics.aura,
    vfx:
      typeof eqCos.vfx === 'string' && eqCos.vfx.trim()
        ? eqCos.vfx.trim()
        : def.equippedCosmetics.vfx
  };

  const unlockedBadges = Array.isArray(src.unlockedBadges)
    ? sanitizeStringList(src.unlockedBadges, [])
    : [];

  const equippedBadgeTier = VALID_CREST_TIERS.has(src.equippedBadgeTier)
    ? src.equippedBadgeTier
    : def.equippedBadgeTier;

  const activeCryptRun = isPlainObject(src.activeCryptRun) ? deepClone(src.activeCryptRun) : null;

  return {
    schemaVersion: CAMPAIGN_SCHEMA_VERSION,
    activeMode,
    lastSectorId,
    unlockedNodes,
    nodeMastery: sanitizeNodeMastery(src.nodeMastery),
    flaskMaxCharges,
    foresightMaxCharges,
    unlockedRelics,
    equippedRelics,
    equippedCursedSeal,
    cursedWins,
    cursedPureWins,
    cursedSealWins,
    ironVowLordsSlain,
    unlockedCosmetics,
    equippedCosmetics,
    unlockedBadges,
    equippedBadgeTier,
    habitProfile: sanitizeHabitProfile(src.habitProfile),
    activeCryptRun
  };
}

/**
 * Strict validator for imported campaign payloads (rejects wrong types/versions
 * before sanitizeCampaignState fills optional defaults).
 */
function validateStrictCampaignPayload(payload) {
  if (!isPlainObject(payload)) {
    return 'Campaign payload must be a JSON object';
  }
  if (payload.schemaVersion !== CAMPAIGN_SCHEMA_VERSION) {
    return `Unsupported campaign schemaVersion: ${String(payload.schemaVersion)}`;
  }
  if (payload.activeMode !== undefined && !VALID_MODES.has(payload.activeMode)) {
    return `Invalid activeMode: ${String(payload.activeMode)}`;
  }
  if (payload.lastSectorId !== undefined && (typeof payload.lastSectorId !== 'string' || !payload.lastSectorId.trim())) {
    return 'Invalid lastSectorId';
  }
  if (payload.unlockedNodes !== undefined && (!Array.isArray(payload.unlockedNodes) || payload.unlockedNodes.some((x) => typeof x !== 'string'))) {
    return 'Invalid unlockedNodes';
  }
  if (payload.nodeMastery !== undefined && !isPlainObject(payload.nodeMastery)) {
    return 'Invalid nodeMastery';
  }
  if (payload.flaskMaxCharges !== undefined && (!Number.isInteger(payload.flaskMaxCharges) || payload.flaskMaxCharges < 1 || payload.flaskMaxCharges > 6)) {
    return 'Invalid flaskMaxCharges';
  }
  if (
    payload.foresightMaxCharges !== undefined &&
    (!Number.isInteger(payload.foresightMaxCharges) ||
      payload.foresightMaxCharges < 1 ||
      payload.foresightMaxCharges > MAX_FORESIGHT_CHARGES)
  ) {
    return 'Invalid foresightMaxCharges';
  }
  if (payload.unlockedRelics !== undefined && (!Array.isArray(payload.unlockedRelics) || payload.unlockedRelics.some((x) => typeof x !== 'string'))) {
    return 'Invalid unlockedRelics';
  }
  if (
    payload.equippedRelics !== undefined &&
    (!Array.isArray(payload.equippedRelics) ||
      payload.equippedRelics.length > RELIC_SLOTS ||
      payload.equippedRelics.some((x) => x !== null && typeof x !== 'string'))
  ) {
    return 'Invalid equippedRelics';
  }
  if (
    payload.equippedCursedSeal !== undefined &&
    payload.equippedCursedSeal !== null &&
    (typeof payload.equippedCursedSeal !== 'string' || !VALID_CURSED_SEALS.has(payload.equippedCursedSeal))
  ) {
    return 'Invalid equippedCursedSeal';
  }
  if (payload.cursedWins !== undefined && (!Number.isInteger(payload.cursedWins) || payload.cursedWins < 0)) {
    return 'Invalid cursedWins';
  }
  if (payload.cursedPureWins !== undefined && (!Number.isInteger(payload.cursedPureWins) || payload.cursedPureWins < 0)) {
    return 'Invalid cursedPureWins';
  }
  if (payload.cursedSealWins !== undefined && !isPlainObject(payload.cursedSealWins)) {
    return 'Invalid cursedSealWins';
  }
  if (payload.ironVowLordsSlain !== undefined && (!Array.isArray(payload.ironVowLordsSlain) || payload.ironVowLordsSlain.some((x) => typeof x !== 'string'))) {
    return 'Invalid ironVowLordsSlain';
  }
  if (payload.unlockedCosmetics !== undefined && (!Array.isArray(payload.unlockedCosmetics) || payload.unlockedCosmetics.some((x) => typeof x !== 'string'))) {
    return 'Invalid unlockedCosmetics';
  }
  if (payload.equippedCosmetics !== undefined) {
    if (!isPlainObject(payload.equippedCosmetics)) {
      return 'Invalid equippedCosmetics';
    }
    if (
      payload.equippedCosmetics.aura !== undefined &&
      (typeof payload.equippedCosmetics.aura !== 'string' || !IMPORT_BOARD_AURAS.has(payload.equippedCosmetics.aura))
    ) {
      return 'Invalid equippedCosmetics.aura';
    }
    if (
      payload.equippedCosmetics.epithet !== undefined &&
      payload.equippedCosmetics.epithet !== null &&
      typeof payload.equippedCosmetics.epithet !== 'string'
    ) {
      return 'Invalid equippedCosmetics.epithet';
    }
  }
  if (payload.unlockedBadges !== undefined && (!Array.isArray(payload.unlockedBadges) || payload.unlockedBadges.some((x) => typeof x !== 'string'))) {
    return 'Invalid unlockedBadges';
  }
  if (payload.equippedBadgeTier !== undefined && !VALID_CREST_TIERS.has(payload.equippedBadgeTier)) {
    return 'Invalid equippedBadgeTier';
  }
  if (payload.habitProfile !== undefined && !isPlainObject(payload.habitProfile)) {
    return 'Invalid habitProfile';
  }
  if (payload.activeCryptRun !== undefined && payload.activeCryptRun !== null && !isPlainObject(payload.activeCryptRun)) {
    return 'Invalid activeCryptRun';
  }
  return null;
}

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      map.set(k, String(v));
    },
    removeItem: (k) => {
      map.delete(k);
    }
  };
}

function resolveDefaultStorage() {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Restricted storage environment
  }
  return createMemoryStorage();
}

export class SaveStore {
  constructor(storage = null) {
    this._storage = storage || resolveDefaultStorage();
    this._cachedRaw = undefined;
    this._cachedState = null;
    this._lastWriteError = null;
  }

  _invalidateCache() {
    this._cachedRaw = undefined;
    this._cachedState = null;
  }

  _handleStorageWriteError(err, key) {
    this._lastWriteError = err || null;
    try {
      const isQuota =
        err?.name === 'QuotaExceededError' ||
        err?.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
        err?.code === 22 ||
        err?.code === 1014;
      if (typeof console !== 'undefined' && typeof console.warn === 'function') {
        console.warn(
          isQuota
            ? `[SaveStore] Storage quota exceeded writing ${key}; continuing in memory.`
            : `[SaveStore] Storage write failed for ${key}:`,
          err?.message || err
        );
      }
    } catch {
      // Never let logging throw
    }
  }

  _readRaw(key) {
    try {
      return this._storage.getItem(key);
    } catch {
      return null;
    }
  }

  _writeRaw(key, value) {
    this._storage.setItem(key, value);
  }

  _removeRaw(key) {
    this._storage.removeItem(key);
  }

  _readJsonObject(key) {
    const raw = this._readRaw(key);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      return isPlainObject(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  /**
   * Load and sanitize `chesscrypt_campaign_v1`. Never mutates Trainer keys.
   * Uses a raw-string-keyed read cache so repeated reads skip JSON.parse &
   * sanitization while remaining 100% immune to direct localStorage mutations.
   */
  loadCampaignState() {
    const raw = this._readRaw(STORAGE_KEYS.campaign);
    if (raw === this._cachedRaw && this._cachedState) {
      return deepClone(this._cachedState);
    }
    let parsed = null;
    if (raw) {
      try {
        const obj = JSON.parse(raw);
        if (isPlainObject(obj)) parsed = obj;
      } catch {
        parsed = null;
      }
    }
    const sanitized = sanitizeCampaignState(parsed);
    this._cachedRaw = raw;
    this._cachedState = sanitized;
    return deepClone(sanitized);
  }

  /**
   * Merge a partial patch (or updater function `(current) => next`) into
   * `chesscrypt_campaign_v1` and persist it. Never mutates Trainer keys.
   */
  saveCampaignState(patch) {
    const current = this.loadCampaignState();
    let merged;
    if (typeof patch === 'function') {
      const produced = patch(deepClone(current));
      merged = isPlainObject(produced) ? produced : current;
    } else if (isPlainObject(patch)) {
      merged = { ...current, ...patch };
    } else {
      merged = current;
    }

    const next = sanitizeCampaignState(merged);
    const serialized = JSON.stringify(next);
    try {
      this._writeRaw(STORAGE_KEYS.campaign, serialized);
      this._cachedRaw = serialized;
      this._cachedState = next;
      this._lastWriteError = null;
    } catch (err) {
      this._invalidateCache();
      this._handleStorageWriteError(err, STORAGE_KEYS.campaign);
    }
    return deepClone(next);
  }

  /**
   * Reset ONLY `chesscrypt_campaign_v1` back to schema defaults.
   * Existing Trainer keys (`prefs`, `stats`, `activeRun`) are untouched.
   */
  resetCampaignState() {
    const fresh = createDefaultCampaignState();
    const serialized = JSON.stringify(fresh);
    try {
      this._writeRaw(STORAGE_KEYS.campaign, serialized);
      this._cachedRaw = serialized;
      this._cachedState = fresh;
      this._lastWriteError = null;
    } catch (err) {
      this._invalidateCache();
      this._handleStorageWriteError(err, STORAGE_KEYS.campaign);
    }
    return deepClone(fresh);
  }

  /**
   * Export campaign + all existing Trainer save keys as a single versioned JSON string.
   * Existing Trainer keys are serialized verbatim without mutation.
   */
  exportAllSavesJson() {
    const payload = {
      format: BACKUP_FORMAT,
      schemaVersion: CAMPAIGN_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      keys: {
        [STORAGE_KEYS.campaign]: this.loadCampaignState(),
        [STORAGE_KEYS.prefs]: this._readJsonObject(STORAGE_KEYS.prefs),
        [STORAGE_KEYS.stats]: this._readJsonObject(STORAGE_KEYS.stats),
        [STORAGE_KEYS.activeRun]: this._readJsonObject(STORAGE_KEYS.activeRun)
      }
    };
    return JSON.stringify(payload, null, 2);
  }

  /**
   * Strictly validate and import a save backup JSON string.
   * Performs atomic rollback of all keys if validation or storage writing fails.
   * Never drops existing Trainer keys when a backup omits them.
   */
  importAllSavesJson(jsonStr) {
    if (typeof jsonStr !== 'string' || !jsonStr.trim()) {
      return { ok: false, errorCode: 'empty', error: 'Empty save backup payload' };
    }
    if (jsonStr.length > MAX_IMPORT_BYTES) {
      return { ok: false, errorCode: 'tooLarge', error: 'Save backup exceeds maximum allowed size' };
    }

    let parsed;
    try {
      parsed = JSON.parse(jsonStr);
    } catch {
      return { ok: false, errorCode: 'malformedJson', error: 'Malformed JSON' };
    }

    if (!isPlainObject(parsed)) {
      return { ok: false, errorCode: 'invalidFormat', error: 'Backup root must be a JSON object' };
    }
    if (parsed.format !== BACKUP_FORMAT) {
      return { ok: false, errorCode: 'invalidFormat', error: 'Unrecognized backup format' };
    }
    if (parsed.schemaVersion !== CAMPAIGN_SCHEMA_VERSION) {
      return { ok: false, errorCode: 'unsupportedVersion', error: `Unsupported backup schemaVersion: ${String(parsed.schemaVersion)}` };
    }
    if (!isPlainObject(parsed.keys)) {
      return { ok: false, errorCode: 'invalidSchema', error: 'Backup is missing keys object' };
    }

    const allowedKeys = new Set(ALL_KEY_VALUES);
    const presentKeys = Object.keys(parsed.keys);
    if (presentKeys.length === 0) {
      return { ok: false, errorCode: 'empty', error: 'Backup contains no save keys' };
    }
    for (const k of presentKeys) {
      if (!allowedKeys.has(k)) {
        return { ok: false, errorCode: 'invalidSchema', error: `Unexpected save key: ${k}` };
      }
    }

    // Validate every provided key BEFORE mutating storage
    const plannedWrites = [];

    if (parsed.keys[STORAGE_KEYS.campaign] !== undefined && parsed.keys[STORAGE_KEYS.campaign] !== null) {
      const err = validateStrictCampaignPayload(parsed.keys[STORAGE_KEYS.campaign]);
      if (err) return { ok: false, errorCode: 'invalidSchema', error: err };
      const sanitizedCampaign = sanitizeCampaignState(parsed.keys[STORAGE_KEYS.campaign]);
      plannedWrites.push([STORAGE_KEYS.campaign, JSON.stringify(sanitizedCampaign)]);
    }

    for (const trainerKey of [STORAGE_KEYS.prefs, STORAGE_KEYS.stats, STORAGE_KEYS.activeRun]) {
      const val = parsed.keys[trainerKey];
      if (val === undefined || val === null) {
        continue; // Preserve existing Trainer saves when absent/null in backup
      }
      if (!isPlainObject(val)) {
        return { ok: false, errorCode: 'invalidSchema', error: `Invalid payload for ${trainerKey}` };
      }
      plannedWrites.push([trainerKey, JSON.stringify(deepClone(val))]);
    }

    if (plannedWrites.length === 0) {
      return { ok: false, errorCode: 'empty', error: 'Backup contains no restorable data' };
    }

    // Snapshot previous raw values for guaranteed atomic rollback
    const snapshot = new Map();
    for (const key of ALL_KEY_VALUES) {
      snapshot.set(key, this._readRaw(key));
    }

    try {
      for (const [key, serialized] of plannedWrites) {
        this._writeRaw(key, serialized);
      }
      this._invalidateCache();
    } catch (err) {
      // Roll back every key to exact pre-import state
      for (const [key, prevVal] of snapshot.entries()) {
        try {
          if (prevVal === null || prevVal === undefined) {
            this._removeRaw(key);
          } else {
            this._writeRaw(key, prevVal);
          }
        } catch {
          // Best-effort rollback
        }
      }
      this._invalidateCache();
      this._handleStorageWriteError(err, STORAGE_KEYS.campaign);
      return {
        ok: false,
        errorCode: 'storageWriteFailed',
        error: err?.message ? `Storage write failed: ${err.message}` : 'Storage write failed'
      };
    }

    return {
      ok: true,
      restoredKeys: plannedWrites.map(([k]) => k),
      campaign: this.loadCampaignState()
    };
  }
}

export function createSaveStore(storage) {
  return new SaveStore(storage);
}

export const defaultSaveStore = new SaveStore();

export function loadCampaignState() {
  return defaultSaveStore.loadCampaignState();
}

export function saveCampaignState(patch) {
  return defaultSaveStore.saveCampaignState(patch);
}

export function resetCampaignState() {
  return defaultSaveStore.resetCampaignState();
}

export function exportAllSavesJson() {
  return defaultSaveStore.exportAllSavesJson();
}

export function importAllSavesJson(jsonStr) {
  return defaultSaveStore.importAllSavesJson(jsonStr);
}
