/**
 * Doggos — Streamlined Mobile-First App Controller
 * Unlimited incremental progression (Level 1 -> ∞), Instant Mid-Game State Persistence,
 * Zero "Level 1" Flash, Lazy Worker Prefetch, Solver Hint, Seed Lock/Share, & iOS PWA Support.
 */

import {
  MAX_COLORS,
  SOLVER_BUDGET,
  getCampaignStageSpec,
} from '../engine/config.js?v=11';
import {
  formatSeedCode,
  parseSeedCode,
} from '../engine/rng.js?v=11';
import {
  createGameState,
  dispatchDog,
  inspectDogAction,
  findFreeVisualBaySlot,
  settleSnapshot,
  getLegalMoves,
} from '../engine/sim.js?v=11';
import { solveFromState } from '../engine/solver.js?v=11';
import {
  getBreedStyle,
  SoundEngine,
} from './svgTheme.js?v=11';
import { DoggosRenderer } from './render.js?v=11';

const STORAGE_KEY = 'doggos_save_v1';
const ACTIVE_LEVEL_KEY = 'doggos_active_level_v1';
const ACTIVE_STATE_KEY = 'doggos_active_state_v1';
const LEGACY_SESSION_KEY = 'doggos_active_session_v1';
const SESSION_SCHEMA_VERSION = 2;
const SESSION_SAVE_DEBOUNCE_MS = 750;
const WORKER_IDLE_TERMINATE_MS = 10000;
const MAX_LEVEL = 999999;
const MAX_LOCAL_CACHE = 8;
const SUPPORTS_HAPTICS = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';

function clampLevelNumber(raw) {
  const n = parseInt(raw, 10);
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(MAX_LEVEL, Math.floor(n));
}

const DEFAULT_SAVE = {
  currentLevel: 1,
  lockedSeed: null, // Optional user-locked custom seed (numeric) for replay/sharing
  soundEnabled: false, // Off by default
  speedMultiplier: 1, // 1 = relaxed, 2 = fast
  batterySaver: false,
  reducedMotion: false,
  hapticsEnabled: true,
  totalWins: 0,
};

function loadSave() {
  const prefersReduced = Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SAVE, reducedMotion: prefersReduced };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return { ...DEFAULT_SAVE, reducedMotion: prefersReduced };
    }
    return {
      currentLevel: clampLevelNumber(parsed.currentLevel),
      lockedSeed: typeof parsed.lockedSeed === 'number' && Number.isFinite(parsed.lockedSeed) && parsed.lockedSeed > 0
        ? (parsed.lockedSeed >>> 0)
        : null,
      soundEnabled: Boolean(parsed.soundEnabled),
      speedMultiplier: parsed.speedMultiplier === 2 ? 2 : 1,
      batterySaver: Boolean(parsed.batterySaver),
      reducedMotion: typeof parsed.reducedMotion === 'boolean' ? parsed.reducedMotion : prefersReduced,
      hapticsEnabled: typeof parsed.hapticsEnabled === 'boolean' ? parsed.hapticsEnabled : true,
      totalWins: Number.isInteger(parsed.totalWins) && parsed.totalWins >= 0 ? parsed.totalWins : 0,
    };
  } catch (_) {
    return { ...DEFAULT_SAVE, reducedMotion: prefersReduced };
  }
}

function persistSave(save) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch (_) {
    // Private browsing or quota unavailable — fail silently
  }
}

/**
 * Store immutable level geometry ONCE per mounted stage (~13 KB on Mega Packs) so mid-game
 * progress saves never re-serialize static queues or kennel layouts.
 */
function saveActiveLevel(level, customSeed) {
  if (!level) return;
  try {
    const payload = {
      v: SESSION_SCHEMA_VERSION,
      levelNumber: level.levelNumber,
      customSeed: customSeed ?? null,
      seed: level.seed,
      level,
    };
    window.localStorage.setItem(ACTIVE_LEVEL_KEY, JSON.stringify(payload));
  } catch (_) {
    // Fail silently if storage is restricted
  }
}

/**
 * Serialize ONLY the tiny (~1 KB) mutable mid-game progress for instant reload hydration.
 */
function saveActiveState(level, state, customSeed) {
  if (!level || !state || state.status !== 'PLAYING') return;
  try {
    const payload = {
      v: SESSION_SCHEMA_VERSION,
      levelNumber: level.levelNumber,
      customSeed: customSeed ?? null,
      seed: level.seed,
      state: {
        dispatched: Array.from(state.dispatched),
        bays: state.bays.map((b) => ({
          dogId: b.dogId,
          color: b.color,
          capacity: b.capacity,
          filled: b.filled,
          dockOrder: b.dockOrder,
          slotIndex: b.slotIndex,
          isBoss: Boolean(b.isBoss),
          isKey: Boolean(b.isKey),
        })),
        ring: state.ring,
        ringOccupancy: state.ringOccupancy,
        leftIdx: state.leftIdx,
        rightIdx: state.rightIdx,
        nextQueueTurn: state.nextQueueTurn,
        nextDockOrder: state.nextDockOrder,
        unlockedKeyIds: Array.from(state.unlockedKeyIds),
        completedDogs: state.completedDogs,
        movesMade: state.movesMade,
        peakBayUsage: state.peakBayUsage,
        status: state.status,
      },
    };
    window.localStorage.setItem(ACTIVE_STATE_KEY, JSON.stringify(payload));
  } catch (_) {
    // Fail silently if storage is restricted
  }
}

function clearActiveSession() {
  try {
    window.localStorage.removeItem(ACTIVE_STATE_KEY);
    window.localStorage.removeItem(ACTIVE_LEVEL_KEY);
    window.localStorage.removeItem(LEGACY_SESSION_KEY);
  } catch (_) {}
}

