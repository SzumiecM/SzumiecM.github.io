/**
 * Doggos — Streamlined Mobile-First App Controller
 * Unlimited incremental progression (Level 1 -> ∞), Instant Mid-Game State Persistence,
 * Zero "Level 1" Flash, Lazy Worker Prefetch, Solver Hint, Seed Lock/Share, & iOS PWA Support.
 */

import {
  MAX_COLORS,
  SOLVER_BUDGET,
  getCampaignStageSpec,
} from '../engine/config.js?v=10';
import {
  formatSeedCode,
  parseSeedCode,
} from '../engine/rng.js?v=10';
import {
  createGameState,
  dispatchDog,
  inspectDogAction,
  findFreeVisualBaySlot,
  settleSnapshot,
  getLegalMoves,
} from '../engine/sim.js?v=10';
import { solveFromState } from '../engine/solver.js?v=10';
import {
  getBreedStyle,
  SoundEngine,
} from './svgTheme.js?v=10';
import { DoggosRenderer } from './render.js?v=10';

const STORAGE_KEY = 'doggos_save_v1';
const ACTIVE_SESSION_KEY = 'doggos_active_session_v1';
const SESSION_SCHEMA_VERSION = 2;
const MAX_LEVEL = 999999;
const MAX_LOCAL_CACHE = 8;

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
 * Serialize active level + live mid-game progress (~4-8 KB JSON) so reloading
 * restores exact progress synchronously in <2ms with zero regeneration or flash!
 */
