/**
 * Doggos — Mobile-First App Controller, Worker Bridge, Hint/Undo, Storage & iOS PWA Support
 */

import {
  MAX_COLORS,
  SOLVER_BUDGET,
  getCampaignStageSpec,
} from '../engine/config.js?v=5';
import {
  getLocalDateKey,
  formatSeedCode,
  parseSeedCode,
} from '../engine/rng.js?v=5';
import {
  createGameState,
  dispatchDog,
  getLegalMoves,
} from '../engine/sim.js?v=5';
import { solveFromState } from '../engine/solver.js?v=5';
import {
  generateCampaignLevel,
  generateDailyLevel,
} from '../engine/generator.js?v=5';
import {
  getBreedStyle,
  SoundEngine,
} from './svgTheme.js?v=5';
import { DoggosRenderer } from './render.js?v=5';

const STORAGE_KEY = 'doggos_save_v1';

const DEFAULT_SAVE = {
  unlockedLevel: 1,
  currentLevel: 1,
  mode: 'classic', // 'classic' | 'chill'
  palette: 'default', // 'default' | 'highContrast'
  soundEnabled: false, // Off by default
  speedMultiplier: 1, // 1 = relaxed, 2 = fast
  batterySaver: false,
  reducedMotion: false,
  totalWins: 0,
  dailyCompleted: {}, // { 'YYYY-MM-DD': true }
  dailyStreak: 0,
  lastDailyDate: null,
};

function loadSave() {
  const prefersReduced = Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SAVE, reducedMotion: prefersReduced };
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_SAVE,
      ...parsed,
      dailyCompleted: parsed && typeof parsed.dailyCompleted === 'object' && parsed.dailyCompleted ? parsed.dailyCompleted : {},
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
 * Safe subtle mobile haptic feedback (Android Chrome; silent no-op on iOS/desktop).
 */
function haptic(pattern) {
  try {
    if (navigator.vibrate) navigator.vibrate(pattern);
  } catch (_) {}
}

/**
 * Worker bridge with transparent main-thread async fallback (works on file:// and restricted Safari).
 */
class LevelLoader {
  constructor() {
    this.worker = null;
    this.pending = new Map();
    this.nextId = 1;
    this.localCache = new Map();

    try {
      if (typeof Worker !== 'undefined' && window.location.protocol !== 'file:') {
        this.worker = new Worker('./src/engine/worker.js?v=5', { type: 'module' });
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
          // Gracefully disable worker and resolve pending via main-thread fallback
          this.worker = null;
          for (const [, entry] of this.pending.entries()) {
            entry.fallback();
          }
          this.pending.clear();
        };
      }
    } catch (_) {
      this.worker = null;
    }
  }

  _key(req) {
    return req.mode === 'daily'
      ? `daily:${req.dateStr}`
      : `campaign:${req.levelNumber}:${req.customSeed ?? 'default'}`;
  }

  load(req) {
    const key = this._key(req);
    if (this.localCache.has(key)) {
      return Promise.resolve(this.localCache.get(key));
    }

    const runMainThread = () => new Promise((resolve, reject) => {
      setTimeout(() => {
        try {
          const res = req.mode === 'daily'
            ? generateDailyLevel(req.dateStr)
            : generateCampaignLevel(req.levelNumber, req.customSeed);
          this.localCache.set(key, res);
          resolve(res);
        } catch (err) {
          reject(err);
        }
      }, 0);
    });

    if (!this.worker) {
      return runMainThread();
    }

    return new Promise((resolve, reject) => {
      const requestId = this.nextId++;
      this.pending.set(requestId, {
        resolve: (res) => {
          this.localCache.set(key, res);
          resolve(res);
        },
        reject,
        fallback: () => {
          runMainThread().then(resolve, reject);
        },
      });
      this.worker.postMessage({ type: 'GET_LEVEL', requestId, ...req });
    });
  }

  prefetch(req) {
    const key = this._key(req);
    if (this.localCache.has(key)) return;
    if (this.worker) {
      this.worker.postMessage({ type: 'PREFETCH', ...req });
    }
  }
}

/**
 * Hydrate iOS Safari 180x180 PNG apple-touch-icon from our in-house logo.svg
 * so iPhone "Add to Home Screen" gets a crisp full-bleed icon with zero binary assets in repo.
 */