function validateAndHydrateSession(lv, st) {
  if (
    !lv ||
    !st ||
    st.status !== 'PLAYING' ||
    !Number.isInteger(lv.rows) || lv.rows < 1 || lv.rows > 12 ||
    !Number.isInteger(lv.cols) || lv.cols < 1 || lv.cols > 12 ||
    !Number.isInteger(lv.maxBays) || lv.maxBays < 1 || lv.maxBays > 8 ||
    !Number.isInteger(lv.ringCapacity) || lv.ringCapacity < 1 || lv.ringCapacity > 64 ||
    !Array.isArray(lv.dogs) || lv.dogs.length === 0 ||
    !Array.isArray(lv.leftQueue) ||
    !Array.isArray(lv.rightQueue) ||
    !Array.isArray(st.dispatched) ||
    st.dispatched.length !== lv.dogs.length ||
    !Array.isArray(st.ring) ||
    st.ring.length !== lv.ringCapacity ||
    !Array.isArray(st.bays) ||
    st.bays.length > lv.maxBays ||
    !Number.isInteger(st.leftIdx) || st.leftIdx < 0 || st.leftIdx > lv.leftQueue.length ||
    !Number.isInteger(st.rightIdx) || st.rightIdx < 0 || st.rightIdx > lv.rightQueue.length ||
    !Number.isInteger(st.ringOccupancy) || st.ringOccupancy < 0 || st.ringOccupancy > lv.ringCapacity
  ) {
    return null;
  }

  for (let i = 0; i < lv.dogs.length; i++) {
    const d = lv.dogs[i];
    if (
      !d ||
      !Number.isInteger(d.id) ||
      !Number.isInteger(d.color) ||
      !Number.isInteger(d.capacity) || d.capacity <= 0 ||
      !Array.isArray(d.cells) || d.cells.length === 0
    ) {
      return null;
    }
  }

  for (let i = 0; i < st.bays.length; i++) {
    const b = st.bays[i];
    if (
      !b ||
      !Number.isInteger(b.dogId) ||
      !Number.isInteger(b.color) ||
      !Number.isInteger(b.capacity) || b.capacity <= 0 ||
      !Number.isInteger(b.filled) || b.filled < 0 || b.filled > b.capacity ||
      !Number.isInteger(b.slotIndex) || b.slotIndex < 0 || b.slotIndex >= lv.maxBays
    ) {
      return null;
    }
  }

  const hydratedState = {
    level: lv,
    dispatched: Uint8Array.from(st.dispatched),
    bays: st.bays,
    ring: st.ring,
    ringOccupancy: st.ringOccupancy,
    leftIdx: st.leftIdx,
    rightIdx: st.rightIdx,
    nextQueueTurn: st.nextQueueTurn,
    nextDockOrder: st.nextDockOrder,
    unlockedKeyIds: new Set(Array.isArray(st.unlockedKeyIds) ? st.unlockedKeyIds : []),
    completedDogs: st.completedDogs || 0,
    movesMade: st.movesMade || 0,
    peakBayUsage: st.peakBayUsage || 0,
    status: 'PLAYING',
  };

  return { level: lv, state: hydratedState };
}

/**
 * Hydrate active mid-game session synchronously if it matches `req` and passes schema validation.
 * Supports split static-level/mutable-state keys with automatic migration from legacy single key.
 */
function loadActiveSession(req) {
  const reqLevel = clampLevelNumber(req.levelNumber);
  const reqSeed = req.customSeed ?? null;

  try {
    const rawLevel = window.localStorage.getItem(ACTIVE_LEVEL_KEY);
    const rawState = window.localStorage.getItem(ACTIVE_STATE_KEY);
    if (rawLevel && rawState) {
      const lvData = JSON.parse(rawLevel);
      const stData = JSON.parse(rawState);
      if (
        lvData && stData &&
        lvData.v === SESSION_SCHEMA_VERSION &&
        stData.v === SESSION_SCHEMA_VERSION &&
        lvData.levelNumber === reqLevel &&
        stData.levelNumber === reqLevel &&
        (lvData.customSeed ?? null) === reqSeed &&
        (stData.customSeed ?? null) === reqSeed &&
        lvData.level &&
        lvData.level.seed === stData.seed
      ) {
        const hydrated = validateAndHydrateSession(lvData.level, stData.state);
        if (hydrated) return hydrated;
      }
    }
  } catch (_) {}

  // Seamless one-time migration from legacy single-key session cache
  try {
    const rawLegacy = window.localStorage.getItem(LEGACY_SESSION_KEY);
    if (!rawLegacy) return null;
    const data = JSON.parse(rawLegacy);
    if (!data || data.v !== SESSION_SCHEMA_VERSION) return null;
    if (data.levelNumber !== reqLevel || (data.customSeed ?? null) !== reqSeed) return null;

    const hydrated = validateAndHydrateSession(data.level, data.state);
    if (!hydrated) return null;

    saveActiveLevel(hydrated.level, reqSeed);
    saveActiveState(hydrated.level, hydrated.state, reqSeed);
    window.localStorage.removeItem(LEGACY_SESSION_KEY);
    return hydrated;
  } catch (_) {
    return null;
  }
}

const HAPTIC_PRESETS = {
  tap: { priority: 1, pattern: 7, reducedPattern: 7, cooldownMs: 75 },
  unlock: { priority: 2, pattern: [9, 28, 11], reducedPattern: 8, cooldownMs: 120 },
  toggleOn: { priority: 2, pattern: 8, reducedPattern: 8, cooldownMs: 60 },
  win: { priority: 3, pattern: [12, 34, 18], reducedPattern: 8, cooldownMs: 0 },
};

/**
 * Priority-gated, cooldown-coalesced mobile haptics engine (Android Chrome; no-op on iOS/desktop).
 * Prevents overlapping motor buzz and never lets rapid taps clobber unlock/win patterns.
 */
class HapticEngine {
  constructor() {
    this.lastAtMs = 0;
    this.activeUntilMs = 0;
    this.activePriority = 0;
  }

  trigger(kind, { enabled, batterySaver, reducedMotion }) {
    if (!SUPPORTS_HAPTICS || !enabled || batterySaver) return;
    const preset = HAPTIC_PRESETS[kind];
    if (!preset) return;

    const now = performance.now();
    if (preset.priority < this.activePriority && now < this.activeUntilMs) {
      return;
    }
    if (preset.priority <= this.activePriority && preset.cooldownMs > 0 && (now - this.lastAtMs) < preset.cooldownMs) {
      return;
    }

    const pat = reducedMotion ? preset.reducedPattern : preset.pattern;
    const durMs = Array.isArray(pat)
      ? pat.reduce((acc, n) => acc + n, 0)
      : pat;

    try {
      navigator.vibrate(pat);
      this.lastAtMs = now;
      this.activePriority = preset.priority;
      this.activeUntilMs = now + durMs;
    } catch (_) {}
  }

  cancel() {
    this.activeUntilMs = 0;
    this.activePriority = 0;
    if (!SUPPORTS_HAPTICS) return;
    try {
      navigator.vibrate(0);
    } catch (_) {}
  }
}

/**
 * Lazy Worker bridge with auto-termination & on-demand dynamic-import fallback
 * (zero main-thread generator parse on boot, zero idle worker RAM residency!).
 */
class LevelLoader {
  constructor() {
    this.worker = null;
    this.workerFailed = false;
    this.pending = new Map();
    this.nextId = 1;
    this.localCache = new Map();
    this.prefetchTimer = null;
    this.pendingPrefetchKey = null;
    this.inFlightPrefetchKey = null;
    this.idleTerminateTimer = null;
  }

  _clearIdleTerminateTimer() {
    if (this.idleTerminateTimer !== null) {
      clearTimeout(this.idleTerminateTimer);
      this.idleTerminateTimer = null;
    }
  }

  _scheduleWorkerTerminate() {
    this._clearIdleTerminateTimer();
    if (!this.worker || this.pending.size > 0 || this.inFlightPrefetchKey !== null) return;
    this.idleTerminateTimer = setTimeout(() => {
      this.idleTerminateTimer = null;
      this.terminateIfIdle();
    }, WORKER_IDLE_TERMINATE_MS);
  }