function saveActiveSession(level, state, customSeed) {
  if (!level || !state || state.status !== 'PLAYING') return;
  try {
    const payload = {
      v: SESSION_SCHEMA_VERSION,
      levelNumber: level.levelNumber,
      customSeed: customSeed ?? null,
      level,
      state: {
        dispatched: Array.from(state.dispatched),
        bays: state.bays,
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
    window.localStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify(payload));
  } catch (_) {
    // Fail silently if storage is restricted
  }
}

function clearActiveSession() {
  try {
    window.localStorage.removeItem(ACTIVE_SESSION_KEY);
  } catch (_) {}
}

/**
 * Hydrate active mid-game session synchronously if it matches `req` and passes schema validation.
 */
function loadActiveSession(req) {
  try {
    const raw = window.localStorage.getItem(ACTIVE_SESSION_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || data.v !== SESSION_SCHEMA_VERSION) return null;

    const reqLevel = clampLevelNumber(req.levelNumber);
    const reqSeed = req.customSeed ?? null;
    if (data.levelNumber !== reqLevel || (data.customSeed ?? null) !== reqSeed) {
      return null;
    }

    const lv = data.level;
    const st = data.state;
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
  } catch (_) {
    return null;
  }
}

/**
 * Safe subtle mobile haptic feedback (Android Chrome; silent no-op on iOS/desktop).
 */
function haptic(pattern) {
  try {
    if (navigator.vibrate) navigator.vibrate(pattern);
  } catch (_) {}
}

/**
 * Lazy Worker bridge with on-demand dynamic-import fallback (zero main-thread generator parse on boot!).
 */
class LevelLoader {
  constructor() {
    this.worker = null;
    this.workerFailed = false;
    this.pending = new Map();
    this.nextId = 1;
    this.localCache = new Map();
    this.prefetchTimer = null;
  }

  _ensureWorker() {
    if (this.worker || this.workerFailed) return this.worker;
    try {
      if (typeof Worker !== 'undefined' && window.location.protocol !== 'file:') {
        this.worker = new Worker('./src/engine/worker.js?v=10', { type: 'module' });
        this.worker.onmessage = (e) => {
          const msg = e.data || {};
          const entry = this.pending.get(msg.requestId);
          if (!entry) return;
          this.pending.delete(msg.requestId);
          if (msg.type === 'LEVEL_READY') {
            entry.resolve(msg.result);
          } else {
            entry.reject(new Error(msg.message || 'Worker error'));
          }
        };
        this.worker.onerror = () => {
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

    const runMainThread = () => import('../engine/generator.js?v=10').then((mod) => {
      const res = mod.generateCampaignLevel(req.levelNumber, req.customSeed);
      this._setCache(key, res);
      return res;
    });

    const worker = this._ensureWorker();
    if (!worker) {
      return runMainThread();
    }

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

  /**
   * Schedule off-thread prefetch of Level N+1 AFTER initial paint settles so boot stays uncontended.
   */
  schedulePrefetch(req, delayMs = 450) {
    const key = this._key(req);
    if (this.localCache.has(key)) return;
    if (this.prefetchTimer) clearTimeout(this.prefetchTimer);
    this.prefetchTimer = setTimeout(() => {
      this.prefetchTimer = null;
      if (document.hidden) return;
      const worker = this._ensureWorker();
      if (worker) {
        worker.postMessage({ type: 'PREFETCH', ...req });
      }
    }, delayMs);
  }
}

/**
 * Hydrate iOS Safari 180x180 PNG apple-touch-icon ONLY on iOS devices (zero waste on Android/desktop!).
 */
function hydrateIosTouchIcon() {
  try {
    const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
    if (!isIos) return;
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
            saveActiveSession(this.level, this.state, this.currentReq ? this.currentReq.customSeed : null);
          }
        },
        onUnlockGate: () => {
          haptic([10, 20, 12]);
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
      jumpLevelInput: q('jumpLevelInput'),
      btnJumpLevel: q('btnJumpLevel'),
      iosInstallBox: q('iosInstallBox'),
      btnInstallPwa: q('btnInstallPwa'),
    };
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

  _mountHydratedSession(req, cached) {
    this.currentReq = {
      levelNumber: Math.max(1, Math.floor(req.levelNumber || 1)),
      customSeed: req.customSeed ?? null,
    };
    this.level = cached.level;
    this.levelMeta = null;
    this.state = cached.state;
    this.activeHintDogId = null;
    this.hintsUsed = 0;

    this.save.currentLevel = this.level.levelNumber;
    persistSave(this.save);

    this._updateStageHeader();
    this._updateSeedControls();
    this._updateDockControls();
    this.renderer.mountLevel(this.level, this.state);
    this._syncUrl();

    // Gently prefetch next level off-thread after first paint completes
    this.loader.schedulePrefetch({
      levelNumber: this.level.levelNumber + 1,
      customSeed: null,
    }, 550);
  }

  async startRequest(req) {
    const seq = ++this.loadSeq;
    this.isBusy = true;
    this._clearResultTimer();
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
      saveActiveSession(this.level, this.state, this.currentReq.customSeed);

      this._updateStageHeader();
      this._updateSeedControls();
      this._updateDockControls();
      this.renderer.mountLevel(this.level, this.state);
      this._syncUrl();

      // Prefetch next incremental level off-thread after initial paint settles
      this.loader.schedulePrefetch({
        levelNumber: Math.min(MAX_LEVEL, this.level.levelNumber + 1),
        customSeed: null,
      }, 450);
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
      haptic(8);
      this.state = res.state;
      this.activeHintDogId = null;
      this.renderer.clearHint();
      this.renderer.syncState(this.state, { yard: true, bays: true, counts: true });
      this._updateDockControls();
      if (this.state.status === 'PLAYING') {
        saveActiveSession(this.level, this.state, this.currentReq ? this.currentReq.customSeed : null);
      } else {
        clearActiveSession();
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

    haptic(8);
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
    if (!this.level || !this.state || this.state.status !== 'PLAYING') return;
    const snap = settleSnapshot(this.state, this.renderer.pendingFeedSides);
    if (snap.status === 'PLAYING') {
      saveActiveSession(this.level, snap, this.currentReq ? this.currentReq.customSeed : null);
    } else {
      clearActiveSession();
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
    this.sound.unlock();

    if (this.activeHintDogId !== null && !this.state.dispatched[this.activeHintDogId]) {
      const dog = this.level.dogs[this.activeHintDogId];
      const st = getBreedStyle(dog.color);
      this.renderer.showHint(this.activeHintDogId);
      this._showToast(`Hint: tap the ${dog.isBoss ? 'Boss ' : ''}${st.name}!`, 2200);
      this.sound.board(0.8);
      return;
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
    this._closeModals();
    this.state = createGameState(this.level);
    this.activeHintDogId = null;
    this.hintsUsed = 0;
    saveActiveSession(this.level, this.state, this.currentReq ? this.currentReq.customSeed : null);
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
    clearActiveSession();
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
    clearActiveSession();
    this.startRequest({
      levelNumber: this.level.levelNumber,
      customSeed: freshSeed,
    });
  }

  handleResetSeed() {
    if (this.isBusy || !this.level) return;
    this.save.lockedSeed = null;
    persistSave(this.save);
    clearActiveSession();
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
    haptic([14, 30, 22]);
    this.renderer.celebrateWin();
    clearActiveSession();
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
    clearActiveSession();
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
        clearActiveSession();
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
          clearActiveSession();
          this.startRequest({ levelNumber: clampLevelNumber(n), customSeed: null });
        }
      });
    });

    this.el.toggleBattery.addEventListener('change', (e) => {
      this.save.batterySaver = e.target.checked;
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
        this.handleRestartSameSeed();
      } else if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
        this._moveKeyboardFocus(k);
        e.preventDefault();
      }
    });

    // Battery & lifecycle suspension (+ mid-flight settled snapshot persistence)
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this._flushSessionSnapshot();
        this.renderer.pause();
        this.sound.suspend();
      } else {
        this.renderer.wake();
      }
    });
    window.addEventListener('pagehide', () => {
      this._flushSessionSnapshot();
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