function hydrateIosTouchIcon() {
  try {
    const link = document.getElementById('appleTouchIcon');
    if (!link) return;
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
    this.hintsUsed = 0;
    this.isBusy = false;
    this.toastTimer = null;
    this.deferredInstallPrompt = null;

    this._bindDom();
    this.renderer = new DoggosRenderer(this.el.svgBoard, {
      palette: this.save.palette,
      reducedMotion: this.save.reducedMotion,
      batterySaver: this.save.batterySaver,
      speedMultiplier: this.save.speedMultiplier || 1,
      sound: this.sound,
      onDogTap: (dogId) => this.handleDogTap(dogId),
    });

    this._applyBodyPrefs();
    this._bindEvents();
    this._initPwaInstallHook();
    hydrateIosTouchIcon();
    registerPwaServiceWorker();

    // Boot from URL params or saved progress
    const initialReq = this._parseUrlRequest();
    this.startRequest(initialReq);
  }

  _bindDom() {
    const q = (id) => document.getElementById(id);
    this.el = {
      svgBoard: q('svgBoard'),
      stageBadge: q('stageBadge'),
      stageTitle: q('stageTitle'),
      stageBanner: q('stageBanner'),
      stageBannerText: q('stageBannerText'),
      toast: q('gameToast'),
      loadingOverlay: q('loadingOverlay'),

      btnBrandMenu: q('btnBrandMenu'),
      btnSpeed: q('btnSpeed'),
      btnDaily: q('btnDaily'),
      dailyDot: q('dailyDot'),
      btnSound: q('btnSound'),
      iconSoundOn: q('iconSoundOn'),
      iconSoundOff: q('iconSoundOff'),
      btnMenu: q('btnMenu'),

      btnHint: q('btnHint'),
      btnRestart: q('btnRestart'),
      btnStages: q('btnStages'),

      // Result modal
      resultModal: q('resultModal'),
      resultIcon: q('resultIcon'),
      resultHeading: q('resultHeading'),
      resultBody: q('resultBody'),
      resultMeta: q('resultMeta'),
      btnResultPrimary: q('btnResultPrimary'),
      btnResultRetry: q('btnResultRetry'),

      // Menu / Settings / Levels modal
      menuModal: q('menuModal'),
      btnCloseMenu: q('btnCloseMenu'),
      jumpLevelInput: q('jumpLevelInput'),
      btnJumpLevel: q('btnJumpLevel'),
      toggleContrast: q('toggleContrast'),
      toggleBattery: q('toggleBattery'),
      toggleReduced: q('toggleReduced'),
      seedDisplay: q('seedDisplay'),
      btnCopyLink: q('btnCopyLink'),
      btnNewSeed: q('btnNewSeed'),
      levelGrid: q('levelGrid'),
      dailySummary: q('dailySummary'),
      btnPlayDailyFromMenu: q('btnPlayDailyFromMenu'),
      iosInstallBox: q('iosInstallBox'),
      btnInstallPwa: q('btnInstallPwa'),
    };
  }

  _applyBodyPrefs() {
    document.body.classList.toggle('high-contrast', this.save.palette === 'highContrast');
    document.body.classList.toggle('reduced-motion', this.save.reducedMotion || this.save.batterySaver);
    this.el.iconSoundOn.classList.toggle('hidden', !this.save.soundEnabled);
    this.el.iconSoundOff.classList.toggle('hidden', this.save.soundEnabled);
    this.el.btnSound.setAttribute('aria-pressed', String(this.save.soundEnabled));
    const isFast = (this.save.speedMultiplier || 1) >= 2;
    this.el.btnSpeed.textContent = isFast ? '2×' : '1×';
    this.el.btnSpeed.classList.toggle('fast', isFast);
    this.el.toggleContrast.checked = this.save.palette === 'highContrast';
    this.el.toggleBattery.checked = this.save.batterySaver;
    this.el.toggleReduced.checked = this.save.reducedMotion;

    const today = getLocalDateKey();
    const dailyDone = Boolean(this.save.dailyCompleted[today]);
    this.el.dailyDot.classList.toggle('hidden', dailyDone);
    this.el.dailySummary.textContent = dailyDone
      ? `Today solved! Streak: ${this.save.dailyStreak}`
      : `Fresh special puzzle · Streak: ${this.save.dailyStreak}`;
  }

  _parseUrlRequest() {
    try {
      const search = new URLSearchParams(window.location.search);
      const hashStr = window.location.hash.replace(/^#/, '');
      const hash = new URLSearchParams(hashStr.includes('=') ? hashStr : '');
      const daily = search.get('daily') || hash.get('daily');
      if (daily && /^\d{4}-\d{2}-\d{2}$/.test(daily)) {
        return { mode: 'daily', dateStr: daily };
      }
      const lvlRaw = search.get('level') || hash.get('level');
      const seedRaw = search.get('seed') || hash.get('seed');
      if (lvlRaw) {
        const lvl = Math.max(1, Math.min(1000, parseInt(lvlRaw, 10) || 1));
        return {
          mode: 'campaign',
          levelNumber: lvl,
          customSeed: seedRaw ? parseSeedCode(seedRaw) : null,
        };
      }
    } catch (_) {}
    return {
      mode: 'campaign',
      levelNumber: Math.max(1, this.save.currentLevel || 1),
      customSeed: null,
    };
  }

  _syncUrl() {
    if (!this.level) return;
    try {
      const url = new URL(window.location.href);
      if (this.level.isDaily) {
        url.searchParams.delete('level');
        url.searchParams.delete('seed');
        url.searchParams.set('daily', this.level.dailyDate);
      } else {
        url.searchParams.delete('daily');
        url.searchParams.set('level', String(this.level.levelNumber));
        if (this.currentReq && this.currentReq.customSeed) {
          url.searchParams.set('seed', formatSeedCode(this.level.seed));
        } else {
          url.searchParams.delete('seed');
        }
      }
      window.history.replaceState(null, '', url.toString());
    } catch (_) {
      // Ignore on file:// or restricted origin
    }
  }

  async startRequest(req) {
    this.isBusy = true;
    this.currentReq = req;
    this._closeModals();
    this.el.loadingOverlay.classList.remove('hidden');

    try {
      const result = await this.loader.load(req);
      this.level = result.level;
      this.levelMeta = result.meta;
      this.state = createGameState(this.level);
      this.hintsUsed = 0;

      if (!this.level.isDaily) {
        this.save.currentLevel = this.level.levelNumber;
        persistSave(this.save);
      }

      this._updateStageHeader();
      this._updateDockControls();
      this.renderer.mountLevel(this.level, this.state);
      this._syncUrl();

      // Prefetch next campaign level off-thread
      if (!this.level.isDaily) {
        this.loader.prefetch({
          mode: 'campaign',
          levelNumber: this.level.levelNumber + 1,
          customSeed: null,
        });
      }
    } catch (err) {
      this._showToast('Could not load stage — tap Restart', 2500);
    } finally {
      this.el.loadingOverlay.classList.add('hidden');
      this.isBusy = false;
    }
  }

  _updateStageHeader() {
    const lv = this.level;
    if (!lv) return;

    if (lv.isDaily) {
      this.el.stageTitle.textContent = 'Daily Doggo';
      this.el.stageBadge.textContent = lv.dailyDate.slice(5);
      this.el.stageBadge.dataset.kind = 'daily';
    } else {
      this.el.stageTitle.textContent = `Level ${lv.levelNumber}`;
      if (lv.hasBoss) {
        this.el.stageBadge.textContent = 'BOSS';
        this.el.stageBadge.dataset.kind = 'boss';
      } else if (lv.role === 'extra-hard') {
        this.el.stageBadge.textContent = 'X-HARD';
        this.el.stageBadge.dataset.kind = 'special';
      } else if (lv.role === 'hard') {
        this.el.stageBadge.textContent = 'HARD';
        this.el.stageBadge.dataset.kind = 'hard';
      } else if (lv.role === 'medium') {
        this.el.stageBadge.textContent = 'MED';
        this.el.stageBadge.dataset.kind = 'fish';
      } else {
        this.el.stageBadge.textContent = 'EASY';
        this.el.stageBadge.dataset.kind = 'normal';
      }
    }

    const chips = [];
    if (lv.subtitle) chips.push(lv.subtitle);
    if (lv.pipeMode === 'species') {
      chips.push('🦴 Left = Dogs · 🐟 Right = Cats');
    } else if (lv.hasTwinColorSpecies && !lv.subtitle.toLowerCase().includes('twin')) {
      chips.push('Same-Color Dogs & Cats');
    } else if (lv.hasCats && !lv.subtitle.toLowerCase().includes('cat')) {
      chips.push('🐱 Cats eat Fish');
    }

    if (chips.length > 0) {
      this.el.stageBannerText.textContent = chips.join(' · ');
      this.el.stageBanner.classList.remove('hidden');
    } else {
      this.el.stageBanner.classList.add('hidden');
    }

    this.el.seedDisplay.textContent = formatSeedCode(lv.seed);
  }

  _updateDockControls() {
    this.el.btnHint.disabled = !this.state || this.state.status !== 'PLAYING';
  }

  handleDogTap(dogId) {
    if (this.isBusy || !this.state || this.state.status !== 'PLAYING') return;
    this.sound.unlock();
    // Flush any previous turn's remaining animation so rapid taps stay crisp
    this.renderer.flushPlayback();

    const prev = this.state;
    const res = dispatchDog(prev, dogId, true);

    if (!res.ok) {
      this.sound.blocked();
      haptic([16, 26, 16]);
      this.renderer.showBlockedFeedback(dogId, res.blockedInfo);
      this._announceBlocked(res.blockedInfo);
      return;
    }

    haptic(10);
    this.state = res.state;
    this.renderer.clearHint();
    this._updateDockControls();

    const finalStatus = this.state.status;
    this.renderer.playTransition(
      prev,
      this.state,
      res.events,
      () => {
        if (finalStatus === 'WON') {
          this._handleWin();
        } else if (finalStatus === 'LOST') {
          this._handleLoss();
        }
      },
      () => {
        haptic([12, 22, 18]);
        this._showToast('Gate unlocked! 🔑', 1500);
      }
    );
  }

  _announceBlocked(info) {
    if (!info) return;
    if (info.reason === 'LOCKED_GATE') {
      const keyDog = this.level.dogs[info.lockedBy];
      const st = keyDog ? getBreedStyle(keyDog.color, this.save.palette) : null;
      this._showToast(`Fenced! Feed the Key ${st ? st.name : 'Dog'} first 🔑`);
    } else if (info.reason === 'NEED_TWO_BOWLS') {
      this._showToast('Best Buddies need 2 open bowls 🪢');
    } else if (info.reason === 'BOWLS_FULL') {
      this._showToast(`All ${this.level.maxBays} bowls are full!`);
    } else if (info.blockerIds && info.blockerIds.length > 0) {
      const blocker = this.level.dogs[info.blockerIds[0]];
      const st = blocker ? getBreedStyle(blocker.color, this.save.palette) : null;
      const prefix = info.reason === 'BUDDY_BLOCKED' ? 'Buddy path blocked' : 'Path blocked';
      this._showToast(`${prefix} by ${st ? st.name : 'another dog'}!`);
    }
  }

  handleHint() {
    if (this.isBusy || !this.state || this.state.status !== 'PLAYING') return;
    this.sound.unlock();
    this.renderer.flushPlayback();

    const solveRes = solveFromState(this.state, {
      maxNodes: SOLVER_BUDGET.hintMaxNodes,
      maxTimeMs: SOLVER_BUDGET.hintMaxMs,
    });

    if (solveRes.solvable && solveRes.moves && solveRes.moves.length > 0) {
      const targetId = solveRes.moves[0];
      const dog = this.level.dogs[targetId];
      const st = getBreedStyle(dog.color, this.save.palette);
      this.hintsUsed++;
      this.renderer.showHint(targetId);
      this._showToast(`Hint: tap the ${dog.isBoss ? 'Boss ' : ''}${st.name}!`, 2400);
      this.sound.board(0.8);
    } else if (!solveRes.timedOut) {
      this._showToast('No winning path left — tap Restart!', 2600);
      this.sound.blocked();
    } else {
      const legal = getLegalMoves(this.state);
      if (legal.length > 0) {
        const ringCounts = new Int16Array(MAX_COLORS);
        for (const t of this.state.ring) {
          if (t) ringCounts[t.color] += t.value;
        }
        legal.sort((a, b) => ringCounts[this.level.dogs[b].color] - ringCounts[this.level.dogs[a].color]);
        const pick = legal[0];
        const st = getBreedStyle(this.level.dogs[pick].color, this.save.palette);
        this.renderer.showHint(pick);
        this._showToast(`Try the ${st.name}!`, 2200);
      }
    }
  }

  handleRestartSameSeed() {
    if (this.isBusy || !this.level) return;
    this.renderer.flushPlayback();
    this._closeModals();
    this.state = createGameState(this.level);
    this.hintsUsed = 0;
    this.renderer.mountLevel(this.level, this.state);
    this._updateDockControls();
    this._showToast('Level restarted', 1200);
  }

  handleNewSeed() {
    if (this.isBusy || !this.level) return;
    const freshSeed = ((Date.now() ^ (Math.random() * 0xffffffff)) >>> 0) || 42;
    const lvlNum = this.level.isDaily ? Math.max(1, this.save.currentLevel || 1) : this.level.levelNumber;
    this.startRequest({
      mode: 'campaign',
      levelNumber: lvlNum,
      customSeed: freshSeed,
    });
  }

  _handleWin() {
    this.sound.win();
    haptic([18, 36, 30]);
    this.save.totalWins = (this.save.totalWins || 0) + 1;

    if (this.level.isDaily) {
      const dateStr = this.level.dailyDate;
      if (!this.save.dailyCompleted[dateStr]) {
        this.save.dailyCompleted[dateStr] = true;
        // Increment daily streak if yesterday or first daily
        const prevDate = this.save.lastDailyDate;
        if (prevDate && this._isConsecutiveDay(prevDate, dateStr)) {
          this.save.dailyStreak = (this.save.dailyStreak || 0) + 1;
        } else {
          this.save.dailyStreak = 1;
        }
        this.save.lastDailyDate = dateStr;
      }
    } else if (this.level.levelNumber >= this.save.unlockedLevel) {
      this.save.unlockedLevel = this.level.levelNumber + 1;
    }
    persistSave(this.save);
    this._applyBodyPrefs();

    setTimeout(() => {
      this.el.resultIcon.textContent = this.level.hasBoss ? '👑' : '🐾';
      this.el.resultHeading.textContent = this.level.isDaily
        ? 'Daily Doggo Fed!'
        : this.level.hasBoss
          ? `${this.level.bossTitle || 'Boss'} Happy!`
          : `Level ${this.level.levelNumber} Clear!`;
      this.el.resultBody.textContent = 'Every good doggo & kitty got their treats.';
      this.el.resultMeta.textContent = `Moves: ${this.state.movesMade} · Peak bowls: ${this.state.peakBayUsage}/${this.level.maxBays}`;

      this.el.btnResultPrimary.textContent = this.level.isDaily
        ? `Play Level ${this.save.currentLevel}`
        : `Next · Level ${this.level.levelNumber + 1}`;
      this.el.btnResultRetry.textContent = 'Replay Level';
      this.el.btnResultPrimary.classList.remove('hidden');
      this.el.btnResultRetry.className = 'btn-secondary';
      this.el.resultModal.classList.remove('hidden');
    }, 180);
  }

  _handleLoss() {
    this.sound.lose();
    setTimeout(() => {
      this.el.resultIcon.textContent = '🥣';
      this.el.resultHeading.textContent = 'Bowls Jammed!';
      this.el.resultBody.textContent = 'No matching snacks on the belt right now. Plan a fresh line and retry!';
      this.el.resultMeta.textContent = `Fed ${this.state.completedDogs} of ${this.level.dogs.length} pets`;

      this.el.btnResultRetry.textContent = 'Retry Level';
      this.el.btnResultRetry.className = 'btn-primary';
      this.el.btnResultPrimary.classList.add('hidden');
      this.el.resultModal.classList.remove('hidden');
    }, 140);
  }

  _isConsecutiveDay(prevStr, nextStr) {
    const a = new Date(`${prevStr}T00:00:00`);
    const b = new Date(`${nextStr}T00:00:00`);
    const diffDays = Math.round((b - a) / 86400000);
    return diffDays === 1;
  }

  _openMenu() {
    this._renderLevelGrid();
    this._updateInstallUi();
    this.el.menuModal.classList.remove('hidden');
  }

  _closeModals() {
    this.el.resultModal.classList.add('hidden');
    this.el.menuModal.classList.add('hidden');
  }

  _renderLevelGrid() {
    const grid = this.el.levelGrid;
    grid.textContent = '';
    const maxShow = Math.max(60, this.save.unlockedLevel + 10);
    for (let i = 1; i <= maxShow; i++) {
      const spec = getCampaignStageSpec(i);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'lvl-chip';
      if (this.level && !this.level.isDaily && this.level.levelNumber === i) {
        btn.classList.add('current');
      } else if (i < this.save.unlockedLevel) {
        btn.classList.add('done');
      }
      if (spec.hasBoss) btn.classList.add('is-boss');
      else if (spec.role === 'extra-hard') btn.classList.add('is-xhard');

      const tag = spec.hasBoss ? '👑' : spec.maxBays === 3 ? '🔥' : spec.maxBays === 5 ? '🐾' : spec.pipeMode === 'species' ? '🐟' : spec.keyGates > 0 ? '🔑' : spec.buddyPairs > 0 ? '🪢' : '';
      btn.textContent = tag ? `${i} ${tag}` : String(i);
      btn.setAttribute('aria-label', `Play Level ${i} (${spec.subtitle || spec.role})`);
      btn.addEventListener('click', () => {
        this.startRequest({ mode: 'campaign', levelNumber: i, customSeed: null });
      });
      grid.appendChild(btn);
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
    this.el.btnBrandMenu.addEventListener('click', () => this._openMenu());

    this.el.btnSpeed.addEventListener('click', () => {
      this.save.speedMultiplier = (this.save.speedMultiplier || 1) >= 2 ? 1 : 2;
      persistSave(this.save);
      this._applyBodyPrefs();
      this.renderer.setPreferences({ speedMultiplier: this.save.speedMultiplier });
      this._showToast(this.save.speedMultiplier === 2 ? 'Speed: 2× Fast' : 'Speed: 1× Relaxed', 1200);
    });

    this.el.btnDaily.addEventListener('click', () => {
      this.startRequest({ mode: 'daily', dateStr: getLocalDateKey() });
    });

    this.el.btnSound.addEventListener('click', () => {
      this.save.soundEnabled = !this.save.soundEnabled;
      this.sound.setEnabled(this.save.soundEnabled);
      persistSave(this.save);
      this._applyBodyPrefs();
      if (this.save.soundEnabled) this.sound.tap();
    });

    this.el.btnMenu.addEventListener('click', () => this._openMenu());
    this.el.btnStages.addEventListener('click', () => this._openMenu());
    this.el.btnCloseMenu.addEventListener('click', () => this._closeModals());

    this.el.btnHint.addEventListener('click', () => this.handleHint());
    this.el.btnRestart.addEventListener('click', () => this.handleRestartSameSeed());

    this.el.btnResultPrimary.addEventListener('click', () => {
      const nextLvl = this.level && !this.level.isDaily
        ? this.level.levelNumber + 1
        : Math.max(1, this.save.currentLevel || 1);
      this.startRequest({ mode: 'campaign', levelNumber: nextLvl, customSeed: null });
    });
    this.el.btnResultRetry.addEventListener('click', () => this.handleRestartSameSeed());

    this.el.btnPlayDailyFromMenu.addEventListener('click', () => {
      this.startRequest({ mode: 'daily', dateStr: getLocalDateKey() });
    });

    const doJump = () => {
      const n = parseInt(this.el.jumpLevelInput.value, 10);
      if (Number.isFinite(n) && n >= 1 && n <= 1000) {
        this.startRequest({ mode: 'campaign', levelNumber: n, customSeed: null });
      }
    };
    this.el.btnJumpLevel.addEventListener('click', doJump);
    this.el.jumpLevelInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') doJump();
    });
    document.querySelectorAll('.quick-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        const n = parseInt(chip.dataset.jump, 10);
        if (n >= 1) this.startRequest({ mode: 'campaign', levelNumber: n, customSeed: null });
      });
    });

    this.el.toggleContrast.addEventListener('change', (e) => {
      this.save.palette = e.target.checked ? 'highContrast' : 'default';
      persistSave(this.save);
      this._applyBodyPrefs();
      this.renderer.setPreferences({ palette: this.save.palette });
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

    this.el.btnNewSeed.addEventListener('click', () => this.handleNewSeed());

    this.el.btnCopyLink.addEventListener('click', async () => {
      this._syncUrl();
      const shareUrl = window.location.href;
      try {
        if (navigator.share) {
          await navigator.share({ title: 'Doggos Puzzle', text: `Try this Doggos puzzle!`, url: shareUrl });
          return;
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(shareUrl);
          this._showToast('Seed link copied!', 1600);
          return;
        }
      } catch (_) {}
      this._showToast(`Seed: ${formatSeedCode(this.level ? this.level.seed : 0)}`, 1800);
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

    // Backdrop click closes menu
    this.el.menuModal.addEventListener('click', (e) => {
      if (e.target === this.el.menuModal) this._closeModals();
    });

    // Full keyboard accessibility (Z Undo, H Hint, R Restart, Arrow focus across dogs, Esc close)
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        this._closeModals();
        return;
      }
      if (!this.el.menuModal.classList.contains('hidden') || !this.el.resultModal.classList.contains('hidden')) {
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

    // Battery & lifecycle suspension
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.renderer.pause();
        this.sound.suspend();
      } else {
        this.renderer.wake();
      }
    });
    window.addEventListener('pagehide', () => {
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