  terminateIfIdle(forceCancelPrefetch = false) {
    this._clearIdleTerminateTimer();
    if (!this.worker) return;
    if (this.pending.size > 0) return;
    if (!forceCancelPrefetch && this.inFlightPrefetchKey !== null) return;
    try {
      this.worker.terminate();
    } catch (_) {}
    this.worker = null;
    this.inFlightPrefetchKey = null;
  }

  _ensureWorker() {
    if (this.worker || this.workerFailed) return this.worker;
    try {
      if (typeof Worker !== 'undefined' && window.location.protocol !== 'file:') {
        this.worker = new Worker('./src/engine/worker.js?v=11', { type: 'module' });
        this.worker.onmessage = (e) => {
          const msg = e.data || {};
          if (msg.type === 'PREFETCH_READY') {
            if (msg.key && msg.result) {
              this._setCache(msg.key, msg.result);
            }
            if (this.inFlightPrefetchKey === msg.key) {
              this.inFlightPrefetchKey = null;
            }
            this._scheduleWorkerTerminate();
            return;
          }
          const entry = this.pending.get(msg.requestId);
          if (!entry) {
            if (msg.type === 'ERROR') {
              this.inFlightPrefetchKey = null;
              this._scheduleWorkerTerminate();
            }
            return;
          }
          this.pending.delete(msg.requestId);
          if (msg.type === 'LEVEL_READY') {
            entry.resolve(msg.result);
          } else {
            entry.reject(new Error(msg.message || 'Worker error'));
          }
          this._scheduleWorkerTerminate();
        };
        this.worker.onerror = () => {
          this._clearIdleTerminateTimer();
          this.inFlightPrefetchKey = null;
          if (this.worker) {
            try { this.worker.terminate(); } catch (_) {}
          }
          this.worker = null;
          this.workerFailed = true;
          for (const [, entry] of this.pending.entries()) {
            entry.fallback();
          }
          this.pending.clear();
        };
      } else {
        this.workerFailed = true;
      }
    } catch (_) {
      this.worker = null;
      this.workerFailed = true;
    }
    return this.worker;
  }

  _key(req) {
    return `campaign:${req.levelNumber}:${req.customSeed ?? 'default'}`;
  }

  _setCache(key, value) {
    if (this.localCache.size >= MAX_LOCAL_CACHE) {
      const oldest = this.localCache.keys().next().value;
      this.localCache.delete(oldest);
    }
    this.localCache.set(key, value);
  }

  load(req) {
    const key = this._key(req);
    if (this.localCache.has(key)) {
      return Promise.resolve(this.localCache.get(key));
    }

    const runMainThread = () => import('../engine/generator.js?v=11').then((mod) => {
      const res = mod.generateCampaignLevel(req.levelNumber, req.customSeed);
      this._setCache(key, res);
      return res;
    });

    const worker = this._ensureWorker();
    if (!worker) {
      return runMainThread();
    }

    this._clearIdleTerminateTimer();
    return new Promise((resolve, reject) => {
      const requestId = this.nextId++;
      this.pending.set(requestId, {
        resolve: (res) => {
          this._setCache(key, res);
          resolve(res);
        },
        reject,
        fallback: () => {
          runMainThread().then(resolve, reject);
        },
      });
      worker.postMessage({ type: 'GET_LEVEL', requestId, ...req });
    });
  }

  cancelPrefetch() {
    if (this.prefetchTimer !== null) {
      clearTimeout(this.prefetchTimer);
      this.prefetchTimer = null;
    }
    this.pendingPrefetchKey = null;
  }

  /**
   * Schedule off-thread prefetch of Level N+1 once player has actively engaged with Level N.
   * Worker sends result back to localCache and auto-terminates after idle timeout.
   */
  schedulePrefetch(req, delayMs = 500) {
    if (document.hidden) return;
    const key = this._key(req);
    if (this.localCache.has(key) || this.inFlightPrefetchKey === key || this.pendingPrefetchKey === key) return;
    this.cancelPrefetch();
    this.pendingPrefetchKey = key;
    this.prefetchTimer = setTimeout(() => {
      this.prefetchTimer = null;
      this.pendingPrefetchKey = null;
      if (document.hidden || this.localCache.has(key) || this.inFlightPrefetchKey === key) return;
      const worker = this._ensureWorker();
      if (worker) {
        this._clearIdleTerminateTimer();
        this.inFlightPrefetchKey = key;
        worker.postMessage({ type: 'PREFETCH', ...req });
      }
    }, delayMs);
  }
}

/**
 * Hydrate iOS Safari 180x180 PNG apple-touch-icon ONLY on non-standalone iOS browser tabs.
 */
function hydrateIosTouchIcon() {
  try {
    const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
    if (!isIos || window.navigator.standalone) return;
    const link = document.getElementById('appleTouchIcon');
    if (!link) return;
    setTimeout(() => {
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = 180;
          canvas.height = 180;
          const ctx = canvas.getContext('2d');
          if (!ctx) return;
          ctx.fillStyle = '#0e1118';
          ctx.fillRect(0, 0, 180, 180);
          ctx.drawImage(img, 0, 0, 180, 180);
          link.href = canvas.toDataURL('image/png');
        } catch (_) {}
      };
      img.src = './logo.svg';
    }, 600);
  } catch (_) {}
}

/**
 * Register offline PWA service worker safely on HTTP/HTTPS origins.
 */
function registerPwaServiceWorker() {
  try {
    if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
      });
    }
  } catch (_) {}
}

class DoggosApp {
  constructor() {
    this.save = loadSave();
    this.sound = new SoundEngine();
    this.sound.setEnabled(this.save.soundEnabled);
    this.haptics = new HapticEngine();
    this.loader = new LevelLoader();

    // Runtime play state
    this.currentReq = null;
    this.level = null;
    this.levelMeta = null;
    this.state = null;
    this.activeHintDogId = null;
    this.hintsUsed = 0;
    this.isBusy = false;
    this.loadSeq = 0;
    this.toastTimer = null;
    this.resultModalTimer = null;
    this.sessionSaveTimer = null;
    this.persistedLevelKey = null;
    this.lastFocusedBeforeModal = null;
    this.deferredInstallPrompt = null;

    this._bindDom();
    this.renderer = new DoggosRenderer(
      this.el.boardStage,
      this.el.svgBoard,
      this.el.pipeCanvas,
      this.el.beltCanvas,
      this.el.fxCanvas,
      {
        reducedMotion: this.save.reducedMotion,
        batterySaver: this.save.batterySaver,
        speedMultiplier: this.save.speedMultiplier || 1,
        sound: this.sound,
        onDogTap: (dogId) => this.handleDogTap(dogId),
        onProgress: (done, total) => this._updateProgressBar(done, total),
        onSettledStatus: (status) => {
          this._updateDockControls();
          if (status === 'WON') {
            this._handleWin();
          } else if (status === 'LOST') {
            this._handleLoss();
          } else if (status === 'PLAYING' && this.level && this.state && this.state.status === 'PLAYING') {
            this._scheduleSessionSave();
            this._maybePrefetchNext();
          }
        },
        onUnlockGate: () => {
          this._haptic('unlock');
          this._showToast('Gate unlocked! 🔑', 1500);
        },
      }
    );

    this._applyBodyPrefs();
    this._bindEvents();
    this._initPwaInstallHook();
    hydrateIosTouchIcon();
    registerPwaServiceWorker();

    // Synchronous header init — eliminates "Level 1 EASY" flash completely!
    const initialReq = this._parseUrlRequest();
    this._updateStageHeaderFromSpec(getCampaignStageSpec(initialReq.levelNumber));

    // Try instant synchronous mid-game session hydration from cache (<2ms, zero Worker wait!)
    const cached = loadActiveSession(initialReq);
    if (cached) {
      this._mountHydratedSession(initialReq, cached);
    } else {
      this.startRequest(initialReq);
    }
  }

  _bindDom() {
    const q = (id) => document.getElementById(id);
    this.el = {
      boardStage: q('boardStage'),
      svgBoard: q('svgBoard'),
      pipeCanvas: q('pipeCanvas'),
      beltCanvas: q('beltCanvas'),
      fxCanvas: q('fxCanvas'),
      stageBadge: q('stageBadge'),
      stageTitle: q('stageTitle'),
      progressFill: q('progressFill'),
      toast: q('gameToast'),
      loadingOverlay: q('loadingOverlay'),

      btnSpeed: q('btnSpeed'),
      btnSound: q('btnSound'),
      iconSoundOn: q('iconSoundOn'),
      iconSoundOff: q('iconSoundOff'),
      btnSettings: q('btnSettings'),

      btnHint: q('btnHint'),
      btnRestart: q('btnRestart'),

      // Result modal
      resultModal: q('resultModal'),
      resultIcon: q('resultIcon'),
      resultHeading: q('resultHeading'),
      resultBody: q('resultBody'),
      resultMeta: q('resultMeta'),
      btnResultPrimary: q('btnResultPrimary'),
      btnResultRetry: q('btnResultRetry'),

      // Settings sheet
      settingsModal: q('settingsModal'),
      btnCloseSettings: q('btnCloseSettings'),
      seedStatusBadge: q('seedStatusBadge'),
      seedInput: q('seedInput'),
      btnApplySeed: q('btnApplySeed'),
      btnCopyLink: q('btnCopyLink'),
      btnNewSeed: q('btnNewSeed'),
      btnResetSeed: q('btnResetSeed'),
      toggleBattery: q('toggleBattery'),
      toggleReduced: q('toggleReduced'),
      hapticsRow: q('hapticsRow'),
      hapticsHint: q('hapticsHint'),
      toggleHaptics: q('toggleHaptics'),
      jumpLevelInput: q('jumpLevelInput'),
      btnJumpLevel: q('btnJumpLevel'),
      iosInstallBox: q('iosInstallBox'),
      btnInstallPwa: q('btnInstallPwa'),
    };
  }

  _haptic(kind) {
    this.haptics.trigger(kind, {
      enabled: this.save.hapticsEnabled,
      batterySaver: this.save.batterySaver,
      reducedMotion: this.save.reducedMotion,
    });
  }

  _applyBodyPrefs() {
    document.body.classList.toggle('reduced-motion', this.save.reducedMotion || this.save.batterySaver);
    this.el.iconSoundOn.classList.toggle('hidden', !this.save.soundEnabled);
    this.el.iconSoundOff.classList.toggle('hidden', this.save.soundEnabled);
    this.el.btnSound.setAttribute('aria-pressed', String(this.save.soundEnabled));
    const isFast = (this.save.speedMultiplier || 1) >= 2;
    this.el.btnSpeed.textContent = isFast ? '2×' : '1×';
    this.el.btnSpeed.classList.toggle('fast', isFast);
    this.el.toggleBattery.checked = this.save.batterySaver;
    this.el.toggleReduced.checked = this.save.reducedMotion;
    this.el.hapticsRow.classList.toggle('hidden', !SUPPORTS_HAPTICS);
    this.el.toggleHaptics.checked = this.save.hapticsEnabled;
    this.el.toggleHaptics.disabled = !SUPPORTS_HAPTICS || this.save.batterySaver;
    this.el.hapticsRow.classList.toggle('is-disabled', this.save.batterySaver);
    this.el.hapticsHint.classList.toggle('hidden', !this.save.batterySaver);
  }

  _updateProgressBar(done, total) {
    const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
    this.el.progressFill.style.width = `${pct}%`;
  }

  _parseUrlRequest() {
    try {
      const search = new URLSearchParams(window.location.search);
      const hashStr = window.location.hash.replace(/^#/, '');
      const hash = new URLSearchParams(hashStr.includes('=') ? hashStr : '');
      const lvlRaw = search.get('level') || hash.get('level');
      const seedRaw = search.get('seed') || hash.get('seed');
      if (lvlRaw) {
        const lvl = clampLevelNumber(lvlRaw);
        const parsedSeed = seedRaw ? parseSeedCode(seedRaw) : null;
        return {
          levelNumber: lvl,
          customSeed: parsedSeed,
        };
      }
    } catch (_) {}
    return {
      levelNumber: clampLevelNumber(this.save.currentLevel),
      customSeed: this.save.lockedSeed,
    };
  }

  _syncUrl() {
    if (!this.level) return;
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('daily');
      url.searchParams.set('level', String(this.level.levelNumber));
      if (this.currentReq && this.currentReq.customSeed !== null && this.currentReq.customSeed !== undefined) {
        url.searchParams.set('seed', formatSeedCode(this.level.seed));
      } else {
        url.searchParams.delete('seed');
      }
      window.history.replaceState(null, '', url.toString());
    } catch (_) {
      // Ignore on file:// or restricted origin
    }
  }

  _levelPersistKey(level, customSeed) {
    return `${level.levelNumber}:${customSeed ?? 'default'}:${level.seed}`;
  }

  _ensureActiveLevelPersisted() {
    if (!this.level) return;
    const customSeed = this.currentReq ? this.currentReq.customSeed : null;
    const key = this._levelPersistKey(this.level, customSeed);
    if (this.persistedLevelKey !== key) {
      saveActiveLevel(this.level, customSeed);
      this.persistedLevelKey = key;
    }
  }

  _cancelPendingSessionSave() {
    if (this.sessionSaveTimer !== null) {
      clearTimeout(this.sessionSaveTimer);
      this.sessionSaveTimer = null;
    }
  }

  _scheduleSessionSave(delayMs = SESSION_SAVE_DEBOUNCE_MS) {
    if (!this.level || !this.state || this.state.status !== 'PLAYING') return;
    this._cancelPendingSessionSave();
    this.sessionSaveTimer = setTimeout(() => {
      this.sessionSaveTimer = null;
      if (!this.level || !this.state || this.state.status !== 'PLAYING') return;
      this._ensureActiveLevelPersisted();
      const targetState = this.renderer.liveSimActive
        ? settleSnapshot(this.state, this.renderer.pendingFeedSides)
        : this.state;
      if (targetState.status === 'PLAYING') {
        saveActiveState(this.level, targetState, this.currentReq ? this.currentReq.customSeed : null);
      }
    }, delayMs);
  }

  _clearPersistedSession() {
    this._cancelPendingSessionSave();
    this.persistedLevelKey = null;
    clearActiveSession();
  }

  _maybePrefetchNext() {
    if (!this.level || !this.state || this.state.status !== 'PLAYING') return;
    const dogsTotal = this.level.dogs.length;
    const threshold = Math.max(1, Math.ceil(dogsTotal * 0.25));
    if (this.state.movesMade >= 3 || this.state.completedDogs >= threshold) {
      this.loader.schedulePrefetch({
        levelNumber: Math.min(MAX_LEVEL, this.level.levelNumber + 1),
        customSeed: null,
      }, 500);
    }
  }

  _mountHydratedSession(req, cached) {
    this._cancelPendingSessionSave();
    this.currentReq = {
      levelNumber: Math.max(1, Math.floor(req.levelNumber || 1)),
      customSeed: req.customSeed ?? null,
    };
    this.level = cached.level;
    this.levelMeta = null;
    this.state = cached.state;
    this.activeHintDogId = null;
    this.hintsUsed = 0;
    this.persistedLevelKey = this._levelPersistKey(this.level, this.currentReq.customSeed);

    this.save.currentLevel = this.level.levelNumber;
    persistSave(this.save);

    this._updateStageHeader();
    this._updateSeedControls();
    this._updateDockControls();
    this.renderer.mountLevel(this.level, this.state);
    this._syncUrl();
  }

  async startRequest(req) {
    const seq = ++this.loadSeq;
    this.isBusy = true;
    this._clearResultTimer();
    this._cancelPendingSessionSave();
    this.loader.cancelPrefetch();
    this.currentReq = {
      levelNumber: clampLevelNumber(req.levelNumber),
      customSeed: req.customSeed ?? null,
    };
    this._closeModals();
    this._updateStageHeaderFromSpec(getCampaignStageSpec(this.currentReq.levelNumber));
    this.el.loadingOverlay.classList.remove('hidden');

    try {
      const result = await this.loader.load(this.currentReq);
      if (seq !== this.loadSeq) return;
      this.level = result.level;
      this.levelMeta = result.meta;
      this.state = createGameState(this.level);
      this.activeHintDogId = null;
      this.hintsUsed = 0;

      this.save.currentLevel = this.level.levelNumber;
      persistSave(this.save);
      this.persistedLevelKey = null;
      this._ensureActiveLevelPersisted();
      saveActiveState(this.level, this.state, this.currentReq.customSeed);

      this._updateStageHeader();
      this._updateSeedControls();
      this._updateDockControls();
      this.renderer.mountLevel(this.level, this.state);
      this._syncUrl();
    } catch (err) {
      if (seq !== this.loadSeq) return;
      this._showToast('Could not load stage — tap Restart', 2500);
    } finally {
      if (seq === this.loadSeq) {
        this.el.loadingOverlay.classList.add('hidden');
        this.isBusy = false;
      }
    }
  }

  _updateStageHeaderFromSpec(spec) {
    if (!spec) return;
    this.el.stageTitle.textContent = `Level ${spec.levelNumber}`;
    this.el.stageBadge.classList.remove('hidden');
    if (spec.hasBoss) {
      this.el.stageBadge.textContent = 'BOSS';
      this.el.stageBadge.dataset.kind = 'boss';
    } else if (spec.role === 'extra-hard') {
      this.el.stageBadge.textContent = 'X-HARD';
      this.el.stageBadge.dataset.kind = 'special';
    } else if (spec.role === 'hard') {
      this.el.stageBadge.textContent = 'HARD';
      this.el.stageBadge.dataset.kind = 'hard';
    } else if (spec.role === 'medium') {
      this.el.stageBadge.textContent = 'MED';
      this.el.stageBadge.dataset.kind = 'fish';
    } else {
      this.el.stageBadge.textContent = 'EASY';
      this.el.stageBadge.dataset.kind = 'normal';
    }
  }

  _updateStageHeader() {
    if (!this.level) return;
    this._updateStageHeaderFromSpec(this.level);
  }

  _updateSeedControls() {
    if (!this.level) return;
    const isCustom = this.currentReq && this.currentReq.customSeed !== null && this.currentReq.customSeed !== undefined;
    this.el.seedInput.value = formatSeedCode(this.level.seed);
    this.el.seedStatusBadge.textContent = isCustom ? 'Locked' : 'Default';
    this.el.seedStatusBadge.classList.toggle('locked', isCustom);
    this.el.btnResetSeed.classList.toggle('hidden', !isCustom);
  }

  _updateDockControls() {
    this.el.btnHint.disabled = !this.state || this.state.status !== 'PLAYING';
  }

  handleDogTap(dogId) {
    if (this.isBusy || !this.state || this.state.status !== 'PLAYING') return;
    this.sound.unlock();

    // Motion-minimal (Battery Saver / Reduced Motion): crisp instant settle
    if (this.renderer.isMotionMinimal()) {
      const res = dispatchDog(this.state, dogId, true);
      if (!res.ok) {
        if (res.blockedInfo && res.blockedInfo.reason === 'ALREADY_DISPATCHED') return;
        this.sound.blocked();
        this.renderer.showBlockedFeedback(dogId, res.blockedInfo);
        this._announceBlocked(res.blockedInfo);
        return;
      }
      this._haptic('tap');
      this.state = res.state;
      this.activeHintDogId = null;
      this.renderer.clearHint();
      this.renderer.syncState(this.state, { yard: true, bays: true, counts: true });
      this._updateDockControls();
      if (this.state.status === 'PLAYING') {
        this._scheduleSessionSave();
        this._maybePrefetchNext();
      } else {
        this._clearPersistedSession();
        if (this.state.status === 'WON') this._handleWin();
        else if (this.state.status === 'LOST') this._handleLoss();
      }
      return;
    }

    // Concurrent Multi-Bowl Live Stepper: dispatch IMMEDIATELY into any free bowl without waiting!
    const info = inspectDogAction(this.state, dogId);
    if (!info.canTap) {
      if (info.reason === 'ALREADY_DISPATCHED') return;
      this.sound.blocked();
      this.renderer.showBlockedFeedback(dogId, info);
      this._announceBlocked(info);
      return;
    }

    this._haptic('tap');
    const group = info.buddyId !== null && !this.state.dispatched[info.buddyId]
      ? [dogId, info.buddyId]
      : [dogId];
    const dispatchedBays = [];

    for (let i = 0; i < group.length; i++) {
      const id = group[i];
      const d = this.level.dogs[id];
      this.state.dispatched[id] = 1;
      const slotIndex = findFreeVisualBaySlot(this.state.bays, this.level.maxBays);
      const bay = {
        dogId: id,
        color: d.color,
        capacity: d.capacity,
        filled: 0,
        displayFilled: 0,
        dockOrder: this.state.nextDockOrder++,
        slotIndex,
        isBoss: Boolean(d.isBoss),
        isKey: Boolean(d.isKey),
      };
      this.state.bays.push(bay);
      dispatchedBays.push(bay);
    }

    this.state.movesMade++;
    if (this.state.bays.length > this.state.peakBayUsage) {
      this.state.peakBayUsage = this.state.bays.length;
    }

    this.activeHintDogId = null;
    this.renderer.dispatchLivePets(dispatchedBays);
    this._updateDockControls();
  }

  _flushSessionSnapshot() {
    this._cancelPendingSessionSave();
    if (!this.level || !this.state || this.state.status !== 'PLAYING') return;
    const snap = settleSnapshot(this.state, this.renderer.pendingFeedSides);
    if (snap.status === 'PLAYING') {
      this._ensureActiveLevelPersisted();
      saveActiveState(this.level, snap, this.currentReq ? this.currentReq.customSeed : null);
    } else {
      this._clearPersistedSession();
    }
  }

  _announceBlocked(info) {
    if (!info) return;
    if (info.reason === 'LOCKED_GATE') {
      const keyDog = this.level.dogs[info.lockedBy];
      const st = keyDog ? getBreedStyle(keyDog.color) : null;
      this._showToast(`Fenced! Feed the Key ${st ? st.name : 'Pet'} first 🔑`);
    } else if (info.reason === 'NEED_TWO_BOWLS') {
      this._showToast('Best Buddies need 2 open bowls 🪢');
    } else if (info.reason === 'BOWLS_FULL') {
      this._showToast(`All ${this.level.maxBays} bowls are full!`);
    } else if (info.blockerIds && info.blockerIds.length > 0) {
      const blocker = this.level.dogs[info.blockerIds[0]];
      const st = blocker ? getBreedStyle(blocker.color) : null;
      const prefix = info.reason === 'BUDDY_BLOCKED' ? 'Buddy path blocked' : 'Path blocked';
      this._showToast(`${prefix} by ${st ? st.name : 'another pet'}!`);
    }
  }

  handleHint() {
    if (this.isBusy || !this.state || this.state.status !== 'PLAYING') return;
    this.renderer.noteActivity();
    this.sound.unlock();

    if (this.activeHintDogId !== null && !this.state.dispatched[this.activeHintDogId]) {
      const dog = this.level.dogs[this.activeHintDogId];
      const st = getBreedStyle(dog.color);
      this.renderer.showHint(this.activeHintDogId);
      this._showToast(`Hint: tap the ${dog.isBoss ? 'Boss ' : ''}${st.name}!`, 2200);
      this.sound.board(0.8);
      return;
    }

    // Move-0 instant 0ms hint directly from verified generator hintPath!
    if (
      this.state.movesMade === 0 &&
      this.levelMeta &&
      Array.isArray(this.levelMeta.hintPath) &&
      this.levelMeta.hintPath.length > 0
    ) {
      const firstId = this.levelMeta.hintPath[0];
      if (!this.state.dispatched[firstId] && inspectDogAction(this.state, firstId).canTap) {
        const dog = this.level.dogs[firstId];
        const st = getBreedStyle(dog.color);
        this.activeHintDogId = firstId;
        this.hintsUsed++;
        this.renderer.showHint(firstId);
        this._showToast(`Hint: tap the ${dog.isBoss ? 'Boss ' : ''}${st.name}!`, 2400);
        this.sound.board(0.8);
        return;
      }
    }

    // Evaluate solver on a clean settled snapshot without disturbing live flights!
    const evalState = settleSnapshot(this.state, this.renderer.pendingFeedSides);
    const solveRes = solveFromState(evalState, {
      maxNodes: SOLVER_BUDGET.hintMaxNodes,
      maxTimeMs: SOLVER_BUDGET.hintMaxMs,
    });

    if (solveRes.solvable && solveRes.moves && solveRes.moves.length > 0) {
      const targetId = solveRes.moves[0];
      const dog = this.level.dogs[targetId];
      const st = getBreedStyle(dog.color);
      this.activeHintDogId = targetId;
      this.hintsUsed++;
      this.renderer.showHint(targetId);
      this._showToast(`Hint: tap the ${dog.isBoss ? 'Boss ' : ''}${st.name}!`, 2400);
      this.sound.board(0.8);
    } else if (!solveRes.timedOut) {
      this._showToast('No winning path left — tap Restart!', 2600);
      this.sound.blocked();
    } else {
      const legal = getLegalMoves(evalState);
      if (legal.length > 0) {
        const ringCounts = new Int16Array(MAX_COLORS);
        for (const t of evalState.ring) {
          if (t) ringCounts[t.color] += t.value;
        }
        legal.sort((a, b) => ringCounts[this.level.dogs[b].color] - ringCounts[this.level.dogs[a].color]);
        const pick = legal[0];
        const st = getBreedStyle(this.level.dogs[pick].color);
        this.activeHintDogId = pick;
        this.renderer.showHint(pick);
        this._showToast(`Try the ${st.name}!`, 2200);
      }
    }
  }

  handleRestartSameSeed() {
    if (this.isBusy) return;
    if (!this.level) {
      if (this.currentReq) this.startRequest(this.currentReq);
      return;
    }
    this._clearResultTimer();
    this._cancelPendingSessionSave();
    this._closeModals();
    this.state = createGameState(this.level);
    this.activeHintDogId = null;
    this.hintsUsed = 0;
    this._ensureActiveLevelPersisted();
    saveActiveState(this.level, this.state, this.currentReq ? this.currentReq.customSeed : null);
    this.renderer.mountLevel(this.level, this.state);
    this._updateDockControls();
    this._showToast('Level restarted', 1200);
  }

  handleApplyLockedSeed(rawCode) {
    if (this.isBusy || !this.level) return;
    const parsed = parseSeedCode(rawCode);
    if (!parsed) {
      this._showToast('Enter a valid seed code', 1600);
      return;
    }
    this.save.lockedSeed = parsed;
    persistSave(this.save);
    this._clearPersistedSession();
    this.startRequest({
      levelNumber: this.level.levelNumber,
      customSeed: parsed,
    });
    this._showToast(`Seed ${formatSeedCode(parsed)} locked!`, 1600);
  }

  handleNewSeed() {
    if (this.isBusy || !this.level) return;
    const freshSeed = ((Date.now() ^ (Math.random() * 0xffffffff)) >>> 0) || 42;
    this.save.lockedSeed = freshSeed;
    persistSave(this.save);
    this._clearPersistedSession();
    this.startRequest({
      levelNumber: this.level.levelNumber,
      customSeed: freshSeed,
    });
  }

  handleResetSeed() {
    if (this.isBusy || !this.level) return;
    this.save.lockedSeed = null;
    persistSave(this.save);
    this._clearPersistedSession();
    this.startRequest({
      levelNumber: this.level.levelNumber,
      customSeed: null,
    });
    this._showToast('Back to default seed', 1400);
  }

  _clearResultTimer() {
    if (this.resultModalTimer) {
      clearTimeout(this.resultModalTimer);
      this.resultModalTimer = null;
    }
  }

  _handleWin() {
    this._clearResultTimer();
    this.sound.win();
    this._haptic('win');
    this.renderer.celebrateWin();
    this._clearPersistedSession();
    this.save.totalWins = (this.save.totalWins || 0) + 1;
    this.save.lockedSeed = null;
    this.save.currentLevel = Math.min(MAX_LEVEL, this.level.levelNumber + 1);
    persistSave(this.save);

    const winLevel = this.level.levelNumber;
    this.resultModalTimer = setTimeout(() => {
      this.resultModalTimer = null;
      if (!this.level || this.level.levelNumber !== winLevel || !this.state || this.state.status !== 'WON') return;
      if (this.el.settingsModal.classList.contains('hidden')) {
        this.lastFocusedBeforeModal = document.activeElement;
      } else {
        this.el.settingsModal.classList.add('hidden');
      }
      this.el.resultIcon.textContent = this.level.hasBoss ? '👑' : '🐾';
      this.el.resultHeading.textContent = this.level.hasBoss
        ? `${this.level.bossTitle || 'Boss'} Happy!`
        : `Level ${this.level.levelNumber} Clear!`;
      this.el.resultBody.textContent = 'Every good doggo & kitty got their treats.';
      this.el.resultMeta.textContent = `Moves: ${this.state.movesMade} · Peak bowls: ${this.state.peakBayUsage}/${this.level.maxBays}`;

      this.el.btnResultPrimary.textContent = `Next · Level ${Math.min(MAX_LEVEL, this.level.levelNumber + 1)}`;
      this.el.btnResultRetry.textContent = 'Replay Level';
      this.el.btnResultPrimary.classList.remove('hidden');
      this.el.btnResultRetry.className = 'btn-secondary';
      this.el.resultModal.classList.remove('hidden');
      this.renderer.setModalPaused(true);
      this.el.btnResultPrimary.focus();
    }, 420);
  }

  _handleLoss() {
    this._clearResultTimer();
    this.sound.lose();
    this._clearPersistedSession();
    // Let the player clearly see the full bowls & spinning belt before sliding up the sheet
    this.renderer.showJammedBowls(750);
    const lossLevel = this.level ? this.level.levelNumber : null;
    this.resultModalTimer = setTimeout(() => {
      this.resultModalTimer = null;
      if (!this.level || this.level.levelNumber !== lossLevel || !this.state || this.state.status !== 'LOST') return;
      if (this.el.settingsModal.classList.contains('hidden')) {
        this.lastFocusedBeforeModal = document.activeElement;
      } else {
        this.el.settingsModal.classList.add('hidden');
      }
      this.el.resultIcon.textContent = '🥣';
      this.el.resultHeading.textContent = 'Bowls Jammed!';
      this.el.resultBody.textContent = 'No matching snacks on the belt right now. Plan a fresh line and retry!';
      this.el.resultMeta.textContent = `Fed ${this.state.completedDogs} of ${this.level.dogs.length} pets`;

      this.el.btnResultRetry.textContent = 'Retry Level';
      this.el.btnResultRetry.className = 'btn-primary';
      this.el.btnResultPrimary.classList.add('hidden');
      this.el.resultModal.classList.remove('hidden');
      this.renderer.setModalPaused(true);
      this.el.btnResultRetry.focus();
    }, 750);
  }

  _openSettings() {
    this.haptics.cancel();
    this.lastFocusedBeforeModal = document.activeElement;
    this._updateSeedControls();
    this._updateInstallUi();
    this.el.settingsModal.classList.remove('hidden');
    this.renderer.setModalPaused(true);
    this.el.btnCloseSettings.focus();
  }

  _closeSettings() {
    if (this.el.settingsModal.classList.contains('hidden')) return;
    this.el.settingsModal.classList.add('hidden');
    const resultVisible = !this.el.resultModal.classList.contains('hidden');
    if (!resultVisible) {
      this.renderer.setModalPaused(false);
      if (this.lastFocusedBeforeModal && typeof this.lastFocusedBeforeModal.focus === 'function') {
        if (document.contains(this.lastFocusedBeforeModal)) {
          this.lastFocusedBeforeModal.focus();
        }
        this.lastFocusedBeforeModal = null;
      }
    }
  }

  _closeModals() {
    this._clearResultTimer();
    const hadOpenModal =
      !this.el.resultModal.classList.contains('hidden') ||
      !this.el.settingsModal.classList.contains('hidden');
    this.el.resultModal.classList.add('hidden');
    this.el.settingsModal.classList.add('hidden');
    this.renderer.setModalPaused(false);
    if (hadOpenModal && this.lastFocusedBeforeModal && typeof this.lastFocusedBeforeModal.focus === 'function') {
      if (document.contains(this.lastFocusedBeforeModal)) {
        this.lastFocusedBeforeModal.focus();
      }
      this.lastFocusedBeforeModal = null;
    }
  }

  _initPwaInstallHook() {
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.deferredInstallPrompt = e;
      this._updateInstallUi();
    });
  }

  _updateInstallUi() {
    const isStandalone = Boolean(window.navigator.standalone) || window.matchMedia('(display-mode: standalone)').matches;
    const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;

    this.el.iosInstallBox.classList.toggle('hidden', !isIos || isStandalone);
    this.el.btnInstallPwa.classList.toggle('hidden', !this.deferredInstallPrompt || isStandalone);
  }

  _showToast(message, durationMs = 2000) {
    this.el.toast.textContent = message;
    this.el.toast.classList.add('visible');
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.el.toast.classList.remove('visible');
    }, durationMs);
  }

  _bindEvents() {
    this.el.btnSpeed.addEventListener('click', () => {
      this.save.speedMultiplier = (this.save.speedMultiplier || 1) >= 2 ? 1 : 2;
      persistSave(this.save);
      this._applyBodyPrefs();
      this.renderer.setPreferences({ speedMultiplier: this.save.speedMultiplier });
      this._showToast(this.save.speedMultiplier === 2 ? 'Speed: 2× Fast' : 'Speed: 1× Relaxed', 1200);
    });

    this.el.btnSound.addEventListener('click', () => {
      this.save.soundEnabled = !this.save.soundEnabled;
      this.sound.setEnabled(this.save.soundEnabled);
      persistSave(this.save);
      this._applyBodyPrefs();
      if (this.save.soundEnabled) this.sound.tap();
    });

    this.el.btnSettings.addEventListener('click', () => this._openSettings());
    this.el.btnCloseSettings.addEventListener('click', () => this._closeSettings());

    this.el.btnHint.addEventListener('click', () => this.handleHint());
    this.el.btnRestart.addEventListener('click', () => this.handleRestartSameSeed());

    this.el.btnResultPrimary.addEventListener('click', () => {
      if (this.isBusy) return;
      const nextLvl = this.level
        ? Math.min(MAX_LEVEL, this.level.levelNumber + 1)
        : clampLevelNumber(this.save.currentLevel);
      this.startRequest({ levelNumber: nextLvl, customSeed: null });
    });
    this.el.btnResultRetry.addEventListener('click', () => this.handleRestartSameSeed());

    // Board Seed lock / swap / reset / share
    this.el.btnApplySeed.addEventListener('click', () => {
      this.handleApplyLockedSeed(this.el.seedInput.value);
    });
    this.el.seedInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.handleApplyLockedSeed(this.el.seedInput.value);
    });
    this.el.btnNewSeed.addEventListener('click', () => this.handleNewSeed());
    this.el.btnResetSeed.addEventListener('click', () => this.handleResetSeed());

    this.el.btnCopyLink.addEventListener('click', async () => {
      if (!this.level) return;
      const url = new URL(window.location.href);
      url.searchParams.delete('daily');
      url.searchParams.set('level', String(this.level.levelNumber));
      url.searchParams.set('seed', formatSeedCode(this.level.seed));
      const shareUrl = url.toString();
      try {
        if (navigator.share) {
          await navigator.share({ title: `Doggos · Level ${this.level.levelNumber}`, text: `Try this Doggos puzzle!`, url: shareUrl });
          return;
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(shareUrl);
          this._showToast('Seed link copied!', 1600);
          return;
        }
      } catch (_) {}
      this._showToast(`Seed: ${formatSeedCode(this.level.seed)}`, 1800);
    });

    // Testing quick jump (unlimited incremental levels 1+)
    const doJump = () => {
      if (this.isBusy) return;
      const n = parseInt(this.el.jumpLevelInput.value, 10);
      if (Number.isFinite(n) && n >= 1) {
        const clamped = clampLevelNumber(n);
        this.save.lockedSeed = null;
        persistSave(this.save);
        this._clearPersistedSession();
        this.startRequest({ levelNumber: clamped, customSeed: null });
      }
    };
    this.el.btnJumpLevel.addEventListener('click', doJump);
    this.el.jumpLevelInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') doJump();
    });
    document.querySelectorAll('.quick-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        if (this.isBusy) return;
        const n = parseInt(chip.dataset.jump, 10);
        if (n >= 1) {
          this.save.lockedSeed = null;
          persistSave(this.save);
          this._clearPersistedSession();
          this.startRequest({ levelNumber: clampLevelNumber(n), customSeed: null });
        }
      });
    });

    this.el.toggleBattery.addEventListener('change', (e) => {
      this.save.batterySaver = e.target.checked;
      if (this.save.batterySaver) this.haptics.cancel();
      persistSave(this.save);
      this._applyBodyPrefs();
      this.renderer.setPreferences({ batterySaver: this.save.batterySaver });
    });

    this.el.toggleReduced.addEventListener('change', (e) => {
      this.save.reducedMotion = e.target.checked;
      persistSave(this.save);
      this._applyBodyPrefs();
      this.renderer.setPreferences({ reducedMotion: this.save.reducedMotion });
    });

    this.el.toggleHaptics.addEventListener('change', (e) => {
      this.save.hapticsEnabled = e.target.checked;
      persistSave(this.save);
      this._applyBodyPrefs();
      if (this.save.hapticsEnabled) {
        this._haptic('toggleOn');
      } else {
        this.haptics.cancel();
      }
    });

    this.el.btnInstallPwa.addEventListener('click', async () => {
      if (!this.deferredInstallPrompt) return;
      this.deferredInstallPrompt.prompt();
      try {
        await this.deferredInstallPrompt.userChoice;
      } catch (_) {}
      this.deferredInstallPrompt = null;
      this._updateInstallUi();
    });

    this.el.settingsModal.addEventListener('click', (e) => {
      if (e.target === this.el.settingsModal) this._closeSettings();
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        this._closeSettings();
        return;
      }
      const activeModal = !this.el.settingsModal.classList.contains('hidden')
        ? this.el.settingsModal
        : (!this.el.resultModal.classList.contains('hidden') ? this.el.resultModal : null);
      if (activeModal) {
        if (e.key === 'Tab') {
          const focusables = [...activeModal.querySelectorAll('button:not(.hidden):not([disabled]), input:not([disabled]), a[href]')];
          if (focusables.length > 0) {
            const first = focusables[0];
            const last = focusables[focusables.length - 1];
            if (e.shiftKey && document.activeElement === first) {
              e.preventDefault();
              last.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
              e.preventDefault();
              first.focus();
            }
          }
        }
        return;
      }
      const k = e.key.toLowerCase();
      if (k === 'h') {
        e.preventDefault();
        this.handleHint();
      } else if (k === 'r') {
        e.preventDefault();
        this.renderer.noteActivity();
        this.handleRestartSameSeed();
      } else if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
        this.renderer.noteActivity();
        this._moveKeyboardFocus(k);
        e.preventDefault();
      }
    });

    // Battery & lifecycle suspension (+ mid-flight settled snapshot persistence)
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this._flushSessionSnapshot();
        this.haptics.cancel();
        this.loader.cancelPrefetch();
        this.loader.terminateIfIdle(true);
        this.renderer.pause();
        this.sound.suspend();
      } else {
        this.renderer.wake();
      }
    });
    window.addEventListener('pagehide', () => {
      this._flushSessionSnapshot();
      this.haptics.cancel();
      this.loader.cancelPrefetch();
      this.loader.terminateIfIdle(true);
      this.renderer.pause();
      this.sound.suspend();
    });
  }

  _moveKeyboardFocus(dirKey) {
    const tiles = [...this.el.svgBoard.querySelectorAll('.dog-tile')].filter((el) => el.style.display !== 'none');
    if (tiles.length === 0) return;
    const activeIdx = tiles.indexOf(document.activeElement);
    if (activeIdx === -1) {
      tiles[0].focus();
      return;
    }
    const delta = (dirKey === 'arrowright' || dirKey === 'arrowdown') ? 1 : -1;
    const nextIdx = (activeIdx + delta + tiles.length) % tiles.length;
    tiles[nextIdx].focus();
  }
}

new DoggosApp();
