/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chesscrypt — Main Game Controller
 * Wires zero-dep Chess rules, interactive SVG Board, local Maia-3 ONNX opponent,
 * local Stockfish WASM Blunder Judge, procedural Web Audio, toggleable Death Modes
 * (blunder | checkmate), No-Hit streaks, and localStorage autosave/ledger.
 */

import { Chess, START_FEN } from './chess.js?v=2';
import { SoulsBoard } from './board.js?v=71';
import { SoulsAudio } from './audio.js?v=10';
import { evalForColor, evalWinProb, detectBlunder } from './judge.js?v=13';
import { SaveStore, STORAGE_KEYS, MAX_IMPORT_BYTES } from './adapters/save-store.js?v=8';
import { AchievementBus } from './adapters/achievement-bus.js?v=9';
import { EngineAdapter } from './adapters/engine-adapter.js?v=22';
import { loc } from './data/loc.js?v=1';
import { isNodeUnlocked, isSectorUnlocked, resolveActiveSectorId } from './data/sectors.js?v=5';
import { getBoss } from './data/bosses.js?v=5';
import { getRelic, isCursedSeal } from './data/relics.js?v=4';
import { getCosmetic } from './data/cosmetics.js?v=5';
import {
  CryptMapView,
  buildCryptEncounterConfig,
  applyCryptVictoryProgression
} from './campaign/map-view.js?v=51';
import {
  hasEquippedRelic,
  normalizeEquippedRelics,
  normalizeEquippedCursedSeal,
  isRelicSuppressedByCursedSeal,
  buildCryptPgnEventHeader,
  buildNullMoveFen,
  shouldTollDreadBell,
  evaluateFocusCensorStep,
  getMinPlayerDecisionPly,
  FOCUS_CENSOR_TARGET_STREAK,
  canTriggerIroncladSeal,
  generateThreeOmensCandidates,
  isPureCryptVictory,
  createRelicIconSvg
} from './campaign/loadout-ui.js?v=36';
import {
  recordCompletedGame,
  buildMimicCounterPlan
} from './campaign/habit-profiler.js?v=9';
import {
  resolveEquippedCosmetics,
  equipCosmeticInState,
  evaluateSectorOneBadges,
  formatBadgeUnlockToast,
  renderAppearanceSection,
  renderAppearancePickerPopup,
  renderAchievementsSection
} from './campaign/trophies-ui.js?v=28';
import {
  BOSS_ROSTER,
  BOSS_STYLE_IDS,
  getBossMeta,
  isValidBossStyle,
  getBossStyleMeta,
  detectInitialLocale,
  normalizeLocale,
  setLocale,
  getLocale,
  t,
  pluralPl,
  pluralEn,
  applyDomTranslations
} from './i18n.js?v=65';
import {
  createStyleIconSvg,
  createBossIconSvg,
  bindDialogDismiss
} from './ui-helpers.js?v=3';

const STORAGE_PREFS_KEY = STORAGE_KEYS.prefs;
const STORAGE_STATS_KEY = STORAGE_KEYS.stats;
const STORAGE_RUN_KEY = STORAGE_KEYS.activeRun;

/**
 * Tiny zero-dep 1-ply safety-net mover used ONLY if neither Maia-3 nor Stockfish
 * binaries have been placed in ./vendor/ yet, so the UI remains immediately testable.
 */
function pickEmergencyLocalMove(chess) {
  const moves = chess.legalMoves();
  if (!moves.length) return null;
  const pieceVal = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  let best = [];
  let bestScore = -1e9;
  for (const m of moves) {
    let score = Math.random() * 0.6;
    if (m.captured) score += (pieceVal[m.captured] || 1) * 3 - (pieceVal[m.piece] || 0) * 0.25;
    if (m.promotion) score += 8;
    const toRow = m.to >> 3;
    const toCol = m.to & 7;
    if (toRow >= 2 && toRow <= 5 && toCol >= 2 && toCol <= 5) score += 0.4;
    if (score > bestScore + 0.05) {
      bestScore = score;
      best = [m];
    } else if (Math.abs(score - bestScore) <= 0.05) {
      best.push(m);
    }
  }
  return best[Math.floor(Math.random() * best.length)].uci;
}

class ChesscryptApp {
  constructor() {
    this._isVirginVisit = this._detectVirginVisit();

    this.chess = new Chess();
    this.audio = new SoulsAudio();
    this.saveStore = new SaveStore();
    this.achievementBus = new AchievementBus(this.saveStore);
    this.engine = new EngineAdapter();

    this.prefs = this._sanitizePrefs(this._loadJson(STORAGE_PREFS_KEY, {}));
    setLocale(this.prefs.locale);
    this.stats = this._sanitizeStats(this._loadJson(STORAGE_STATS_KEY, {}));
    this.campaignState = this.saveStore.loadCampaignState();
    this.activeMode = this.campaignState.activeMode === 'crypt' ? 'crypt' : 'trainer';
    this._arenaOwner = 'trainer';
    this.cryptEncounter = null;
    this.cryptMapView = null;

    this.cleanMoves = 0;
    this.noHitEligible = true;
    this.activeBossStyle = null;
    this.stylePopoverOpen = false;
    this.relicPopoverId = null;
    this.enginePopoverOpen = false;
    this.flaskPopoverOpen = false;
    this.runFlaskCap = this.prefs.flaskCap;
    this.flasksSpent = 0;
    this.flasksLeft = this.prefs.flaskCap;
    this.flaskAnimTimer = null;
    this.foresightSpent = 0;
    this.foresightLeft = this.prefs.foresightCap;
    this.foresightRevealed = null;
    this.foresightCache = new Map();
    this.foresightUnlockedFens = new Set();
    this._foresightPending = false;
    this._foresightReqId = 0;
    this.evalBeforeBossMove = null;
    this.bossStaggered = false;
    this.bossStaggerPly = null;
    this.bossStaggerPreWin = null;
    this.staggerEvaluatedPly = -1;
    this.staggerRevealTimer = null;
    this.ironcladUsed = false;
    this.focusCensorUsed = false;
    this.focusCensorStreak = 0;
    this.dreadBellActive = false;
    this.dreadBellPly = null;
    this.dreadBellMateIn = null;
    this.dreadBellEvaluatedPly = -1;
    this.cryptRelicsUsed = 0;
    this.riposteTimer = null;
    this.riposteBarTimer = null;
    this.riposteShownAt = 0;
    this.turnToken = 0;
    this.maiaReadyState = 'standby';  // standby | loading | ready | unavailable
    this.judgeReadyState = 'standby'; // standby | loading | ready | unavailable
    this.maiaBootRes = null;
    this.judgeBootRes = null;
    this.maiaBootPromise = null;
    this.judgeBootPromise = null;
    this.maiaLoadPct = 0;
    this.maiaLoadLabel = t('load.maia');
    this._enginesBootStarted = false;
    this.enginesBooted = false;
    this._prefsDirty = false;
    this.overlayActive = false;
    this.overlayPromptKey = 'splash.promptBoardHtml';
    this.splashShownAt = 0;
    this.splashDismissTimer = null;
    this.postMortem = null;
    this._pendingPostMortemSnapshot = null;
    this._pendingPostMortemLoad = false;
    this._hydratedShellRevealed = false;
    this.pendingMissedWin = null;
    this.missedWinTimer = null;
    this.positionalSlipTimer = null;
    this.vitalityHitTimer = null;
    this.lastVitalityEval = null;
    this.replayVitalityEval = null;
    this.lastOverlayKind = null;
    this.toastTimer = null;
    this._badgeToastTimer = null;
    this._pendingBadgeToastIds = [];
    this._pendingBadgeTierUp = null;
    this._habitRecordedForRun = false;
    this._activeSettingsTab = 'match';
    this._appearancePickerSlot = null;
    this.copyResetTimer = null;
    this._bossDelayTimer = null;
    this._deferredBossTurn = null;
    this._bossThinkingToken = null;
    this._bossThinkSeq = 0;
    this._awaitingPlayerMoveJudge = false;
    this._activeJudgeContext = null;
    this._pausedMidJudge = null;
    this._judgeSeq = 0;
    this._pendingRunSave = false;
    this._pendingRunSaveOpts = null;
    this._lastSavedStatsJson = null;
    this._battleRelicsSig = null;
    this._lastUndoClickAt = 0;
    this._lastRestartClickAt = 0;
    this._riposteRaf = 0;
    this._bossModalClosingForRestart = false;
    this._settingsOpenSnapshot = null;
    this._turnUiThinking = false;
    this._turnUiCustomKey = null;

    // Per-game evaluated player moves for slow-bleed detection & turning-point review
    this.moveEvalLog = [];
    this.deepLostStreak = 0;
    this.bleedOutContinued = false;
    this.trainerStartFen = START_FEN;
    this.trainerScrollId = null;
    this._grimoireFeedback = null;
    this._grimoireFeedbackTimer = null;

    // Baseline Stockfish eval keyed by FEN before player's move
    this.baselineFen = null;
    this.baselinePromise = null;
    this.baselineResolvedFen = null;
    this.baselineResolvedRaw = null;

    this._cacheDom();
    applyDomTranslations(document);
    this.board = new SoulsBoard(this.dom.boardMount, {
      orientation: this.prefs.playerColor,
      onMove: (moveSpec) => this._handlePlayerMove(moveSpec)
    });
    this.cryptMapView = new CryptMapView(this.dom.cryptShell, {
      onEnterFight: (bossId, opts) => this._handleCryptMapEnterFight(bossId, opts),
      onChangeLoadout: (nextEquipped) => this._handleCryptLoadoutChange(nextEquipped),
      onChangeCursedSeal: (nextSeal) => this._handleCryptCursedSealChange(nextSeal),
      onSelectSector: (sectorId) => this._handleCryptSectorChange(sectorId),
      onOpenGrimoire: (scrollId) => this._openGrimoire(scrollId)
    });
    // Stage-1 lazy-loaded modules (0 KB cold-start parse for non-initial surfaces)
    this._explainerMod = null;
    this._explainerPromise = null;
    this._grimoireDataMod = null;
    this._grimoireDataPromise = null;
    this.grimoireModal = null;
    this._grimoireModalPromise = null;
    this._grimoireOpenSeq = 0;
    this._grimoireLoading = false;
    this.tutorialModal = null;
    this._tutorialModalPromise = null;
    this._tutorialLoading = false;

    this._bindUi();
    this.achievementBus.onUnlock((event) => {
      if (event?.id && event?.meta?.source !== 'sync') {
        this._queueBadgeUnlockToast(event);
      }
      if (event?.isLastInBatch === false) return;
      this.campaignState = this.saveStore.loadCampaignState();
      this._syncCrestTierUi();
      if (this.activeMode === 'crypt' && !this._isInCryptBattle()) {
        this._renderCryptMap({ sectorId: this.cryptMapView?.sectorId || null });
      }
    });
    // Backfill any already-earned campaign milestone badges in one batched write on boot
    this.achievementBus.unlockBadges(evaluateSectorOneBadges(this.campaignState), { source: 'sync' });
    this.campaignState = this.saveStore.loadCampaignState();
    this._restoreOrStartRun();
    this._syncCrestTierUi();
    this._applyActiveMode(this.activeMode, { persist: false, resumeTrainer: false });
    if (!this._pendingPostMortemLoad) {
      this._revealHydratedShell();
    }
    if (this.prefs.coffeeThanksPending && !document.hidden) {
      this._flushPendingCoffeeThanks();
    }
    this._registerServiceWorker();
    const openingTutorial = this._isVirginVisit && !this.prefs.tutorialSeen;
    if (openingTutorial) {
      this._openTutorialModalLazy();
    }
    // Defer WASM/ONNX engine startup while browsing the Crypt Map or reading the first-run Tutorial
    const deferEngineBoot = (this.activeMode === 'crypt' && !this._isInCryptBattle()) || openingTutorial;
    if (deferEngineBoot) {
      this._updateEngineDiagnostics();
      this._syncFooterButtons();
    } else {
      this._bootEngines();
    }
  }

  _revealHydratedShell() {
    if (this._hydratedShellRevealed) return;
    this._hydratedShellRevealed = true;
    if (this.dom.appShell) {
      // Flush hydrated geometry/styles while all transitions are disabled, then reveal on the next
      // animation frame so WebKit/Safari commits dark chrome before enabling transitions.
      void this.dom.appShell.offsetWidth;
      requestAnimationFrame(() => {
        delete document.documentElement.dataset.hydrating;
        this.dom.appShell?.classList.remove('app-hydrating');
      });
    } else {
      delete document.documentElement.dataset.hydrating;
    }
  }

  _loadExplainer() {
    if (this._explainerMod) return Promise.resolve(this._explainerMod);
    if (!this._explainerPromise) {
      this._explainerPromise = import('./explainer.js?v=68')
        .then((mod) => {
          this._explainerMod = mod;
          return mod;
        })
        .catch((err) => {
          this._explainerPromise = null;
          throw err;
        });
    }
    return this._explainerPromise;
  }

  _loadGrimoireData() {
    if (this._grimoireDataMod) return Promise.resolve(this._grimoireDataMod);
    if (!this._grimoireDataPromise) {
      this._grimoireDataPromise = import('./data/grimoire.js?v=2')
        .then((mod) => {
          this._grimoireDataMod = mod;
          return mod;
        })
        .catch((err) => {
          this._grimoireDataPromise = null;
          throw err;
        });
    }
    return this._grimoireDataPromise;
  }

  _ensureGrimoireModal() {
    if (this.grimoireModal) return Promise.resolve(this.grimoireModal);
    if (!this._grimoireModalPromise) {
      this._grimoireModalPromise = import('./campaign/grimoire-ui.js?v=19')
        .then(({ GrimoireModal }) => {
          if (!this.grimoireModal) {
            this.grimoireModal = new GrimoireModal(this.dom.grimoireModal, {
              getCampaignState: () => this.campaignState,
              isInCryptBattle: () => this._isInCryptBattle(),
              onSparScroll: (scroll) => this.startTrainerScrollSpar(scroll?.id)
            });
          }
          return this.grimoireModal;
        })
        .catch((err) => {
          this._grimoireModalPromise = null;
          throw err;
        });
    }
    return this._grimoireModalPromise;
  }

  _ensureTutorialModal() {
    if (this.tutorialModal) return Promise.resolve(this.tutorialModal);
    if (!this._tutorialModalPromise) {
      this._tutorialModalPromise = import('./campaign/tutorial-ui.js?v=29')
        .then(({ TutorialModal }) => {
          if (!this.tutorialModal) {
            this.tutorialModal = new TutorialModal(this.dom.tutorialModal, {
              onComplete: (outcome) => this._handleTutorialComplete(outcome),
              isInCryptBattle: () =>
                this._isInCryptBattle() ||
                Boolean(this.campaignState?.activeCryptRun && !this.campaignState.activeCryptRun.pausedOnMap),
              onPlayCue: (cue) => this._playAudio(cue)
            });
          }
          return this.tutorialModal;
        })
        .catch((err) => {
          this._tutorialModalPromise = null;
          throw err;
        });
    }
    return this._tutorialModalPromise;
  }

  _hasActiveOrPendingPostMortem() {
    return Boolean(this.postMortem || this._pendingPostMortemLoad);
  }

  _isTutorialOpen() {
    return Boolean(this._tutorialLoading || this.tutorialModal?.isOpen?.() || this.dom.tutorialModal?.open);
  }

  async _openTutorialModalLazy({ afterOpen = null } = {}) {
    if (this.tutorialModal) {
      this.tutorialModal.open();
      afterOpen?.();
      return;
    }
    if (this._tutorialLoading) return;
    this._tutorialLoading = true;
    try {
      const modal = await this._ensureTutorialModal();
      this._tutorialLoading = false;
      modal?.open();
      afterOpen?.();
    } catch {
      this._tutorialLoading = false;
      this._resumeDeferredBossTurnIfReady();
      if (
        this._isInPlayableArena() &&
        !this._isBlockingModalOpen() &&
        !this.overlayActive &&
        !this._hasActiveOrPendingPostMortem() &&
        !this.chess.isGameOver() &&
        this.chess.turn !== this._getActivePlayerColor()
      ) {
        this._triggerBossTurn();
      }
    }
  }

  _detectVirginVisit() {
    try {
      return Object.values(STORAGE_KEYS).every((key) => localStorage.getItem(key) === null);
    } catch {
      return false;
    }
  }

  _openTutorialReplay({ afterOpen = null } = {}) {
    this._stopPostMortemAutoplay();
    this._closeAllInfoPopovers();
    if (
      this._isInPlayableArena() &&
      !this.overlayActive &&
      !this._hasActiveOrPendingPostMortem() &&
      !this.chess.isGameOver()
    ) {
      let rolledBackUnjudged = false;
      // Mirror _pauseTrainerForModeSwitch(): if opened during the 150-300ms Stockfish
      // Blunder Judge window, roll back the unjudged ply so blunder detection cannot be bypassed.
      if (this._awaitingPlayerMoveJudge || this._pausedMidJudge) {
        this._awaitingPlayerMoveJudge = false;
        this._activeJudgeContext = null;
        this._pausedMidJudge = null;
        this._judgeSeq++;
        const activeColor = this._getActivePlayerColor();
        if (this.chess.turn !== activeColor && this.chess.history.length > 0) {
          this.chess.undo();
          rolledBackUnjudged = true;
        }
      }
      const hadPendingForesight = Boolean(this._foresightPending);
      if (hadPendingForesight) {
        this._foresightReqId++;
        this._foresightPending = false;
      }
      if (rolledBackUnjudged || this.chess.turn !== this._getActivePlayerColor()) {
        this.turnToken++;
        this._clearPendingBossDelay();
        this._foresightReqId++;
        this._foresightPending = false;
        this.engine.cancelAll();
      }
      if (rolledBackUnjudged) {
        this.baselineFen = null;
        this.baselinePromise = null;
        this._syncBoard();
        this.board?.setInteractive?.(true);
        this._renderStats();
        this._updateTurnUi(false);
      } else if (hadPendingForesight) {
        this._renderForesightButton();
      }
    }
    this._openTutorialModalLazy({ afterOpen });
  }

  _handleTutorialComplete({ targetMode = null } = {}) {
    if (!this.prefs.tutorialSeen) {
      this.prefs.tutorialSeen = true;
      this._savePrefs();
    }
    const switchedToCrypt = targetMode === 'crypt' && this.activeMode !== 'crypt';
    const switchedToTrainer = targetMode === 'trainer' && this.activeMode !== 'trainer';
    const switchedMode = switchedToCrypt || switchedToTrainer;

    if (targetMode === 'crypt') {
      const focusStart = !this.campaignState?.nodeMastery?.hollow_pawn?.slain;
      const mapOpts = focusStart
        ? { cryptSectorId: 'outer_nave', cryptFocusNodeId: 'hollow_pawn' }
        : {};
      if (switchedToCrypt) {
        this._setActiveMode('crypt', mapOpts);
      } else if (!this._isInCryptBattle() && focusStart) {
        this._renderCryptMap({ sectorId: 'outer_nave', focusNodeId: 'hollow_pawn' });
      }
    } else if (switchedToTrainer) {
      this._setActiveMode('trainer');
    }

    const bootedNow = !this._enginesBootStarted && this._isInPlayableArena();
    if (bootedNow) {
      this._bootEngines({ autoStartTurn: !switchedMode });
    }

    if (
      !bootedNow &&
      !switchedMode &&
      this._isInPlayableArena() &&
      !this.overlayActive &&
      !this._hasActiveOrPendingPostMortem() &&
      !this.chess.isGameOver() &&
      this.chess.turn !== this._getActivePlayerColor()
    ) {
      this._triggerBossTurn();
    }
  }

  _registerServiceWorker() {
    if (this._swRegistered) return;
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    if (typeof location === 'undefined' || location.protocol === 'file:') return;
    this._swRegistered = true;
    try {
      navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {});
    } catch {
      // Ignore restricted contexts where Service Workers are unavailable
    }
  }

  _cacheDom() {
    const id = (s) => document.getElementById(s);
    this.dom = {
      appShell: id('appShell'),
      engineSubtitle: id('engineSubtitle'),
      bossSelect: id('bossSelect'),
      sideSelect: id('sideSelect'),
      bossDropdown: id('bossDropdown'),
      bossDropdownBtn: id('bossDropdownBtn'),
      bossDropdownIcon: id('bossDropdownIcon'),
      bossDropdownName: id('bossDropdownName'),
      bossDropdownElo: id('bossDropdownElo'),
      bossDropdownMenu: id('bossDropdownMenu'),
      sideModeControl: id('sideModeControl'),
      btnCryptBackMap: id('btnCryptBackMap'),
      btnRestart: id('btnRestart'),
      btnGrimoire: id('btnGrimoire'),
      btnMute: id('btnMute'),
      iconSoundOn: id('iconSoundOn'),
      iconSoundOff: id('iconSoundOff'),
      btnFullscreen: id('btnFullscreen'),
      iconFsEnter: id('iconFsEnter'),
      iconFsExit: id('iconFsExit'),
      btnHelp: id('btnHelp'),
      btnSettings: id('btnSettings'),
      deathModeControl: id('deathModeControl'),
      deathModeHint: id('deathModeHint'),
      engineStatusPill: id('engineStatusPill'),
      engineDot: id('engineDot'),
      enginePillText: id('enginePillText'),
      engineStatusPopover: id('engineStatusPopover'),
      btnCloseEnginePopover: id('btnCloseEnginePopover'),
      enginePopMaia: id('enginePopMaia'),
      enginePopJudge: id('enginePopJudge'),
      btnEngineOpenSettings: id('btnEngineOpenSettings'),
      loadProgressWrap: id('loadProgressWrap'),
      loadProgressLabel: id('loadProgressLabel'),
      loadProgressPct: id('loadProgressPct'),
      loadProgressFill: id('loadProgressFill'),
      bossBar: id('bossBar'),
      matchBarBtn: id('matchBarBtn'),
      bossTitle: id('bossTitle'),
      bossStyleBadge: id('bossStyleBadge'),
      bossStylePopover: id('bossStylePopover'),
      bspBossFull: id('bspBossFull'),
      btnCloseStylePopover: id('btnCloseStylePopover'),
      bossStyleLegendList: id('bossStyleLegendList'),
      bossEloTag: id('bossEloTag'),
      matchModeSep: id('matchModeSep'),
      matchModeTag: id('matchModeTag'),
      battleRelicIcons: id('battleRelicIcons'),
      battleRelicPopover: id('battleRelicPopover'),
      battleRelicPopoverIcon: id('battleRelicPopoverIcon'),
      battleRelicPopoverName: id('battleRelicPopoverName'),
      battleRelicPopoverDesc: id('battleRelicPopoverDesc'),
      battleRelicPopoverStatus: id('battleRelicPopoverStatus'),
      battleRelicPopoverNote: id('battleRelicPopoverNote'),
      btnCloseRelicPopover: id('btnCloseRelicPopover'),
      flaskInfoPopover: id('flaskInfoPopover'),
      btnCloseFlaskPopover: id('btnCloseFlaskPopover'),
      flaskPopCharges: id('flaskPopCharges'),
      btnFlaskOpenSettings: id('btnFlaskOpenSettings'),
      flaskBadge: id('flaskBadge'),
      flaskCount: id('flaskCount'),
      noHitBadge: id('noHitBadge'),
      turnStatus: id('turnStatus'),
      boardFrame: id('boardFrame'),
      replayBanner: id('replayBanner'),
      replayBannerText: id('replayBannerText'),
      boardMount: id('boardMount'),
      vitalityHud: id('vitalityHud'),
      vitalityState: id('vitalityState'),
      vitalityEval: id('vitalityEval'),
      vitalityBar: id('vitalityBar'),
      vitalityFill: id('vitalityFill'),
      bossStaggerBanner: id('bossStaggerBanner'),
      riposteBanner: id('riposteBanner'),
      foresightBanner: id('foresightBanner'),
      grimoireSparBanner: id('grimoireSparBanner'),
      grimoireSparName: id('grimoireSparName'),
      grimoireSparGoal: id('grimoireSparGoal'),
      btnGrimoireSparOpen: id('btnGrimoireSparOpen'),
      btnGrimoireSparExit: id('btnGrimoireSparExit'),
      foresightSafePill: id('foresightSafePill'),
      foresightText: id('foresightText'),
      btnDismissForesight: id('btnDismissForesight'),
      missedWinBanner: id('missedWinBanner'),
      missedWinText: id('missedWinText'),
      btnInspectMissed: id('btnInspectMissed'),
      btnDismissMissed: id('btnDismissMissed'),
      positionalSlipBanner: id('positionalSlipBanner'),
      toastBanner: id('toastBanner'),
      statusFooter: id('statusFooter'),
      statClean: id('statClean'),
      statBest: id('statBest'),
      btnForesight: id('btnForesight'),
      btnForesightLabel: id('btnForesightLabel'),
      btnUndo: id('btnUndo'),
      btnResign: id('btnResign'),
      btnCopyPgn: id('btnCopyPgn'),
      coffeeBanner: id('coffeeBanner'),
      coffeeBannerLink: id('coffeeBannerLink'),
      coffeeBannerLabel: id('coffeeBannerLabel'),
      btnDismissCoffee: id('btnDismissCoffee'),
      legalCoffeeLink: id('legalCoffeeLink'),
      helpSupportLink: id('helpSupportLink'),
      helpSupportLabel: id('helpSupportLabel'),
      soulsOverlay: id('soulsOverlay'),
      overlayTag: id('overlayTag'),
      overlayTitle: id('overlayTitle'),
      overlayDiagnosis: id('overlayDiagnosis'),
      overlayPrompt: id('overlayPrompt'),
      postMortemPanel: id('postMortemPanel'),
      pmBadge: id('pmBadge'),
      pmEval: id('pmEval'),
      pmBestHint: id('pmBestHint'),
      pmGameToggle: id('pmGameToggle'),
      pmHeadline: id('pmHeadline'),
      btnPmToggleSteps: id('btnPmToggleSteps'),
      btnPmToggleStepsLabel: id('btnPmToggleStepsLabel'),
      pmCompactBeat: id('pmCompactBeat'),
      pmCompactCaption: id('pmCompactCaption'),
      btnPmCompactPlay: id('btnPmCompactPlay'),
      iconPmCompactPlay: id('iconPmCompactPlay'),
      iconPmCompactPause: id('iconPmCompactPause'),
      pmCompactCounter: id('pmCompactCounter'),
      pmReplayCollapse: id('pmReplayCollapse'),
      pmReplaySection: id('pmReplaySection'),
      pmStepCaption: id('pmStepCaption'),
      btnPmBefore: id('btnPmBefore'),
      btnPmPrev: id('btnPmPrev'),
      btnPmPlay: id('btnPmPlay'),
      iconPmPlay: id('iconPmPlay'),
      iconPmPause: id('iconPmPause'),
      btnPmNext: id('btnPmNext'),
      btnPmEnd: id('btnPmEnd'),
      pmChips: id('pmChips'),
      pmActions: id('pmActions'),
      btnPmResume: id('btnPmResume'),
      btnPmResumeLabel: id('btnPmResumeLabel'),
      btnPmRollback: id('btnPmRollback'),
      btnPmRollbackLabel: id('btnPmRollbackLabel'),
      btnPmRestart: id('btnPmRestart'),
      btnPmRestartLabel: id('btnPmRestartLabel'),
      btnPmCryptMap: id('btnPmCryptMap'),
      btnPmCryptMapLabel: id('btnPmCryptMapLabel'),
      btnPmCopy: id('btnPmCopy'),
      btnPmCopyLabel: id('btnPmCopyLabel'),
      btnPmCopyExt: id('btnPmCopyExt'),
      settingsModal: id('settingsModal'),
      btnCloseSettingsX: id('btnCloseSettingsX'),
      btnCloseSettings: id('btnCloseSettings'),
      strictnessControl: id('strictnessControl'),
      judgeStrictnessHint: id('judgeStrictnessHint'),
      missedWinControl: id('missedWinControl'),
      missedWinHint: id('missedWinHint'),
      toggleSlowBleed: id('toggleSlowBleed'),
      toggleBossStagger: id('toggleBossStagger'),
      foresightControl: id('foresightControl'),
      foresightCapHint: id('foresightCapHint'),
      flaskControl: id('flaskControl'),
      flaskCapHint: id('flaskCapHint'),
      bossPaceControl: id('bossPaceControl'),
      bossPaceHint: id('bossPaceHint'),
      toggleBossStyles: id('toggleBossStyles'),
      languageControl: id('languageControl'),
      helpLangControl: id('helpLangControl'),
      tutorialLangControl: id('tutorialLangControl'),
      displayModeControl: id('displayModeControl'),
      displayModeHint: id('displayModeHint'),
      toggleThreat: id('toggleThreat'),
      toggleAudio: id('toggleAudio'),
      diagMaia: id('diagMaia'),
      diagJudge: id('diagJudge'),
      vendorSetupHint: id('vendorSetupHint'),
      bossLedger: id('bossLedger'),
      settingsTabs: id('settingsTabs'),
      appearanceMount: id('appearanceMount'),
      appearanceSubPopup: id('appearanceSubPopup'),
      appearanceSubPopupTitle: id('appearanceSubPopupTitle'),
      appearanceSubPopupBody: id('appearanceSubPopupBody'),
      btnCloseAppearanceSubPopup: id('btnCloseAppearanceSubPopup'),
      achievementsMount: id('achievementsMount'),
      btnResetStats: id('btnResetStats'),
      modeSwitcher: id('modeSwitcher'),
      modeTabTrainer: id('modeTabTrainer'),
      modeTabCrypt: id('modeTabCrypt'),
      cryptShell: id('cryptShell'),
      btnExportSave: id('btnExportSave'),
      btnImportSave: id('btnImportSave'),
      inputImportSave: id('inputImportSave'),
      saveBackupStatus: id('saveBackupStatus'),
      helpModal: id('helpModal'),
      grimoireModal: id('grimoireModal'),
      tutorialModal: id('tutorialModal'),
      loadoutModal: id('loadoutModal'),
      btnCloseHelpX: id('btnCloseHelpX'),
      btnCloseHelp: id('btnCloseHelp'),
      btnHelpOpenSettings: id('btnHelpOpenSettings'),
      btnHelpOpenTutorial: id('btnHelpOpenTutorial'),
      btnSettingsOpenTutorial: id('btnSettingsOpenTutorial'),
      bossModal: id('bossModal'),
      btnCloseBossX: id('btnCloseBossX'),
      bossRosterGrid: id('bossRosterGrid'),
      bossModalSideControl: id('bossModalSideControl'),
      bossModalModeControl: id('bossModalModeControl'),
      bossModalModeHint: id('bossModalModeHint'),
      btnBossOpenSettings: id('btnBossOpenSettings'),
      btnBossConfirm: id('btnBossConfirm')
    };
  }

  _loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return fallback;
      }
      return parsed;
    } catch {
      return fallback;
    }
  }

  _resolveSideColor(sideMode) {
    if (sideMode === 'w' || sideMode === 'b') return sideMode;
    return Math.random() < 0.5 ? 'w' : 'b';
  }

  _sanitizePrefs(raw) {
    const validElos = new Set(BOSS_ROSTER.map((b) => b.elo));
    const validModes = new Set(['blunder', 'checkmate']);
    const validSides = new Set(['random', 'w', 'b']);
    const validFlasks = new Set([0, 1, 3, -1]);
    const validStrictness = new Set(['standard', 'strict']);
    const validMissedWin = new Set(['pause', 'hint', 'off']);
    const elo = Number(raw?.bossElo);
    const rawFlask = Number(raw?.flaskCap);
    const sideMode = validSides.has(raw?.sideMode) ? raw.sideMode : 'random';

    // Migrate legacy Casual ('off') mode cleanly to Checkmate mode
    let deathMode = 'blunder';
    if (raw?.deathMode === 'off') {
      deathMode = 'checkmate';
    } else if (validModes.has(raw?.deathMode)) {
      deathMode = raw.deathMode;
    }

    // Backward-compatible migration from legacy judgeTier ('souls' | 'ruthless') & thresholdCp
    let judgeStrictness = 'standard';
    if (validStrictness.has(raw?.judgeStrictness)) {
      judgeStrictness = raw.judgeStrictness;
    } else if (raw?.judgeTier === 'ruthless') {
      judgeStrictness = 'strict';
    } else if (raw?.judgeTier === 'souls' || Number(raw?.thresholdCp) === 350) {
      judgeStrictness = 'standard';
    }

    let missedWinMode = 'hint';
    if (validMissedWin.has(raw?.missedWinMode)) {
      missedWinMode = raw.missedWinMode;
    } else if (raw?.judgeTier === 'ruthless') {
      missedWinMode = 'pause';
    } else if (raw?.judgeTier === 'souls') {
      missedWinMode = 'hint';
    }

    // Slow Bleed (BLED OUT) is on by default everywhere in Souls mode
    const slowBleed = typeof raw?.slowBleed === 'boolean' ? raw.slowBleed : true;
    const bossStagger = typeof raw?.bossStagger === 'boolean' ? raw.bossStagger : true;
    const rawForesight = raw?.foresightCap;
    let foresightCap = 3;
    if (rawForesight === 0 || rawForesight === '0') {
      foresightCap = 0;
    } else if (rawForesight === -1 || rawForesight === '-1' || rawForesight === Infinity || rawForesight === 'unlimited') {
      foresightCap = -1;
    } else if (rawForesight === 3 || rawForesight === '3') {
      foresightCap = 3;
    }
    const bossPace = raw?.bossPace === 'human' ? 'human' : 'snappy';
    const displayMode = raw?.displayMode === 'simple' ? 'simple' : 'standard';
    const locale = detectInitialLocale(raw?.locale);

    return {
      bossElo: validElos.has(elo) ? elo : 1000,
      sideMode,
      playerColor: this._resolveSideColor(sideMode),
      deathMode,
      judgeStrictness,
      missedWinMode,
      slowBleed,
      bossStagger,
      foresightCap,
      showVitalityEval: Boolean(raw?.showVitalityEval),
      flaskCap: validFlasks.has(rawFlask) ? rawFlask : 3,
      bossPace,
      bossStyles: raw?.bossStyles !== undefined ? Boolean(raw.bossStyles) : true,
      displayMode,
      locale,
      showThreat: Boolean(raw?.showThreat),
      muted: Boolean(raw?.muted),
      coffeeThanked: Boolean(raw?.coffeeThanked),
      coffeeThanksPending: Boolean(raw?.coffeeThanksPending),
      coffeeDismissedUntil: Number.isFinite(Number(raw?.coffeeDismissedUntil))
        ? Math.floor(Number(raw.coffeeDismissedUntil))
        : 0,
      firstSeenAt: Number.isFinite(Number(raw?.firstSeenAt)) && Number(raw.firstSeenAt) > 0
        ? Math.floor(Number(raw.firstSeenAt))
        : 0,
      totalPlayerMoves: Number.isFinite(Number(raw?.totalPlayerMoves)) && Number(raw.totalPlayerMoves) > 0
        ? Math.floor(Number(raw.totalPlayerMoves))
        : 0,
      tutorialSeen: Boolean(raw?.tutorialSeen)
    };
  }

  _isSimpleMode() {
    return this.prefs?.displayMode === 'simple';
  }

  _sanitizeCountMap(obj) {
    const out = {};
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return out;
    for (const b of BOSS_ROSTER) {
      const k = String(b.elo);
      const v = Number(obj[k]);
      if (Number.isFinite(v) && v > 0) {
        out[k] = Math.floor(v);
      }
    }
    return out;
  }

  _sanitizeStats(raw) {
    const best = Number(raw?.bestStreak);
    return {
      bestStreak: Number.isFinite(best) && best > 0 ? Math.floor(best) : 0,
      bossKills: this._sanitizeCountMap(raw?.bossKills),
      bossDeaths: this._sanitizeCountMap(raw?.bossDeaths),
      bossBestStreak: this._sanitizeCountMap(raw?.bossBestStreak)
    };
  }

  _savePrefs() {
    this._prefsDirty = false;
    try {
      localStorage.setItem(STORAGE_PREFS_KEY, JSON.stringify(this.prefs));
    } catch {
      // Ignore storage quota errors
    }
  }

  _flushDirtyPrefs() {
    if (this._prefsDirty) {
      this._savePrefs();
    }
  }

  _saveStats() {
    try {
      const json = JSON.stringify(this.stats);
      if (json === this._lastSavedStatsJson) return;
      localStorage.setItem(STORAGE_STATS_KEY, json);
      this._lastSavedStatsJson = json;
    } catch {
      // Ignore
    }
  }

  _compactMoveObj(m) {
    if (!m || typeof m !== 'object') return m;
    return {
      from: m.from,
      to: m.to,
      fromAlg: m.fromAlg,
      toAlg: m.toAlg,
      piece: m.piece,
      color: m.color,
      captured: m.captured ?? null,
      promotion: m.promotion ?? null,
      san: m.san,
      uci: m.uci,
      ...(m.flags ? { flags: m.flags } : {})
    };
  }

  _compactMoveEvalLog(log) {
    if (!Array.isArray(log) || log.length === 0) return [];
    return log.slice(-60).map((e) => {
      const keepLines = Boolean(e.isBlunder || e.isMissedWin || (Number(e.winDrop) || 0) >= 8);
      const compact = {
        plyIndex: e.plyIndex,
        moveNumber: e.moveNumber,
        played: this._compactMoveObj(e.played),
        fenBefore: e.fenBefore,
        prevCp: e.prevCp ?? null,
        currCp: e.currCp ?? null,
        prevMate: e.prevMate ?? null,
        currMate: e.currMate ?? null,
        winDrop: e.winDrop ?? 0,
        dropCp: e.dropCp ?? 0
      };
      if (e.missedBestUci) compact.missedBestUci = e.missedBestUci;
      if (keepLines && Array.isArray(e.missedBestPv) && e.missedBestPv.length > 0) {
        compact.missedBestPv = e.missedBestPv.slice(0, 6);
      }
      if (keepLines && e.punishUci) compact.punishUci = e.punishUci;
      if (keepLines && Array.isArray(e.punishPv) && e.punishPv.length > 0) {
        compact.punishPv = e.punishPv.slice(0, 6);
      }
      if (e.isBlunder) compact.isBlunder = true;
      if (e.isMissedWin) compact.isMissedWin = true;
      if (e.reason) compact.reason = e.reason;
      return compact;
    });
  }

  _serializePostMortemSnapshot() {
    const pm = this.postMortem;
    if (!pm) return this._pendingPostMortemSnapshot || null;
    const base = {
      stepIndex: Number.isFinite(pm.stepIndex) ? pm.stepIndex : 0,
      viewingGame: Boolean(pm.viewingGame),
      viewingAlt: Boolean(pm.viewingAlt),
      stepsExpanded: Boolean(pm.stepsExpanded)
    };
    if (pm.isBlunder && pm.blunderCtx) {
      const c = pm.blunderCtx;
      return {
        ...base,
        type: 'blunder',
        isHeavyHit: Boolean(pm.isHeavyHit),
        ctx: {
          played: this._compactMoveObj(c.played),
          moveNumber: c.moveNumber,
          fenBefore: c.fenBefore,
          fenAfter: c.fenAfter,
          verdict: c.verdict,
          bossElo: c.bossElo,
          bossStyle: c.bossStyle ?? null
        }
      };
    }
    if (pm.isBleedOut && pm.bleedCtx) {
      const c = pm.bleedCtx;
      return {
        ...base,
        type: 'bleedout',
        ctx: {
          currentFen: c.currentFen,
          currentCp: c.currentCp ?? null,
          currentMate: c.currentMate ?? null,
          bossElo: c.bossElo,
          bossStyle: c.bossStyle ?? null,
          finalEval: c.finalEval ?? null
        }
      };
    }
    if (pm.gameEndCtx) {
      const c = pm.gameEndCtx;
      return {
        ...base,
        type: 'gameEnd',
        ctx: {
          kind: c.kind,
          reason: c.reason ?? null,
          earnedNoHit: Boolean(c.earnedNoHit),
          moveCount: c.moveCount ?? 1,
          bossElo: c.bossElo,
          bossStyle: c.bossStyle ?? null,
          currentFen: c.currentFen,
          lastLoggedCp: c.lastLoggedCp ?? null,
          lastLoggedMate: c.lastLoggedMate ?? null,
          finalEval: c.finalEval ?? null
        }
      };
    }
    return null;
  }

  _isInCryptBattle() {
    return Boolean(this.activeMode === 'crypt' && this.cryptEncounter);
  }

  _isInPlayableArena() {
    return this.activeMode === 'trainer' || this._isInCryptBattle();
  }

  _getActivePlayerColor() {
    return this._isInCryptBattle() ? this.cryptEncounter.playerColor : this.prefs.playerColor;
  }

  _getActiveDeathMode() {
    return this._isInCryptBattle() ? 'blunder' : this.prefs.deathMode;
  }

  _getActiveBossElo() {
    return this._isInCryptBattle() ? this.cryptEncounter.boss.elo : this.prefs.bossElo;
  }

  _getActiveFlaskCap() {
    return this._isInCryptBattle() ? this.cryptEncounter.flaskCap : this.prefs.flaskCap;
  }

  _getActiveForesightCap() {
    return this._isInCryptBattle() ? this.cryptEncounter.foresightCap : this.prefs.foresightCap;
  }

  _isBossStaggerEnabled() {
    return this._isInCryptBattle()
      ? Boolean(this.cryptEncounter.bossStagger)
      : Boolean(this.prefs.bossStagger);
  }

  _hasActiveCryptRelic(relicId) {
    if (!this._isInCryptBattle() || !relicId) return false;
    if (isCursedSeal(relicId)) {
      return this.cryptEncounter?.cursedSeal === relicId;
    }
    return hasEquippedRelic(this.cryptEncounter?.loadout, relicId);
  }

  _isVitalityBarVisible() {
    if (this._getActiveDeathMode() !== 'blunder') return false;
    if (this._isInCryptBattle() && this.cryptEncounter?.hideVitalityBar && !this.postMortem) {
      return false;
    }
    return true;
  }

  _isVitalityEvalLocked(isPostMortem = Boolean(this.postMortem)) {
    return this._isSimpleMode() || (!isPostMortem && this._isInCryptBattle());
  }

  _handleCryptLoadoutChange(nextEquipped) {
    const cur = this.saveStore.loadCampaignState();
    const normalized = normalizeEquippedRelics(nextEquipped, cur.unlockedRelics);
    this.campaignState = this.saveStore.saveCampaignState({ equippedRelics: normalized });
    if (this.activeMode === 'crypt' && !this._isInCryptBattle()) {
      if (!this.cryptMapView?.refreshLoadoutAndBriefing?.(this.campaignState)) {
        this._renderCryptMap({ sectorId: this.cryptMapView?.sectorId || null });
      }
    }
  }

  _handleCryptCursedSealChange(nextSeal) {
    const cur = this.saveStore.loadCampaignState();
    const normalized = normalizeEquippedCursedSeal(nextSeal, cur.unlockedRelics);
    this.campaignState = this.saveStore.saveCampaignState({ equippedCursedSeal: normalized });
    if (this.activeMode === 'crypt' && !this._isInCryptBattle()) {
      if (!this.cryptMapView?.refreshLoadoutAndBriefing?.(this.campaignState)) {
        this._renderCryptMap({ sectorId: this.cryptMapView?.sectorId || null });
      }
    }
  }

  _handleCryptSectorChange(sectorId) {
    const cur = this.saveStore.loadCampaignState();
    if (!isSectorUnlocked(sectorId, cur)) return;
    this.campaignState = this.saveStore.saveCampaignState({ lastSectorId: sectorId });
    if (this.activeMode === 'crypt' && !this._isInCryptBattle()) {
      this._renderCryptMap({ sectorId });
    }
  }

  _syncLiveBoardOverlays() {
    if (this.postMortem || this.overlayActive || !this.board) return;
    if (!this._isInCryptBattle()) return;

    const highlights = [];
    const arrows = [];
    const currentFen = this.chess.fen();

    // Piece Omen / Three Omens: show moonlit cues while Foresight banner is visible
    const foresightVisible = Boolean(
      this.foresightRevealed &&
      this.foresightRevealed.fen === currentFen &&
      this.dom.foresightBanner &&
      !this.dom.foresightBanner.classList.contains('hidden')
    );
    if (foresightVisible) {
      if (
        this._hasActiveCryptRelic('three_omens') &&
        Array.isArray(this.foresightRevealed.omenMoves) &&
        this.foresightRevealed.omenMoves.length > 0
      ) {
        for (const m of this.foresightRevealed.omenMoves) {
          if (m?.from && m?.to) {
            arrows.push({ from: m.from, to: m.to, kind: 'omen' });
          }
        }
      } else if (
        this._hasActiveCryptRelic('piece_omen') &&
        typeof this.foresightRevealed.bestMove === 'string' &&
        this.foresightRevealed.bestMove.length >= 4
      ) {
        highlights.push({ sq: this.foresightRevealed.bestMove.slice(0, 2), kind: 'omen' });
      }
    }

    this.board.setHighlights(highlights);
    this.board.setArrows(arrows);
  }

  _isShowThreatEnabled() {
    return this._isInCryptBattle() ? false : Boolean(this.prefs.showThreat);
  }

  _isSlowBleedEnabled() {
    return this._isInCryptBattle() || Boolean(this.prefs.slowBleed);
  }

  _getActiveBossMeta(bossEloOverride = null) {
    if (this._isInCryptBattle()) {
      const b = this.cryptEncounter.boss;
      const locale = getLocale();
      return {
        elo: b.elo,
        name: loc(b.name, locale),
        enName: b.name.en,
        plName: b.name.pl,
        genderPl: b.genderPl,
        bossId: b.id,
        title: loc(b.title, locale)
      };
    }
    return getBossMeta(bossEloOverride ?? this.prefs.bossElo);
  }

  _formatActiveBossTitle(bossMeta, styleId = null) {
    if (!bossMeta) return '';
    const style = getBossStyleMeta(styleId, bossMeta.genderPl, getLocale());
    return style ? `${bossMeta.name}, ${style.epithet}` : bossMeta.name;
  }

  _saveActiveRun({ pausedOnMap = false, immediate = false } = {}) {
    if (immediate || pausedOnMap) {
      this._pendingRunSave = false;
      this._pendingRunSaveOpts = null;
      this._saveActiveRunNow({ pausedOnMap });
      return;
    }
    this._pendingRunSaveOpts = {
      pausedOnMap: Boolean(this._pendingRunSaveOpts?.pausedOnMap || pausedOnMap)
    };
    if (this._pendingRunSave) return;
    this._pendingRunSave = true;
    queueMicrotask(() => {
      this._flushActiveRunSave();
    });
  }

  _flushActiveRunSave() {
    if (!this._pendingRunSave) return;
    const opts = this._pendingRunSaveOpts || { pausedOnMap: false };
    this._pendingRunSave = false;
    this._pendingRunSaveOpts = null;
    this._saveActiveRunNow(opts);
  }

  _captureActiveRunTransientState({ pmSnapshot, currentFen, foresightCap, deathMode, bossStaggerOn, includeOmens = false }) {
    const foresightBannerOpen = Boolean(
      !pmSnapshot &&
      foresightCap !== 0 &&
      this.foresightRevealed &&
      this.foresightRevealed.fen === currentFen &&
      this.dom.foresightBanner &&
      !this.dom.foresightBanner.classList.contains('hidden')
    );
    const foresightActiveBanner = foresightBannerOpen
      ? {
        fen: this.foresightRevealed.fen,
        bestMove: this.foresightRevealed.bestMove,
        evalCp: this.foresightRevealed.evalCp ?? null,
        evalMate: this.foresightRevealed.evalMate ?? null,
        ...(includeOmens
          ? { omenMoves: Array.isArray(this.foresightRevealed.omenMoves) ? this.foresightRevealed.omenMoves : null }
          : {})
      }
      : null;
    const bossStaggerPly = (
      !pmSnapshot &&
      deathMode === 'blunder' &&
      bossStaggerOn &&
      this.bossStaggered &&
      Number.isInteger(this.bossStaggerPly)
    ) ? this.bossStaggerPly : null;
    const bossStaggerPreWin = (
      bossStaggerPly !== null && typeof this.bossStaggerPreWin === 'number' && Number.isFinite(this.bossStaggerPreWin)
    ) ? this.bossStaggerPreWin : null;
    return {
      foresightUnlockedFens: Array.from(this.foresightUnlockedFens).slice(-24),
      foresightActiveBanner,
      bossStaggerPly,
      bossStaggerPreWin,
      moveEvalLog: this._compactMoveEvalLog(this.moveEvalLog),
      deepLostStreak: this.deepLostStreak,
      lastVitalityEval: this.lastVitalityEval
        ? { cp: this.lastVitalityEval.cp ?? null, mate: this.lastVitalityEval.mate ?? null }
        : null,
      ...(pmSnapshot ? { postMortemSnapshot: pmSnapshot } : {})
    };
  }

  _saveActiveRunNow({ pausedOnMap = false } = {}) {
    const pmSnapshot = this._serializePostMortemSnapshot();
    const inCrypt = this._isInCryptBattle();
    const playerColor = this._getActivePlayerColor();
    const deathMode = this._getActiveDeathMode();
    const foresightCap = this._getActiveForesightCap();
    const bossStaggerOn = this._isBossStaggerEnabled();

    if (!inCrypt && !pmSnapshot && this.chess.isGameOver()) {
      return;
    }

    if (inCrypt) {
      const enc = this.cryptEncounter;
      const currentFen = this.chess.fen();
      const shared = this._captureActiveRunTransientState({
        pmSnapshot,
        currentFen,
        foresightCap,
        deathMode,
        bossStaggerOn,
        includeOmens: true
      });
      const cryptPayload = {
        nodeId: enc.nodeId,
        sectorId: enc.sectorId,
        startFen: this.chess.startFen,
        fen: currentFen,
        moves: this.chess.uciHistory(),
        playerColor: enc.playerColor,
        isShadowRematch: Boolean(enc.isShadowRematch),
        bossElo: enc.boss.elo,
        bossStyle: enc.bossStyle,
        cleanMoves: this.cleanMoves,
        noHitEligible: this.noHitEligible,
        flasksLeft: this.flasksLeft,
        flasksSpent: this.flasksSpent,
        runFlaskCap: this.runFlaskCap,
        runForesightCap: enc.foresightCap,
        foresightSpent: this.foresightSpent,
        foresightLeft: this.foresightLeft,
        dreadBellPly: (!pmSnapshot && this.dreadBellActive && Number.isInteger(this.dreadBellPly)) ? this.dreadBellPly : null,
        dreadBellMateIn: (!pmSnapshot && this.dreadBellActive && Number.isInteger(this.dreadBellMateIn)) ? this.dreadBellMateIn : null,
        bleedOutContinued: Boolean(this.bleedOutContinued),
        ironcladUsed: Boolean(this.ironcladUsed),
        focusCensorUsed: Boolean(this.focusCensorUsed),
        focusCensorStreak: Math.max(0, Math.floor(Number(this.focusCensorStreak) || 0)),
        relicsUsed: Math.max(0, Math.floor(Number(this.cryptRelicsUsed) || 0)),
        loadout: Array.isArray(enc.loadout) ? [...enc.loadout] : ['hourglass', null, null],
        cursedSeal: enc.cursedSeal || null,
        isCursed: Boolean(enc.cursedSeal),
        outcomeRecorded: Boolean(enc.outcomeRecorded),
        pausedOnMap: Boolean(pausedOnMap),
        ...shared
      };
      this.campaignState = this.saveStore.saveCampaignState({ activeCryptRun: cryptPayload });
      return;
    }

    // Trainer mode: don't persist an unplayed standard opening position (even after Boss's automatic 1st move as White)
    // so reloading before the player acts re-evaluates Random side cleanly.
    // When sparring a Grimoire scroll (`trainerStartFen !== START_FEN`), persist immediately even at ply 0.
    const isScrollSpar = Boolean(this.trainerStartFen && this.trainerStartFen !== START_FEN);
    const minPlayerPlies = isScrollSpar ? 0 : (getMinPlayerDecisionPly(this.chess.startFen, playerColor) + 1);
    if (!pmSnapshot && this.chess.history.length < minPlayerPlies && this.flasksSpent === 0 && this.foresightSpent === 0) {
      this._clearActiveRun();
      return;
    }
    try {
      const currentFen = this.chess.fen();
      const shared = this._captureActiveRunTransientState({
        pmSnapshot,
        currentFen,
        foresightCap,
        deathMode,
        bossStaggerOn,
        includeOmens: false
      });
      const payload = {
        startFen: this.chess.startFen,
        trainerStartFen: isScrollSpar ? this.trainerStartFen : null,
        trainerScrollId: isScrollSpar ? this.trainerScrollId : null,
        moves: this.chess.uciHistory(),
        bossElo: this.prefs.bossElo,
        bossStyle: this._getEffectiveBossStyle(),
        playerColor: this.prefs.playerColor,
        cleanMoves: this.cleanMoves,
        noHitEligible: this.noHitEligible,
        flasksLeft: this.flasksLeft,
        flasksSpent: this.flasksSpent,
        runFlaskCap: this.runFlaskCap,
        foresightSpent: this.foresightSpent,
        foresightLeft: this.foresightLeft,
        ...shared
      };
      localStorage.setItem(STORAGE_RUN_KEY, JSON.stringify(payload));
    } catch {
      // Ignore
    }
  }

  _clearActiveRun() {
    this._pendingRunSave = false;
    this._pendingRunSaveOpts = null;
    if (this._isInCryptBattle()) {
      this.campaignState = this.saveStore.saveCampaignState({ activeCryptRun: null });
      return;
    }
    try {
      localStorage.removeItem(STORAGE_RUN_KEY);
    } catch {
      // Ignore
    }
  }

  _playAudio(methodName) {
    try {
      this.audio?.[methodName]?.();
    } catch {
      // Never let Web Audio or stale-cached audio.js errors stall gameplay/UI
    }
  }

  _syncBossSelectLabels() {
    if (!this.dom.bossSelect) return;
    for (const opt of this.dom.bossSelect.options) {
      const elo = Number(opt.value);
      const boss = getBossMeta(elo);
      opt.textContent = `${boss.elo} · ${boss.name}`;
    }
    this._syncCustomMatchControls();
  }

  _syncCustomMatchControls({ rebuildMenu = false } = {}) {
    const activeElo = Number(this.prefs.bossElo);
    const activeBoss = getBossMeta(activeElo);

    if (this.dom.bossDropdownName) {
      this.dom.bossDropdownName.textContent = activeBoss.name;
    }
    if (this.dom.bossDropdownElo) {
      this.dom.bossDropdownElo.textContent = String(activeBoss.elo);
    }
    if (this.dom.bossDropdownIcon) {
      this.dom.bossDropdownIcon.replaceChildren(createBossIconSvg(activeBoss.elo));
    }
    if (this.dom.bossDropdownMenu && (rebuildMenu || !this.dom.bossDropdownMenu.classList.contains('hidden'))) {
      const frag = document.createDocumentFragment();
      for (const b of BOSS_ROSTER) {
        const meta = getBossMeta(b.elo);
        const li = document.createElement('li');
        li.className = 'boss-dd-item';
        li.setAttribute('role', 'none');

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = meta.elo === activeElo ? 'boss-dd-option is-selected' : 'boss-dd-option';
        btn.dataset.elo = String(meta.elo);
        btn.setAttribute('role', 'option');
        btn.setAttribute('aria-selected', String(meta.elo === activeElo));

        const iconWrap = document.createElement('span');
        iconWrap.className = 'boss-dd-opt-icon';
        iconWrap.setAttribute('aria-hidden', 'true');
        iconWrap.appendChild(createBossIconSvg(meta.elo));

        const nameEl = document.createElement('span');
        nameEl.className = 'boss-dd-opt-name';
        nameEl.textContent = meta.name;

        const eloEl = document.createElement('span');
        eloEl.className = 'boss-dd-opt-elo';
        eloEl.textContent = String(meta.elo);

        btn.append(iconWrap, nameEl, eloEl);
        li.appendChild(btn);
        frag.appendChild(li);
      }
      this.dom.bossDropdownMenu.replaceChildren(frag);
    }

    this._syncSegButtons(this.dom.sideModeControl, 'side', this.prefs.sideMode);

    if (this.dom.bossModal?.open) {
      this._renderBossModalState({ rebuild: true });
    }
  }

  _syncSegButtons(container, dataKey, activeVal, { numeric = false } = {}) {
    if (!container) return;
    for (const btn of container.querySelectorAll('.seg-btn')) {
      const active = numeric
        ? Number(btn.dataset[dataKey]) === Number(activeVal)
        : btn.dataset[dataKey] === activeVal;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-checked', String(active));
    }
  }

  _closeBossDropdown() {
    if (!this.dom.bossDropdownMenu || !this.dom.bossDropdownBtn) return;
    this.dom.bossDropdownMenu.classList.add('hidden');
    this.dom.bossDropdownBtn.setAttribute('aria-expanded', 'false');
    this.dom.bossDropdown?.classList.remove('is-open');
  }

  _toggleBossDropdown() {
    if (!this.dom.bossDropdownMenu || !this.dom.bossDropdownBtn) return;
    const willOpen = this.dom.bossDropdownMenu.classList.contains('hidden');
    if (willOpen) {
      this._syncCustomMatchControls({ rebuildMenu: true });
      this.dom.bossDropdownMenu.classList.remove('hidden');
      this.dom.bossDropdownBtn.setAttribute('aria-expanded', 'true');
      this.dom.bossDropdown?.classList.add('is-open');
      const selected = this.dom.bossDropdownMenu.querySelector('.boss-dd-option.is-selected');
      selected?.focus?.({ preventScroll: true });
    } else {
      this._closeBossDropdown();
    }
  }

  _renderBossModalState({ rebuild = false } = {}) {
    const pendingElo = Number(this._bossModalPending?.bossElo ?? this.prefs.bossElo);
    const pendingSide = this._bossModalPending?.sideMode ?? this.prefs.sideMode;
    const pendingMode = this._bossModalPending?.deathMode ?? this.prefs.deathMode;
    const currentElo = Number(this.prefs.bossElo);

    if (this.dom.bossRosterGrid) {
      const existingCards = this.dom.bossRosterGrid.querySelectorAll('.boss-card');
      if (rebuild || existingCards.length !== BOSS_ROSTER.length) {
        const frag = document.createDocumentFragment();
        for (const b of BOSS_ROSTER) {
          const meta = getBossMeta(b.elo);
          const eloKey = String(meta.elo);
          const k = Number(this.stats.bossKills[eloKey]) || 0;
          const d = Number(this.stats.bossDeaths[eloKey]) || 0;
          const s = Number(this.stats.bossBestStreak[eloKey]) || 0;

          const card = document.createElement('button');
          card.type = 'button';
          card.dataset.elo = String(meta.elo);
          card.setAttribute('role', 'radio');
          const isSelected = meta.elo === pendingElo;
          card.setAttribute('aria-checked', String(isSelected));
          card.className = [
            'boss-card',
            isSelected ? 'is-selected' : '',
            meta.elo === currentElo ? 'is-current' : '',
            meta.elo >= 2000 ? 'boss-card-apex' : ''
          ].filter(Boolean).join(' ');

          const iconWrap = document.createElement('span');
          iconWrap.className = 'boss-card-icon';
          iconWrap.setAttribute('aria-hidden', 'true');
          iconWrap.appendChild(createBossIconSvg(meta.elo));

          const info = document.createElement('span');
          info.className = 'boss-card-info';

          const nameRow = document.createElement('span');
          nameRow.className = 'boss-card-name-row';
          const nameEl = document.createElement('span');
          nameEl.className = 'boss-card-name';
          nameEl.textContent = meta.name;
          nameRow.appendChild(nameEl);

          if (meta.elo === currentElo) {
            const curTag = document.createElement('span');
            curTag.className = 'boss-card-active-tag';
            curTag.textContent = t('bossModal.currentTag');
            nameRow.appendChild(curTag);
          }

          const metaEl = document.createElement('span');
          metaEl.className = 'boss-card-meta';
          if (k === 0 && d === 0 && s === 0) {
            metaEl.textContent = t('bossModal.unchallenged');
          } else if (s > 0) {
            metaEl.textContent = t('bossModal.recordStreak', { kills: k, deaths: d, streak: s });
          } else {
            metaEl.textContent = t('bossModal.record', { kills: k, deaths: d });
          }

          info.append(nameRow, metaEl);

          const eloBadge = document.createElement('span');
          eloBadge.className = 'boss-card-elo';
          eloBadge.textContent = String(meta.elo);

          card.append(iconWrap, info, eloBadge);
          frag.appendChild(card);
        }
        this.dom.bossRosterGrid.replaceChildren(frag);
      } else {
        // Update selection classes/ARIA in place so keyboard focus stays intact on the card
        for (const card of existingCards) {
          const isSelected = Number(card.dataset.elo) === pendingElo;
          card.classList.toggle('is-selected', isSelected);
          card.setAttribute('aria-checked', String(isSelected));
        }
      }
    }

    this._syncSegButtons(this.dom.bossModalSideControl, 'side', pendingSide);
    this._syncSegButtons(this.dom.bossModalModeControl, 'mode', pendingMode);

    if (this.dom.bossModalModeHint) {
      this.dom.bossModalModeHint.textContent = pendingMode === 'checkmate'
        ? t('settings.deathModeHintCheckmate')
        : t('settings.deathModeHintSouls');
    }

    if (this.dom.btnBossConfirm) {
      const restartChanged = pendingElo !== Number(this.prefs.bossElo) ||
        pendingSide !== this.prefs.sideMode ||
        Boolean(this.trainerStartFen !== START_FEN && this._bossModalPending?.touched);
      const modeChanged = pendingMode !== this.prefs.deathMode;
      if (restartChanged) {
        this.dom.btnBossConfirm.textContent = t('bossModal.challenge');
        this.dom.btnBossConfirm.classList.add('is-challenge');
      } else if (modeChanged) {
        this.dom.btnBossConfirm.textContent = t('bossModal.apply');
        this.dom.btnBossConfirm.classList.add('is-challenge');
      } else {
        this.dom.btnBossConfirm.textContent = t('bossModal.done');
        this.dom.btnBossConfirm.classList.remove('is-challenge');
      }
    }
  }

  _setLocale(nextLocale) {
    const normalized = normalizeLocale(nextLocale);
    if (!normalized || normalized === this.prefs.locale) return;
    this.prefs.locale = normalized;
    setLocale(normalized);
    document.documentElement.dataset.locale = normalized;
    this._savePrefs();

    applyDomTranslations(document);
    this._applyPrefsToUi();
    this._updateEngineDiagnostics();
    this._renderBossLedger();
    this._syncCrestTierUi();
    this._renderCryptMap({ sectorId: this.cryptMapView?.sectorId || null });
    this.grimoireModal?.refresh();
    this.tutorialModal?.refresh();
    this._syncGrimoireSparBanner();
    if (this.dreadBellActive && this.dom.bossStaggerBanner && !this.dom.bossStaggerBanner.classList.contains('hidden')) {
      this._renderAlertBannerContent('dread_bell');
    }
    this._updateTurnUi(this._turnUiThinking, this._turnUiCustomKey);
    if (this.postMortem) {
      this._rebuildOpenPostMortem({ resetExpandedForMode: false });
    }
  }

  _applyPrefsToUi() {
    const loc = getLocale();
    this._syncBossSelectLabels();
    this.dom.bossSelect.value = String(this.prefs.bossElo);
    this.dom.sideSelect.value = this.prefs.sideMode;
    this.audio.setMuted(this.prefs.muted);
    this.dom.toggleAudio.checked = !this.prefs.muted;
    this.dom.iconSoundOn.classList.toggle('hidden', this.prefs.muted);
    this.dom.iconSoundOff.classList.toggle('hidden', !this.prefs.muted);
    this.dom.btnMute.setAttribute('aria-pressed', String(this.prefs.muted));
    this._syncFullscreenUi();
    this.dom.toggleThreat.checked = Boolean(this.prefs.showThreat);

    for (const ctrl of [this.dom.languageControl, this.dom.helpLangControl, this.dom.tutorialLangControl]) {
      this._syncSegButtons(ctrl, 'locale', this.prefs.locale);
    }

    this._syncSegButtons(this.dom.deathModeControl, 'mode', this.prefs.deathMode);
    if (this.dom.deathModeHint) {
      this.dom.deathModeHint.textContent = this.prefs.deathMode === 'checkmate'
        ? t('settings.deathModeHintCheckmate')
        : t('settings.deathModeHintSouls');
    }

    this._syncSegButtons(this.dom.strictnessControl, 'strictness', this.prefs.judgeStrictness);
    if (this.dom.judgeStrictnessHint) {
      this.dom.judgeStrictnessHint.textContent = this.prefs.judgeStrictness === 'strict'
        ? t('settings.strictnessHintStrict')
        : t('settings.strictnessHintStandard');
    }
    this._syncSegButtons(this.dom.missedWinControl, 'missed', this.prefs.missedWinMode);
    if (this.dom.missedWinHint) {
      this.dom.missedWinHint.textContent = this.prefs.missedWinMode === 'pause'
        ? t('settings.missedWinHintPause')
        : this.prefs.missedWinMode === 'off'
          ? t('settings.missedWinHintOff')
          : t('settings.missedWinHintHint');
    }
    if (this.dom.toggleSlowBleed) {
      this.dom.toggleSlowBleed.checked = Boolean(this.prefs.slowBleed);
    }
    if (this.dom.toggleBossStagger) {
      this.dom.toggleBossStagger.checked = Boolean(this.prefs.bossStagger);
    }
    this._syncSegButtons(this.dom.foresightControl, 'foresight', this.prefs.foresightCap, { numeric: true });
    if (this.dom.foresightCapHint) {
      const fCap = this.prefs.foresightCap;
      this.dom.foresightCapHint.textContent = fCap === 0
        ? t('settings.foresightHintOff')
        : fCap === -1
          ? t('settings.foresightHintUnlimited')
          : t('settings.foresightHintCount');
    }
    this._syncSegButtons(this.dom.flaskControl, 'flasks', this.prefs.flaskCap, { numeric: true });
    if (this.dom.flaskCapHint) {
      const cap = this.prefs.flaskCap;
      if (cap === 0) {
        this.dom.flaskCapHint.textContent = t('settings.hourglassesHintIronman');
      } else if (cap === -1) {
        this.dom.flaskCapHint.textContent = t('settings.hourglassesHintPractice');
      } else {
        const unit = loc === 'pl'
          ? pluralPl(cap, 'Klepsydra', 'Klepsydry', 'Klepsydr')
          : pluralEn(cap, 'Hourglass', 'Hourglasses');
        this.dom.flaskCapHint.textContent = t('settings.hourglassesHintCount', { cap, unit });
      }
    }
    this._syncSegButtons(this.dom.bossPaceControl, 'pace', this.prefs.bossPace);
    if (this.dom.bossPaceHint) {
      this.dom.bossPaceHint.textContent = this.prefs.bossPace === 'human'
        ? t('settings.bossPaceHintHuman')
        : t('settings.bossPaceHintSnappy');
    }
    if (this.dom.toggleBossStyles) {
      this.dom.toggleBossStyles.checked = Boolean(this.prefs.bossStyles);
    }
    if (this.dom.appShell) {
      this.dom.appShell.classList.toggle('simple-mode', this._isSimpleMode());
    }
    this._syncSegButtons(this.dom.displayModeControl, 'display', this.prefs.displayMode);
    if (this.dom.displayModeHint) {
      this.dom.displayModeHint.textContent = this._isSimpleMode()
        ? t('settings.interfaceHintSimple')
        : t('settings.interfaceHintStandard');
    }
    if (this.pendingMissedWin) {
      this._renderMissedWinPillText();
    }
    if (this.foresightRevealed && this.dom.foresightBanner && !this.dom.foresightBanner.classList.contains('hidden')) {
      this._renderForesightBannerText();
    }
    if (this.dom.btnUndo) {
      this.dom.btnUndo.title = this._getActiveDeathMode() === 'blunder'
        ? t('footer.undoTitleSouls')
        : t('footer.undoTitleCheckmate');
    }
    this._renderForesightButton();
    if (this.postMortem) {
      this._updateVitalityBar(this.replayVitalityEval ?? this.lastVitalityEval, { isReplayPreview: true });
    } else {
      this._updateVitalityBar(this.lastVitalityEval);
    }
    this._renderFlasks();
    this._renderBossHeader();
    if (this.dom.matchModeTag) {
      if (this._isInCryptBattle()) {
        const showShadowTag = Boolean(this.cryptEncounter.isShadowRematch);
        this.dom.matchModeTag.classList.toggle('hidden', !showShadowTag);
        this.dom.matchModeSep?.classList.toggle('hidden', !showShadowTag);
        if (showShadowTag) {
          this.dom.matchModeTag.textContent = t('stage.modeShadow');
        }
        this.dom.matchModeTag.classList.remove('is-checkmate');
      } else {
        this.dom.matchModeTag.classList.remove('hidden');
        this.dom.matchModeSep?.classList.remove('hidden');
        const isCheckmate = this.prefs.deathMode === 'checkmate';
        this.dom.matchModeTag.textContent = isCheckmate ? t('stage.modeCheckmate') : t('stage.modeSouls');
        this.dom.matchModeTag.classList.toggle('is-checkmate', isCheckmate);
      }
    }
    if (this.dom.matchBarBtn) {
      const inCrypt = this._isInCryptBattle();
      this.dom.matchBarBtn.title = inCrypt
        ? t('stage.matchBarTitleCrypt')
        : t('stage.matchBarTitle');
      if (inCrypt) {
        this.dom.matchBarBtn.setAttribute('aria-disabled', 'true');
        this.dom.matchBarBtn.tabIndex = -1;
      } else {
        this.dom.matchBarBtn.removeAttribute('aria-disabled');
        this.dom.matchBarBtn.tabIndex = 0;
      }
    }
    this._renderStats();
    this._syncSupportLinks();
  }

  _resolveSupportTarget() {
    let isPoland = this.prefs?.locale === 'pl';
    if (!isPoland) {
      try {
        if (Intl.DateTimeFormat().resolvedOptions().timeZone === 'Europe/Warsaw') {
          isPoland = true;
        }
      } catch {
        // Ignore Intl errors in constrained environments
      }
    }
    if (!isPoland && typeof navigator !== 'undefined') {
      const langs = Array.isArray(navigator.languages) && navigator.languages.length > 0
        ? navigator.languages
        : [navigator.language];
      if (langs.some((l) => /^pl\b/i.test(l || ''))) {
        isPoland = true;
      }
    }
    return isPoland
      ? { url: 'https://suppi.pl/szumiecm', provider: 'Suppi' }
      : { url: 'https://ko-fi.com/szumiecm', provider: 'Ko-fi' };
  }

  _syncSupportLinks() {
    const { url, provider } = this._resolveSupportTarget();
    const title = t('coffee.btnTitle', { provider });
    if (this.dom.coffeeBannerLink) {
      this.dom.coffeeBannerLink.href = url;
      this.dom.coffeeBannerLink.title = title;
    }
    if (this.dom.coffeeBannerLabel) {
      this.dom.coffeeBannerLabel.textContent = t('coffee.btnLabel', { provider });
    }
    if (this.dom.legalCoffeeLink) {
      this.dom.legalCoffeeLink.href = url;
      this.dom.legalCoffeeLink.title = title;
    }
    if (this.dom.helpSupportLink) {
      this.dom.helpSupportLink.href = url;
      this.dom.helpSupportLink.title = title;
    }
    if (this.dom.helpSupportLabel) {
      this.dom.helpSupportLabel.textContent = t('help.supportBtn', { provider });
    }
    this._syncCoffeeBannerVisibility();
  }

  _shouldShowCoffeeBanner() {
    if (this.prefs.coffeeThanked) return false;
    if (this.prefs.coffeeDismissedUntil && Date.now() < this.prefs.coffeeDismissedUntil) {
      return false;
    }
    const isActiveDefeatPm = Boolean(this.postMortem && (this.postMortem.isBlunder || this.postMortem.isBleedOut));
    if (isActiveDefeatPm && this.dom.coffeeBanner?.classList.contains('hidden')) {
      return false;
    }
    const kills = Object.values(this.stats?.bossKills || {}).reduce((a, b) => a + (Number(b) || 0), 0);
    const totalMoves = Number(this.prefs.totalPlayerMoves) || 0;
    const firstSeenAt = Number(this.prefs.firstSeenAt) || 0;
    const isReturnVisit = firstSeenAt > 0 && totalMoves >= 6 && (Date.now() - firstSeenAt >= 2 * 60 * 60 * 1000);
    return kills >= 1 || totalMoves >= 30 || isReturnVisit;
  }

  _syncCoffeeBannerVisibility() {
    if (!this.dom.coffeeBanner) return;
    this.dom.coffeeBanner.classList.toggle('hidden', !this._shouldShowCoffeeBanner());
  }

  _flushPendingCoffeeThanks() {
    clearTimeout(this._coffeeThanksTimer);
    this._coffeeThanksTimer = null;
    if (!this.prefs.coffeeThanksPending) return;
    this.prefs.coffeeThanksPending = false;
    this._savePrefs();
    this._showToast(t('coffee.thankYouToast'), 6000);
  }

  _handleCoffeeClick() {
    this.prefs.coffeeThanked = true;
    this.prefs.coffeeThanksPending = true;
    this._savePrefs();
    this._syncCoffeeBannerVisibility();
    if (this.dom.helpModal?.open) {
      this.dom.helpModal.close();
    }
    // If the link opened in a background tab (desktop Cmd/middle-click), show toast shortly;
    // if the browser switched tabs (mobile / foreground tab), wait until the user returns.
    clearTimeout(this._coffeeThanksTimer);
    this._coffeeThanksTimer = setTimeout(() => {
      this._coffeeThanksTimer = null;
      if (!document.hidden && this.prefs.coffeeThanksPending) {
        this._flushPendingCoffeeThanks();
      }
    }, 650);
  }

  _handleDismissCoffee() {
    this.prefs.coffeeDismissedUntil = Date.now() + 30 * 24 * 60 * 60 * 1000;
    this._savePrefs();
    this._syncCoffeeBannerVisibility();
  }

  _rollBossStyle() {
    return BOSS_STYLE_IDS[Math.floor(Math.random() * BOSS_STYLE_IDS.length)];
  }

  _getEffectiveBossStyle(styleOverride = undefined) {
    if (styleOverride !== undefined) {
      return isValidBossStyle(styleOverride) ? styleOverride : null;
    }
    if (this._isInCryptBattle()) {
      return isValidBossStyle(this.cryptEncounter.bossStyle) ? this.cryptEncounter.bossStyle : null;
    }
    return this.prefs.bossStyles && isValidBossStyle(this.activeBossStyle)
      ? this.activeBossStyle
      : null;
  }

  _renderStyleBadgeEl(el, styleId, genderPl, { showLabel = false } = {}) {
    if (!el) return;
    const meta = getBossStyleMeta(styleId, genderPl);
    el.classList.remove('style-relentless', 'style-trickster', 'style-steadfast', 'style-schemer');
    if (!meta) {
      el.classList.add('hidden');
      el.title = '';
      el.removeAttribute('aria-label');
      el.replaceChildren();
      return;
    }
    el.classList.remove('hidden');
    el.classList.add(`style-${meta.id}`);
    el.title = meta.tooltip;
    el.setAttribute('aria-label', t('bossStyle.inspectAria', { style: meta.tooltip }));
    const nodes = [createStyleIconSvg(meta.id)];
    if (showLabel) {
      const labelEl = document.createElement('span');
      labelEl.className = 'boss-style-label';
      labelEl.textContent = meta.label;
      nodes.push(labelEl);
    }
    el.replaceChildren(...nodes);
  }

  _renderBossHeader() {
    const boss = this._getActiveBossMeta();
    const styleId = this._getEffectiveBossStyle();
    const displayTitle = this._formatActiveBossTitle(boss, styleId);
    this.dom.bossTitle.textContent = displayTitle;
    this.dom.bossTitle.title = styleId ? displayTitle : '';
    this._renderStyleBadgeEl(this.dom.bossStyleBadge, styleId, boss.genderPl, { showLabel: false });
    this.dom.bossEloTag.textContent = String(boss.elo);
    if (!styleId && this.stylePopoverOpen) {
      this._closeStylePopover();
    } else if (this.stylePopoverOpen) {
      this._renderStylePopoverContent();
    }
  }

  _renderStylePopoverContent() {
    if (!this.dom.bossStyleLegendList) return;
    const boss = this._getActiveBossMeta();
    const activeStyle = this._getEffectiveBossStyle();
    if (this.dom.bspBossFull) {
      this.dom.bspBossFull.textContent = `${this._formatActiveBossTitle(boss, activeStyle)} · ${boss.elo}`;
    }

    const frag = document.createDocumentFragment();
    for (const sid of BOSS_STYLE_IDS) {
      const meta = getBossStyleMeta(sid, boss.genderPl);
      if (!meta) continue;
      const isActive = sid === activeStyle;

      const li = document.createElement('li');
      li.className = isActive ? `bsp-item style-${sid} is-active` : `bsp-item style-${sid}`;

      const iconWrap = document.createElement('span');
      iconWrap.className = `boss-style-pill style-${sid}`;
      iconWrap.appendChild(createStyleIconSvg(sid));

      const textWrap = document.createElement('div');
      textWrap.className = 'bsp-text';

      const nameRow = document.createElement('div');
      nameRow.className = 'bsp-name-row';

      const nameEl = document.createElement('span');
      nameEl.className = 'bsp-name';
      nameEl.textContent = meta.label;
      nameRow.appendChild(nameEl);

      if (isActive) {
        const activeTag = document.createElement('span');
        activeTag.className = 'bsp-active-tag';
        activeTag.textContent = t('bossStyle.activeTag');
        nameRow.appendChild(activeTag);
      }

      const descEl = document.createElement('span');
      descEl.className = 'bsp-desc';
      descEl.textContent = meta.desc;

      textWrap.append(nameRow, descEl);
      li.append(iconWrap, textWrap);
      frag.appendChild(li);
    }
    this.dom.bossStyleLegendList.replaceChildren(frag);
  }

  _openStylePopover() {
    if (!this.dom.bossStylePopover || !this._getEffectiveBossStyle()) return;
    this._closeRelicPopover();
    this._closeFlaskPopover();
    this._closeEnginePopover();
    this.stylePopoverOpen = true;
    this._renderStylePopoverContent();
    this.dom.bossStylePopover.classList.remove('hidden');
    this.dom.bossStylePopover.parentElement?.classList.add('style-popover-open');
    this.dom.bossStyleBadge?.setAttribute('aria-expanded', 'true');
  }

  _closeStylePopover() {
    if (!this.stylePopoverOpen && this.dom.bossStylePopover?.classList.contains('hidden')) return;
    this.stylePopoverOpen = false;
    this.dom.bossStylePopover?.classList.add('hidden');
    if (!this.relicPopoverId && !this.flaskPopoverOpen) {
      this.dom.bossStylePopover?.parentElement?.classList.remove('style-popover-open');
    }
    this.dom.bossStyleBadge?.setAttribute('aria-expanded', 'false');
  }

  _toggleStylePopover() {
    if (this.stylePopoverOpen) {
      this._closeStylePopover();
    } else {
      this._openStylePopover();
    }
  }

  _openEnginePopover() {
    if (!this.dom.engineStatusPopover) return;
    this._closeStylePopover();
    this._closeRelicPopover();
    this._closeFlaskPopover();
    this.cryptMapView?.closeDockPopover?.();
    this._updateEngineDiagnostics();
    this.enginePopoverOpen = true;
    this.dom.engineStatusPopover.classList.remove('hidden');
    this.dom.engineStatusPopover.parentElement?.classList.add('popover-open');
    this.dom.engineStatusPill?.setAttribute('aria-expanded', 'true');
  }

  _closeEnginePopover() {
    if (!this.enginePopoverOpen && this.dom.engineStatusPopover?.classList.contains('hidden')) return;
    this.enginePopoverOpen = false;
    this.dom.engineStatusPopover?.classList.add('hidden');
    this.dom.engineStatusPopover?.parentElement?.classList.remove('popover-open');
    this.dom.engineStatusPill?.setAttribute('aria-expanded', 'false');
  }

  _toggleEnginePopover() {
    if (this.enginePopoverOpen) {
      this._closeEnginePopover();
    } else {
      this._openEnginePopover();
    }
  }

  _renderFlaskPopoverContent() {
    if (!this.dom.flaskPopCharges) return;
    const cap = this._getActiveFlaskCap();
    const unlimited = cap === -1;
    let text;
    let isEmpty = false;
    if (unlimited) {
      text = t('stage.flaskPopoverUnlimited');
    } else if (cap === 0) {
      text = t('stage.flaskPopoverIronman');
      isEmpty = true;
    } else {
      text = t('stage.flaskPopoverCount', { left: this.flasksLeft, cap: this.runFlaskCap });
      isEmpty = this.flasksLeft <= 0;
    }
    this.dom.flaskPopCharges.textContent = text;
    this.dom.flaskPopCharges.classList.toggle('is-spent', isEmpty);
  }

  _openFlaskPopover() {
    if (this._isInCryptBattle() || !this.dom.flaskInfoPopover) return;
    this._closeStylePopover();
    this._closeRelicPopover();
    this._closeEnginePopover();
    this.flaskPopoverOpen = true;
    this._renderFlaskPopoverContent();
    this.dom.flaskInfoPopover.classList.remove('hidden');
    this.dom.flaskInfoPopover.parentElement?.classList.add('style-popover-open');
    this.dom.flaskBadge?.setAttribute('aria-expanded', 'true');
  }

  _closeFlaskPopover() {
    if (!this.flaskPopoverOpen && this.dom.flaskInfoPopover?.classList.contains('hidden')) return;
    this.flaskPopoverOpen = false;
    this.dom.flaskInfoPopover?.classList.add('hidden');
    if (!this.stylePopoverOpen && !this.relicPopoverId) {
      this.dom.flaskInfoPopover?.parentElement?.classList.remove('style-popover-open');
    }
    if (this.dom.flaskBadge && !this._isInCryptBattle()) {
      this.dom.flaskBadge.setAttribute('aria-expanded', 'false');
    }
  }

  _toggleFlaskPopover() {
    if (this.flaskPopoverOpen) {
      this._closeFlaskPopover();
    } else {
      this._openFlaskPopover();
    }
  }

  _closeAllInfoPopovers() {
    this._closeStylePopover();
    this._closeRelicPopover();
    this._closeFlaskPopover();
    this._closeEnginePopover();
    this.cryptMapView?.closeDockPopover?.();
  }

  _renderBattleRelics() {
    const wrap = this.dom.battleRelicIcons;
    if (!wrap) return;

    if (!this._isInCryptBattle()) {
      if (this._battleRelicsSig !== '') {
        wrap.replaceChildren();
        wrap.classList.add('hidden');
        this._battleRelicsSig = '';
      }
      this._closeRelicPopover();
      return;
    }

    const locale = getLocale();
    const loadout = Array.isArray(this.cryptEncounter?.loadout) ? this.cryptEncounter.loadout : [];
    const cursedSealId = this.cryptEncounter?.cursedSeal || null;
    // Hourglass is already represented by #flaskBadge right beside this cluster
    const nonHourglass = loadout
      .filter((id) => typeof id === 'string' && id !== 'hourglass')
      .map((id) => getRelic(id))
      .filter(Boolean);
    if (cursedSealId) {
      const sealObj = getRelic(cursedSealId);
      if (sealObj) nonHourglass.push(sealObj);
    }

    if (nonHourglass.length === 0) {
      if (this._battleRelicsSig !== '') {
        wrap.replaceChildren();
        wrap.classList.add('hidden');
        this._battleRelicsSig = '';
      }
      if (this.relicPopoverId === 'hourglass') {
        this._renderRelicPopoverContent('hourglass');
      } else if (this.relicPopoverId) {
        this._closeRelicPopover();
      }
      return;
    }

    const currentFen = this.chess.fen();
    const foresightDepleted =
      this._getActiveForesightCap() > 0 &&
      this.foresightLeft <= 0 &&
      !this.foresightUnlockedFens.has(currentFen);

    const itemStates = nonHourglass.map((relic) => {
      const isSuppressed = isRelicSuppressedByCursedSeal(relic.id, cursedSealId);
      const isSpent =
        isSuppressed ||
        (relic.id === 'ironclad_seal' && Boolean(this.ironcladUsed)) ||
        (relic.id === 'focus_censor' && Boolean(this.focusCensorUsed)) ||
        (relic.category === 'omen' && foresightDepleted);
      const isExpanded = this.relicPopoverId === relic.id;
      return { relic, isSpent, isExpanded };
    });

    const sig = `${locale}|${cursedSealId || ''}|${itemStates.map((s) => `${s.relic.id}:${s.isSpent ? 1 : 0}:${s.isExpanded ? 1 : 0}`).join(',')}`;
    if (sig !== this._battleRelicsSig) {
      const frag = document.createDocumentFragment();
      for (const { relic, isSpent, isExpanded } of itemStates) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = [
          'battle-relic-btn',
          `relic-cat--${relic.category}`,
          `relic-id--${relic.id}`,
          isSpent ? 'is-spent' : ''
        ].filter(Boolean).join(' ');
        btn.dataset.relicId = relic.id;
        btn.setAttribute('aria-controls', 'battleRelicPopover');
        btn.setAttribute('aria-expanded', String(isExpanded));
        btn.setAttribute('aria-label', loc(relic.name, locale));
        btn.title = loc(relic.name, locale);
        btn.append(createRelicIconSvg(relic.icon));
        frag.appendChild(btn);
      }

      wrap.replaceChildren(frag);
      wrap.classList.remove('hidden');
      this._battleRelicsSig = sig;
    }

    if (this.relicPopoverId) {
      this._renderRelicPopoverContent(this.relicPopoverId);
    }
  }

  _renderRelicPopoverContent(relicId) {
    const relic = getRelic(relicId);
    if (!relic || !this.dom.battleRelicPopover) return;
    const locale = getLocale();
    const cursedSealId = this.cryptEncounter?.cursedSeal || null;

    if (this.dom.battleRelicPopoverIcon) {
      this.dom.battleRelicPopoverIcon.className = `brp-icon relic-cat--${relic.category} relic-id--${relic.id}`;
      this.dom.battleRelicPopoverIcon.replaceChildren(createRelicIconSvg(relic.icon));
    }
    if (this.dom.battleRelicPopoverName) {
      this.dom.battleRelicPopoverName.textContent = loc(relic.name, locale);
    }
    if (this.dom.battleRelicPopoverDesc) {
      this.dom.battleRelicPopoverDesc.textContent = loc(relic.desc, locale);
    }
    if (this.dom.battleRelicPopoverStatus) {
      let statusText = '';
      let isSpent = false;
      if (isRelicSuppressedByCursedSeal(relic.id, cursedSealId)) {
        statusText = t('crypt.cursedSuppressedHint');
        isSpent = true;
      } else if (relic.category === 'cursed') {
        statusText = t('crypt.battleRelicStatusCursed');
      } else if (relic.id === 'hourglass') {
        statusText = t('crypt.battleRelicStatusCharges', {
          left: this.flasksLeft,
          cap: this.runFlaskCap
        });
        isSpent = this.flasksLeft <= 0;
      } else if (relic.id === 'ironclad_seal' && this.ironcladUsed) {
        statusText = t('crypt.battleRelicStatusSpent');
        isSpent = true;
      } else if (relic.id === 'focus_censor') {
        if (this.focusCensorUsed) {
          statusText = t('crypt.battleRelicStatusSpent');
          isSpent = true;
        } else if (this.foresightSpent > 0 && this.foresightLeft < this._getActiveForesightCap()) {
          statusText = t('crypt.battleRelicStatusFocusProgress', {
            cur: this.focusCensorStreak,
            target: FOCUS_CENSOR_TARGET_STREAK
          });
        }
      } else if (
        relic.category === 'omen' &&
        this._getActiveForesightCap() > 0 &&
        this.foresightLeft <= 0 &&
        !this.foresightUnlockedFens.has(this.chess.fen())
      ) {
        statusText = t('crypt.battleRelicStatusSpent');
        isSpent = true;
      }
      this.dom.battleRelicPopoverStatus.textContent = statusText;
      this.dom.battleRelicPopoverStatus.classList.toggle('is-spent', isSpent);
      this.dom.battleRelicPopoverStatus.classList.toggle('hidden', !statusText);
    }
    if (this.dom.battleRelicPopoverNote) {
      const noteText = relic.id === 'hourglass' ? t('crypt.battleRelicHourglassNote') : '';
      this.dom.battleRelicPopoverNote.textContent = noteText;
      this.dom.battleRelicPopoverNote.classList.toggle('hidden', !noteText);
    }
  }

  _openRelicPopover(relicId) {
    if (!this._isInCryptBattle() || !this.dom.battleRelicPopover) return;
    if (!this._hasActiveCryptRelic(relicId)) return;
    this._closeStylePopover();
    this._closeFlaskPopover();
    this._closeEnginePopover();
    this.relicPopoverId = relicId;
    this._renderRelicPopoverContent(relicId);
    this.dom.battleRelicPopover.classList.remove('hidden');
    this.dom.battleRelicPopover.parentElement?.classList.add('style-popover-open');
    this._syncRelicPopoverAria();
  }

  _closeRelicPopover() {
    if (!this.relicPopoverId && this.dom.battleRelicPopover?.classList.contains('hidden')) return;
    this.relicPopoverId = null;
    this.dom.battleRelicPopover?.classList.add('hidden');
    if (!this.stylePopoverOpen && !this.flaskPopoverOpen) {
      this.dom.battleRelicPopover?.parentElement?.classList.remove('style-popover-open');
    }
    this._syncRelicPopoverAria();
  }

  _toggleRelicPopover(relicId) {
    if (this.relicPopoverId === relicId) {
      this._closeRelicPopover();
    } else {
      this._openRelicPopover(relicId);
    }
  }

  _syncRelicPopoverAria() {
    if (this.dom.flaskBadge && this._isInCryptBattle()) {
      this.dom.flaskBadge.setAttribute('aria-expanded', String(this.relicPopoverId === 'hourglass'));
    }
    if (this.dom.battleRelicIcons) {
      for (const btn of this.dom.battleRelicIcons.querySelectorAll('.battle-relic-btn')) {
        btn.setAttribute('aria-expanded', String(btn.dataset.relicId === this.relicPopoverId));
      }
    }
  }

  _bindUi() {
    this.dom.bossSelect.addEventListener('change', () => {
      this.prefs.bossElo = Number(this.dom.bossSelect.value);
      if (this._settingsOpenSnapshot) this._settingsOpenSnapshot.touched = true;
      this._savePrefs();
      this._applyPrefsToUi();
      if (!this.dom.settingsModal?.open) {
        this.startFreshGame();
      }
    });

    this.dom.sideSelect.addEventListener('change', () => {
      const val = this.dom.sideSelect.value;
      this.prefs.sideMode = val === 'w' || val === 'b' ? val : 'random';
      if (this._settingsOpenSnapshot) this._settingsOpenSnapshot.touched = true;
      this._savePrefs();
      this._applyPrefsToUi();
      if (!this.dom.settingsModal?.open) {
        this.startFreshGame();
      }
    });

    if (this.dom.btnCryptBackMap) {
      this.dom.btnCryptBackMap.addEventListener('click', () => {
        if (!this._isInCryptBattle()) return;
        this.exitCryptEncounterToMap();
      });
    }

    if (this.dom.battleRelicIcons) {
      this.dom.battleRelicIcons.addEventListener('click', (e) => {
        const btn = e.target.closest?.('.battle-relic-btn');
        if (!btn || !btn.dataset.relicId) return;
        this._toggleRelicPopover(btn.dataset.relicId);
      });
    }

    this.dom.btnRestart.addEventListener('click', () => {
      if (!this._isInPlayableArena()) return;
      const now = performance.now();
      if (now - this._lastRestartClickAt < 250) return;
      this._lastRestartClickAt = now;
      this._playAudio('playRestart');
      this._restartActiveFight();
    });

    if (this.dom.modeSwitcher) {
      this.dom.modeSwitcher.addEventListener('click', (e) => {
        const tab = e.target.closest('.mode-tab');
        if (!tab || !tab.dataset.mode) return;
        this._setActiveMode(tab.dataset.mode);
      });
      this.dom.modeSwitcher.addEventListener('keydown', (e) => {
        const tabs = [this.dom.modeTabTrainer, this.dom.modeTabCrypt].filter(Boolean);
        if (tabs.length < 2) return;
        const idx = tabs.indexOf(document.activeElement);
        if (idx < 0) return;
        let nextIdx = -1;
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          nextIdx = (idx + 1) % tabs.length;
        } else if (e.key === 'Home') {
          nextIdx = 0;
        } else if (e.key === 'End') {
          nextIdx = tabs.length - 1;
        }
        if (nextIdx >= 0) {
          e.preventDefault();
          e.stopPropagation();
          const targetTab = tabs[nextIdx];
          targetTab.focus();
          if (targetTab.dataset.mode) {
            this._setActiveMode(targetTab.dataset.mode);
          }
        }
      });
    }

    this.dom.btnMute.addEventListener('click', () => this._toggleMute());
    if (this.dom.btnFullscreen) {
      this.dom.btnFullscreen.addEventListener('click', () => this._toggleFullscreen());
    }
    const onFsChange = () => this._syncFullscreenUi();
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);

    const setDeathMode = (modeVal) => {
      const nextMode = modeVal === 'checkmate' ? 'checkmate' : 'blunder';
      const prevMode = this.prefs.deathMode;
      this.prefs.deathMode = nextMode;
      // Switching into Souls mode mid-game after unjudged moves breaks NO-HIT eligibility
      if (prevMode !== 'blunder' && this.prefs.deathMode === 'blunder' && this.chess.history.length > 0) {
        this.noHitEligible = false;
        this.cleanMoves = 0;
        this._saveActiveRun();
      }
      if (this.prefs.deathMode !== 'blunder') {
        this._hideMissedWinPill();
        this._hidePositionalSlipPill();
        this._clearBossStagger();
        this._hideRiposteCue();
        this.evalBeforeBossMove = null;
        this.lastVitalityEval = null;
      }
      this._savePrefs();
      this._applyPrefsToUi();
      this._updateTurnUi();
      if (this.postMortem && !this.overlayActive) {
        this._renderPostMortemPanel();
      }
      // If switched into Souls mode mid-game, ensure baseline eval is primed
      if (
        this.prefs.deathMode === 'blunder' &&
        !this.postMortem &&
        this.chess.turn === this.prefs.playerColor &&
        !this.chess.isGameOver()
      ) {
        this._primeBaselineEval();
      }
      if (!this.dom.settingsModal?.open && !this.dom.bossModal?.open) {
        this._showToast(
          this.prefs.deathMode === 'blunder'
            ? (this.prefs.flaskCap === 0 ? t('toast.soulsIronman') : t('toast.soulsMode'))
            : t('toast.checkmateMode')
        );
      }
    };

    this.dom.deathModeControl.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn || !btn.dataset.mode) return;
      setDeathMode(btn.dataset.mode);
    });

    if (this.dom.bossDropdownBtn && this.dom.bossDropdownMenu) {
      this.dom.bossDropdownBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this._toggleBossDropdown();
      });

      this.dom.bossDropdownMenu.addEventListener('click', (e) => {
        const opt = e.target.closest('.boss-dd-option');
        if (!opt || !opt.dataset.elo) return;
        this.prefs.bossElo = Number(opt.dataset.elo);
        this.dom.bossSelect.value = String(this.prefs.bossElo);
        if (this._settingsOpenSnapshot) this._settingsOpenSnapshot.touched = true;
        this._savePrefs();
        this._applyPrefsToUi();
        this._renderBossLedger();
        this._closeBossDropdown();
        this.dom.bossDropdownBtn.focus();
      });

      this.dom.bossDropdown.addEventListener('keydown', (e) => {
        const isOpen = !this.dom.bossDropdownMenu.classList.contains('hidden');
        if (e.code === 'Escape' && isOpen) {
          e.preventDefault();
          e.stopPropagation();
          this._closeBossDropdown();
          this.dom.bossDropdownBtn.focus();
          return;
        }
        if (!isOpen && (e.code === 'ArrowDown' || e.code === 'ArrowUp')) {
          e.preventDefault();
          this._toggleBossDropdown();
          return;
        }
        if (isOpen && (e.code === 'ArrowDown' || e.code === 'ArrowUp' || e.code === 'Home' || e.code === 'End')) {
          e.preventDefault();
          const opts = [...this.dom.bossDropdownMenu.querySelectorAll('.boss-dd-option')];
          if (!opts.length) return;
          const curIdx = opts.indexOf(document.activeElement);
          let nextIdx = curIdx >= 0 ? curIdx : opts.findIndex((o) => o.classList.contains('is-selected'));
          if (e.code === 'ArrowDown') nextIdx = (nextIdx + 1) % opts.length;
          else if (e.code === 'ArrowUp') nextIdx = (nextIdx - 1 + opts.length) % opts.length;
          else if (e.code === 'Home') nextIdx = 0;
          else if (e.code === 'End') nextIdx = opts.length - 1;
          opts[nextIdx]?.focus();
        }
      });

      this.dom.bossDropdown.addEventListener('focusout', (e) => {
        if (!this.dom.bossDropdown.contains(e.relatedTarget)) {
          this._closeBossDropdown();
        }
      });

      this.dom.settingsModal?.addEventListener('pointerdown', (e) => {
        if (this.dom.bossDropdown && !this.dom.bossDropdown.contains(e.target)) {
          this._closeBossDropdown();
        }
      });
    }

    const bindRadioArrowKeys = (container, selector) => {
      if (!container) return;
      container.addEventListener('keydown', (e) => {
        if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(e.code)) return;
        const items = [...container.querySelectorAll(selector)];
        if (items.length < 2) return;
        const idx = items.indexOf(document.activeElement);
        if (idx < 0) return;
        e.preventDefault();
        const delta = e.code === 'ArrowRight' || e.code === 'ArrowDown' ? 1 : -1;
        const next = items[(idx + delta + items.length) % items.length];
        next?.focus();
        next?.click();
      });
    };

    bindRadioArrowKeys(this.dom.sideModeControl, '.seg-btn');
    bindRadioArrowKeys(this.dom.bossRosterGrid, '.boss-card');
    bindRadioArrowKeys(this.dom.bossModalSideControl, '.seg-btn');
    bindRadioArrowKeys(this.dom.bossModalModeControl, '.seg-btn');

    if (this.dom.sideModeControl) {
      this.dom.sideModeControl.addEventListener('click', (e) => {
        const btn = e.target.closest('.seg-btn');
        if (!btn || !btn.dataset.side) return;
        const val = btn.dataset.side;
        this.prefs.sideMode = val === 'w' || val === 'b' ? val : 'random';
        this.dom.sideSelect.value = this.prefs.sideMode;
        if (this._settingsOpenSnapshot) this._settingsOpenSnapshot.touched = true;
        this._savePrefs();
        this._applyPrefsToUi();
      });
    }

    if (this.dom.strictnessControl) {
      this.dom.strictnessControl.addEventListener('click', (e) => {
        const btn = e.target.closest('.seg-btn');
        if (!btn || !btn.dataset.strictness) return;
        this.prefs.judgeStrictness = btn.dataset.strictness === 'strict' ? 'strict' : 'standard';
        this._savePrefs();
        this._applyPrefsToUi();
      });
    }

    if (this.dom.missedWinControl) {
      this.dom.missedWinControl.addEventListener('click', (e) => {
        const btn = e.target.closest('.seg-btn');
        if (!btn || !btn.dataset.missed) return;
        const val = btn.dataset.missed;
        this.prefs.missedWinMode = (val === 'pause' || val === 'off') ? val : 'hint';
        if (this.prefs.missedWinMode === 'off') {
          this._hideMissedWinPill();
        }
        this._savePrefs();
        this._applyPrefsToUi();
      });
    }

    if (this.dom.toggleSlowBleed) {
      this.dom.toggleSlowBleed.addEventListener('change', () => {
        this.prefs.slowBleed = this.dom.toggleSlowBleed.checked;
        this._savePrefs();
        if (this.postMortem) {
          this._updateVitalityBar(this.replayVitalityEval ?? this.lastVitalityEval, { isReplayPreview: true });
        } else {
          this._updateVitalityBar(this.lastVitalityEval);
        }
      });
    }

    if (this.dom.toggleBossStagger) {
      this.dom.toggleBossStagger.addEventListener('change', () => {
        this.prefs.bossStagger = this.dom.toggleBossStagger.checked;
        this._savePrefs();
        if (!this.prefs.bossStagger) {
          this._clearBossStagger();
          this._hideRiposteCue();
        } else if (
          this.prefs.deathMode === 'blunder' &&
          this.activeMode === 'trainer' &&
          this.engine.isJudgeReady() &&
          !this.overlayActive &&
          !this.postMortem &&
          !this.chess.isGameOver() &&
          this.chess.turn === this.prefs.playerColor
        ) {
          this._primeBaselineEval();
        }
      });
    }

    if (this.dom.foresightControl) {
      this.dom.foresightControl.addEventListener('click', (e) => {
        const btn = e.target.closest('.seg-btn');
        if (!btn || btn.dataset.foresight === undefined) return;
        const nextCap = Number(btn.dataset.foresight);
        this.prefs.foresightCap = nextCap === 0 ? 0 : nextCap === -1 ? -1 : 3;
        this._savePrefs();

        if (this.prefs.foresightCap === 0) {
          this.foresightLeft = 0;
          this._hideForesightBanner({ keepRevealed: false });
        } else if (this.prefs.foresightCap === -1) {
          this.foresightLeft = -1;
        } else {
          this.foresightLeft = Math.max(0, this.prefs.foresightCap - this.foresightSpent);
        }

        this._applyPrefsToUi();
        this._saveActiveRun();
        if (
          this.prefs.foresightCap !== 0 &&
          this.activeMode === 'trainer' &&
          this.engine.isJudgeReady() &&
          !this.overlayActive &&
          !this.postMortem &&
          !this.chess.isGameOver() &&
          this.chess.turn === this.prefs.playerColor
        ) {
          this._primeBaselineEval();
        }
      });
    }

    if (this.dom.vitalityHud) {
      this.dom.vitalityHud.addEventListener('click', () => {
        if (this._isVitalityEvalLocked() || !this._isVitalityBarVisible()) return;
        this.prefs.showVitalityEval = !this.prefs.showVitalityEval;
        this._savePrefs();
        if (this.postMortem) {
          this._updateVitalityBar(this.replayVitalityEval ?? this.lastVitalityEval, { isReplayPreview: true });
        } else {
          this._updateVitalityBar(this.lastVitalityEval);
        }
      });
    }

    this.dom.flaskControl.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn || btn.dataset.flasks === undefined) return;
      const nextCap = Number(btn.dataset.flasks);
      const prevCap = this.prefs.flaskCap;
      this.prefs.flaskCap = nextCap;
      this._savePrefs();

      const beforeFirstPlayerMove =
        this.chess.history.length === 0 && this.flasksSpent === 0;
      if (beforeFirstPlayerMove) {
        this.runFlaskCap = nextCap;
        this.flasksLeft = nextCap;
      } else if (nextCap === -1) {
        this.flasksLeft = -1;
        this.noHitEligible = false;
      } else {
        const effectiveCap = this.runFlaskCap === -1
          ? nextCap
          : Math.min(this.runFlaskCap, nextCap);
        this.runFlaskCap = effectiveCap;
        this.flasksLeft = Math.max(0, effectiveCap - this.flasksSpent);
        if (nextCap > effectiveCap && nextCap > prevCap) {
          const unit = getLocale() === 'pl'
            ? pluralPl(nextCap, 'Klepsydra', 'Klepsydry', 'Klepsydr')
            : pluralEn(nextCap, 'Hourglass', 'Hourglasses');
          this._showToast(t('toast.newCapNextRestart', { cap: nextCap, unit }));
        }
      }

      this._applyPrefsToUi();
      this._saveActiveRun();
      if (this.postMortem && !this.overlayActive) {
        this._renderPostMortemPanel();
      }
    });

    if (this.dom.bossPaceControl) {
      this.dom.bossPaceControl.addEventListener('click', (e) => {
        const btn = e.target.closest('.seg-btn');
        if (!btn || !btn.dataset.pace) return;
        this.prefs.bossPace = btn.dataset.pace === 'human' ? 'human' : 'snappy';
        this._savePrefs();
        this._applyPrefsToUi();
      });
    }

    if (this.dom.toggleBossStyles) {
      this.dom.toggleBossStyles.addEventListener('change', () => {
        this.prefs.bossStyles = this.dom.toggleBossStyles.checked;
        if (this.prefs.bossStyles) {
          if (!isValidBossStyle(this.activeBossStyle)) {
            this.activeBossStyle = this._rollBossStyle();
          }
        } else {
          this.activeBossStyle = null;
        }
        this._savePrefs();
        this._saveActiveRun();
        this._applyPrefsToUi();
        const effStyle = this._getEffectiveBossStyle();
        if (this.pendingMissedWin) {
          this.pendingMissedWin.bossStyle = effStyle;
          this.pendingMissedWin.pgn = this._buildCurrentPgn(effStyle);
        }
        if (this.postMortem) {
          this.postMortem.bossStyle = effStyle;
          if (this.postMortem.blunderCtx) this.postMortem.blunderCtx.bossStyle = effStyle;
          if (this.postMortem.bleedCtx) this.postMortem.bleedCtx.bossStyle = effStyle;
          if (this.postMortem.gameEndCtx) this.postMortem.gameEndCtx.bossStyle = effStyle;
          this._rebuildOpenPostMortem({ resetExpandedForMode: false });
        }
      });
    }

    for (const link of [this.dom.coffeeBannerLink, this.dom.legalCoffeeLink, this.dom.helpSupportLink]) {
      if (!link) continue;
      link.addEventListener('click', () => this._handleCoffeeClick());
      link.addEventListener('auxclick', (e) => {
        if (e.button === 1) this._handleCoffeeClick();
      });
    }
    if (this.dom.btnDismissCoffee) {
      this.dom.btnDismissCoffee.addEventListener('click', () => this._handleDismissCoffee());
    }

    for (const ctrl of [this.dom.languageControl, this.dom.helpLangControl, this.dom.tutorialLangControl]) {
      if (!ctrl) continue;
      ctrl.addEventListener('click', (e) => {
        const btn = e.target.closest('.seg-btn');
        if (!btn || !btn.dataset.locale) return;
        this._setLocale(btn.dataset.locale);
      });
    }

    if (this.dom.displayModeControl) {
      this.dom.displayModeControl.addEventListener('click', (e) => {
        const btn = e.target.closest('.seg-btn');
        if (!btn || !btn.dataset.display) return;
        const nextMode = btn.dataset.display === 'simple' ? 'simple' : 'standard';
        if (nextMode === this.prefs.displayMode) return;
        this.prefs.displayMode = nextMode;
        this._savePrefs();
        this._applyPrefsToUi();
        if (this.postMortem) {
          this._rebuildOpenPostMortem({ resetExpandedForMode: true });
        }
      });
    }

    this.dom.toggleThreat.addEventListener('change', () => {
      this.prefs.showThreat = this.dom.toggleThreat.checked;
      this._savePrefs();
      if (this.postMortem) return;
      if (!this.prefs.showThreat) {
        this.board.clearArrows();
      } else if (this.chess.turn === this.prefs.playerColor && !this.overlayActive) {
        this._updateThreatArrow();
      }
    });

    this.dom.toggleAudio.addEventListener('change', () => {
      this.prefs.muted = !this.dom.toggleAudio.checked;
      this._savePrefs();
      this._applyPrefsToUi();
    });

    const openSettings = ({ tab = null, scrollTarget = null } = {}) => {
      this._closeAllInfoPopovers();
      this._setSaveBackupStatus('');
      this._settingsOpenSnapshot = {
        bossElo: this.prefs.bossElo,
        sideMode: this.prefs.sideMode,
        touched: false
      };
      this._pauseBossDelayForModal();
      this._stopPostMortemAutoplay();
      this._closeAppearancePicker({ restoreFocus: false });
      this._renderBossLedger();
      this._renderTrophiesAndFashionUi({ force: true });
      const defaultTab = this.activeMode === 'crypt' ? 'appearance' : 'match';
      this._setSettingsTab(tab || defaultTab);
      this.dom.settingsModal.showModal();
      const body = this.dom.settingsModal.querySelector('.modal-body');
      if (body && scrollTarget === 'top') {
        body.scrollTop = 0;
      } else if (body && typeof scrollTarget === 'string') {
        const el = document.getElementById(scrollTarget);
        if (el) {
          const padTop = parseFloat(getComputedStyle(body).paddingTop) || 0;
          body.scrollTop += el.getBoundingClientRect().top - body.getBoundingClientRect().top - padTop;
        }
      }
    };
    if (this.dom.settingsTabs) {
      this.dom.settingsTabs.addEventListener('click', (e) => {
        const btn = e.target.closest?.('.settings-tab-btn');
        if (!btn || !btn.dataset.settingsTab) return;
        this._setSettingsTab(btn.dataset.settingsTab);
      });
      this.dom.settingsTabs.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        const visibleTabs = Array.from(this.dom.settingsTabs.querySelectorAll('.settings-tab-btn'))
          .filter((b) => b.offsetParent !== null);
        if (visibleTabs.length < 2) return;
        const idx = visibleTabs.indexOf(document.activeElement);
        if (idx < 0) return;
        e.preventDefault();
        const nextIdx = (idx + (e.key === 'ArrowRight' ? 1 : -1) + visibleTabs.length) % visibleTabs.length;
        const nextBtn = visibleTabs[nextIdx];
        this._setSettingsTab(nextBtn.dataset.settingsTab);
        nextBtn.focus();
      });
    }
    if (this.dom.appearanceSubPopup) {
      this.dom.appearanceSubPopup.addEventListener('click', (e) => {
        if (e.target.closest?.('[data-close-subpopup="true"]')) {
          this._closeAppearancePicker({ restoreFocus: true });
        }
      });
    }
    if (this.dom.btnCloseAppearanceSubPopup) {
      this.dom.btnCloseAppearanceSubPopup.addEventListener('click', () => {
        this._closeAppearancePicker({ restoreFocus: true });
      });
    }
    if (this.dom.settingsModal) {
      this.dom.settingsModal.addEventListener('cancel', (e) => {
        if (this._appearancePickerSlot) {
          e.preventDefault();
          this._closeAppearancePicker({ restoreFocus: true });
        }
      });
      this.dom.settingsModal.addEventListener('close', () => {
        this._closeAppearancePicker({ restoreFocus: false });
      });
    }
    this.dom.btnSettings.addEventListener('click', () => openSettings());
    this.dom.engineStatusPill.addEventListener('click', (e) => {
      e.stopPropagation();
      this._toggleEnginePopover();
    });
    if (this.dom.btnCloseEnginePopover) {
      this.dom.btnCloseEnginePopover.addEventListener('click', () => this._closeEnginePopover());
    }
    if (this.dom.btnEngineOpenSettings) {
      this.dom.btnEngineOpenSettings.addEventListener('click', () => {
        this._closeEnginePopover();
        openSettings({ tab: 'system', scrollTarget: 'settingsSecLedger' });
      });
    }
    this.dom.flaskBadge.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this._isInCryptBattle()) {
        this._toggleRelicPopover('hourglass');
        return;
      }
      this._toggleFlaskPopover();
    });
    if (this.dom.btnCloseFlaskPopover) {
      this.dom.btnCloseFlaskPopover.addEventListener('click', () => this._closeFlaskPopover());
    }
    if (this.dom.btnFlaskOpenSettings) {
      this.dom.btnFlaskOpenSettings.addEventListener('click', () => {
        this._closeFlaskPopover();
        openSettings({ tab: 'match', scrollTarget: 'settingHourglasses' });
      });
    }
    const openBossModal = () => {
      this._pauseBossDelayForModal();
      this._stopPostMortemAutoplay();
      this._closeAllInfoPopovers();
      this._closeBossDropdown();
      this._bossModalPending = {
        bossElo: Number(this.prefs.bossElo),
        sideMode: this.prefs.sideMode,
        deathMode: this.prefs.deathMode
      };
      this._renderBossModalState({ rebuild: true });
      if (this.dom.bossModal && !this.dom.bossModal.open) {
        this.dom.bossModal.showModal();
      }
    };
    const closeBossModal = () => {
      if (this.dom.bossModal?.open) {
        this.dom.bossModal.close();
      }
    };

    if (this.dom.matchBarBtn) {
      this.dom.matchBarBtn.addEventListener('click', () => {
        if (this._isInCryptBattle()) return;
        openBossModal();
      });
    }
    if (this.dom.btnCloseBossX) {
      this.dom.btnCloseBossX.addEventListener('click', closeBossModal);
    }
    if (this.dom.bossModal) {
      bindDialogDismiss(this.dom.bossModal, closeBossModal);
      this.dom.bossModal.addEventListener('close', () => {
        this._bossModalPending = null;
        const suppress = this._bossModalClosingForRestart;
        this._bossModalClosingForRestart = false;
        if (!suppress) {
          this._resumeDeferredBossTurnIfReady();
        }
      });
    }
    if (this.dom.bossRosterGrid) {
      this.dom.bossRosterGrid.addEventListener('click', (e) => {
        const card = e.target.closest('.boss-card');
        if (!card || !card.dataset.elo) return;
        if (!this._bossModalPending) {
          this._bossModalPending = {
            bossElo: Number(this.prefs.bossElo),
            sideMode: this.prefs.sideMode,
            deathMode: this.prefs.deathMode
          };
        }
        this._bossModalPending.bossElo = Number(card.dataset.elo);
        this._bossModalPending.touched = true;
        this._renderBossModalState();
      });
    }
    if (this.dom.bossModalSideControl) {
      this.dom.bossModalSideControl.addEventListener('click', (e) => {
        const btn = e.target.closest('.seg-btn');
        if (!btn || !btn.dataset.side) return;
        if (!this._bossModalPending) {
          this._bossModalPending = {
            bossElo: Number(this.prefs.bossElo),
            sideMode: this.prefs.sideMode,
            deathMode: this.prefs.deathMode
          };
        }
        const val = btn.dataset.side;
        this._bossModalPending.sideMode = val === 'w' || val === 'b' ? val : 'random';
        this._bossModalPending.touched = true;
        this._renderBossModalState();
      });
    }
    if (this.dom.bossModalModeControl) {
      this.dom.bossModalModeControl.addEventListener('click', (e) => {
        const btn = e.target.closest('.seg-btn');
        if (!btn || !btn.dataset.mode) return;
        if (!this._bossModalPending) {
          this._bossModalPending = {
            bossElo: Number(this.prefs.bossElo),
            sideMode: this.prefs.sideMode,
            deathMode: this.prefs.deathMode
          };
        }
        this._bossModalPending.deathMode = btn.dataset.mode === 'checkmate' ? 'checkmate' : 'blunder';
        this._renderBossModalState();
      });
    }
    if (this.dom.btnBossOpenSettings) {
      this.dom.btnBossOpenSettings.addEventListener('click', () => {
        closeBossModal();
        openSettings();
      });
    }
    if (this.dom.btnBossConfirm) {
      this.dom.btnBossConfirm.addEventListener('click', () => {
        const pending = this._bossModalPending;
        const restartChanged = pending && (
          pending.bossElo !== Number(this.prefs.bossElo) ||
          pending.sideMode !== this.prefs.sideMode ||
          Boolean(this.trainerStartFen !== START_FEN && pending.touched)
        );
        const modeChanged = pending && pending.deathMode !== this.prefs.deathMode;
        if (restartChanged) {
          this.prefs.bossElo = pending.bossElo;
          this.prefs.sideMode = pending.sideMode;
          this.prefs.deathMode = pending.deathMode;
          this.dom.bossSelect.value = String(this.prefs.bossElo);
          this.dom.sideSelect.value = this.prefs.sideMode;
          this._savePrefs();
          this._applyPrefsToUi();
          this._renderBossLedger();
          this._bossModalClosingForRestart = true;
          closeBossModal();
          this._playAudio('playRestart');
          this.startFreshGame();
        } else if (modeChanged) {
          const nextMode = pending.deathMode;
          this._bossModalClosingForRestart = true;
          closeBossModal();
          setDeathMode(nextMode);
          this._resumeDeferredBossTurnIfReady();
        } else {
          closeBossModal();
        }
      });
    }
    if (this.dom.bossStyleBadge) {
      this.dom.bossStyleBadge.addEventListener('click', (e) => {
        e.stopPropagation();
        this._toggleStylePopover();
      });
    }
    if (this.dom.btnCloseStylePopover) {
      this.dom.btnCloseStylePopover.addEventListener('click', () => this._closeStylePopover());
    }
    if (this.dom.btnCloseRelicPopover) {
      this.dom.btnCloseRelicPopover.addEventListener('click', () => this._closeRelicPopover());
    }
    document.addEventListener('pointerdown', (e) => {
      const target = e.target;
      if (this.stylePopoverOpen) {
        if (
          !this.dom.bossStylePopover?.contains(target) &&
          !this.dom.bossStyleBadge?.contains(target)
        ) {
          this._closeStylePopover();
        }
      }
      if (this.relicPopoverId) {
        if (
          !this.dom.battleRelicPopover?.contains(target) &&
          !this.dom.battleRelicIcons?.contains(target) &&
          !this.dom.flaskBadge?.contains(target)
        ) {
          this._closeRelicPopover();
        }
      }
      if (this.flaskPopoverOpen) {
        if (
          !this.dom.flaskInfoPopover?.contains(target) &&
          !this.dom.flaskBadge?.contains(target)
        ) {
          this._closeFlaskPopover();
        }
      }
      if (this.enginePopoverOpen) {
        if (
          !this.dom.engineStatusPopover?.contains(target) &&
          !this.dom.engineStatusPill?.contains(target)
        ) {
          this._closeEnginePopover();
        }
      }
    });

    const closeSettings = () => {
      if (this.dom.settingsModal?.open) {
        this.dom.settingsModal.close();
      }
    };
    this.dom.btnCloseSettingsX.addEventListener('click', closeSettings);
    this.dom.btnCloseSettings.addEventListener('click', closeSettings);
    bindDialogDismiss(this.dom.settingsModal, closeSettings);
    this.dom.settingsModal.addEventListener('cancel', (e) => {
      if (this.dom.bossDropdownMenu && !this.dom.bossDropdownMenu.classList.contains('hidden')) {
        e.preventDefault();
        this._closeBossDropdown();
        this.dom.bossDropdownBtn?.focus();
      }
    });
    this.dom.settingsModal.addEventListener('close', () => {
      this._closeBossDropdown();
      const snap = this._settingsOpenSnapshot;
      this._settingsOpenSnapshot = null;
      if (
        this.activeMode === 'trainer' &&
        snap &&
        (snap.bossElo !== this.prefs.bossElo ||
          snap.sideMode !== this.prefs.sideMode ||
          Boolean(this.trainerStartFen !== START_FEN && snap.touched))
      ) {
        this.startFreshGame();
      } else {
        this._resumeDeferredBossTurnIfReady();
      }
    });

    const openHelp = () => {
      this._pauseBossDelayForModal();
      this._stopPostMortemAutoplay();
      this._closeAllInfoPopovers();
      if (this.dom.helpModal && !this.dom.helpModal.open) {
        this.dom.helpModal.showModal();
      }
    };
    const closeHelp = () => {
      if (this.dom.helpModal?.open) {
        this.dom.helpModal.close();
      }
    };
    if (this.dom.btnHelp) {
      this.dom.btnHelp.addEventListener('click', openHelp);
    }
    if (this.dom.btnGrimoire) {
      this.dom.btnGrimoire.addEventListener('click', () => this._openGrimoire());
    }
    if (this.dom.btnGrimoireSparOpen) {
      this.dom.btnGrimoireSparOpen.addEventListener('click', () => {
        this._openGrimoire(this.trainerScrollId || null);
      });
    }
    if (this.dom.btnGrimoireSparExit) {
      this.dom.btnGrimoireSparExit.addEventListener('click', () => {
        if (this._isInCryptBattle()) return;
        this._playAudio('playRestart');
        this.startFreshGame();
      });
    }
    if (this.dom.btnCloseHelpX) {
      this.dom.btnCloseHelpX.addEventListener('click', closeHelp);
    }
    if (this.dom.btnCloseHelp) {
      this.dom.btnCloseHelp.addEventListener('click', closeHelp);
    }
    if (this.dom.btnHelpOpenSettings) {
      this.dom.btnHelpOpenSettings.addEventListener('click', () => {
        openSettings();
        closeHelp();
      });
    }
    if (this.dom.btnHelpOpenTutorial) {
      this.dom.btnHelpOpenTutorial.addEventListener('click', () => {
        this._openTutorialReplay({ afterOpen: closeHelp });
      });
    }
    if (this.dom.btnSettingsOpenTutorial) {
      this.dom.btnSettingsOpenTutorial.addEventListener('click', () => {
        this._openTutorialReplay({ afterOpen: closeSettings });
      });
    }
    if (this.dom.helpModal) {
      bindDialogDismiss(this.dom.helpModal, closeHelp);
      this.dom.helpModal.addEventListener('close', () => {
        this._resumeDeferredBossTurnIfReady();
      });
    }
    if (this.dom.grimoireModal) {
      this.dom.grimoireModal.addEventListener('close', () => {
        this._resumeDeferredBossTurnIfReady();
      });
    }

    this.dom.btnResetStats.addEventListener('click', () => {
      this.stats = { bestStreak: 0, bossKills: {}, bossDeaths: {}, bossBestStreak: {} };
      this._saveStats();
      this._renderStats();
      this._renderBossLedger();
      this._showToast(t('toast.ledgerCleared'));
    });

    if (this.dom.btnExportSave) {
      this.dom.btnExportSave.addEventListener('click', () => {
        this._handleExportSaveJson();
      });
    }
    if (this.dom.btnImportSave && this.dom.inputImportSave) {
      this.dom.btnImportSave.addEventListener('click', () => {
        this.dom.inputImportSave.value = '';
        this.dom.inputImportSave.click();
      });
      this.dom.inputImportSave.addEventListener('change', () => {
        const file = this.dom.inputImportSave.files?.[0];
        this.dom.inputImportSave.value = '';
        if (file) {
          this._handleImportSaveFile(file);
        }
      });
    }

    if (this.dom.btnForesight) {
      this.dom.btnForesight.addEventListener('click', () => this._handleForesightClick());
    }
    if (this.dom.btnDismissForesight) {
      this.dom.btnDismissForesight.addEventListener('click', () => {
        this._hideForesightBanner({ keepRevealed: true });
        this._saveActiveRun();
      });
    }
    this.dom.btnUndo.addEventListener('click', () => {
      const now = performance.now();
      if (now - this._lastUndoClickAt < 250) return;
      this._lastUndoClickAt = now;
      this._handleManualUndo();
    });
    this.dom.btnResign.addEventListener('click', () => this._handleResign());
    this.dom.btnCopyPgn.addEventListener('click', () => this._copyPgn());

    // Non-blocking Souls Missed Win pill actions
    this.dom.btnInspectMissed.addEventListener('click', () => {
      this._openNonLethalMissedWinInspect();
    });
    this.dom.btnDismissMissed.addEventListener('click', () => {
      this._hideMissedWinPill();
    });

    // Phase 1 Splash dismiss -> enters Phase 2 unobstructed Post-Mortem
    this.dom.soulsOverlay.addEventListener('click', () => {
      this._dismissSplashToPostMortem();
    });

    // Phase 2 Post-Mortem controls
    this.dom.btnPmResume.addEventListener('click', () => {
      this._resumeFromNonLethalInspect();
    });

    this.dom.btnPmRollback.addEventListener('click', () => {
      this._handleUndoFromDeath();
    });

    this.dom.btnPmRestart.addEventListener('click', () => {
      this._playAudio('playRestart');
      this._restartActiveFight();
    });

    if (this.dom.btnPmCryptMap) {
      this.dom.btnPmCryptMap.addEventListener('click', () => {
        if (!this._isInCryptBattle()) return;
        this.exitCryptEncounterToMap();
      });
    }

    this.dom.btnPmCopy.addEventListener('click', () => {
      this._copyPostMortemAnalysis();
    });

    this.dom.pmBestHint.addEventListener('click', () => {
      this._handlePostMortemLineToggle();
    });

    this.dom.pmGameToggle.addEventListener('click', () => {
      this._handlePostMortemGameToggle();
    });

    if (this.dom.btnPmToggleSteps) {
      this.dom.btnPmToggleSteps.addEventListener('click', () => {
        this._togglePostMortemSteps();
      });
    }

    this.dom.btnPmBefore.addEventListener('click', () => {
      if (this.postMortem?.steps?.length) {
        this._goToPostMortemStep(0);
      }
    });

    this.dom.btnPmPrev.addEventListener('click', () => {
      if (this.postMortem && this.postMortem.stepIndex > 0) {
        this._goToPostMortemStep(this.postMortem.stepIndex - 1);
      }
    });

    this.dom.btnPmNext.addEventListener('click', () => {
      if (this.postMortem && this.postMortem.stepIndex < this.postMortem.steps.length - 1) {
        this._goToPostMortemStep(this.postMortem.stepIndex + 1);
      }
    });

    this.dom.btnPmEnd.addEventListener('click', () => {
      if (this.postMortem?.steps?.length) {
        this._goToPostMortemStep(this.postMortem.steps.length - 1);
      }
    });

    this.dom.btnPmPlay.addEventListener('click', () => {
      this._togglePostMortemPlay();
    });

    if (this.dom.btnPmCompactPlay) {
      this.dom.btnPmCompactPlay.addEventListener('click', () => {
        this._togglePostMortemPlay();
      });
    }

    // Keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      if (e.repeat || this.dom.settingsModal.open || this.dom.helpModal?.open || this.dom.bossModal?.open || this.dom.grimoireModal?.open || this.dom.tutorialModal?.open || this.dom.loadoutModal?.open) return;
      const tag = e.target?.tagName;
      if (tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.code === 'Escape' && (this.stylePopoverOpen || this.relicPopoverId || this.flaskPopoverOpen || this.enginePopoverOpen)) {
        e.preventDefault();
        this._closeAllInfoPopovers();
        return;
      }

      if (!this._isInPlayableArena()) {
        if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          openHelp();
          return;
        }
        if (e.key.toLowerCase() === 'm' && !e.ctrlKey && !e.metaKey && !e.altKey) {
          this._toggleMute();
        }
        return;
      }

      // Phase 1 splash: Space / Enter / Escape dismisses into Post-Mortem inspection
      if (this.overlayActive) {
        if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') {
          e.preventDefault();
          this._dismissSplashToPostMortem();
        }
        return;
      }

      // Phase 2 post-mortem keyboard navigation
      if (this.postMortem) {
        if (e.code === 'Escape' && this.postMortem.allowResume) {
          e.preventDefault();
          this._resumeFromNonLethalInspect();
          return;
        }
        if (e.key === 'ArrowLeft' && this.postMortem.steps.length > 0) {
          e.preventDefault();
          if (!this.postMortem.stepsExpanded) this._setPostMortemStepsExpanded(true);
          if (this.postMortem.stepIndex > 0) {
            this._goToPostMortemStep(this.postMortem.stepIndex - 1);
          }
          return;
        }
        if (e.key === 'ArrowRight' && this.postMortem.steps.length > 0) {
          e.preventDefault();
          if (!this.postMortem.stepsExpanded) this._setPostMortemStepsExpanded(true);
          if (this.postMortem.stepIndex < this.postMortem.steps.length - 1) {
            this._goToPostMortemStep(this.postMortem.stepIndex + 1);
          }
          return;
        }
        if (e.key === 'Home' && this.postMortem.steps.length > 0) {
          e.preventDefault();
          if (!this.postMortem.stepsExpanded) this._setPostMortemStepsExpanded(true);
          this._goToPostMortemStep(0);
          return;
        }
        if (e.key === 'End' && this.postMortem.steps.length > 0) {
          e.preventDefault();
          if (!this.postMortem.stepsExpanded) this._setPostMortemStepsExpanded(true);
          this._goToPostMortemStep(this.postMortem.steps.length - 1);
          return;
        }
        if (e.code === 'Space' && tag !== 'BUTTON') {
          e.preventDefault();
          if (this._canAutoplayPostMortem(this.postMortem)) {
            if (!this.postMortem.stepsExpanded && !this._isCompactSimpleBeatActive(this.postMortem)) {
              this._setPostMortemStepsExpanded(true);
            }
            this._togglePostMortemPlay();
          } else if (
            !this.postMortem.allowResume &&
            !this.postMortem.isMistakeReview &&
            !(this.postMortem.allowUndo && this._hasFlaskAvailable())
          ) {
            this._playAudio('playRestart');
            this._restartActiveFight();
          }
          return;
        }
        const canRestartKey = this.postMortem.allowRestart !== undefined
          ? Boolean(this.postMortem.allowRestart)
          : !this.postMortem.allowResume;
        if (e.key.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey && !e.altKey && canRestartKey) {
          e.preventDefault();
          this._playAudio('playRestart');
          this._restartActiveFight();
          return;
        }
      }

      if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        openHelp();
        return;
      }

      if (e.key.toLowerCase() === 'm') {
        this._toggleMute();
      }
    });

    // Pause autoplay, cancel background CPU work & hold boss turns cleanly when switching tabs/apps or leaving page
    document.addEventListener('visibilitychange', () => {
      this._handleVisibilityChange();
    });
    window.addEventListener('pagehide', () => {
      this._handlePageHide();
    });
    window.addEventListener('pageshow', (e) => {
      if (e.persisted && !document.hidden) {
        this._handleVisibilityChange();
      }
    });

    // iOS Safari audio recovery: only create/wake AudioContext on gestures inside a playable
    // arena, the interactive Tutorial, or battle-entry buttons — never on silent Crypt Map,
    // Settings, Loadout, Grimoire, or Help browsing taps.
    const isAudioUnlockGesture = (e) => {
      const target = e?.target;
      if (target && typeof target.closest === 'function') {
        if (target.closest('#btnGrimoireSpar')) {
          return true;
        }
        if (target.closest('#settingsModal, #loadoutModal, #grimoireModal, #helpModal, #bossModal')) {
          return false;
        }
        if (target.closest('#trainerStage, #boardFrame, #tutorialModal, #btnCryptEnterFight, .cb-enter-btn, #modeTabTrainer')) {
          return true;
        }
      }
      if (e?.type === 'keydown' && !this._isBlockingModalOpen()) {
        return this._isInPlayableArena() || this._isTutorialOpen();
      }
      return false;
    };
    const unlockAudio = (e) => {
      if (!this.audio || this.audio.muted || !this.audio.needsGestureUnlock?.()) return;
      if (!isAudioUnlockGesture(e)) return;
      this.audio.unlock();
    };
    window.addEventListener('pointerdown', unlockAudio, { capture: true, passive: true });
    window.addEventListener('keydown', unlockAudio, { capture: true, passive: true });

    // Prevent accidental pinch-to-zoom on iOS Safari touch devices (which ignore viewport
    // user-scalable=no and can trap the user zoomed in on the touch-action:none board)
    const isTouchDevice = Boolean(
      window.matchMedia?.('(pointer: coarse)').matches ||
      (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0)
    );
    if (isTouchDevice) {
      const preventPinch = (e) => {
        e.preventDefault();
      };
      document.addEventListener('gesturestart', preventPinch, { passive: false });
      document.addEventListener('gesturechange', preventPinch, { passive: false });
    }
    if (this.dom.boardFrame) {
      this.dom.boardFrame.addEventListener('touchmove', (e) => {
        if (e.touches && e.touches.length > 1) {
          e.preventDefault();
        }
      }, { passive: false });
    }
  }

  _isFullscreenSupported() {
    const root = document.documentElement;
    return Boolean(
      (document.fullscreenEnabled || document.webkitFullscreenEnabled) &&
      (typeof root?.requestFullscreen === 'function' || typeof root?.webkitRequestFullscreen === 'function')
    );
  }

  _isFullscreenActive() {
    return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
  }

  _syncFullscreenUi() {
    const btn = this.dom.btnFullscreen;
    if (!btn) return;
    if (!this._isFullscreenSupported()) {
      btn.classList.add('hidden');
      return;
    }
    btn.classList.remove('hidden');
    const active = this._isFullscreenActive();
    document.documentElement.dataset.fullscreen = active ? 'true' : 'false';
    btn.setAttribute('aria-pressed', String(active));
    btn.title = t(active ? 'header.fullscreenExitTitle' : 'header.fullscreenEnterTitle');
    btn.setAttribute('aria-label', t(active ? 'header.fullscreenExitAria' : 'header.fullscreenEnterAria'));
    this.dom.iconFsEnter?.classList.toggle('hidden', active);
    this.dom.iconFsExit?.classList.toggle('hidden', !active);
  }

  _toggleFullscreen() {
    if (!this._isFullscreenSupported()) return;
    try {
      if (this._isFullscreenActive()) {
        const exit = document.exitFullscreen || document.webkitExitFullscreen;
        const res = exit?.call(document);
        if (res && typeof res.catch === 'function') res.catch(() => {});
      } else {
        const root = document.documentElement;
        const enter = root.requestFullscreen || root.webkitRequestFullscreen;
        const res = enter?.call(root);
        if (res && typeof res.catch === 'function') res.catch(() => {});
      }
    } catch {
      // Ignore fullscreen gesture/policy rejections
    }
  }

  _resetViewportScroll() {
    try {
      window.scrollTo?.(0, 0);
      this.dom.appShell?.scrollTo?.(0, 0);
    } catch {
      // Ignore scroll reset errors in non-DOM environments
    }
  }

  _clearPendingBossDelay() {
    if (this._bossDelayTimer !== null) {
      clearTimeout(this._bossDelayTimer);
      this._bossDelayTimer = null;
    }
    this._deferredBossTurn = null;
    this._bossThinkSeq++;
  }

  _isBlockingModalOpen() {
    return Boolean(
      this.dom.settingsModal?.open ||
      this.dom.helpModal?.open ||
      this.dom.bossModal?.open ||
      this.dom.loadoutModal?.open ||
      this._grimoireLoading ||
      this.dom.grimoireModal?.open ||
      this._isTutorialOpen()
    );
  }

  _pauseBossDelayForModal() {
    if (this._bossDelayTimer !== null && this._deferredBossTurn?.active) {
      clearTimeout(this._bossDelayTimer);
      this._bossDelayTimer = null;
      const remaining = Math.max(120, Math.round(this._deferredBossTurn.deadline - performance.now()));
      this._deferredBossTurn = {
        token: this._deferredBossTurn.token,
        chosenUci: this._deferredBossTurn.chosenUci,
        remainingMs: Math.min(remaining, 350),
        active: false
      };
    }
  }

  _resumeDeferredBossTurnIfReady() {
    if (document.hidden || this._isBlockingModalOpen() || !this._isInPlayableArena()) return;
    const pending = this._deferredBossTurn;
    if (!pending || pending.active) return;
    this._deferredBossTurn = null;
    if (
      pending.token === this.turnToken &&
      !this.overlayActive &&
      !this._hasActiveOrPendingPostMortem() &&
      !this.chess.isGameOver() &&
      this.chess.turn !== this._getActivePlayerColor()
    ) {
      if (pending.chosenUci) {
        this._updateTurnUi(true);
        this._scheduleBossMoveCommit(pending.token, pending.chosenUci, pending.remainingMs ?? 220);
      } else {
        this._triggerBossTurn();
      }
    }
  }

  _suspendBackgroundWork() {
    // Synchronously flush any coalesced active-run & prefs saves before releasing workers
    this._flushActiveRunSave();
    this._flushDirtyPrefs();
    // Cancel background-tab coffee fallback so the thank-you greets them upon return
    clearTimeout(this._coffeeThanksTimer);
    this._coffeeThanksTimer = null;
    this._hidePositionalSlipPill();
    // Immediately pause Post-Mortem autoplay and release audio DSP while backgrounded
    this._stopPostMortemAutoplay();
    this.audio?.suspend?.();

    // Preserve in-flight player move judge cleanly so foreground return re-judges without freezing
    if (
      this._awaitingPlayerMoveJudge &&
      this._activeJudgeContext &&
      this._activeJudgeContext.token === this.turnToken
    ) {
      this._pausedMidJudge = { ...this._activeJudgeContext };
      this._awaitingPlayerMoveJudge = false;
      this._activeJudgeContext = null;
      this._judgeSeq++;
      if (!this.overlayActive && !this.postMortem && !this.chess.isGameOver()) {
        this._updateTurnUi(true, 'turn.paused');
      }
    } else if (this._bossDelayTimer !== null && this._deferredBossTurn?.active) {
      // Hold any active boss delay timer so moves never play silently in the background
      clearTimeout(this._bossDelayTimer);
      this._bossDelayTimer = null;
      const remaining = Math.max(120, Math.round(this._deferredBossTurn.deadline - performance.now()));
      this._deferredBossTurn = {
        token: this._deferredBossTurn.token,
        chosenUci: this._deferredBossTurn.chosenUci,
        remainingMs: Math.min(remaining, 350),
        active: false
      };
      if (!this.overlayActive && !this.postMortem && !this.chess.isGameOver()) {
        this._updateTurnUi(true, 'turn.paused');
      }
    } else if (
      this._bossThinkingToken === this.turnToken &&
      !this._deferredBossTurn &&
      !this.overlayActive &&
      !this.postMortem &&
      !this.chess.isGameOver() &&
      this.chess.turn !== this._getActivePlayerColor()
    ) {
      // Boss was actively computing in Stockfish/Maia before delay timer armed
      this._bossThinkingToken = null;
      this._bossThinkSeq++;
      this._deferredBossTurn = {
        token: this.turnToken,
        chosenUci: null,
        remainingMs: null,
        resumeBossThink: true,
        active: false
      };
      this._updateTurnUi(true, 'turn.paused');
    }

    // Clear in-flight baseline / Dread Bell probes before cancelling workers so aborted promises never linger
    this.baselineFen = null;
    this.baselinePromise = null;
    if (!this.dreadBellActive) {
      this.dreadBellEvaluatedPly = -1;
    }
    this.engine?.cancelAll?.();
  }

  _handlePageHide() {
    this._suspendBackgroundWork();
  }

  _handleVisibilityChange() {
    if (document.hidden) {
      this._suspendBackgroundWork();
      return;
    }

    // Tab became visible again: never call audioCtx.resume() here (iOS Safari forbids it);
    // leave Post-Mortem autoplay paused until the user taps Play, and resume any paused judge or boss turn.
    if (this.prefs.coffeeThanksPending) {
      this._flushPendingCoffeeThanks();
    }

    if (this._pausedMidJudge) {
      const pausedJudge = this._pausedMidJudge;
      this._pausedMidJudge = null;
      if (
        this._isInPlayableArena() &&
        pausedJudge.token === this.turnToken &&
        !this.overlayActive &&
        !this.postMortem &&
        !this.chess.isGameOver() &&
        this.chess.fen() === pausedJudge.fenAfter
      ) {
        this._runPlayerMoveJudge(pausedJudge, null);
        return;
      }
    }

    this._resumeDeferredBossTurnIfReady();

    if (
      this._isInPlayableArena() &&
      !this.overlayActive &&
      !this._hasActiveOrPendingPostMortem() &&
      !this.chess.isGameOver() &&
      this.chess.turn === this._getActivePlayerColor() &&
      this.engine.isJudgeReady()
    ) {
      this._primeBaselineEval();
    }
  }

  _toggleMute() {
    this.prefs.muted = !this.prefs.muted;
    this._savePrefs();
    this._applyPrefsToUi();
  }

  _setSettingsTab(tabId) {
    this._closeAppearancePicker({ restoreFocus: false });
    const valid = new Set(['match', 'appearance', 'achievements', 'system']);
    let next = valid.has(tabId) ? tabId : 'appearance';
    if (this.activeMode === 'crypt' && next === 'match') {
      next = 'appearance';
    }
    this._activeSettingsTab = next;

    if (this.dom.settingsTabs) {
      for (const btn of this.dom.settingsTabs.querySelectorAll('.settings-tab-btn')) {
        const active = btn.dataset.settingsTab === next;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', String(active));
        btn.tabIndex = active ? 0 : -1;
      }
    }
    if (this.dom.settingsModal) {
      for (const panel of this.dom.settingsModal.querySelectorAll('.settings-tabpanel')) {
        panel.classList.toggle('hidden', panel.dataset.settingsPanel !== next);
      }
      const body = this.dom.settingsModal.querySelector('.modal-body');
      if (body) body.scrollTop = 0;
    }
  }

  _syncCrestTierUi() {
    const resolved = resolveEquippedCosmetics(this.campaignState);
    document.documentElement.dataset.crestTier = resolved.crestTier;
    document.documentElement.dataset.boardTheme = resolved.board;
    document.documentElement.dataset.pieceFinish = resolved.pieces;
    if (this.dom.appShell) {
      this.dom.appShell.dataset.crestTier = resolved.crestTier;
    }
    this._renderTrophiesAndFashionUi();
  }

  _openAppearancePicker(slot) {
    if (!this.dom.appearanceSubPopup) return;
    this._appearancePickerSlot = slot;
    renderAppearancePickerPopup(
      {
        titleEl: this.dom.appearanceSubPopupTitle,
        bodyEl: this.dom.appearanceSubPopupBody
      },
      slot,
      this.campaignState,
      {
        onEquipCosmetic: (s, value) => this._handleEquipCosmetic(s, value)
      }
    );
    this.dom.appearanceSubPopup.classList.remove('hidden');
    this.dom.btnCloseAppearanceSubPopup?.focus?.();
  }

  _closeAppearancePicker({ restoreFocus = false } = {}) {
    const prevSlot = this._appearancePickerSlot;
    this._appearancePickerSlot = null;
    if (this.dom.appearanceSubPopup) {
      this.dom.appearanceSubPopup.classList.add('hidden');
    }
    if (restoreFocus && prevSlot && this.dom.appearanceMount) {
      const trigger = this.dom.appearanceMount.querySelector(`[data-appearance-slot="${prevSlot}"]`);
      trigger?.focus?.();
    }
  }

  _renderTrophiesAndFashionUi({ force = false } = {}) {
    if (!force && !this.dom.settingsModal?.open) return;
    if (this.dom.appearanceMount) {
      renderAppearanceSection(this.dom.appearanceMount, this.campaignState, {
        onOpenPicker: (slot) => this._openAppearancePicker(slot)
      });
    }
    if (this._appearancePickerSlot && this.dom.appearanceSubPopup && !this.dom.appearanceSubPopup.classList.contains('hidden')) {
      renderAppearancePickerPopup(
        {
          titleEl: this.dom.appearanceSubPopupTitle,
          bodyEl: this.dom.appearanceSubPopupBody
        },
        this._appearancePickerSlot,
        this.campaignState,
        {
          onEquipCosmetic: (s, value) => this._handleEquipCosmetic(s, value)
        }
      );
    }
    if (this.dom.achievementsMount) {
      renderAchievementsSection(this.dom.achievementsMount, this.campaignState);
    }
  }

  _handleEquipCosmetic(slot, value) {
    const res = equipCosmeticInState(this.campaignState, slot, value);
    if (!res.changed) return;
    const focusInPopup = Boolean(
      this.dom.appearanceSubPopup &&
      document.activeElement &&
      this.dom.appearanceSubPopup.contains(document.activeElement)
    );
    this.campaignState = this.saveStore.saveCampaignState({
      equippedCosmetics: res.equippedCosmetics
    });
    this._syncCrestTierUi();
    if (focusInPopup && this.dom.appearanceSubPopupBody) {
      const nextBtn = this.dom.appearanceSubPopupBody.querySelector(`[data-cosmetic-id="${value}"]`);
      nextBtn?.focus?.();
    }
  }

  _recordHabitGameEnd() {
    if (this._habitRecordedForRun) return;
    if (this.chess?.startFen && this.chess.startFen !== START_FEN) {
      this._habitRecordedForRun = true;
      return;
    }
    const history = this.chess?.history;
    if (!Array.isArray(history) || history.length < 2) return;
    this._habitRecordedForRun = true;
    recordCompletedGame(this.saveStore, {
      history,
      playerColor: this._getActivePlayerColor(),
      startFen: this.chess?.startFen || START_FEN
    });
    this.campaignState = this.saveStore.loadCampaignState();
  }

  _queueBadgeUnlockToast(event) {
    const badgeId = typeof event === 'string' ? event : event?.id;
    if (!badgeId || this._pendingBadgeToastIds.includes(badgeId)) return;
    this._pendingBadgeToastIds.push(badgeId);
    if (event?.tierUp && event?.tier) {
      this._pendingBadgeTierUp = event.tier;
    }
    if (this._badgeToastTimer) return;
    const flushPending = () => {
      this._badgeToastTimer = null;
      if (!this._pendingBadgeToastIds.length) return;
      const toastVisible = this.dom.toastBanner && !this.dom.toastBanner.classList.contains('hidden');
      if (toastVisible) {
        this._badgeToastTimer = setTimeout(flushPending, 3200);
        return;
      }
      const ids = this._pendingBadgeToastIds.splice(0);
      const tierUpTo = this._pendingBadgeTierUp;
      this._pendingBadgeTierUp = null;
      const locale = getLocale();
      const firstMsg = formatBadgeUnlockToast(ids[0], locale, { tierUpTo });
      if (!firstMsg) return;
      const text = ids.length > 1 ? `${firstMsg} (+${ids.length - 1})` : firstMsg;
      this._showToast(text, 4800, { variant: 'badge' });
    };
    this._badgeToastTimer = setTimeout(flushPending, 120);
  }

  _renderCryptMap({ sectorId = null, focusNodeId = null } = {}) {
    if (!this.cryptMapView || this.activeMode !== 'crypt') return;
    this.campaignState = this.saveStore.loadCampaignState();
    const resolvedSectorId = resolveActiveSectorId(this.campaignState, { requestedSectorId: sectorId });
    this.cryptMapView.render(this.campaignState, {
      sectorId: resolvedSectorId,
      focusNodeId
    });
  }

  _handleCryptMapEnterFight(bossId, opts = {}) {
    if (opts.resume && this.campaignState?.activeCryptRun?.nodeId === bossId) {
      if (this._restoreCryptRun(this.campaignState.activeCryptRun)) {
        return;
      }
    }
    this.startCryptEncounter(bossId, opts);
  }

  _clearGrimoireFeedback({ sync = true } = {}) {
    if (this._grimoireFeedbackTimer) {
      clearTimeout(this._grimoireFeedbackTimer);
      this._grimoireFeedbackTimer = null;
    }
    this._grimoireFeedback = null;
    if (sync) {
      this._syncGrimoireSparBanner();
    }
  }

  _showGrimoireMoveFeedback({ kind, scrollId, san }) {
    this._clearGrimoireFeedback({ sync: false });
    this._grimoireFeedback = { kind, scrollId, san };
    this._syncGrimoireSparBanner();
    const durationMs = kind === 'trap' ? 3800 : 3000;
    this._grimoireFeedbackTimer = setTimeout(() => {
      this._grimoireFeedbackTimer = null;
      this._grimoireFeedback = null;
      this._syncGrimoireSparBanner();
    }, durationMs);
  }

  _syncGrimoireSparBanner() {
    const banner = this.dom.grimoireSparBanner;
    if (!banner) return;

    if (
      this._grimoireFeedback &&
      this.activeMode === 'trainer' &&
      !this._isInCryptBattle() &&
      !this.postMortem &&
      !this.overlayActive
    ) {
      if (!this._grimoireDataMod) {
        this._loadGrimoireData().then(() => this._syncGrimoireSparBanner()).catch(() => {});
        return;
      }
      const fbScroll = this._grimoireDataMod.getGrimoireScroll(this._grimoireFeedback.scrollId);
      if (fbScroll) {
        const locale = getLocale();
        const isPlan = this._grimoireFeedback.kind === 'plan';
        const name = loc(fbScroll.name, locale);
        const san = this._grimoireFeedback.san;
        banner.classList.toggle('is-feedback-plan', isPlan);
        banner.classList.toggle('is-feedback-trap', !isPlan);
        if (this.dom.grimoireSparName) {
          this.dom.grimoireSparName.textContent = isPlan
            ? t('grimoire.sparBadgePlan')
            : t('grimoire.sparBadgeTrap');
        }
        if (this.dom.grimoireSparGoal) {
          this.dom.grimoireSparGoal.textContent = isPlan
            ? t('grimoire.sparMovePlan', { name, san })
            : t('grimoire.sparMoveTrap', { name, san });
        }
        banner.classList.remove('hidden');
        return;
      }
    }

    banner.classList.remove('is-feedback-plan', 'is-feedback-trap');
    const wantsSparBanner = Boolean(
      this.activeMode === 'trainer' &&
      !this._isInCryptBattle() &&
      !this.postMortem &&
      !this.overlayActive &&
      this.chess.history.length === 0 &&
      this.trainerScrollId &&
      this.trainerStartFen &&
      this.trainerStartFen !== START_FEN
    );
    if (wantsSparBanner && !this._grimoireDataMod) {
      this._loadGrimoireData().then(() => this._syncGrimoireSparBanner()).catch(() => {});
      return;
    }
    const scroll = wantsSparBanner
      ? this._grimoireDataMod.getGrimoireScroll(this.trainerScrollId)
      : null;

    if (!scroll) {
      banner.classList.add('hidden');
      return;
    }

    const locale = getLocale();
    if (this.dom.grimoireSparName) {
      this.dom.grimoireSparName.textContent = loc(scroll.name, locale);
    }
    if (this.dom.grimoireSparGoal) {
      this.dom.grimoireSparGoal.textContent = loc(scroll.goal, locale);
    }
    banner.classList.remove('hidden');
  }

  async _openGrimoire(scrollId = null) {
    this._stopPostMortemAutoplay();
    this._closeAllInfoPopovers();
    this._pauseBossDelayForModal();
    const seq = ++this._grimoireOpenSeq;
    this._grimoireLoading = true;
    let grimoireData;
    let modal;
    try {
      [grimoireData, modal] = await Promise.all([
        this._loadGrimoireData(),
        this._ensureGrimoireModal()
      ]);
    } catch {
      if (seq === this._grimoireOpenSeq) {
        this._grimoireLoading = false;
        this._resumeDeferredBossTurnIfReady();
      }
      return;
    }
    if (seq !== this._grimoireOpenSeq) return;
    this._grimoireLoading = false;
    this._pauseBossDelayForModal();
    let resolvedScrollId = scrollId;
    if (!resolvedScrollId) {
      if (this._isInCryptBattle() && this.cryptEncounter?.nodeId) {
        const match = grimoireData.getScrollsForBoss(this.cryptEncounter.nodeId)
          .find((s) => grimoireData.isScrollUnlocked(s.id, this.campaignState));
        if (match) resolvedScrollId = match.id;
      } else if (this.trainerScrollId && grimoireData.isScrollUnlocked(this.trainerScrollId, this.campaignState)) {
        resolvedScrollId = this.trainerScrollId;
      }
    }
    modal?.open({ scrollId: resolvedScrollId });
  }

  startTrainerScrollSpar(scrollId) {
    if (this._isInCryptBattle()) return false;
    const grimoireData = this._grimoireDataMod;
    if (!grimoireData) {
      this._loadGrimoireData().then(() => this.startTrainerScrollSpar(scrollId)).catch(() => {});
      return false;
    }
    const scroll = grimoireData.getGrimoireScroll(scrollId);
    if (!scroll) return false;
    if (!grimoireData.isScrollUnlocked(scroll.id, this.campaignState)) return false;

    this.grimoireModal?.close();

    if (this.activeMode !== 'trainer') {
      this.activeMode = 'trainer';
      this.campaignState = this.saveStore.saveCampaignState({ activeMode: 'trainer' });
      this._applyActiveMode('trainer', { persist: false, resumeTrainer: false });
    }

    this._bootEngines({ autoStartTurn: false });
    this.startFreshGame(true, {
      startFen: scroll.startFen,
      scrollId: scroll.id,
      forcedPlayerColor: scroll.side
    });
    this._applyPrefsToUi();
    this._renderStats();
    this._syncFooterButtons();
    this._showToast(t('grimoire.sparToast', { name: loc(scroll.name, getLocale()) }));
    return true;
  }

  _restartActiveFight() {
    if (this.postMortem?.kind === 'died' && !this._habitRecordedForRun && this.chess.history.length >= 4) {
      this._recordHabitGameEnd();
    }
    if (this._isInCryptBattle()) {
      const enc = this.cryptEncounter;
      this.startCryptEncounter(enc.nodeId, {
        shadowRematch: enc.isShadowRematch,
        playerColor: enc.isShadowRematch ? undefined : enc.playerColor
      });
      return;
    }
    this.startFreshGame();
  }

  startCryptEncounter(bossId, opts = {}) {
    const boss = getBoss(bossId);
    if (!boss) return false;

    this.campaignState = this.saveStore.loadCampaignState();
    if (!isNodeUnlocked(boss.sectorId, boss.id, this.campaignState.unlockedNodes, this.campaignState.nodeMastery)) {
      return false;
    }

    const config = buildCryptEncounterConfig(boss, this.campaignState, {
      ...opts,
      locale: getLocale()
    });
    if (!config) return false;

    this.cryptMapView?.closeLoadoutModal?.();
    this._pauseTrainerForModeSwitch();
    this._hideMissedWinPill();
    this._hidePositionalSlipPill();
    this._clearBossStagger();
    this._clearDreadBellAlert();
    this._hideRiposteCue();
    this._clearGrimoireFeedback();
    this._hideForesightBanner({ keepRevealed: false });
    this._exitPostMortem();

    // Snapshot pre-encounter state before incrementing attempts so first-encounter Grimoire unlocks can toast
    const prevCampaignState = this.campaignState;
    const prevMastery = this.campaignState.nodeMastery?.[boss.id] || {
      slain: false,
      shadow: false,
      pure: false,
      firstClearColor: null,
      attempts: 0,
      bestStreak: 0
    };
    const isFirstBossAttempt = (Number(prevMastery.attempts) || 0) === 0 && !prevMastery.slain;
    this.campaignState = this.saveStore.saveCampaignState((cur) => ({
      ...cur,
      activeMode: 'crypt',
      lastSectorId: boss.sectorId || cur.lastSectorId,
      nodeMastery: {
        ...cur.nodeMastery,
        [boss.id]: {
          ...prevMastery,
          attempts: (Number(prevMastery.attempts) || 0) + 1
        }
      }
    }));
    const nextCampaignState = this.campaignState;

    this.activeMode = 'crypt';
    this._arenaOwner = 'crypt';
    this.cryptEncounter = config;
    this.activeBossStyle = config.bossStyle;

    // Support both standard START_FEN and curated Side Crypt startFen
    this.chess.load(config.startFen || START_FEN);
    this._habitRecordedForRun = false;
    this.cleanMoves = 0;
    this.noHitEligible = true;
    this.runFlaskCap = config.flaskCap;
    this.flasksSpent = 0;
    this.flasksLeft = config.flaskCap;
    this.foresightSpent = 0;
    this.foresightLeft = config.foresightCap;
    this.foresightRevealed = null;
    this.foresightCache = new Map();
    this.foresightUnlockedFens = new Set();
    this._foresightPending = false;
    this.evalBeforeBossMove = (this.chess.turn !== config.playerColor && config.startFen === START_FEN)
      ? { cp: 0, mate: null, ply: 0 }
      : null;
    this.staggerEvaluatedPly = -1;
    this.bossStaggerPreWin = null;
    this.dreadBellEvaluatedPly = -1;
    this.ironcladUsed = false;
    this.focusCensorUsed = false;
    this.focusCensorStreak = 0;
    this.cryptRelicsUsed = 0;
    this.baselineFen = null;
    this.baselinePromise = null;
    this.moveEvalLog = [];
    this.deepLostStreak = 0;
    this.bleedOutContinued = false;
    this.lastVitalityEval = null;
    this.replayVitalityEval = null;

    document.documentElement.dataset.mode = 'crypt';
    document.documentElement.dataset.cryptView = 'battle';
    if (this.dom.appShell) {
      this.dom.appShell.classList.add('mode-crypt', 'crypt-battle');
    }
    this._resetViewportScroll();
    if (this.dom.modeTabTrainer && this.dom.modeTabCrypt) {
      this.dom.modeTabTrainer.classList.remove('active');
      this.dom.modeTabTrainer.setAttribute('aria-selected', 'false');
      this.dom.modeTabCrypt.classList.add('active');
      this.dom.modeTabCrypt.setAttribute('aria-selected', 'true');
    }

    this.board.setOrientation(config.playerColor);
    this.board.clearArrows();
    this.board.clearHighlights();
    this._applyPrefsToUi();
    this._updateVitalityBar(null);
    this._syncBoard();
    this._syncGrimoireSparBanner();
    this._syncCoffeeBannerVisibility();
    this._updateTurnUi();
    this._saveActiveRun();

    if (config.mimicPlan?.calloutText && !opts.skipAutoTurn) {
      this._showToast(config.mimicPlan.calloutText, 4600, { variant: 'mimic' });
    } else if (isFirstBossAttempt && !opts.skipAutoTurn) {
      this._loadGrimoireData().then((grimoireData) => {
        const newlyUnlockedScrolls = grimoireData.GRIMOIRE_ORDER
          .filter((id) => !grimoireData.isScrollUnlocked(id, prevCampaignState) && grimoireData.isScrollUnlocked(id, nextCampaignState))
          .map((id) => grimoireData.getGrimoireScroll(id))
          .filter(Boolean);
        if (newlyUnlockedScrolls.length === 0) return;
        const locale = getLocale();
        const firstName = loc(newlyUnlockedScrolls[0].name, locale);
        const msg = newlyUnlockedScrolls.length > 1
          ? t('grimoire.unlockToastMulti', { name: firstName, extra: newlyUnlockedScrolls.length - 1 })
          : t('grimoire.unlockToast', { name: firstName });
        this._showToast(msg, 4400, { variant: 'badge' });
      }).catch(() => {});
    }

    if (!opts.skipAutoTurn) {
      this._bootEngines({ autoStartTurn: false });
    }
    const bootStarted = Boolean(this.maiaBootPromise || this.judgeBootPromise);
    if (opts.skipAutoTurn) {
      this.board.setInteractive(false);
    } else if (this.chess.turn !== config.playerColor) {
      this.board.setInteractive(false);
      if (bootStarted) {
        this._triggerBossTurn();
      }
    } else {
      this.board.setInteractive(true);
      this._updateTurnUi(false);
      if (bootStarted && this.engine.isJudgeReady()) {
        this._primeBaselineEval();
      }
    }
    return true;
  }

  _restoreCryptRun(saved, { skipAutoTurn = false } = {}) {
    if (!saved || typeof saved !== 'object' || !saved.nodeId) return false;
    const boss = getBoss(saved.nodeId);
    if (!boss) return false;

    this.campaignState = this.saveStore.loadCampaignState();
    if (!isNodeUnlocked(boss.sectorId, boss.id, this.campaignState.unlockedNodes, this.campaignState.nodeMastery)) {
      this.campaignState = this.saveStore.saveCampaignState({ activeCryptRun: null });
      return false;
    }

    try {
      this.cryptMapView?.closeLoadoutModal?.();
      this._pauseTrainerForModeSwitch();
      this._hideMissedWinPill();
      this._hidePositionalSlipPill();
      this._clearBossStagger();
      this._clearDreadBellAlert();
      this._hideRiposteCue();
      this._hideForesightBanner({ keepRevealed: false });
      this._exitPostMortem();

      const restoredStartFen = saved.startFen || boss.startFen || START_FEN;
      this.chess.load(restoredStartFen);
      const savedMoves = Array.isArray(saved.moves) ? saved.moves : [];
      for (const uci of savedMoves) {
        if (!this.chess.moveUci(uci)) throw new Error('Bad saved Crypt move');
      }

      const hasPmSnap = Boolean(saved.postMortemSnapshot && typeof saved.postMortemSnapshot === 'object');
      if (this.chess.isGameOver() && !hasPmSnap) {
        this.campaignState = this.saveStore.saveCampaignState({ activeCryptRun: null });
        return false;
      }

      const restoredCursedSeal = normalizeEquippedCursedSeal(
        saved.cursedSeal,
        this.campaignState?.unlockedRelics
      );
      const playerColor = restoredCursedSeal === 'veil_of_shadows'
        ? 'b'
        : (saved.playerColor === 'b' ? 'b' : 'w');
      const restoredLoadout = normalizeEquippedRelics(
        Array.isArray(saved.loadout) ? saved.loadout : this.campaignState?.equippedRelics,
        this.campaignState?.unlockedRelics
      );
      const hasHourglass = hasEquippedRelic(restoredLoadout, 'hourglass');
      const savedRunCap = Number(saved.runFlaskCap);
      const defaultFlaskCap = restoredCursedSeal === 'iron_vow'
        ? 0
        : (hasHourglass ? Math.max(1, Number(this.campaignState?.flaskMaxCharges) || 1) : 0);
      const flaskCap = restoredCursedSeal === 'iron_vow'
        ? 0
        : (hasHourglass
          ? (Number.isFinite(savedRunCap) && savedRunCap >= 1 && savedRunCap <= 4
            ? Math.floor(savedRunCap)
            : defaultFlaskCap)
          : 0);

      const savedFCap = Number(saved.runForesightCap);
      const defaultFCap = restoredCursedSeal
        ? 0
        : Math.max(1, Math.min(3, Number(this.campaignState?.foresightMaxCharges) || 1));
      const foresightCap = restoredCursedSeal
        ? 0
        : (Number.isFinite(savedFCap) && savedFCap >= 0 && savedFCap <= 3
          ? Math.floor(savedFCap)
          : defaultFCap);

      const isMimic = Boolean(boss.isMimic || boss.aiMode === 'mimic');
      const mimicPlan = isMimic
        ? buildMimicCounterPlan(this.campaignState?.habitProfile, playerColor, getLocale())
        : null;
      const effectiveOpeningBook = restoredStartFen !== START_FEN
        ? null
        : (mimicPlan?.openingCounterBook?.length
          ? mimicPlan.openingCounterBook
          : (Array.isArray(boss.openingBook) && boss.openingBook.length > 0 ? boss.openingBook : null));
      const effectiveBossStyle = mimicPlan?.styleOverrides?.bossStyle || boss.styleProfile;

      this.activeMode = 'crypt';
      this._arenaOwner = 'crypt';
      this._habitRecordedForRun = Boolean(saved.outcomeRecorded || (hasPmSnap && saved.postMortemSnapshot?.type === 'gameEnd'));
      this.cryptEncounter = {
        sectorId: saved.sectorId || boss.sectorId || 'outer_nave',
        nodeId: boss.id,
        boss,
        startFen: restoredStartFen,
        bossElo: boss.elo,
        bossStyle: effectiveBossStyle,
        openingBook: effectiveOpeningBook,
        blunderFilterCp: boss.blunderFilterCp ?? null,
        mimicPlan,
        styleOverrides: mimicPlan?.styleOverrides || null,
        playerColor,
        isShadowRematch: Boolean(saved.isShadowRematch),
        cursedSeal: restoredCursedSeal,
        isCursed: Boolean(restoredCursedSeal),
        hideVitalityBar: restoredCursedSeal === 'veil_of_shadows',
        disableIronclad: restoredCursedSeal === 'iron_vow',
        deathMode: 'blunder',
        flaskCap,
        foresightCap,
        bossStagger: hasEquippedRelic(restoredLoadout, 'seekers_lens'),
        showThreat: false,
        loadout: restoredLoadout,
        outcomeRecorded: Boolean(saved.outcomeRecorded)
      };
      this.activeBossStyle = effectiveBossStyle;

      const restoredClean = Number(saved.cleanMoves);
      this.cleanMoves = Number.isFinite(restoredClean) && restoredClean > 0 ? Math.floor(restoredClean) : 0;
      this.noHitEligible = saved.noHitEligible !== false;
      this.runFlaskCap = flaskCap;
      const savedSpent = Number(saved.flasksSpent);
      this.flasksSpent = Number.isFinite(savedSpent) && savedSpent >= 0 ? Math.floor(savedSpent) : 0;
      this.flasksLeft = Math.max(0, flaskCap - this.flasksSpent);
      const savedForesightSpent = Number(saved.foresightSpent);
      this.foresightSpent = Number.isFinite(savedForesightSpent) && savedForesightSpent >= 0
        ? Math.floor(savedForesightSpent)
        : 0;
      const savedForesightLeft = Number(saved.foresightLeft);
      this.foresightLeft = foresightCap <= 0
        ? 0
        : (Number.isFinite(savedForesightLeft) && savedForesightLeft >= 0
          ? Math.min(foresightCap, Math.floor(savedForesightLeft))
          : Math.max(0, foresightCap - this.foresightSpent));
      this.foresightRevealed = null;
      this.foresightCache = new Map();
      this.foresightUnlockedFens = new Set(
        Array.isArray(saved.foresightUnlockedFens)
          ? saved.foresightUnlockedFens.filter((f) => typeof f === 'string' && f.length > 0).slice(-24)
          : []
      );
      this._foresightPending = false;
      this.evalBeforeBossMove = null;
      this.bossStaggered = false;
      this.bossStaggerPly = null;
      this.bossStaggerPreWin = null;
      this.staggerEvaluatedPly = -1;
      this.dreadBellActive = false;
      this.dreadBellPly = null;
      this.dreadBellMateIn = null;
      this.dreadBellEvaluatedPly = -1;
      this.ironcladUsed = Boolean(saved.ironcladUsed);
      this.focusCensorUsed = Boolean(saved.focusCensorUsed);
      const restoredFcStreak = Number(saved.focusCensorStreak);
      this.focusCensorStreak = Number.isFinite(restoredFcStreak) && restoredFcStreak > 0
        ? Math.floor(restoredFcStreak)
        : 0;
      const restoredRelicsUsed = Number(saved.relicsUsed);
      this.cryptRelicsUsed = Number.isFinite(restoredRelicsUsed) && restoredRelicsUsed > 0
        ? Math.floor(restoredRelicsUsed)
        : 0;
      this.moveEvalLog = Array.isArray(saved.moveEvalLog)
        ? saved.moveEvalLog.filter((e) => e && Number.isFinite(e.plyIndex) && e.plyIndex <= this.chess.history.length)
        : [];
      const restoredStreak = Number(saved.deepLostStreak);
      this.deepLostStreak = Number.isFinite(restoredStreak) && restoredStreak > 0 ? Math.floor(restoredStreak) : 0;
      this.bleedOutContinued = Boolean(saved.bleedOutContinued);
      const fallbackLogEval = this.moveEvalLog.length > 0 ? this.moveEvalLog[this.moveEvalLog.length - 1] : null;
      if (this.chess.turn === playerColor) {
        if (fallbackLogEval && fallbackLogEval.plyIndex === this.chess.history.length - 1) {
          this.evalBeforeBossMove = {
            cp: fallbackLogEval.currCp ?? null,
            mate: fallbackLogEval.currMate ?? null,
            ply: fallbackLogEval.plyIndex
          };
        } else if (this.chess.history.length === 1 && restoredStartFen === START_FEN) {
          this.evalBeforeBossMove = { cp: 0, mate: null, ply: 0 };
        }
      }
      this.lastVitalityEval = saved.lastVitalityEval && typeof saved.lastVitalityEval === 'object'
        ? { cp: saved.lastVitalityEval.cp ?? null, mate: saved.lastVitalityEval.mate ?? null }
        : (fallbackLogEval ? { cp: fallbackLogEval.currCp ?? null, mate: fallbackLogEval.currMate ?? null } : null);

      this.board.setOrientation(playerColor);
      this.board.clearArrows();
      this.board.clearHighlights();
      this._syncGrimoireSparBanner();

      if (hasPmSnap) {
        if (this._explainerMod) {
          if (this._restorePostMortemFromSnapshot(saved.postMortemSnapshot)) {
            this._presentCryptBattleChrome();
            if (!skipAutoTurn) this._bootEngines({ autoStartTurn: false });
            this._presentRestoredPostMortem({ pausedOnMap: Boolean(saved.pausedOnMap) });
            return true;
          }
          if (this.chess.isGameOver()) {
            this.cryptEncounter = null;
            this.campaignState = this.saveStore.saveCampaignState({ activeCryptRun: null });
            return false;
          }
        } else {
          this._pendingPostMortemSnapshot = saved.postMortemSnapshot;
          this._pendingPostMortemLoad = true;
          this._presentCryptBattleChrome();
          if (!skipAutoTurn) this._bootEngines({ autoStartTurn: false });
          this.board.setInteractive(false);
          this._applyPrefsToUi();
          if (this._hydratedShellRevealed) {
            this._syncBoard();
          }
          this.dom.statusFooter.classList.add('hidden');
          this._updateTurnUi(false);
          this._restorePostMortemAsync(saved.postMortemSnapshot, {
            mode: 'crypt',
            pausedOnMap: Boolean(saved.pausedOnMap),
            skipAutoTurn,
            token: this.turnToken
          });
          return true;
        }
      }

      this._presentCryptBattleChrome();
      this._restoreTransientForesightAndStagger(saved, {
        playerColor,
        foresightCap,
        bossStaggerOn: this._isBossStaggerEnabled(),
        includeOmens: true
      });

      if (
        !this.chess.isGameOver() &&
        this.chess.turn === playerColor &&
        this._hasActiveCryptRelic('dread_bell') &&
        Number.isInteger(saved.dreadBellPly) &&
        saved.dreadBellPly === this.chess.history.length
      ) {
        this.dreadBellEvaluatedPly = this.chess.history.length;
        this._setDreadBellAlert({
          ply: this.chess.history.length,
          mateIn: Number.isInteger(saved.dreadBellMateIn) ? saved.dreadBellMateIn : null,
          silent: true
        });
      }

      this._applyPrefsToUi();
      this._syncBoard();
      this._syncLiveBoardOverlays();
      this._updateTurnUi();
      if (saved.pausedOnMap) {
        this._saveActiveRun({ pausedOnMap: false });
      }

      if (!skipAutoTurn) {
        this._bootEngines({ autoStartTurn: false });
      }
      const bootStarted = Boolean(this.maiaBootPromise || this.judgeBootPromise);
      if (skipAutoTurn) {
        this.board.setInteractive(this.chess.turn === playerColor);
      } else if (this.chess.turn === playerColor) {
        this.board.setInteractive(true);
        if (bootStarted && this.engine.isJudgeReady()) {
          this._primeBaselineEval();
        }
      } else {
        this.board.setInteractive(false);
        if (bootStarted) {
          this._triggerBossTurn();
        }
      }
      return true;
    } catch {
      this.cryptEncounter = null;
      this.campaignState = this.saveStore.saveCampaignState({ activeCryptRun: null });
      return false;
    }
  }

  exitCryptEncounterToMap({ focusNodeId = null, clearRun = false } = {}) {
    const prevNodeId = focusNodeId || this.cryptEncounter?.nodeId || null;
    this._pauseTrainerForModeSwitch();

    const isFinished = Boolean(
      clearRun ||
      !this._isInCryptBattle() ||
      this.chess.isGameOver() ||
      (this.postMortem && !this.postMortem.allowResume && (!this.postMortem.allowUndo || !this._hasFlaskAvailable()))
    );

    if (isFinished && this.postMortem?.kind === 'died' && !this._habitRecordedForRun && this.chess.history.length >= 4) {
      this._recordHabitGameEnd();
    }

    if (!isFinished) {
      // Preserve in-progress run (including any recoverable Post-Mortem) with pausedOnMap=true
      // so the Crypt Map's Resume UI lights up and reloading stays cleanly on the Map.
      this._saveActiveRun({ pausedOnMap: true });
    }

    this._hideMissedWinPill();
    this._hidePositionalSlipPill();
    this._clearBossStagger();
    this._clearDreadBellAlert();
    this._hideRiposteCue();
    this._clearGrimoireFeedback();
    this._hideForesightBanner({ keepRevealed: false });
    this._exitPostMortem();

    const prevSectorId = this.cryptEncounter?.sectorId || null;
    this.cryptEncounter = null;
    this.activeMode = 'crypt';
    this.campaignState = this.saveStore.saveCampaignState(
      isFinished
        ? { activeMode: 'crypt', activeCryptRun: null, ...(prevSectorId ? { lastSectorId: prevSectorId } : {}) }
        : { activeMode: 'crypt', ...(prevSectorId ? { lastSectorId: prevSectorId } : {}) }
    );

    document.documentElement.dataset.mode = 'crypt';
    document.documentElement.dataset.cryptView = 'map';
    if (this.dom.appShell) {
      this.dom.appShell.classList.add('mode-crypt');
      this.dom.appShell.classList.remove('crypt-battle');
    }
    if (this.dom.modeTabTrainer && this.dom.modeTabCrypt) {
      this.dom.modeTabTrainer.classList.remove('active');
      this.dom.modeTabTrainer.setAttribute('aria-selected', 'false');
      this.dom.modeTabCrypt.classList.add('active');
      this.dom.modeTabCrypt.setAttribute('aria-selected', 'true');
    }

    this._renderCryptMap({ focusNodeId: prevNodeId });
  }

  _recordCryptVictory() {
    if (!this._isInCryptBattle() || this.cryptEncounter.outcomeRecorded) return null;
    const enc = this.cryptEncounter;
    enc.outcomeRecorded = true;

    const current = this.saveStore.loadCampaignState();
    const { nextState, summary } = applyCryptVictoryProgression(current, {
      sectorId: enc.sectorId,
      nodeId: enc.nodeId,
      playerColor: enc.playerColor,
      noHitEligible: this.noHitEligible,
      flasksSpent: this.flasksSpent,
      relicsUsed: this.cryptRelicsUsed,
      cleanMoves: this.cleanMoves,
      judgeReady: this.engine.isJudgeReady(),
      isShadowRematch: enc.isShadowRematch,
      cursedSeal: enc.cursedSeal || null
    });
    if (!summary) return null;

    this.campaignState = this.saveStore.saveCampaignState({
      unlockedNodes: nextState.unlockedNodes,
      nodeMastery: nextState.nodeMastery,
      flaskMaxCharges: nextState.flaskMaxCharges,
      foresightMaxCharges: nextState.foresightMaxCharges,
      unlockedRelics: nextState.unlockedRelics,
      unlockedCosmetics: nextState.unlockedCosmetics,
      cursedWins: nextState.cursedWins,
      cursedPureWins: nextState.cursedPureWins,
      cursedSealWins: nextState.cursedSealWins,
      ironVowLordsSlain: nextState.ironVowLordsSlain
    });

    this.achievementBus.unlockBadges(summary.earnedBadgeIds, { bossId: enc.nodeId, sectorId: enc.sectorId });
    this.campaignState = this.saveStore.loadCampaignState();
    this._syncCrestTierUi();
    if (this.activeMode === 'crypt' && !this._isInCryptBattle()) {
      this._renderCryptMap({ focusNodeId: enc.nodeId });
    }

    // Build atmospheric unlock toast
    const locale = getLocale();
    const parts = [];
    if (summary.flaskShardGained > 0) {
      parts.push(t('crypt.toastShard', { n: summary.flaskShardGained, cap: summary.flaskMaxCharges }));
    }
    if (summary.foresightShardGained > 0) {
      parts.push(t('crypt.toastForesightShard', { n: summary.foresightShardGained, cap: summary.foresightMaxCharges }));
    }
    for (const rId of summary.newlyUnlockedRelics) {
      const r = getRelic(rId);
      if (r) parts.push(loc(r.name, locale));
    }
    for (const cId of summary.newlyUnlockedCosmetics) {
      const c = getCosmetic(cId);
      if (c) parts.push(loc(c.name, locale));
    }
    if (summary.newlyUnlockedNodes.length > 0) {
      const names = summary.newlyUnlockedNodes
        .map((id) => getBoss(id))
        .filter(Boolean)
        .map((b) => loc(b.name, locale))
        .join(', ');
      if (names) parts.push(t('crypt.toastPathsOpened', { names }));
    }
    if (parts.length === 0 && summary.newPips.length > 0) {
      const pipMap = {
        slain: t('crypt.pipSlay'),
        shadow: t('crypt.pipShadow'),
        pure: t('crypt.pipPure')
      };
      const pipLabels = summary.newPips.map((p) => pipMap[p] || p).join(' · ');
      parts.push(t('crypt.toastPipEarned', { pips: pipLabels }));
    }
    if (parts.length > 0) {
      this._showToast(t('crypt.toastUnlocked', { summary: parts.join(' · ') }), 4800);
    }

    return summary;
  }

  _pauseTrainerForModeSwitch() {
    // If the player switched modes mid-judge (~150-300ms Stockfish window), roll back
    // the unjudged ply cleanly BEFORE flushing saves so blunder detection can never be bypassed on return.
    let rolledBackUnjudged = false;
    if (this._awaitingPlayerMoveJudge || this._pausedMidJudge) {
      this._awaitingPlayerMoveJudge = false;
      this._activeJudgeContext = null;
      this._pausedMidJudge = null;
      this._judgeSeq++;
      const activeColor = this._getActivePlayerColor();
      if (!this._hasActiveOrPendingPostMortem() && !this.overlayActive && this.chess.turn !== activeColor && this.chess.history.length > 0) {
        this.chess.undo();
        rolledBackUnjudged = true;
      }
    }
    if (rolledBackUnjudged) {
      this._saveActiveRun({ immediate: true });
    } else {
      this._flushActiveRunSave();
    }
    this.turnToken++;
    this._grimoireOpenSeq++;
    this._grimoireLoading = false;
    this._judgeSeq++;
    this._bossThinkSeq++;
    this._closeAllInfoPopovers();
    this._stopPostMortemAutoplay();
    this._clearPendingBossDelay();
    this._hideRiposteCue();
    this._hidePositionalSlipPill();
    this._clearGrimoireFeedback();
    if (this.missedWinTimer) {
      clearTimeout(this.missedWinTimer);
      this.missedWinTimer = null;
    }
    this.engine.cancelAll();
    this.baselineFen = null;
    this.baselinePromise = null;
    this._foresightPending = false;
    this.board?.setInteractive?.(false);
  }

  _applyActiveMode(nextMode, { persist = true, resumeTrainer = true, cryptSectorId = null, cryptFocusNodeId = null } = {}) {
    const mode = nextMode === 'crypt' ? 'crypt' : 'trainer';
    const isCrypt = mode === 'crypt';
    this.activeMode = mode;

    if (persist) {
      this.campaignState = this.saveStore.saveCampaignState({ activeMode: mode });
    } else {
      this.campaignState = this.saveStore.loadCampaignState();
    }

    const inCryptBattle = Boolean(isCrypt && this.cryptEncounter);
    document.documentElement.dataset.mode = mode;
    document.documentElement.dataset.cryptView = inCryptBattle ? 'battle' : 'map';
    if (this.dom.appShell) {
      this.dom.appShell.classList.toggle('mode-crypt', isCrypt);
      this.dom.appShell.classList.toggle('crypt-battle', inCryptBattle);
    }
    this._syncGrimoireSparBanner();
    if (!isCrypt || inCryptBattle) {
      this._resetViewportScroll();
    }
    if (this.dom.modeTabTrainer && this.dom.modeTabCrypt) {
      this.dom.modeTabTrainer.classList.toggle('active', !isCrypt);
      this.dom.modeTabTrainer.setAttribute('aria-selected', String(!isCrypt));
      this.dom.modeTabCrypt.classList.toggle('active', isCrypt);
      this.dom.modeTabCrypt.setAttribute('aria-selected', String(isCrypt));
    }

    if (isCrypt && !inCryptBattle) {
      this._renderCryptMap({ sectorId: cryptSectorId, focusNodeId: cryptFocusNodeId });
    }

    if (!isCrypt && resumeTrainer) {
      this._applyPrefsToUi();
      this._renderStats();
      this._syncFooterButtons();
      if (this.postMortem) {
        // Preserve active Post-Mortem replay step instead of overwriting with live board state
        this._renderPostMortemPanel();
        this._renderPostMortemBoardStep(this.postMortem.stepIndex, { animate: false, sound: false });
      } else if (this._pendingPostMortemLoad) {
        // Post-Mortem explainer chunk is still loading; keep board locked until restore completes
        this.board.setInteractive(false);
        if (this._hydratedShellRevealed) {
          this._syncBoard();
        }
        this.dom.statusFooter.classList.add('hidden');
        this._updateTurnUi(false);
      } else {
        this._syncBoard();
        if (!this.overlayActive && !this.chess.isGameOver()) {
          if (this.chess.turn === this.prefs.playerColor) {
            this.board.setInteractive(true);
            this._updateTurnUi(false);
            if (this.engine.isJudgeReady()) {
              this._primeBaselineEval();
              this._updateThreatArrow();
            }
          } else {
            this.board.setInteractive(false);
            if (this.maiaBootPromise || this.judgeBootPromise) {
              this._triggerBossTurn();
            }
          }
        }
      }
    }
  }

  _setActiveMode(nextMode, { cryptSectorId = null, cryptFocusNodeId = null } = {}) {
    const mode = nextMode === 'crypt' ? 'crypt' : 'trainer';
    if (mode === this.activeMode) return;
    this._closeAllInfoPopovers();
    this.cryptMapView?.closeLoadoutModal?.();

    if (mode === 'crypt') {
      this._pauseTrainerForModeSwitch();
      this.campaignState = this.saveStore.saveCampaignState({ activeMode: 'crypt' });
      const activeRun = this.campaignState.activeCryptRun;
      if (activeRun && !activeRun.pausedOnMap && this._restoreCryptRun(activeRun)) {
        return;
      }
      this.cryptEncounter = null;
      this._applyActiveMode('crypt', { persist: false, resumeTrainer: false, cryptSectorId, cryptFocusNodeId });
      return;
    }

    // Switching from Crypt -> Trainer: preserve any in-progress Crypt run on disk,
    // and always restore Trainer whenever the live arena belonged to Crypt.
    const wasInCryptBattle = this._isInCryptBattle();
    const needsTrainerRestore = wasInCryptBattle || this._arenaOwner !== 'trainer';
    if (wasInCryptBattle) {
      this._pauseTrainerForModeSwitch();
      this._saveActiveRun({ pausedOnMap: false, immediate: true });
      this._hideMissedWinPill();
      this._hidePositionalSlipPill();
      this._clearBossStagger();
      this._clearDreadBellAlert();
      this._hideRiposteCue();
      this._hideForesightBanner({ keepRevealed: false });
      this._exitPostMortem();
      this.cryptEncounter = null;
    } else {
      this._clearDreadBellAlert();
    }

    this.activeMode = 'trainer';
    this.campaignState = this.saveStore.saveCampaignState({ activeMode: 'trainer' });
    this._bootEngines({ autoStartTurn: false });
    if (needsTrainerRestore) {
      this._restoreTrainerRun({ skipAutoTurn: true });
    }
    this._applyActiveMode('trainer', { persist: false, resumeTrainer: true });
  }

  _setSaveBackupStatus(text, kind = '') {
    const el = this.dom.saveBackupStatus;
    if (!el) return;
    el.textContent = text || '';
    el.classList.toggle('hidden', !text);
    el.classList.toggle('is-ok', kind === 'ok');
    el.classList.toggle('is-error', kind === 'error');
  }

  async _handleExportSaveJson() {
    const json = this.saveStore.exportAllSavesJson();
    const stamp = new Date().toISOString().slice(0, 10);
    const filename = `chesscrypt-save-${stamp}.json`;

    try {
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      this._setSaveBackupStatus(t('settings.saveExported'), 'ok');
      this._showToast(t('toast.saveExported'));
      return;
    } catch {
      // Fallback to clipboard copy if file download is blocked
    }

    try {
      await navigator.clipboard.writeText(json);
      this._setSaveBackupStatus(t('settings.saveExportCopied'), 'ok');
      this._showToast(t('toast.saveExportCopied'));
    } catch {
      this._setSaveBackupStatus(t('toast.clipboardBlocked'), 'error');
      this._showToast(t('toast.clipboardBlocked'));
    }
  }

  _localizeSaveImportError(errorCode, fallbackReason = '') {
    const codeKeyMap = {
      readFailed: 'settings.saveErrReadFailed',
      empty: 'settings.saveErrEmpty',
      tooLarge: 'settings.saveErrTooLarge',
      malformedJson: 'settings.saveErrMalformed',
      invalidFormat: 'settings.saveErrInvalidFormat',
      unsupportedVersion: 'settings.saveErrUnsupportedVersion',
      invalidSchema: 'settings.saveErrInvalidSchema',
      storageWriteFailed: 'settings.saveErrStorageFailed'
    };
    const key = codeKeyMap[errorCode];
    if (key) return t(key);
    return fallbackReason || t('settings.saveErrMalformed');
  }

  async _handleImportSaveFile(file) {
    if (typeof file?.size === 'number' && file.size > MAX_IMPORT_BYTES) {
      const reason = this._localizeSaveImportError('tooLarge');
      this._setSaveBackupStatus(t('settings.saveImportFailed', { reason }), 'error');
      this._showToast(t('toast.saveImportFailed'));
      return;
    }

    let text = '';
    try {
      text = await file.text();
    } catch {
      const reason = this._localizeSaveImportError('readFailed');
      this._setSaveBackupStatus(t('settings.saveImportFailed', { reason }), 'error');
      this._showToast(t('toast.saveImportFailed'));
      return;
    }

    const res = this.saveStore.importAllSavesJson(text);
    if (!res.ok) {
      const reason = this._localizeSaveImportError(res.errorCode, res.error);
      this._setSaveBackupStatus(t('settings.saveImportFailed', { reason }), 'error');
      this._showToast(t('toast.saveImportFailed'));
      return;
    }

    this._awaitingPlayerMoveJudge = false;
    this._activeJudgeContext = null;
    this._pausedMidJudge = null;
    this._pendingRunSave = false;
    this._pendingRunSaveOpts = null;
    this._lastSavedStatsJson = null;
    this._pauseTrainerForModeSwitch();
    this._exitPostMortem();
    this.cryptEncounter = null;
    this._arenaOwner = null;
    this._settingsOpenSnapshot = null;

    this.campaignState = this.saveStore.loadCampaignState();
    this.prefs = this._sanitizePrefs(this._loadJson(STORAGE_PREFS_KEY, {}));
    setLocale(this.prefs.locale);
    document.documentElement.dataset.locale = this.prefs.locale;
    this.stats = this._sanitizeStats(this._loadJson(STORAGE_STATS_KEY, {}));
    this.activeMode = this.campaignState.activeMode === 'crypt' ? 'crypt' : 'trainer';

    applyDomTranslations(document);
    this._restoreOrStartRun({ skipAutoTurn: true });
    if (this._isInPlayableArena()) {
      this._bootEngines({ autoStartTurn: false });
    }
    this._applyPrefsToUi();
    this._updateEngineDiagnostics();
    this._syncSupportLinks();
    this._renderStats();
    this._renderBossLedger();
    this._syncCrestTierUi();
    this._applyActiveMode(this.activeMode, { persist: false, resumeTrainer: this.activeMode === 'trainer' });
    if (this._isInCryptBattle() && !this.postMortem && !this.overlayActive && !this.chess.isGameOver()) {
      const pColor = this._getActivePlayerColor();
      if (this.chess.turn === pColor) {
        this.board.setInteractive(true);
        if (this.engine.isJudgeReady()) this._primeBaselineEval();
      } else {
        this.board.setInteractive(false);
        this._triggerBossTurn();
      }
    }

    this._setSaveBackupStatus(t('settings.saveImported'), 'ok');
    this._showToast(t('toast.saveImported'));
  }

  _bootEngines({ autoStartTurn = true } = {}) {
    if (this._enginesBootStarted) return;
    this._enginesBootStarted = true;
    this.maiaReadyState = 'loading';
    this.judgeReadyState = 'loading';
    this.maiaBootRes = null;
    this.judgeBootRes = null;
    this.maiaLoadPct = 2;
    this.maiaLoadLabel = t('load.maia');

    this.dom.loadProgressWrap.classList.remove('hidden');
    this.dom.loadProgressLabel.textContent = this.maiaLoadLabel;
    this.dom.loadProgressPct.textContent = '2%';
    this.dom.loadProgressFill.style.transform = 'scaleX(0.02)';
    this._updateEngineDiagnostics();

    const { judgePromise, maiaPromise } = this.engine.init({
      onMaiaStatusChange: (status, reason) => {
        if (status === 'unavailable' && this.maiaReadyState !== 'unavailable') {
          this.maiaReadyState = 'unavailable';
          this.maiaBootRes = { ok: false, reason };
          this.dom.loadProgressWrap.classList.add('hidden');
          console.warn('[Chesscrypt] Maia-3 worker stopped:', reason);
          this._updateEngineDiagnostics();
        }
      },
      onJudgeStatusChange: (status, reason) => {
        if (status === 'unavailable' && this.judgeReadyState !== 'unavailable') {
          this.judgeReadyState = 'unavailable';
          this.judgeBootRes = { ok: false, reason };
          console.warn('[Chesscrypt] Stockfish Judge worker stopped:', reason);
          this._updateEngineDiagnostics();
          this._syncFooterButtons();
        }
      },
      onMaiaProgress: (pct, label) => {
        this.maiaLoadPct = pct;
        this.maiaLoadLabel = label || t('load.maia');
        this.dom.loadProgressLabel.textContent = getLocale() === 'pl' ? t('load.maia') : this.maiaLoadLabel;
        this.dom.loadProgressPct.textContent = `${pct}%`;
        this.dom.loadProgressFill.style.transform = `scaleX(${Math.max(0, Math.min(1, pct / 100)).toFixed(4)})`;
        this._updateEngineDiagnostics();
      }
    });

    const judgeP = judgePromise.then((res) => {
      this.judgeBootRes = res;
      this.judgeReadyState = res.ok ? 'ready' : 'unavailable';
      if (!res.ok) console.warn('[Chesscrypt] Stockfish Judge init failed:', res.reason);
      this._updateEngineDiagnostics();
      this._syncFooterButtons();

      if (
        res.ok &&
        this._isInPlayableArena() &&
        !this.overlayActive &&
        !this._hasActiveOrPendingPostMortem() &&
        !this.chess.isGameOver() &&
        this.chess.turn === this._getActivePlayerColor()
      ) {
        this._primeBaselineEval();
        this._updateThreatArrow();
      }
      return res;
    });

    const maiaP = maiaPromise.then((res) => {
      this.maiaBootRes = res;
      this.maiaReadyState = res.ok ? 'ready' : 'unavailable';
      if (!res.ok) console.warn('[Chesscrypt] Maia-3 init failed:', res.reason);
      this.dom.loadProgressWrap.classList.add('hidden');
      this._updateEngineDiagnostics();
      this._syncFooterButtons();
      return res;
    });

    this.judgeBootPromise = judgeP;
    this.maiaBootPromise = maiaP;

    Promise.allSettled([maiaP, judgeP]).then(() => {
      this.enginesBooted = true;
      this._updateEngineDiagnostics();
      this._syncFooterButtons();
      this._registerServiceWorker();
    });

    // Progressive unlock: never block Move 1 as White (or any player-to-move turn)
    // while Maia-3 finishes downloading/compiling in its background Web Worker.
    if (
      autoStartTurn &&
      this._isInPlayableArena() &&
      !this.overlayActive &&
      !this._hasActiveOrPendingPostMortem() &&
      !this.chess.isGameOver()
    ) {
      if (this.chess.turn === this._getActivePlayerColor()) {
        this.board.setInteractive(true);
        this._syncFooterButtons();
        this._updateTurnUi(false);
        if (this.engine.isJudgeReady()) {
          this._primeBaselineEval();
          this._updateThreatArrow();
        }
      } else {
        this.board.setInteractive(false);
        this._syncFooterButtons();
        if (!this._isTutorialOpen()) {
          this._triggerBossTurn();
        }
      }
    }
  }

  _updateEngineDiagnostics() {
    const maiaState = this.maiaReadyState;
    const judgeState = this.judgeReadyState;
    const maiaOk = maiaState === 'ready';
    const judgeOk = judgeState === 'ready';

    if (maiaState === 'standby') {
      this.dom.diagMaia.textContent = t('engine.maiaStandby');
      this.dom.diagMaia.title = '';
      this.dom.diagMaia.className = 'engine-card-status standby';
    } else if (maiaState === 'loading') {
      this.dom.diagMaia.textContent = t('engine.maiaLoading', { pct: this.maiaLoadPct });
      this.dom.diagMaia.title = this.maiaLoadLabel || '';
      this.dom.diagMaia.className = 'engine-card-status';
    } else if (maiaOk) {
      this.dom.diagMaia.textContent = t('engine.maiaReady');
      this.dom.diagMaia.title = this.maiaBootRes?.reason || '';
      this.dom.diagMaia.className = 'engine-card-status ok';
    } else {
      this.dom.diagMaia.textContent = this.maiaBootRes?.reason || t('engine.maiaMissing');
      this.dom.diagMaia.title = this.maiaBootRes?.reason || '';
      this.dom.diagMaia.className = 'engine-card-status missing';
    }

    if (judgeState === 'standby') {
      this.dom.diagJudge.textContent = t('engine.judgeStandby');
      this.dom.diagJudge.title = '';
      this.dom.diagJudge.className = 'engine-card-status standby';
    } else if (judgeState === 'loading') {
      this.dom.diagJudge.textContent = t('engine.judgeLoading');
      this.dom.diagJudge.title = '';
      this.dom.diagJudge.className = 'engine-card-status';
    } else if (judgeOk) {
      this.dom.diagJudge.textContent = t('engine.judgeReady');
      this.dom.diagJudge.title = this.judgeBootRes?.reason || '';
      this.dom.diagJudge.className = 'engine-card-status ok';
    } else {
      this.dom.diagJudge.textContent = this.judgeBootRes?.reason || t('engine.judgeMissing');
      this.dom.diagJudge.title = this.judgeBootRes?.reason || '';
      this.dom.diagJudge.className = 'engine-card-status missing';
    }

    const anyFailed = maiaState === 'unavailable' || judgeState === 'unavailable';
    this.dom.vendorSetupHint.classList.toggle('hidden', !anyFailed);

    if (this.dom.enginePopMaia) {
      this.dom.enginePopMaia.textContent = this.dom.diagMaia.textContent;
      this.dom.enginePopMaia.title = this.dom.diagMaia.title;
      this.dom.enginePopMaia.className = `esp-status${maiaOk ? ' ok' : maiaState === 'unavailable' ? ' missing' : ''}`;
    }
    if (this.dom.enginePopJudge) {
      this.dom.enginePopJudge.textContent = this.dom.diagJudge.textContent;
      this.dom.enginePopJudge.title = this.dom.diagJudge.title;
      this.dom.enginePopJudge.className = `esp-status${judgeOk ? ' ok' : judgeState === 'unavailable' ? ' missing' : ''}`;
    }

    if (maiaState === 'standby' && judgeState === 'standby') {
      this.dom.engineDot.className = 'status-dot standby';
      this.dom.enginePillText.textContent = t('engine.pillStandby');
      this.dom.engineSubtitle.textContent = t('engine.subStandby');
      return;
    }

    if (maiaState === 'loading' || judgeState === 'loading') {
      this.dom.engineDot.className = 'status-dot loading';
      if (judgeOk && maiaState === 'loading') {
        this.dom.enginePillText.textContent = t('engine.pillSfReadyMaiaLoading', { pct: this.maiaLoadPct });
        this.dom.engineSubtitle.textContent = t('load.maia');
      } else if (maiaOk && judgeState === 'loading') {
        this.dom.enginePillText.textContent = t('engine.pillMaiaReadySfLoading');
        this.dom.engineSubtitle.textContent = t('load.stockfish');
      } else if (maiaState === 'unavailable' && judgeState === 'loading') {
        this.dom.enginePillText.textContent = t('engine.pillLoadingSf');
        this.dom.engineSubtitle.textContent = t('load.stockfish');
      } else {
        this.dom.enginePillText.textContent = t('engine.pillBooting', { pct: this.maiaLoadPct });
        this.dom.engineSubtitle.textContent = t('load.engines');
      }
      return;
    }

    if (maiaOk && judgeOk) {
      this.dom.engineDot.className = 'status-dot ready';
      this.dom.enginePillText.textContent = t('engine.pillAllReady');
      this.dom.engineSubtitle.textContent = t('header.engineSubLocal');
    } else if (maiaOk && !judgeOk) {
      this.dom.engineDot.className = 'status-dot warn';
      this.dom.enginePillText.textContent = t('engine.pillMaiaOnly');
      this.dom.engineSubtitle.textContent = t('engine.subMaiaOnly');
    } else if (!maiaOk && judgeOk) {
      this.dom.engineDot.className = 'status-dot warn';
      this.dom.enginePillText.textContent = t('engine.pillSfFallback');
      this.dom.engineSubtitle.textContent = t('engine.subSfFallback');
    } else {
      this.dom.engineDot.className = 'status-dot warn';
      this.dom.enginePillText.textContent = t('engine.pillSetup');
      this.dom.engineSubtitle.textContent = t('engine.subPreview');
    }
  }

  _getDefaultBleedOutStepIndex(steps) {
    if (!Array.isArray(steps) || steps.length === 0) return 0;
    const originIdx = steps.findIndex((s) => s.isOrigin);
    if (originIdx >= 0) return originIdx;
    const primaryMistakeIdx = steps.findIndex((s) => s.kind === 'blunder');
    if (primaryMistakeIdx >= 0) return primaryMistakeIdx;
    const anyMistakeIdx = steps.findIndex((s) => s.isMistake);
    if (anyMistakeIdx >= 0) return anyMistakeIdx;
    return Math.max(0, steps.length - 1);
  }

  _presentCryptBattleChrome() {
    document.documentElement.dataset.mode = 'crypt';
    document.documentElement.dataset.cryptView = 'battle';
    if (this.dom.appShell) {
      this.dom.appShell.classList.add('mode-crypt', 'crypt-battle');
    }
    this._resetViewportScroll();
    if (this.dom.modeTabTrainer && this.dom.modeTabCrypt) {
      this.dom.modeTabTrainer.classList.remove('active');
      this.dom.modeTabTrainer.setAttribute('aria-selected', 'false');
      this.dom.modeTabCrypt.classList.add('active');
      this.dom.modeTabCrypt.setAttribute('aria-selected', 'true');
    }
  }

  _presentRestoredPostMortem({ pausedOnMap = false, needsResave = false } = {}) {
    this.board.setInteractive(false);
    this._applyPrefsToUi();
    this.dom.statusFooter.classList.add('hidden');
    this.dom.postMortemPanel.classList.add('is-restored');
    this.dom.postMortemPanel.classList.remove('hidden');
    this._syncReplayVisualState();
    this._renderPostMortemPanel();
    if (this.postMortem.steps.length > 0) {
      this._renderPostMortemBoardStep(this.postMortem.stepIndex, { animate: false, sound: false });
    } else {
      this._syncBoard();
    }
    this._updateTurnUi(false);
    if (pausedOnMap) {
      this._saveActiveRun({ pausedOnMap: false });
    } else if (needsResave) {
      this._saveActiveRun();
    }
  }

  _recoverFailedPostMortemRestore({ mode, skipAutoTurn = false }) {
    if (this.chess.isGameOver()) {
      if (mode === 'crypt') {
        this.cryptEncounter = null;
        this.campaignState = this.saveStore.saveCampaignState({ activeCryptRun: null });
        this._applyActiveMode('crypt', { persist: false, resumeTrainer: false });
      } else {
        this._clearActiveRun();
        this.startFreshGame(false, { skipAutoTurn });
        this._applyPrefsToUi();
      }
      return;
    }
    this.dom.statusFooter.classList.remove('hidden');
    const isPlayerTurn = this.chess.turn === this._getActivePlayerColor();
    this.board.setInteractive(isPlayerTurn);
    this._syncBoard({ animate: false });
    this._updateTurnUi(false);
    if (!skipAutoTurn && !isPlayerTurn && !this._isTutorialOpen() && (this.maiaBootPromise || this.judgeBootPromise)) {
      this._triggerBossTurn();
    }
  }

  async _restorePostMortemAsync(snap, { mode, pausedOnMap = false, needsResave = false, skipAutoTurn = false, token }) {
    this._pendingPostMortemSnapshot = snap;
    this._pendingPostMortemLoad = true;
    try {
      await this._loadExplainer();
    } catch {
      if (this.turnToken !== token || this.postMortem) {
        this._revealHydratedShell();
        return;
      }
      this._pendingPostMortemSnapshot = null;
      this._pendingPostMortemLoad = false;
      this._recoverFailedPostMortemRestore({ mode, skipAutoTurn });
      this._revealHydratedShell();
      return;
    }
    if (this.turnToken !== token || this.postMortem) {
      this._revealHydratedShell();
      return;
    }
    this._pendingPostMortemSnapshot = null;
    this._pendingPostMortemLoad = false;
    if (this._restorePostMortemFromSnapshot(snap)) {
      this._presentRestoredPostMortem({ pausedOnMap, needsResave });
      this._revealHydratedShell();
      return;
    }
    this._recoverFailedPostMortemRestore({ mode, skipAutoTurn });
    this._revealHydratedShell();
  }

  _restoreTransientForesightAndStagger(saved, { playerColor, foresightCap, bossStaggerOn, includeOmens = false }) {
    const savedBanner = saved.foresightActiveBanner;
    if (
      foresightCap !== 0 &&
      !this.chess.isGameOver() &&
      this.chess.turn === playerColor &&
      savedBanner &&
      typeof savedBanner === 'object' &&
      savedBanner.fen === this.chess.fen() &&
      typeof savedBanner.bestMove === 'string' &&
      savedBanner.bestMove.length >= 4
    ) {
      const entry = {
        bestMove: savedBanner.bestMove,
        evalCp: savedBanner.evalCp ?? null,
        evalMate: savedBanner.evalMate ?? null,
        ...(includeOmens
          ? { omenMoves: Array.isArray(savedBanner.omenMoves) ? savedBanner.omenMoves : null }
          : {})
      };
      this.foresightCache.set(savedBanner.fen, entry);
      this.foresightUnlockedFens.add(savedBanner.fen);
      this.foresightRevealed = { fen: savedBanner.fen, ply: this.chess.history.length, ...entry };
      this._renderForesightBannerText();
      this.dom.foresightBanner?.classList.remove('hidden');
    }

    if (
      !this.chess.isGameOver() &&
      this.chess.turn === playerColor &&
      bossStaggerOn &&
      Number.isInteger(saved.bossStaggerPly) &&
      saved.bossStaggerPly > 0 &&
      saved.bossStaggerPly === this.chess.history.length
    ) {
      const savedPreWin = typeof saved.bossStaggerPreWin === 'number' && Number.isFinite(saved.bossStaggerPreWin)
        ? saved.bossStaggerPreWin
        : (this.evalBeforeBossMove ? evalWinProb(this.evalBeforeBossMove) : null);
      this.staggerEvaluatedPly = this.chess.history.length;
      this._setBossStaggered({ ply: this.chess.history.length, preWin: savedPreWin, silent: true });
    }
  }

  _buildBlunderLogEntry({ plyIndex = this.chess.history.length, moveNumber, played, fenBefore, fenAfter, verdict }) {
    return {
      plyIndex,
      moveNumber,
      played,
      fenBefore,
      fenAfter,
      prevCp: verdict.prevCp,
      currCp: verdict.currCp,
      prevMate: verdict.prevMate,
      currMate: verdict.currMate,
      winDrop: verdict.winDrop,
      dropCp: verdict.dropCp,
      missedBestUci: verdict.missedBestUci,
      missedBestPv: verdict.missedBestPv,
      punishUci: verdict.punishUci,
      punishPv: verdict.punishPv,
      isBlunder: true,
      reason: verdict.reason || null
    };
  }

  _buildPostMortemPayload(fields) {
    return {
      kind: 'died',
      badge: '',
      allowUndo: false,
      allowResume: false,
      allowRestart: true,
      isHeavyHit: false,
      isBlunder: false,
      isMissedWin: false,
      isMistakeReview: false,
      isBleedOut: false,
      mistakesCount: 0,
      headline: '',
      bestLabel: null,
      bestPrincipleTag: null,
      evalBadge: '',
      copyText: '',
      primarySteps: [],
      altSteps: [],
      gameSteps: [],
      primaryLabel: null,
      altLabel: null,
      viewingAlt: false,
      viewingGame: false,
      stepsExpanded: !this._isSimpleMode(),
      steps: [],
      startStepIndex: 0,
      stepIndex: 0,
      playing: false,
      userStepped: false,
      autoplayTimer: null,
      bossElo: null,
      bossStyle: null,
      blunderCtx: null,
      bleedCtx: null,
      gameEndCtx: null,
      ...fields
    };
  }

  _computeGameEndAnalysis({ kind, reason, earnedNoHit, moveCount, bossElo, bossStyle, currentFen, lastLoggedCp, lastLoggedMate, finalEval }) {
    const explainer = this._explainerMod;
    const displayMode = this.prefs.displayMode;
    const locale = this.prefs.locale;
    const copy = this._buildGameEndCopy({ kind, reason, earnedNoHit, moveCount, bossElo, bossStyle });
    const { boss, bossTitle, bossStyle: effStyle, badge, summary } = copy;
    const pgn = this._buildCurrentPgn(effStyle);
    const playerColor = this._getActivePlayerColor();

    let mistakeAnalysis = null;
    if (kind === 'died' && this.moveEvalLog.length > 0) {
      const candidate = explainer.analyzeBleedOut({
        moveEvalLog: this.moveEvalLog,
        currentFen,
        currentCp: lastLoggedCp ?? null,
        currentMate: lastLoggedMate ?? null,
        pgn,
        bossName: bossTitle,
        bossElo: boss.elo,
        playerColor,
        badge,
        isBleedOut: false,
        customHeadline: summary,
        displayMode,
        locale
      });
      if (candidate.mistakesCount > 0) {
        mistakeAnalysis = candidate;
      }
    }

    const copyText = mistakeAnalysis
      ? mistakeAnalysis.copyText
      : explainer.formatGameSummaryForClipboard({
        pgn,
        fen: currentFen,
        summary,
        bossName: bossTitle,
        bossElo: boss.elo,
        playerColor,
        locale
      });

    const hasMistakes = Boolean(mistakeAnalysis && mistakeAnalysis.steps.length > 0);
    const resolvedFinalEval = finalEval ?? (
      kind === 'victory'
        ? { cp: 1000, mate: 0, checkmate: 'win' }
        : kind === 'died' && reason === 'checkmate'
          ? { cp: -1000, mate: 0, checkmate: 'loss' }
          : kind === 'draw'
            ? { cp: 0, mate: null }
            : this.lastVitalityEval
    );
    const gameSteps = explainer.buildGameHistorySteps({
      chess: this.chess,
      moveEvalLog: this.moveEvalLog,
      mistakePlies: mistakeAnalysis?.mistakePlies || [],
      playerColor,
      finalEval: resolvedFinalEval,
      displayMode,
      locale
    });

    return {
      ...copy,
      pgn,
      mistakeAnalysis,
      hasMistakes,
      copyText,
      finalEval: resolvedFinalEval,
      gameSteps
    };
  }

  _restorePostMortemFromSnapshot(snap) {
    if (!snap || typeof snap !== 'object' || !snap.ctx) return false;
    const explainer = this._explainerMod;
    if (!explainer) return false;
    const displayMode = this.prefs.displayMode;
    const locale = this.prefs.locale;
    const c = snap.ctx;

    if (snap.type === 'blunder') {
      if (!c.played || !c.fenBefore || !c.fenAfter || !c.verdict) return false;
      this.noHitEligible = false;
      const boss = this._getActiveBossMeta(c.bossElo);
      const bossStyle = this._getEffectiveBossStyle(c.bossStyle);
      const bossTitle = this._formatActiveBossTitle(boss, bossStyle);
      const pgn = this._buildCurrentPgn(bossStyle);

      const analysis = explainer.analyzeBlunder({
        fenBefore: c.fenBefore,
        fenAfter: c.fenAfter,
        playedMove: c.played,
        moveNumber: c.moveNumber,
        verdict: c.verdict,
        punishPv: c.verdict.punishPv,
        missedBestPv: c.verdict.missedBestPv,
        pgn,
        bossName: bossTitle,
        bossElo: boss.elo,
        displayMode,
        locale
      });

      const blunderLogEntry = this._buildBlunderLogEntry({
        moveNumber: c.moveNumber,
        played: c.played,
        fenBefore: c.fenBefore,
        fenAfter: c.fenAfter,
        verdict: c.verdict
      });

      const gameSteps = explainer.buildGameHistorySteps({
        chess: this.chess,
        moveEvalLog: [...this.moveEvalLog, blunderLogEntry],
        playerColor: this._getActivePlayerColor(),
        finalEval: { cp: c.verdict.currCp ?? null, mate: c.verdict.currMate ?? null },
        displayMode,
        locale
      });

      const viewingGame = Boolean(snap.viewingGame && gameSteps.length > 0);
      const viewingAlt = Boolean(!viewingGame && snap.viewingAlt && analysis.altSteps.length > 1);
      const activeSteps = viewingGame ? gameSteps : (viewingAlt ? analysis.altSteps : analysis.steps);
      const fallbackIdx = viewingGame ? Math.max(0, gameSteps.length - 1) : (viewingAlt ? 0 : analysis.startStepIndex);
      const stepIndex = Number.isFinite(snap.stepIndex)
        ? Math.max(0, Math.min(snap.stepIndex, Math.max(0, activeSteps.length - 1)))
        : Math.max(0, Math.min(fallbackIdx, Math.max(0, activeSteps.length - 1)));

      const isHeavyHit = Boolean(
        snap.isHeavyHit &&
        canTriggerIroncladSeal({
          inCrypt: this._isInCryptBattle(),
          loadout: this.cryptEncounter?.loadout,
          ironcladUsed: this.ironcladUsed,
          verdict: c.verdict,
          isCursed: Boolean(this.cryptEncounter?.disableIronclad || this.cryptEncounter?.cursedSeal === 'iron_vow')
        })
      );

      this.postMortem = this._buildPostMortemPayload({
        badge: isHeavyHit ? t('pm.badgeHeavyHit') : analysis.badge,
        allowUndo: true,
        allowResume: isHeavyHit,
        isHeavyHit,
        isBlunder: true,
        isMultiMoveTactic: Boolean(analysis.isMultiMoveTactic),
        payoffStepIndex: analysis.payoffStepIndex ?? Math.max(0, analysis.steps.length - 1),
        headline: analysis.headline,
        bestLabel: analysis.bestLabel,
        bestPrincipleTag: analysis.bestPrincipleTag || null,
        evalBadge: analysis.evalBadge,
        copyText: analysis.copyText,
        primarySteps: analysis.steps,
        altSteps: analysis.altSteps,
        gameSteps,
        primaryLabel: analysis.primaryLabel,
        altLabel: analysis.altLabel,
        viewingAlt,
        viewingGame,
        stepsExpanded: snap.stepsExpanded !== undefined ? Boolean(snap.stepsExpanded) : !this._isSimpleMode(),
        steps: activeSteps,
        startStepIndex: fallbackIdx,
        stepIndex,
        userStepped: true,
        autoPlayedOnce: true,
        bossElo: boss.elo,
        bossStyle,
        blunderCtx: {
          played: c.played,
          moveNumber: c.moveNumber,
          fenBefore: c.fenBefore,
          fenAfter: c.fenAfter,
          verdict: c.verdict,
          pgn,
          bossElo: boss.elo,
          bossStyle
        }
      });
      return true;
    }

    if (snap.type === 'bleedout') {
      this.noHitEligible = false;
      const boss = this._getActiveBossMeta(c.bossElo);
      const bossStyle = this._getEffectiveBossStyle(c.bossStyle);
      const bossTitle = this._formatActiveBossTitle(boss, bossStyle);
      const currentFen = c.currentFen || this.chess.fen();
      const currentCp = c.currentCp ?? -450;
      const currentMate = c.currentMate ?? null;
      const pgn = this._buildCurrentPgn(bossStyle);
      const finalEval = c.finalEval ?? { cp: currentCp, mate: currentMate };
      const playerColor = this._getActivePlayerColor();

      const analysis = explainer.analyzeBleedOut({
        moveEvalLog: this.moveEvalLog,
        currentFen,
        currentCp,
        currentMate,
        pgn,
        bossName: bossTitle,
        bossElo: boss.elo,
        playerColor,
        badge: t('pm.badgeBledOut'),
        isBleedOut: true,
        displayMode,
        locale
      });

      const gameSteps = explainer.buildGameHistorySteps({
        chess: this.chess,
        moveEvalLog: this.moveEvalLog,
        mistakePlies: analysis.mistakePlies,
        playerColor,
        finalEval,
        displayMode,
        locale
      });

      const hasGame = gameSteps.length > 0;
      const viewingGame = Boolean(hasGame && (snap.viewingGame !== false || analysis.steps.length === 0));
      const activeSteps = viewingGame ? gameSteps : analysis.steps;
      const defaultIdx = this._getDefaultBleedOutStepIndex(activeSteps);
      const stepIndex = Number.isFinite(snap.stepIndex)
        ? Math.max(0, Math.min(snap.stepIndex, Math.max(0, activeSteps.length - 1)))
        : defaultIdx;

      this.postMortem = this._buildPostMortemPayload({
        badge: analysis.badge,
        allowUndo: activeSteps.some((s) => s.rewindToPly !== null && s.rewindToPly !== undefined),
        isMistakeReview: true,
        isBleedOut: true,
        mistakesCount: analysis.mistakesCount,
        headline: analysis.headline,
        evalBadge: analysis.evalBadge,
        copyText: analysis.copyText,
        primarySteps: analysis.steps,
        gameSteps,
        primaryLabel: analysis.mistakesCount > 0 ? t('pm.mistakesCount', { n: analysis.mistakesCount }) : null,
        viewingGame,
        stepsExpanded: snap.stepsExpanded !== undefined ? Boolean(snap.stepsExpanded) : !this._isSimpleMode(),
        steps: activeSteps,
        startStepIndex: defaultIdx,
        stepIndex,
        userStepped: true,
        bossElo: boss.elo,
        bossStyle,
        bleedCtx: { currentFen, currentCp, currentMate, pgn, bossElo: boss.elo, bossStyle, finalEval }
      });
      return true;
    }

    if (snap.type === 'gameEnd') {
      const kind = c.kind;
      if (kind !== 'victory' && kind !== 'died' && kind !== 'draw') return false;
      if (kind === 'died') {
        this.noHitEligible = false;
      }
      const currentFen = c.currentFen || this.chess.fen();
      const moveCount = c.moveCount ?? Math.max(1, Math.ceil(this.chess.history.length / 2));
      const res = this._computeGameEndAnalysis({
        kind,
        reason: c.reason ?? null,
        earnedNoHit: Boolean(c.earnedNoHit),
        moveCount,
        bossElo: c.bossElo ?? this._getActiveBossElo(),
        bossStyle: c.bossStyle,
        currentFen,
        lastLoggedCp: c.lastLoggedCp ?? null,
        lastLoggedMate: c.lastLoggedMate ?? null,
        finalEval: c.finalEval ?? null
      });

      const hasGame = res.gameSteps.length > 0;
      const viewingGame = Boolean(hasGame && (snap.viewingGame !== false || !res.hasMistakes));
      const activeSteps = viewingGame ? res.gameSteps : (res.hasMistakes ? res.mistakeAnalysis.steps : []);
      const fallbackIdx = activeSteps.length > 0 ? activeSteps.length - 1 : 0;
      const stepIndex = Number.isFinite(snap.stepIndex)
        ? Math.max(0, Math.min(snap.stepIndex, Math.max(0, activeSteps.length - 1)))
        : fallbackIdx;

      this.postMortem = this._buildPostMortemPayload({
        kind,
        badge: res.badge,
        allowRestart: undefined,
        isMistakeReview: res.hasMistakes,
        mistakesCount: res.mistakeAnalysis?.mistakesCount || 0,
        headline: res.summary,
        copyText: res.copyText,
        primarySteps: res.hasMistakes ? res.mistakeAnalysis.steps : [],
        gameSteps: res.gameSteps,
        primaryLabel: res.hasMistakes ? t('pm.mistakesCount', { n: res.mistakeAnalysis.mistakesCount }) : null,
        viewingGame: Boolean(viewingGame && hasGame),
        stepsExpanded: snap.stepsExpanded !== undefined ? Boolean(snap.stepsExpanded) : !this._isSimpleMode(),
        steps: activeSteps,
        startStepIndex: fallbackIdx,
        stepIndex,
        userStepped: true,
        bossElo: res.boss.elo,
        bossStyle: res.bossStyle,
        gameEndCtx: {
          kind,
          reason: c.reason ?? null,
          earnedNoHit: Boolean(c.earnedNoHit),
          moveCount,
          bossElo: res.boss.elo,
          bossStyle: res.bossStyle,
          pgn: res.pgn,
          currentFen,
          lastLoggedCp: c.lastLoggedCp ?? null,
          lastLoggedMate: c.lastLoggedMate ?? null,
          finalEval: res.finalEval
        }
      });
      return true;
    }

    return false;
  }

  _restoreOrStartRun({ skipAutoTurn = false } = {}) {
    const activeRun = this.campaignState?.activeCryptRun;
    if (this.activeMode === 'crypt' && activeRun && !activeRun.pausedOnMap) {
      if (this._restoreCryptRun(activeRun, { skipAutoTurn })) {
        return;
      }
    }
    this._restoreTrainerRun({ skipAutoTurn });
  }

  _restoreTrainerRun({ skipAutoTurn = false } = {}) {
    this._arenaOwner = 'trainer';
    this._pendingPostMortemSnapshot = null;
    this._pendingPostMortemLoad = false;
    this.board.clearArrows();
    this.board.clearHighlights();
    const saved = this._loadJson(STORAGE_RUN_KEY, null);
    const hasCustomTrainerFen = Boolean(
      saved &&
      typeof saved.trainerStartFen === 'string' &&
      saved.trainerStartFen.length > 0 &&
      saved.trainerStartFen !== START_FEN
    );
    if (saved && Array.isArray(saved.moves) && (saved.moves.length > 0 || saved.postMortemSnapshot || hasCustomTrainerFen)) {
      try {
        const restoredStartFen = saved.startFen || (hasCustomTrainerFen ? saved.trainerStartFen : START_FEN);
        this.chess.load(restoredStartFen);
        this.trainerStartFen = hasCustomTrainerFen
          ? saved.trainerStartFen
          : (restoredStartFen !== START_FEN ? restoredStartFen : START_FEN);
        this.trainerScrollId = (typeof saved.trainerScrollId === 'string' && saved.trainerScrollId.length > 0)
          ? (this._grimoireDataMod
            ? (this._grimoireDataMod.getGrimoireScroll(saved.trainerScrollId) ? saved.trainerScrollId : null)
            : saved.trainerScrollId)
          : null;
        if (this.trainerScrollId && !this._grimoireDataMod) {
          const restoredScrollId = this.trainerScrollId;
          this._loadGrimoireData().then((mod) => {
            if (this.trainerScrollId === restoredScrollId && !mod.getGrimoireScroll(restoredScrollId)) {
              this.trainerScrollId = null;
            }
            this._syncGrimoireSparBanner();
          }).catch(() => {});
        }
        for (const uci of saved.moves) {
          if (!this.chess.moveUci(uci)) throw new Error('Bad saved move');
        }
        const hasPmSnap = Boolean(saved.postMortemSnapshot && typeof saved.postMortemSnapshot === 'object');
        if (!this.chess.isGameOver() || hasPmSnap) {
          this._habitRecordedForRun = Boolean(hasPmSnap && saved.postMortemSnapshot?.type === 'gameEnd');
          const restoredElo = Number(saved.bossElo);
          if (BOSS_ROSTER.some((b) => b.elo === restoredElo)) {
            this.prefs.bossElo = restoredElo;
          }
          let needsResave = false;
          if (this.prefs.bossStyles) {
            if (isValidBossStyle(saved.bossStyle)) {
              this.activeBossStyle = saved.bossStyle;
            } else {
              this.activeBossStyle = this._rollBossStyle();
              needsResave = true;
            }
          } else {
            this.activeBossStyle = null;
          }
          this.prefs.playerColor = saved.playerColor === 'b' ? 'b' : 'w';
          const restoredClean = Number(saved.cleanMoves);
          this.cleanMoves = Number.isFinite(restoredClean) && restoredClean > 0 ? Math.floor(restoredClean) : 0;
          this.noHitEligible = saved.noHitEligible !== false;
          const savedFlasks = Number(saved.flasksLeft);
          const savedSpent = Number(saved.flasksSpent);
          const savedRunCap = Number(saved.runFlaskCap);
          const validRunCaps = new Set([0, 1, 3, -1]);
          this.runFlaskCap = validRunCaps.has(savedRunCap) ? savedRunCap : this.prefs.flaskCap;
          if (Number.isFinite(savedSpent) && savedSpent >= 0) {
            this.flasksSpent = Math.floor(savedSpent);
          } else if (this.runFlaskCap > 0 && Number.isFinite(savedFlasks)) {
            this.flasksSpent = Math.max(0, this.runFlaskCap - Math.max(0, Math.floor(savedFlasks)));
          } else {
            this.flasksSpent = 0;
          }
          if (this.prefs.flaskCap === -1) {
            this.flasksLeft = -1;
          } else {
            const effectiveCap = this.runFlaskCap === -1
              ? this.prefs.flaskCap
              : Math.min(this.runFlaskCap, this.prefs.flaskCap);
            this.runFlaskCap = effectiveCap;
            this.flasksLeft = Math.max(0, effectiveCap - this.flasksSpent);
          }
          const savedForesightSpent = Number(saved.foresightSpent);
          this.foresightSpent = Number.isFinite(savedForesightSpent) && savedForesightSpent >= 0
            ? Math.floor(savedForesightSpent)
            : 0;
          this.foresightLeft = this.prefs.foresightCap === 0
            ? 0
            : this.prefs.foresightCap === -1
              ? -1
              : Math.max(0, this.prefs.foresightCap - this.foresightSpent);
          this.foresightRevealed = null;
          this.foresightCache = new Map();
          this.foresightUnlockedFens = new Set(
            Array.isArray(saved.foresightUnlockedFens)
              ? saved.foresightUnlockedFens.filter((f) => typeof f === 'string' && f.length > 0).slice(-24)
              : []
          );
          this._foresightPending = false;
          this.evalBeforeBossMove = null;
          this.bossStaggered = false;
          this.bossStaggerPly = null;
          this.bossStaggerPreWin = null;
          this.staggerEvaluatedPly = -1;
          this.dreadBellActive = false;
          this.dreadBellPly = null;
          this.dreadBellMateIn = null;
          this.dreadBellEvaluatedPly = -1;
          this.focusCensorUsed = false;
          this.focusCensorStreak = 0;
          this._clearDreadBellAlert();
          this.ironcladUsed = false;
          this.cryptRelicsUsed = 0;
          this.bleedOutContinued = false;
          this.moveEvalLog = Array.isArray(saved.moveEvalLog)
            ? saved.moveEvalLog.filter((e) => e && Number.isFinite(e.plyIndex) && e.plyIndex <= this.chess.history.length)
            : [];
          const restoredStreak = Number(saved.deepLostStreak);
          this.deepLostStreak = Number.isFinite(restoredStreak) && restoredStreak > 0 ? Math.floor(restoredStreak) : 0;
          const fallbackLogEval = this.moveEvalLog.length > 0
            ? this.moveEvalLog[this.moveEvalLog.length - 1]
            : null;
          if (this.chess.turn === this.prefs.playerColor) {
            if (fallbackLogEval && fallbackLogEval.plyIndex === this.chess.history.length - 1) {
              this.evalBeforeBossMove = {
                cp: fallbackLogEval.currCp ?? null,
                mate: fallbackLogEval.currMate ?? null,
                ply: fallbackLogEval.plyIndex
              };
            } else if (this.chess.history.length === 1 && this.chess.startFen === START_FEN) {
              this.evalBeforeBossMove = { cp: 0, mate: null, ply: 0 };
            }
          }
          this.lastVitalityEval = saved.lastVitalityEval && typeof saved.lastVitalityEval === 'object'
            ? { cp: saved.lastVitalityEval.cp ?? null, mate: saved.lastVitalityEval.mate ?? null }
            : (fallbackLogEval ? { cp: fallbackLogEval.currCp ?? null, mate: fallbackLogEval.currMate ?? null } : null);
          this.board.setOrientation(this.prefs.playerColor);
          this._syncGrimoireSparBanner();

          if (hasPmSnap) {
            if (this._explainerMod) {
              if (this._restorePostMortemFromSnapshot(saved.postMortemSnapshot)) {
                this._presentRestoredPostMortem({ needsResave });
                return;
              }
              if (this.chess.isGameOver()) {
                this._clearActiveRun();
                this.startFreshGame(false, { skipAutoTurn });
                this._applyPrefsToUi();
                return;
              }
            } else {
              this._pendingPostMortemSnapshot = saved.postMortemSnapshot;
              this._pendingPostMortemLoad = true;
              this.board.setInteractive(false);
              this._applyPrefsToUi();
              if (this._hydratedShellRevealed) {
                this._syncBoard();
              }
              this.dom.statusFooter.classList.add('hidden');
              this._updateTurnUi(false);
              this._restorePostMortemAsync(saved.postMortemSnapshot, {
                mode: 'trainer',
                needsResave,
                skipAutoTurn,
                token: this.turnToken
              });
              return;
            }
          }

          if (
            this.prefs.deathMode === 'blunder' &&
            !this.chess.isGameOver() &&
            this.chess.turn !== this.prefs.playerColor &&
            fallbackLogEval &&
            fallbackLogEval.plyIndex === this.chess.history.length
          ) {
            this.evalBeforeBossMove = {
              cp: fallbackLogEval.currCp ?? null,
              mate: fallbackLogEval.currMate ?? null,
              ply: fallbackLogEval.plyIndex
            };
          }

          this._restoreTransientForesightAndStagger(saved, {
            playerColor: this.prefs.playerColor,
            foresightCap: this.prefs.foresightCap,
            bossStaggerOn: this.prefs.deathMode === 'blunder' && this.prefs.bossStagger,
            includeOmens: false
          });

          this.board.setInteractive(this.chess.turn === this.prefs.playerColor);
          this._applyPrefsToUi();
          this._syncBoard();
          this._syncGrimoireSparBanner();
          this._updateTurnUi();
          if (needsResave) {
            this._saveActiveRun();
          }
          return;
        }
      } catch {
        this._clearActiveRun();
      }
    }
    this.startFreshGame(false, { skipAutoTurn });
    this._applyPrefsToUi();
  }

  startFreshGame(saveClear = true, { skipAutoTurn = false, startFen = null, scrollId = null, forcedPlayerColor = null } = {}) {
    this._arenaOwner = 'trainer';
    this._awaitingPlayerMoveJudge = false;
    this._activeJudgeContext = null;
    this._pausedMidJudge = null;
    this._pendingRunSave = false;
    this._pendingRunSaveOpts = null;
    this.turnToken++;
    this._closeAllInfoPopovers();
    this._clearPendingBossDelay();
    this.engine.cancelAll();
    this._hideMissedWinPill();
    this._hidePositionalSlipPill();
    this._clearBossStagger();
    this._hideRiposteCue();
    this._clearGrimoireFeedback();
    this._hideForesightBanner({ keepRevealed: false });
    this._exitPostMortem();

    const isCustomStart = typeof startFen === 'string' && startFen.trim().length > 0 && startFen !== START_FEN;
    if (isCustomStart) {
      this.trainerStartFen = startFen;
      this.trainerScrollId = (typeof scrollId === 'string' && scrollId.length > 0 && (!this._grimoireDataMod || this._grimoireDataMod.getGrimoireScroll(scrollId)))
        ? scrollId
        : null;
      this.chess.load(startFen);
      this.prefs.playerColor = (forcedPlayerColor === 'w' || forcedPlayerColor === 'b')
        ? forcedPlayerColor
        : (this.chess.turn === 'b' ? 'b' : 'w');
    } else {
      this.trainerStartFen = START_FEN;
      this.trainerScrollId = null;
      this.chess.reset();
      this.prefs.playerColor = this._resolveSideColor(this.prefs.sideMode);
    }
    this._habitRecordedForRun = false;
    this.activeBossStyle = this.prefs.bossStyles ? this._rollBossStyle() : null;
    this.cleanMoves = 0;
    this.noHitEligible = true;
    this.runFlaskCap = this.prefs.flaskCap;
    this.flasksSpent = 0;
    this.flasksLeft = this.prefs.flaskCap;
    this.foresightSpent = 0;
    this.foresightLeft = this.prefs.foresightCap;
    this.foresightRevealed = null;
    this.foresightCache = new Map();
    this.foresightUnlockedFens = new Set();
    this._foresightPending = false;
    this.evalBeforeBossMove = (this.chess.turn !== this.prefs.playerColor && !isCustomStart)
      ? { cp: 0, mate: null, ply: 0 }
      : null;
    this.staggerEvaluatedPly = -1;
    this.bossStaggerPreWin = null;
    this.ironcladUsed = false;
    this.focusCensorUsed = false;
    this.focusCensorStreak = 0;
    this._clearDreadBellAlert();
    this.dreadBellEvaluatedPly = -1;
    this.cryptRelicsUsed = 0;
    this.baselineFen = null;
    this.baselinePromise = null;
    this.moveEvalLog = [];
    this.deepLostStreak = 0;
    this.bleedOutContinued = false;
    this.lastVitalityEval = null;
    this.replayVitalityEval = null;

    if (isCustomStart) {
      this._saveActiveRun();
    } else if (saveClear) {
      this._clearActiveRun();
    }

    this.board.setOrientation(this.prefs.playerColor);
    this.board.clearArrows();
    this.board.clearHighlights();
    this._updateVitalityBar(null);
    this._renderFlasks();
    this._renderBossHeader();
    this._syncBoard();
    this._syncGrimoireSparBanner();
    this._renderStats();
    this._syncCoffeeBannerVisibility();
    this._updateTurnUi();

    const bootStarted = Boolean(this.maiaBootPromise || this.judgeBootPromise);
    if (this.activeMode !== 'trainer' || skipAutoTurn) {
      this.board.setInteractive(false);
    } else if (this.chess.turn !== this.prefs.playerColor) {
      this.board.setInteractive(false);
      if (bootStarted) {
        this._triggerBossTurn();
      }
    } else {
      this.board.setInteractive(true);
      this._updateTurnUi(false);
      if (bootStarted && this.engine.isJudgeReady()) {
        this._primeBaselineEval();
        this._updateThreatArrow();
      }
    }
  }

  _hasFlaskAvailable() {
    if (this._getActiveDeathMode() !== 'blunder') return true;
    const cap = this._getActiveFlaskCap();
    return cap === -1 || this.flasksLeft > 0;
  }

  _consumeFlask() {
    if (this._getActiveDeathMode() !== 'blunder') return;
    this.flasksSpent++;
    if (this._getActiveFlaskCap() <= 0) return;
    this.flasksLeft = Math.max(0, this.flasksLeft - 1);
    this._renderFlasks({ animateSpent: true });
  }

  _renderFlasks({ animateSpent = false } = {}) {
    const badge = this.dom.flaskBadge;
    const countEl = this.dom.flaskCount;
    if (!badge || !countEl) return;

    const inCrypt = this._isInCryptBattle();
    const cap = this._getActiveFlaskCap();
    const show = this._getActiveDeathMode() === 'blunder' && !(inCrypt && cap === 0);
    badge.classList.toggle('hidden', !show);
    if (!show) {
      if (this.relicPopoverId === 'hourglass') this._closeRelicPopover();
      if (this.flaskPopoverOpen) this._closeFlaskPopover();
      this._renderBattleRelics();
      return;
    }

    const unlimited = cap === -1;
    countEl.textContent = unlimited ? '∞' : String(this.flasksLeft);
    const empty = !unlimited && this.flasksLeft <= 0;
    badge.classList.toggle('empty', empty);
    if (inCrypt) {
      if (this.flaskPopoverOpen) this._closeFlaskPopover();
      badge.title = empty
        ? t('stage.hourglassTitleCryptEmpty')
        : t('stage.hourglassTitleCryptLeft', { left: this.flasksLeft, cap: this.runFlaskCap });
      badge.removeAttribute('aria-disabled');
      badge.setAttribute('aria-controls', 'battleRelicPopover');
      badge.setAttribute('aria-expanded', String(this.relicPopoverId === 'hourglass'));
      badge.tabIndex = 0;
    } else {
      badge.title = unlimited
        ? t('stage.hourglassTitleUnlimited')
        : empty
          ? t('stage.hourglassTitleEmpty')
          : t('stage.hourglassTitleLeft', { left: this.flasksLeft, cap: this.runFlaskCap });
      badge.removeAttribute('aria-disabled');
      badge.setAttribute('aria-controls', 'flaskInfoPopover');
      badge.setAttribute('aria-expanded', String(this.flaskPopoverOpen));
      badge.tabIndex = 0;
      if (this.flaskPopoverOpen) {
        this._renderFlaskPopoverContent();
      }
    }

    if (animateSpent) {
      clearTimeout(this.flaskAnimTimer);
      badge.classList.remove('spent');
      void badge.offsetWidth;
      badge.classList.add('spent');
      this.flaskAnimTimer = setTimeout(() => badge.classList.remove('spent'), 420);
    }
    if (this.dom.btnUndo) {
      this.dom.btnUndo.disabled = !this._canManualUndo();
    }
    this._renderBattleRelics();
  }

  _formatRollbackLabel(pm, step = null) {
    const canUse = this._hasFlaskAvailable();
    const cap = this._getActiveFlaskCap();
    if (!canUse) {
      return cap === 0 && !this._isInCryptBattle() ? t('pm.ironmanZero') : t('pm.noHourglasses');
    }
    const base = (pm?.isMistakeReview && step?.rewindMoveNumber)
      ? (this._isSimpleMode()
        ? t('pm.rewindMoveSimple', { move: step.rewindMoveNumber })
        : t('pm.rewindMoveShort', { move: step.rewindMoveNumber }))
      : t('pm.rollback');
    if (cap > 0) {
      return `${base} · ${this.flasksLeft}`;
    }
    return base;
  }

  _canManualUndo() {
    if (this.overlayActive || this._hasActiveOrPendingPostMortem() || this.chess.isGameOver()) return false;
    if (!this._hasFlaskAvailable()) return false;
    const playerColor = this._getActivePlayerColor();
    const minPly = getMinPlayerDecisionPly(this.chess.startFen, playerColor);
    return this.chess.turn === playerColor
      ? this.chess.history.length >= minPly + 2
      : this.chess.history.length >= minPly + 1;
  }

  _hasForesightAvailable() {
    const cap = this._getActiveForesightCap();
    if (cap === 0) return false;
    return cap === -1 || this.foresightLeft > 0;
  }

  _hasRevealedForesightForCurrentPly() {
    const fen = this.chess.fen();
    return Boolean(
      this.foresightCache.has(fen) ||
      this.foresightUnlockedFens.has(fen) ||
      (this.foresightRevealed && this.foresightRevealed.fen === fen)
    );
  }

  _canUseForesight() {
    if (this._getActiveForesightCap() === 0) return false;
    if (this.overlayActive || this._hasActiveOrPendingPostMortem() || this.chess.isGameOver()) return false;
    if (this.chess.turn !== this._getActivePlayerColor()) return false;
    if (!this.engine.isJudgeReady() || this._foresightPending) return false;
    return this._hasRevealedForesightForCurrentPly() || this._hasForesightAvailable();
  }

  _consumeForesight() {
    const cap = this._getActiveForesightCap();
    if (cap === 0) return;
    this.foresightSpent++;
    if (cap > 0) {
      this.foresightLeft = Math.max(0, this.foresightLeft - 1);
    }
  }

  _renderForesightButton() {
    const btn = this.dom.btnForesight;
    const labelEl = this.dom.btnForesightLabel;
    if (!btn || !labelEl) return;

    const cap = this._getActiveForesightCap();
    const enabled = cap !== 0;
    btn.classList.toggle('hidden', !enabled);
    if (!enabled) return;

    const revealed = this._hasRevealedForesightForCurrentPly();
    if (this._foresightPending) {
      labelEl.textContent = t('foresight.loading');
    } else if (cap === -1) {
      labelEl.textContent = t('foresight.btnUnlimited');
    } else {
      labelEl.textContent = t('foresight.btnCount', { n: this.foresightLeft });
    }

    btn.classList.toggle('is-revealed', revealed);
    btn.disabled = !this._canUseForesight();
    btn.title = revealed
      ? t('foresight.btnTitleRevealed')
      : (!this._hasForesightAvailable() ? t('foresight.btnTitleEmpty') : t('foresight.btnTitle'));
    if (this._isInCryptBattle()) {
      this._renderBattleRelics();
    }
  }

  _renderForesightBannerText() {
    if (!this.foresightRevealed || !this.dom.foresightText) return;
    const { fen, bestMove, evalCp, evalMate, omenMoves } = this.foresightRevealed;
    if (!this._explainerMod) {
      this._loadExplainer().then(() => {
        if (this.foresightRevealed?.fen === fen) {
          this._renderForesightBannerText();
        }
      }).catch(() => {});
      return;
    }
    const isStaggered = Boolean(this.bossStaggered && this.bossStaggerPly === this.chess.history.length);
    const principle = this._explainerMod.classifyMovePrinciple(fen, bestMove, {
      evalCp,
      evalMate,
      isStaggered,
      locale: this.prefs.locale
    });
    if (!principle) return;
    let hintText = principle.foresightHint;
    const hasThreeOmens = this._hasActiveCryptRelic('three_omens') && Array.isArray(omenMoves) && omenMoves.length > 0;
    const hasPieceOmen = !hasThreeOmens && this._hasActiveCryptRelic('piece_omen');
    if (hasThreeOmens) {
      const omenUnit = getLocale() === 'pl'
        ? pluralPl(omenMoves.length, 'znak', 'znaki', 'znaków')
        : pluralEn(omenMoves.length, 'omen', 'omens');
      hintText = `${hintText} · ${t('foresight.threeOmensCue', { n: omenMoves.length, unit: omenUnit })}`;
    } else if (hasPieceOmen) {
      hintText = `${hintText} · ${t('foresight.pieceOmenCue')}`;
    }
    this.dom.foresightText.textContent = hintText;

    if (this.dom.foresightSafePill) {
      if (this._isInCryptBattle()) {
        const usesOmenRelic = hasThreeOmens || hasPieceOmen;
        this.dom.foresightSafePill.classList.toggle('hidden', usesOmenRelic);
        if (!usesOmenRelic) {
          this.dom.foresightSafePill.textContent = t('foresight.safeBadgePure');
        }
      } else {
        this.dom.foresightSafePill.classList.remove('hidden');
        this.dom.foresightSafePill.textContent = t('foresight.safeBadge');
      }
    }
  }

  _hideForesightBanner({ keepRevealed = false } = {}) {
    if (!keepRevealed) {
      this._foresightReqId++;
      this.foresightRevealed = null;
      this._foresightPending = false;
    }
    if (this.dom.foresightBanner) {
      this.dom.foresightBanner.classList.add('hidden');
    }
    this._syncLiveBoardOverlays();
    this._renderForesightButton();
  }

  async _handleForesightClick() {
    if (!this._canUseForesight()) return;

    const myToken = this.turnToken;
    const fen = this.chess.fen();
    const ply = this.chess.history.length;
    const playerColor = this._getActivePlayerColor();

    // Re-clicking on an already-unlocked FEN (same turn or after Hourglass rollback) is free
    const cached = this.foresightCache.get(fen);
    if (cached) {
      this.foresightRevealed = { fen, ply, ...cached };
      this._renderForesightBannerText();
      this.dom.foresightBanner?.classList.remove('hidden');
      this._syncLiveBoardOverlays();
      this._playAudio('playForesight');
      this._renderForesightButton();
      this._saveActiveRun();
      return;
    }

    const reqId = ++this._foresightReqId;
    this._foresightPending = true;
    this._renderForesightButton();

    const hadPrimedPromise = Boolean(this.baselineFen === fen && this.baselinePromise);
    let evalPromise = hadPrimedPromise ? this.baselinePromise : null;
    if (!evalPromise) {
      this._primeBaselineEval();
      evalPromise = (this.baselineFen === fen && this.baselinePromise)
        ? this.baselinePromise
        : this.engine.evaluatePosition(fen, { nodes: 35000 });
    }

    let raw = null;
    let explainer = this._explainerMod;
    try {
      [raw, explainer] = await Promise.all([evalPromise, this._loadExplainer()]);
    } catch {
      raw = null;
    }

    // Recover once if an earlier aborted baseline promise for this FEN resolved to null
    if (
      reqId === this._foresightReqId &&
      hadPrimedPromise &&
      (!raw || (!raw.bestMove && !raw.pv?.[0])) &&
      myToken === this.turnToken &&
      this.chess.fen() === fen &&
      this.engine.isJudgeReady()
    ) {
      if (this.baselineFen === fen) {
        this.baselineFen = null;
        this.baselinePromise = null;
      }
      try {
        raw = await this.engine.evaluatePosition(fen, { nodes: 35000 });
      } catch {
        raw = null;
      }
    }

    // Stale request guard: never let an outdated promise clobber a newer pending request
    if (reqId !== this._foresightReqId) return;

    // Race guard: never spend a charge or show a stale hint if turn/ply/state moved on
    if (
      myToken !== this.turnToken ||
      this.overlayActive ||
      this.postMortem ||
      this.chess.isGameOver() ||
      this.chess.fen() !== fen ||
      this.chess.history.length !== ply ||
      this.chess.turn !== playerColor ||
      this._getActiveForesightCap() === 0
    ) {
      this._foresightPending = false;
      this._renderForesightButton();
      return;
    }

    const bestMove = raw?.bestMove || raw?.pv?.[0] || null;
    if (!bestMove) {
      this._foresightPending = false;
      this._renderForesightButton();
      return;
    }

    const evPlayer = evalForColor(raw, playerColor, playerColor);
    const evalCp = evPlayer?.cp ?? null;
    const evalMate = evPlayer?.mate ?? null;
    if (!explainer) {
      try {
        explainer = await this._loadExplainer();
      } catch {
        this._foresightPending = false;
        this._renderForesightButton();
        return;
      }
      if (reqId !== this._foresightReqId || myToken !== this.turnToken) return;
    }
    const principle = explainer.classifyMovePrinciple(fen, bestMove, {
      evalCp,
      evalMate,
      locale: this.prefs.locale
    });
    if (!principle) {
      this._foresightPending = false;
      this._renderForesightButton();
      return;
    }

    // Three Omens (Tier 2 Crypt Relic): generate 3 shuffled visually identical candidate arrows
    // (Stockfish's best move + 2 plausible distractors from Maia's top moves or distinct legal moves)
    const hasThreeOmens = this._hasActiveCryptRelic('three_omens');
    const hasPieceOmen = !hasThreeOmens && this._hasActiveCryptRelic('piece_omen');
    let omenMoves = null;
    if (hasThreeOmens) {
      const bossElo = this._getActiveBossElo();
      const maiaCandidates = await this.engine.predictHumanCandidates(this.chess, {
        selfElo: bossElo,
        oppoElo: bossElo,
        temperature: 1.0,
        timeoutMs: 400
      });

      if (reqId !== this._foresightReqId) return;
      if (
        myToken !== this.turnToken ||
        this.overlayActive ||
        this.postMortem ||
        this.chess.isGameOver() ||
        this.chess.fen() !== fen ||
        this.chess.history.length !== ply ||
        this.chess.turn !== playerColor
      ) {
        this._foresightPending = false;
        this._renderForesightButton();
        return;
      }

      omenMoves = generateThreeOmensCandidates({
        bestMoveUci: bestMove,
        legalMoves: this.chess.legalMoves(),
        maiaCandidates
      });
    }

    this._foresightPending = false;

    // Spend 1 charge only if this FEN wasn't already unlocked earlier in this run (base Foresight never touches noHitEligible;
    // Omen Relics count as a Crypt Relic activation for Pure Victory Pip #3).
    const alreadyUnlocked = this.foresightUnlockedFens.has(fen);
    if (!alreadyUnlocked) {
      this._consumeForesight();
      this.foresightUnlockedFens.add(fen);
      if (hasThreeOmens || hasPieceOmen) {
        this.cryptRelicsUsed = (this.cryptRelicsUsed || 0) + 1;
        this._syncFlawlessBadge();
      }
    }
    this.foresightCache.set(fen, { bestMove, evalCp, evalMate, omenMoves });
    this.foresightRevealed = { fen, ply, bestMove, evalCp, evalMate, omenMoves };
    this._renderForesightBannerText();
    this.dom.foresightBanner?.classList.remove('hidden');
    this._syncLiveBoardOverlays();
    this._playAudio('playForesight');
    this._renderForesightButton();
    this._saveActiveRun();
  }

  _setBossStaggered({ ply, preWin = null, silent = false }) {
    if (!this._isBossStaggerEnabled() || this.overlayActive || this.postMortem) return;
    clearTimeout(this.staggerRevealTimer);
    this.staggerRevealTimer = null;

    this.bossStaggered = true;
    this.bossStaggerPly = ply;
    this.bossStaggerPreWin = typeof preWin === 'number' && Number.isFinite(preWin) ? preWin : null;
    if (!silent && this._hasActiveCryptRelic('seekers_lens')) {
      this.cryptRelicsUsed = (this.cryptRelicsUsed || 0) + 1;
      this._syncFlawlessBadge();
    }
    if (!silent) {
      this._saveActiveRun();
    }

    // If a Riposte cue just landed (< 1600ms ago), let the player read and hear Riposte
    // cleanly before swapping the banner & boss plaque to the consecutive Boss Stagger cue.
    const riposteVisible = Boolean(
      !silent &&
      this.riposteShownAt > 0 &&
      this.dom.riposteBanner &&
      !this.dom.riposteBanner.classList.contains('hidden')
    );
    const riposteElapsed = riposteVisible ? (performance.now() - this.riposteShownAt) : Infinity;
    if (riposteVisible && riposteElapsed < 1600) {
      const myToken = this.turnToken;
      const delayMs = Math.max(150, Math.round(1600 - riposteElapsed));
      this.staggerRevealTimer = setTimeout(() => {
        this.staggerRevealTimer = null;
        if (
          myToken !== this.turnToken ||
          this.overlayActive ||
          this.postMortem ||
          !this.bossStaggered ||
          this.bossStaggerPly !== ply
        ) {
          return;
        }
        this._presentBossStaggerVisual({ silent: false });
      }, delayMs);
      return;
    }

    this._presentBossStaggerVisual({ silent });
  }

  _renderAlertBannerContent(mode = 'stagger') {
    const banner = this.dom.bossStaggerBanner;
    if (!banner) return;
    const sigil = banner.querySelector('.stagger-sigil');
    const badge = banner.querySelector('.stagger-badge');
    const prompt = banner.querySelector('.stagger-prompt');
    if (mode === 'dread_bell') {
      banner.classList.add('is-dread-bell');
      banner.setAttribute('aria-label', t('dreadBell.aria'));
      if (sigil) sigil.textContent = '⚠';
      if (badge) badge.textContent = t('dreadBell.badge');
      if (prompt) prompt.textContent = t('dreadBell.prompt');
    } else {
      banner.classList.remove('is-dread-bell');
      banner.setAttribute('aria-label', t('stagger.aria'));
      if (sigil) sigil.textContent = '✦';
      if (badge) badge.textContent = t('stagger.badge');
      if (prompt) prompt.textContent = t('stagger.prompt');
    }
  }

  _setDreadBellAlert({ ply, mateIn = null, silent = false } = {}) {
    if (!this._hasActiveCryptRelic('dread_bell') || this.overlayActive || this.postMortem) return;
    this.dreadBellActive = true;
    this.dreadBellPly = ply;
    this.dreadBellMateIn = mateIn;
    if (!silent) {
      this.cryptRelicsUsed = (this.cryptRelicsUsed || 0) + 1;
      this._syncFlawlessBadge();
      this._saveActiveRun();
    }
    this._hideRiposteCue();
    this._hidePositionalSlipPill();
    this.dom.bossBar?.classList.remove('is-staggered');
    this._renderAlertBannerContent('dread_bell');
    this.dom.bossStaggerBanner?.classList.remove('hidden');
    if (!silent) {
      this._playAudio('playCheck');
    }
  }

  _clearDreadBellAlert() {
    const wasActive = this.dreadBellActive;
    this.dreadBellActive = false;
    this.dreadBellPly = null;
    this.dreadBellMateIn = null;
    if (wasActive) {
      if (this.bossStaggered && this._isBossStaggerEnabled() && !this.overlayActive && !this.postMortem) {
        this._renderAlertBannerContent('stagger');
      } else {
        this.dom.bossStaggerBanner?.classList.remove('is-dread-bell');
        this.dom.bossStaggerBanner?.classList.add('hidden');
      }
    }
  }

  _presentBossStaggerVisual({ silent = false } = {}) {
    if (!this._isBossStaggerEnabled() || this.overlayActive || this.postMortem || !this.bossStaggered) return;
    if (this.dreadBellActive) return; // Urgent mate-threat warning takes priority over Stagger banner
    this._hideRiposteCue();
    this._hidePositionalSlipPill();
    this.dom.bossBar?.classList.add('is-staggered');
    this._renderAlertBannerContent('stagger');
    this.dom.bossStaggerBanner?.classList.remove('hidden');
    if (this.foresightRevealed) {
      this._renderForesightBannerText();
    }
    if (!silent) {
      this._playAudio('playBossStagger');
    }
  }

  _clearBossStagger() {
    clearTimeout(this.staggerRevealTimer);
    this.staggerRevealTimer = null;
    this.bossStaggered = false;
    this.bossStaggerPly = null;
    this.bossStaggerPreWin = null;
    this.dom.bossBar?.classList.remove('is-staggered');
    if (!this.dreadBellActive) {
      this.dom.bossStaggerBanner?.classList.add('hidden');
    }
  }

  _triggerRiposteCue() {
    if (!this._isBossStaggerEnabled() || this.overlayActive || this.postMortem) return;
    clearTimeout(this.riposteTimer);
    clearTimeout(this.riposteBarTimer);
    if (this._riposteRaf) {
      cancelAnimationFrame(this._riposteRaf);
      this._riposteRaf = 0;
    }
    this.riposteShownAt = performance.now();

    if (this.dom.bossBar) {
      this.dom.bossBar.classList.remove('is-riposte');
    }
    if (this.dom.riposteBanner) {
      this.dom.riposteBanner.classList.add('hidden');
    }

    const myToken = this.turnToken;
    this._riposteRaf = requestAnimationFrame(() => {
      this._riposteRaf = 0;
      if (myToken !== this.turnToken || this.overlayActive || this.postMortem) return;
      if (this.dom.bossBar) {
        this.dom.bossBar.classList.add('is-riposte');
        this.riposteBarTimer = setTimeout(() => {
          this.dom.bossBar?.classList.remove('is-riposte');
        }, 1500);
      }
      if (this.dom.riposteBanner) {
        this.dom.riposteBanner.classList.remove('hidden');
        this.riposteTimer = setTimeout(() => {
          this.dom.riposteBanner?.classList.add('hidden');
          this.riposteShownAt = 0;
        }, 3600);
      }
    });
    this._playAudio('playRiposte');
  }

  _hideRiposteCue() {
    clearTimeout(this.riposteTimer);
    clearTimeout(this.riposteBarTimer);
    if (this._riposteRaf) {
      cancelAnimationFrame(this._riposteRaf);
      this._riposteRaf = 0;
    }
    this.riposteShownAt = 0;
    this.dom.bossBar?.classList.remove('is-riposte');
    this.dom.riposteBanner?.classList.add('hidden');
  }

  _syncFooterButtons() {
    this.dom.btnUndo.disabled = !this._canManualUndo();
    const awaitingOpeningBoss =
      !this.enginesBooted &&
      this.chess.history.length === 0 &&
      this.chess.turn !== this._getActivePlayerColor();
    this.dom.btnResign.disabled =
      awaitingOpeningBoss || this.chess.isGameOver() || this.overlayActive || this._hasActiveOrPendingPostMortem();
    this._renderForesightButton();
  }

  _syncBoard({ animate = true } = {}) {
    const last = this.chess.history.length > 0
      ? this.chess.history[this.chess.history.length - 1].move
      : null;
    this.board.sync(this.chess, last ? { from: last.from, to: last.to } : null, { animate });
    this._syncFooterButtons();
  }

  _isLiveFlawlessIntact() {
    if (this._isInCryptBattle()) {
      return Boolean(this.noHitEligible && this.flasksSpent === 0 && this.cryptRelicsUsed === 0);
    }
    return Boolean(this.noHitEligible && this.flasksSpent === 0);
  }

  _syncFlawlessBadge() {
    if (!this.dom.noHitBadge) return;
    const isSouls = this._getActiveDeathMode() === 'blunder';
    const inCrypt = this._isInCryptBattle();
    this.dom.noHitBadge.textContent = inCrypt ? t('stage.pureBadge') : t('stage.noHitBadge');
    this.dom.noHitBadge.title = inCrypt ? t('stage.pureTitle') : t('stage.noHitTitle');
    this.dom.noHitBadge.classList.toggle('broken', !this._isLiveFlawlessIntact());
    this.dom.noHitBadge.classList.toggle('hidden', !isSouls);
  }

  _updateTurnUi(thinking = false, customKey = null) {
    this._turnUiThinking = Boolean(thinking);
    this._turnUiCustomKey = customKey || null;

    const showVitality = this._isVitalityBarVisible();
    this._syncFlawlessBadge();
    if (this.dom.vitalityHud) {
      this.dom.vitalityHud.classList.toggle('hidden', !showVitality);
    }
    this.dom.boardFrame?.classList.toggle('no-vitality', !showVitality);
    this.dom.appShell?.classList.toggle('no-vitality', !showVitality);

    if (this.postMortem) {
      // Replay status is shown on the attached board-frame banner rather than a vague header pill
      this.dom.turnStatus.classList.add('hidden');
      this.dom.turnStatus.classList.remove('thinking');
      return;
    }

    this.dom.turnStatus.classList.remove('hidden');

    if (this.chess.isGameOver()) {
      this.dom.turnStatus.textContent = t('turn.ended');
      this.dom.turnStatus.classList.remove('thinking');
      return;
    }

    if (customKey) {
      this.dom.turnStatus.textContent = t(customKey);
      this.dom.turnStatus.classList.add('thinking');
      return;
    }

    if (thinking) {
      this.dom.turnStatus.textContent = t('turn.thinking');
      this.dom.turnStatus.classList.add('thinking');
    } else if (this.chess.turn === this._getActivePlayerColor()) {
      this.dom.turnStatus.textContent = this.chess.inCheck() ? t('turn.inCheck') : t('turn.yourTurn');
      this.dom.turnStatus.classList.toggle('thinking', this.chess.inCheck());
    } else {
      this.dom.turnStatus.textContent = this.maiaReadyState === 'loading' ? t('turn.loadingBoss') : t('turn.bossTurn');
      this.dom.turnStatus.classList.add('thinking');
    }
  }

  _formatVitalityEval(evalPlayer, { livePlay = !this.postMortem } = {}) {
    if (!evalPlayer) {
      return (this.chess.history.length === 0 || Boolean(this.postMortem)) ? '0.0' : '…';
    }
    if (evalPlayer.checkmate === 'win') return '#';
    if (evalPlayer.checkmate === 'loss') return '-#';
    if (evalPlayer.mate !== null && evalPlayer.mate !== undefined) {
      if (evalPlayer.mate === 0) return (evalPlayer.cp ?? 0) >= 0 ? '#' : '-#';
      if (livePlay) {
        return evalPlayer.mate > 0 ? '>+9.9' : '<-9.9';
      }
      return evalPlayer.mate > 0 ? `+M${evalPlayer.mate}` : `-M${Math.abs(evalPlayer.mate)}`;
    }
    const pawns = (evalPlayer.cp ?? 0) / 100;
    if (livePlay) {
      if (pawns >= 9.95) return '>+9.9';
      if (pawns <= -9.95) return '<-9.9';
    }
    if (Math.abs(pawns) < 0.05) return '0.0';
    return `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`;
  }

  _updateVitalityBar(evalPlayer, { hit = false, isReplayPreview = false } = {}) {
    if (isReplayPreview) {
      this.replayVitalityEval = evalPlayer ?? null;
    } else {
      this.lastVitalityEval = evalPlayer ?? null;
    }
    const hud = this.dom.vitalityHud;
    const bar = this.dom.vitalityBar;
    const fill = this.dom.vitalityFill;
    if (!hud || !bar || !fill) return;

    const show = this._isVitalityBarVisible();
    hud.classList.toggle('hidden', !show);
    hud.classList.remove('state-strong', 'state-wounded', 'state-critical');

    const isPostMortem = Boolean(this.postMortem || isReplayPreview);
    const isEvalLocked = this._isVitalityEvalLocked(isPostMortem);
    let pct = 100;
    let stateKey = 'healthy';
    if (evalPlayer) {
      const cp = evalPlayer.cp ?? 0;
      const mate = evalPlayer.mate ?? null;
      const isWinMate = evalPlayer.checkmate === 'win' || (mate !== null && (mate > 0 || (mate === 0 && cp >= 0)));
      const isLossMate = evalPlayer.checkmate === 'loss' || (mate !== null && (mate < 0 || (mate === 0 && cp < 0)));
      if (isWinMate) {
        pct = 100;
      } else if (isLossMate) {
        pct = 4;
      } else if (cp >= 0) {
        pct = 100;
      } else {
        pct = Math.max(4, Math.min(100, Math.round((evalWinProb(evalPlayer) / 50) * 100)));
      }

      if (isWinMate || (mate === null && cp >= 180)) {
        hud.classList.add('state-strong');
        stateKey = 'strong';
      } else if (isLossMate || (mate === null && cp <= -280)) {
        hud.classList.add('state-critical');
        stateKey = 'critical';
      } else if (mate === null && cp <= -90) {
        hud.classList.add('state-wounded');
        stateKey = 'wounded';
      }
    }

    const stateLabel = t(`vitality.${stateKey}`);
    fill.style.transform = `scaleX(${Math.max(0, Math.min(1, pct / 100)).toFixed(4)})`;

    const showEval = !isEvalLocked && Boolean(this.prefs.showVitalityEval);
    const evalText = this._formatVitalityEval(evalPlayer, { livePlay: !isPostMortem });
    if (this.dom.vitalityState) {
      this.dom.vitalityState.textContent = stateLabel;
    }
    if (this.dom.vitalityEval) {
      this.dom.vitalityEval.textContent = showEval ? evalText : '';
      this.dom.vitalityEval.classList.toggle('hidden', !showEval);
    }
    hud.classList.toggle('eval-visible', showEval);
    hud.classList.toggle('is-static', isEvalLocked);
    hud.tabIndex = isEvalLocked ? -1 : 0;
    const bleedNote = (stateKey === 'critical' && this._isSlowBleedEnabled() && !this.bleedOutContinued)
      ? t('vitality.bleedNote')
      : '';
    if (isEvalLocked) {
      hud.setAttribute('role', 'status');
      hud.removeAttribute('aria-pressed');
      hud.title = t('vitality.titleSimple', { state: stateLabel, bleed: bleedNote });
      hud.setAttribute('aria-label', t('vitality.ariaSimple', { state: stateLabel, bleed: bleedNote }));
    } else {
      hud.removeAttribute('role');
      hud.setAttribute('aria-pressed', String(showEval));
      hud.title = showEval
        ? t('vitality.titleHide', { state: stateLabel, eval: evalText, bleed: bleedNote })
        : t('vitality.titleShow', { state: stateLabel, bleed: bleedNote });
      hud.setAttribute(
        'aria-label',
        showEval
          ? t('vitality.ariaHide', { state: stateLabel, eval: evalText, bleed: bleedNote })
          : t('vitality.ariaShow', { state: stateLabel, bleed: bleedNote })
      );
    }

    if (hit) {
      clearTimeout(this.vitalityHitTimer);
      hud.classList.add('hit');
      this.vitalityHitTimer = setTimeout(() => hud.classList.remove('hit'), 380);
    }
  }

  _primeBaselineEval() {
    if (!this.engine.isJudgeReady()) return;
    const deathMode = this._getActiveDeathMode();
    if (
      deathMode !== 'blunder' &&
      !this._isShowThreatEnabled() &&
      this._getActiveForesightCap() === 0
    ) return;

    const fen = this.chess.fen();
    if (this.baselineFen === fen && this.baselinePromise) return;
    const myToken = this.turnToken;
    const fenTurn = this.chess.turn;
    const playerColor = this._getActivePlayerColor();
    const ply = this.chess.history.length;
    const prevBeforeBoss = (this.evalBeforeBossMove && this.evalBeforeBossMove.ply === ply - 1)
      ? this.evalBeforeBossMove
      : null;

    this.baselineFen = fen;
    this.baselineResolvedFen = null;
    this.baselineResolvedRaw = null;
    const baselineP = this.engine.evaluatePosition(fen, { nodes: 35000 });
    this.baselinePromise = baselineP;

    // Reflect live HP bar & check Boss Stagger once Stockfish finishes evaluating Boss's move (zero extra searches)
    baselineP.then((raw) => {
      if (this.baselinePromise === baselineP && this.baselineFen === fen && raw) {
        this.baselineResolvedFen = fen;
        this.baselineResolvedRaw = raw;
      }
      if (
        myToken !== this.turnToken ||
        this.overlayActive ||
        this._hasActiveOrPendingPostMortem() ||
        !raw ||
        this.chess.fen() !== fen ||
        this.chess.turn !== playerColor
      ) return;
      const evPlayer = evalForColor(raw, fenTurn, playerColor);
      if (evPlayer) {
        if (this._getActiveDeathMode() === 'blunder') {
          this._updateVitalityBar(evPlayer);
        }
        if (
          this._getActiveDeathMode() === 'blunder' &&
          this._isBossStaggerEnabled() &&
          prevBeforeBoss &&
          this.staggerEvaluatedPly !== ply
        ) {
          this.staggerEvaluatedPly = ply;
          const prevCp = prevBeforeBoss.mate !== null && prevBeforeBoss.mate !== undefined
            ? (prevBeforeBoss.mate > 0 ? 1000 : -1000)
            : (prevBeforeBoss.cp ?? 0);
          const currCp = evPlayer.mate !== null && evPlayer.mate !== undefined
            ? (evPlayer.mate > 0 ? 1000 : -1000)
            : (evPlayer.cp ?? 0);
          const preWin = evalWinProb(prevBeforeBoss);
          const winGain = evalWinProb(evPlayer) - preWin;
          const bossWalkedIntoMate =
            (evPlayer.mate !== null && evPlayer.mate !== undefined && evPlayer.mate > 0) &&
            !(prevBeforeBoss.mate !== null && prevBeforeBoss.mate !== undefined && prevBeforeBoss.mate > 0);
          const rawPv = Array.isArray(raw.pv) && raw.pv.length > 0
            ? raw.pv
            : (raw.bestMove ? [raw.bestMove] : []);
          if (
            prevCp < 400 &&
            (bossWalkedIntoMate || (winGain >= 22 && currCp >= 220))
          ) {
            const checkStagger = (explainer) => {
              if (
                explainer &&
                myToken === this.turnToken &&
                !this.overlayActive &&
                !this._hasActiveOrPendingPostMortem() &&
                this.chess.fen() === fen &&
                this.chess.history.length === ply &&
                explainer.hasTacticalStaggerPayoff(fen, rawPv, playerColor, {
                  evalCp: evPlayer.cp,
                  evalMate: evPlayer.mate
                })
              ) {
                this._setBossStaggered({ ply, preWin });
              }
            };
            if (this._explainerMod) {
              checkStagger(this._explainerMod);
            } else {
              this._loadExplainer().then(checkStagger).catch(() => {});
            }
          }
        }

        // Dread Bell (Phase 3 Intel Relic): run ONLY on player's turn when equipped.
        // Tolls on unavoidable mate <= 3 OR fast depth-7 null-move mate threat <= 3 when !inCheck().
        if (
          this._hasActiveCryptRelic('dread_bell') &&
          this.dreadBellEvaluatedPly !== ply
        ) {
          this.dreadBellEvaluatedPly = ply;
          const inCheckNow = this.chess.inCheck();
          const directCheck = shouldTollDreadBell({
            inCrypt: true,
            loadout: this.cryptEncounter?.loadout,
            inCheck: inCheckNow,
            evalPlayer: evPlayer
          });
          if (directCheck.toll) {
            this._setDreadBellAlert({ ply, mateIn: directCheck.mateIn, silent: false });
          } else if (!inCheckNow) {
            const nullFen = buildNullMoveFen(fen);
            if (nullFen) {
              this.engine.evaluatePosition(nullFen, { depth: 7, nodes: 14000, cacheKey: `dread|${nullFen}` })
                .then((nullRaw) => {
                  if (
                    myToken !== this.turnToken ||
                    this.overlayActive ||
                    this.postMortem ||
                    !nullRaw ||
                    this.chess.fen() !== fen ||
                    this.chess.turn !== playerColor ||
                    !this._hasActiveCryptRelic('dread_bell')
                  ) {
                    return;
                  }
                  const probe = shouldTollDreadBell({
                    inCrypt: true,
                    loadout: this.cryptEncounter?.loadout,
                    inCheck: false,
                    evalPlayer: evPlayer,
                    nullMoveBossEval: nullRaw
                  });
                  if (probe.toll) {
                    this._setDreadBellAlert({ ply, mateIn: probe.mateIn, silent: false });
                  }
                })
                .catch(() => {});
            }
          }
        }
      }
    }).catch(() => {});
  }

  async _updateThreatArrow() {
    if (!this._isShowThreatEnabled() || !this.engine.isJudgeReady() || this.overlayActive || this.postMortem) return;
    const playerColor = this._getActivePlayerColor();
    if (this.chess.turn !== playerColor || this.chess.isGameOver()) return;
    if (this.chess.inCheck()) return;

    const myToken = this.turnToken;
    // Create a null-turn FEN (flip side-to-move) to inspect opponent's immediate threat
    const parts = this.chess.fen().split(' ');
    parts[1] = playerColor === 'w' ? 'b' : 'w';
    parts[3] = '-';
    const probeChess = new Chess(parts.join(' '));
    if (probeChess.legalMoves().length === 0) return;

    const probeFen = probeChess.fen();
    const res = await this.engine.evaluatePosition(probeFen, { nodes: 12000, cacheKey: `threat|${probeFen}` });
    if (myToken !== this.turnToken || this.overlayActive || this.postMortem || !this._isShowThreatEnabled()) return;
    if (res && res.bestMove && res.bestMove.length >= 4) {
      const probeMove = probeChess.moveUci(res.bestMove);
      if (!probeMove) return;
      const isTactical =
        Boolean(probeMove.captured) ||
        Boolean(probeMove.promotion) ||
        probeChess.inCheck() ||
        (res.mate !== null && res.mate > 0);
      if (!isTactical) return;
      this.board.setArrows([{
        from: res.bestMove.slice(0, 2),
        to: res.bestMove.slice(2, 4),
        kind: 'threat'
      }]);
    }
  }

  async _handlePlayerMove(moveSpec) {
    const playerColor = this._getActivePlayerColor();
    if (this.overlayActive || this.postMortem || this.chess.isGameOver() || this.chess.turn !== playerColor) return;
    if (!this._enginesBootStarted) {
      this._bootEngines({ autoStartTurn: false });
    }

    const myToken = this.turnToken;
    const fenBefore = this.chess.fen();
    const moveNumber = this.chess.fullMoves;
    const deathMode = this._getActiveDeathMode();
    const wasBossStaggered = Boolean(this.bossStaggered && this.bossStaggerPly === this.chess.history.length);
    const staggerPreBlunderWin = (
      wasBossStaggered &&
      typeof this.bossStaggerPreWin === 'number' &&
      Number.isFinite(this.bossStaggerPreWin)
    ) ? this.bossStaggerPreWin : null;

    // Grab baseline eval promise BEFORE mutating the board
    let prevEvalPromise = null;
    let baselineAlreadyResolved = false;
    if (deathMode === 'blunder' && this.engine.isJudgeReady()) {
      if (this.baselineFen === fenBefore && this.baselinePromise) {
        prevEvalPromise = this.baselinePromise;
        baselineAlreadyResolved = Boolean(
          this.baselineResolvedFen === fenBefore && this.baselineResolvedRaw
        );
      } else {
        prevEvalPromise = this.engine.evaluatePosition(fenBefore, { nodes: 35000 });
      }
    }

    const played = this.chess.move(moveSpec);
    if (!played) return;

    if (!this._isInCryptBattle()) {
      const hadFirstSeen = Boolean(this.prefs.firstSeenAt);
      if (!hadFirstSeen) {
        this.prefs.firstSeenAt = Date.now();
      }
      this.prefs.totalPlayerMoves = (Number(this.prefs.totalPlayerMoves) || 0) + 1;
      if (!hadFirstSeen || this.prefs.totalPlayerMoves % 10 === 0) {
        this._savePrefs();
      } else {
        this._prefsDirty = true;
      }

      if (this.trainerScrollId && this.trainerStartFen !== START_FEN && this.chess.history.length === 1) {
        const scrollIdAtMove = this.trainerScrollId;
        const playedEntry = this.chess.history[0];
        const playedUci = (playedEntry?.move?.uci || played.uci || '').slice(0, 4);
        const san = playedEntry?.san || playedUci;
        const applyScrollFeedback = (grimoireData) => {
          const scroll = grimoireData?.getGrimoireScroll?.(scrollIdAtMove);
          const planUci = scroll ? `${scroll.planArrow.from}${scroll.planArrow.to}` : '';
          const trapUci = scroll ? `${scroll.trapArrow.from}${scroll.trapArrow.to}` : '';
          if (scroll && playedUci === planUci) {
            this._showGrimoireMoveFeedback({ kind: 'plan', scrollId: scroll.id, san });
          } else if (scroll && playedUci === trapUci) {
            this._showGrimoireMoveFeedback({ kind: 'trap', scrollId: scroll.id, san });
          } else {
            this._clearGrimoireFeedback();
          }
        };
        if (this._grimoireDataMod) {
          applyScrollFeedback(this._grimoireDataMod);
        } else {
          this._loadGrimoireData().then((mod) => {
            if (this.trainerScrollId === scrollIdAtMove && this.chess.history.length === 1) {
              applyScrollFeedback(mod);
            }
          }).catch(() => {});
        }
      } else if (this._grimoireFeedback) {
        this._clearGrimoireFeedback();
      }
    }

    this._clearBossStagger();
    this._clearDreadBellAlert();
    this._hideRiposteCue();
    this._hideForesightBanner({ keepRevealed: false });
    this._hideMissedWinPill();
    this._hidePositionalSlipPill();
    this.evalBeforeBossMove = null;
    this.board.clearArrows();
    this.board.setInteractive(false);
    this._syncBoard();

    // Audio cue
    this._playAudio(
      this.chess.inCheck() ? 'playCheck' : played.captured ? 'playCapture' : 'playMove'
    );

    // Check immediate player victory / draw
    if (this.chess.isGameOver()) {
      this._handleGameEnd();
      return;
    }

    const fenAfter = this.chess.fen();
    return this._runPlayerMoveJudge({
      token: myToken,
      played,
      moveNumber,
      fenBefore,
      fenAfter,
      playerColor,
      deathMode,
      wasBossStaggered,
      staggerPreBlunderWin,
      baselineAlreadyResolved
    }, prevEvalPromise);
  }

  async _runPlayerMoveJudge(ctx, prevEvalPromise = null) {
    const {
      token: myToken,
      played,
      moveNumber,
      fenBefore,
      fenAfter,
      playerColor,
      deathMode,
      wasBossStaggered,
      staggerPreBlunderWin
    } = ctx;

    // If hidden right before judging starts, record cleanly and wait for foreground return
    if (document.hidden && deathMode === 'blunder') {
      this._pausedMidJudge = { ...ctx };
      this._awaitingPlayerMoveJudge = false;
      this._activeJudgeContext = null;
      this._updateTurnUi(true, 'turn.paused');
      return;
    }

    // Track active Souls judge window so toggling modes or backgrounding mid-await
    // handles the unjudged ply cleanly without bypassing blunder detection or freezing.
    const myJudgeSeq = ++this._judgeSeq;
    const willJudgeMove = deathMode === 'blunder' && (
      this.engine.isJudgeReady() ||
      (this.judgeReadyState === 'loading' && Boolean(this.judgeBootPromise))
    );
    if (willJudgeMove) {
      this._awaitingPlayerMoveJudge = true;
      this._activeJudgeContext = ctx;
    }

    let rawPrev = null;
    let rawCurr = null;
    let synthesizedCurrPlayer = null;
    let evaluatedInSouls = false;
    let prevPlayer = null;
    let currPlayer = null;
    let verdict = null;
    try {
      // If Move 1 was played within the first ~200ms before Stockfish finished booting,
      // wait briefly for Stockfish alone (never blocking on Maia-3) so Souls mode still judges Move 1.
      if (deathMode === 'blunder' && this.judgeReadyState === 'loading' && this.judgeBootPromise) {
        this._updateTurnUi(true, 'turn.judging');
        await this.judgeBootPromise;
        if (myToken !== this.turnToken || myJudgeSeq !== this._judgeSeq || this.overlayActive || this.postMortem) return;
        if (document.hidden || this._pausedMidJudge) {
          if (!this._pausedMidJudge) this._pausedMidJudge = { ...ctx };
          return;
        }
        if (this._getActiveDeathMode() === 'blunder' && this.engine.isJudgeReady() && !prevEvalPromise) {
          prevEvalPromise = this.engine.evaluatePosition(fenBefore, { nodes: 35000 });
        }
      }

      // Blunder check in Souls mode (Stockfish WASM Judge)
      if (this._getActiveDeathMode() === 'blunder' && this.engine.isJudgeReady()) {
        this._updateTurnUi(true, 'turn.judging');

        const prevP = prevEvalPromise || this.engine.evaluatePosition(fenBefore, { nodes: 35000 });
        const bossUsesBlunderFilter = Boolean(
          this._isInCryptBattle() && Number(this.cryptEncounter?.blunderFilterCp) > 0
        );

        // Guarded #1-move fast path: skip redundant 35k fenAfter search ONLY when ALL 5 hold:
        // (1) primed baseline already resolved, (2) played move === Stockfish bestMove,
        // (3) active boss does NOT use blunderFilterCp, (4) prevPlayer.mate === null,
        // (5) (prevPlayer.cp ?? 0) > -260 (so Slow Bleed tracking stays exact).
        let skipFenAfterEval = false;
        if (ctx.baselineAlreadyResolved && prevEvalPromise && !bossUsesBlunderFilter) {
          rawPrev = await prevP;
          if (myToken !== this.turnToken || myJudgeSeq !== this._judgeSeq) return;
          if (document.hidden || this._pausedMidJudge) {
            if (!this._pausedMidJudge) this._pausedMidJudge = { ...ctx };
            return;
          }
          if (
            rawPrev &&
            rawPrev.bestMove &&
            played.uci &&
            played.uci.toLowerCase() === rawPrev.bestMove.toLowerCase()
          ) {
            const candidatePrev = evalForColor(rawPrev, playerColor, playerColor);
            if (
              candidatePrev &&
              candidatePrev.mate === null &&
              (candidatePrev.cp ?? 0) > -260
            ) {
              skipFenAfterEval = true;
              const nextPv = Array.isArray(rawPrev.pv) && rawPrev.pv.length > 1
                ? rawPrev.pv.slice(1)
                : [];
              synthesizedCurrPlayer = {
                cp: candidatePrev.cp,
                mate: null,
                bestMove: nextPv[0] || null,
                pv: nextPv,
                depth: rawPrev.depth ?? 0
              };
            }
          }
        }

        if (!skipFenAfterEval) {
          if (rawPrev) {
            rawCurr = await this.engine.evaluatePosition(fenAfter, { nodes: 35000 });
          } else {
            [rawPrev, rawCurr] = await Promise.all([
              prevP,
              this.engine.evaluatePosition(fenAfter, { nodes: 35000 })
            ]);
          }
        }

        if (myToken !== this.turnToken || myJudgeSeq !== this._judgeSeq) return;
        if (document.hidden || this._pausedMidJudge) {
          if (!this._pausedMidJudge) this._pausedMidJudge = { ...ctx };
          return;
        }
        if (rawPrev && (rawCurr || synthesizedCurrPlayer)) {
          prevPlayer = evalForColor(rawPrev, playerColor, playerColor);
          currPlayer = synthesizedCurrPlayer || evalForColor(rawCurr, this.chess.turn, playerColor);
          const inCrypt = this._isInCryptBattle();
          verdict = detectBlunder(prevPlayer, currPlayer, {
            strictness: inCrypt ? 'standard' : this.prefs.judgeStrictness,
            missedWinMode: inCrypt ? 'hint' : this.prefs.missedWinMode,
            playedUci: played.uci,
            fenBefore,
            fenAfter,
            playerColor
          });

          // Lazy-load explainer.js INSIDE the guarded judge window ONLY when a verdict,
          // stagger riposte, or slow bleed actually needs it (zero blunder-bypass or background race).
          const willTriggerSlowBleed = Boolean(
            prevPlayer &&
            currPlayer &&
            this._isSlowBleedEnabled() &&
            !this.bleedOutContinued &&
            verdict.currCp <= -300 &&
            this.deepLostStreak >= 1 &&
            this.moveEvalLog.length >= 1
          );
          const needsExplainer = Boolean(
            verdict.isBlunder ||
            verdict.isMissedWin ||
            verdict.missedWinDetected ||
            (wasBossStaggered && this._isBossStaggerEnabled()) ||
            willTriggerSlowBleed
          );
          if (needsExplainer && !this._explainerMod) {
            await this._loadExplainer().catch(() => null);
            if (myToken !== this.turnToken || myJudgeSeq !== this._judgeSeq) return;
            if (document.hidden || this._pausedMidJudge) {
              if (!this._pausedMidJudge) this._pausedMidJudge = { ...ctx };
              return;
            }
          }
          evaluatedInSouls = true;
        }
      }
    } catch {
      if (myToken !== this.turnToken || myJudgeSeq !== this._judgeSeq) return;
      if (document.hidden || this._pausedMidJudge) {
        if (!this._pausedMidJudge) this._pausedMidJudge = { ...ctx };
        return;
      }
    } finally {
      if (myToken === this.turnToken && this._activeJudgeContext === ctx) {
        this._awaitingPlayerMoveJudge = false;
        this._activeJudgeContext = null;
      }
    }

    if (evaluatedInSouls) {
      // Double-whammy guard: even if currCp stayed near 0 because the player was way ahead,
      // an immediate piece hang or material-winning discovered check should show as BLUNDER first.
      if (
        (verdict.isMissedWin || verdict.missedWinDetected) &&
        verdict.currCp <= 50 &&
        this._explainerMod?.hasImmediateTacticalRefutation(fenAfter, played, verdict.punishPv)
      ) {
        verdict.isBlunder = true;
        verdict.isMissedWin = false;
        verdict.isLethal = true;
        verdict.shouldPause = false;
        verdict.outcome = 'blunder';
        verdict.reason = 'cp';
        verdict.isDoubleWhammy = true;
      }

      if (verdict.isBlunder) {
        this._updateVitalityBar(currPlayer, { hit: true });
        this._triggerBlunderDeath({
          played,
          moveNumber,
          fenBefore,
          verdict
        });
        return;
      }

      // Preserve evaluated player-perspective eval before Boss replies (used for zero-extra-search Boss Stagger)
      this.evalBeforeBossMove = currPlayer
        ? { cp: currPlayer.cp, mate: currPlayer.mate, ply: this.chess.history.length }
        : null;

      // Riposte critical hit if player punished a Staggered boss cleanly (identical in Trainer & Crypt)
      if (
        wasBossStaggered &&
        this._isBossStaggerEnabled() &&
        this._explainerMod?.evaluateRiposteEarned({
          wasBossStaggered,
          staggerEnabled: true,
          playedUci: played.uci,
          prevEval: prevPlayer,
          currEval: currPlayer,
          verdict,
          preBlunderWin: staggerPreBlunderWin
        })
      ) {
        this._triggerRiposteCue();
      }

      // Log evaluated player move for turning-point & slow-bleed tracking
      const isInaccuracy = Boolean(
        verdict.isPositionalSlip ||
        (prevPlayer && currPlayer && verdict.winDrop >= 8 && verdict.currCp < -40)
      );
      if (prevPlayer && currPlayer) {
        this._updateVitalityBar(currPlayer, { hit: isInaccuracy });
        this.moveEvalLog.push({
          plyIndex: this.chess.history.length,
          moveNumber,
          played,
          fenBefore,
          fenAfter,
          prevCp: verdict.prevCp,
          currCp: verdict.currCp,
          prevMate: verdict.prevMate,
          currMate: verdict.currMate,
          winDrop: verdict.winDrop,
          dropCp: verdict.dropCp,
          missedBestUci: verdict.missedBestUci,
          missedBestPv: verdict.missedBestPv,
          punishUci: verdict.punishUci,
          punishPv: verdict.punishPv,
          isMissedWin: Boolean(verdict.isMissedWin),
          reason: verdict.reason || null
        });

        // Track sustained slow bleed (<= -3.0 pawns for 2 consecutive player turns)
        if (verdict.currCp <= -300) {
          this.deepLostStreak++;
        } else {
          this.deepLostStreak = 0;
          if (verdict.currCp > -180) {
            this.bleedOutContinued = false;
          }
        }

        if (
          this._isSlowBleedEnabled() &&
          !this.bleedOutContinued &&
          this.deepLostStreak >= 2 &&
          this.moveEvalLog.length >= 2
        ) {
          this._triggerBleedOutDeath({ currPlayer });
          return;
        }
      }

      // Clean move (don't count chip-damage inaccuracies, positional slips, or missed wins as clean moves, but keep run saved)
      if (prevPlayer && currPlayer && !isInaccuracy && !verdict.isMissedWin && !verdict.missedWinDetected) {
        this._recordCleanMove();
      } else {
        this.focusCensorStreak = 0;
        if (this._isInCryptBattle()) this._renderBattleRelics();
        this._saveActiveRun();
      }

      if (verdict.isPositionalSlip) {
        this._showPositionalSlipPill();
      }

      if (verdict.isMissedWin) {
        if (verdict.shouldPause) {
          // Pause mode: non-lethal gold review card — free Continue or optional 1-flask Rollback
          this._triggerMissedWinPause({
            played,
            moveNumber,
            fenBefore,
            fenAfter,
            verdict
          });
          return;
        }
        // Hint mode: non-blocking gold banner — do NOT interrupt Maia or break No-Hit
        this._showMissedWinPill({
          played,
          moveNumber,
          fenBefore,
          fenAfter,
          verdict
        });
      }
    } else {
      this.lastVitalityEval = null;
      this._saveActiveRun();
    }

    // Hand turn to Boss
    this._triggerBossTurn();
  }

  _recordCleanMove() {
    this.cleanMoves++;
    if (this._isInCryptBattle()) {
      const nodeId = this.cryptEncounter.nodeId;
      const curBest = Number(this.campaignState?.nodeMastery?.[nodeId]?.bestStreak) || 0;
      if (this.cleanMoves > curBest) {
        this.campaignState = this.saveStore.saveCampaignState((cur) => {
          const prev = cur.nodeMastery?.[nodeId] || {
            slain: false,
            shadow: false,
            pure: false,
            firstClearColor: null,
            attempts: 1,
            bestStreak: 0
          };
          return {
            ...cur,
            nodeMastery: {
              ...cur.nodeMastery,
              [nodeId]: {
                ...prev,
                bestStreak: Math.max(Number(prev.bestStreak) || 0, this.cleanMoves)
              }
            }
          };
        });
      }

      // Censer of Focus (Phase 3 Lifeline Relic): 6 consecutive clean moves after spending
      // Foresight restores +1 Foresight charge (up to cap, max once per fight).
      const fcStep = evaluateFocusCensorStep({
        inCrypt: true,
        loadout: this.cryptEncounter?.loadout,
        focusCensorUsed: this.focusCensorUsed,
        focusCensorStreak: this.focusCensorStreak,
        foresightSpent: this.foresightSpent,
        foresightLeft: this.foresightLeft,
        foresightCap: this.cryptEncounter.foresightCap
      });
      this.focusCensorStreak = fcStep.nextStreak;
      if (fcStep.triggered) {
        this.focusCensorUsed = true;
        this.foresightLeft = Math.min(
          this.cryptEncounter.foresightCap,
          this.foresightLeft + fcStep.restored
        );
        this.cryptRelicsUsed = (this.cryptRelicsUsed || 0) + 1;
        this._syncFlawlessBadge();
        this._renderForesightButton();
        this._showToast(t('crypt.toastFocusCensorRestored'), 3800);
      }
      this._renderBattleRelics();
      this._saveActiveRun();
      this._renderStats();
      return;
    }
    const eloKey = String(this.prefs.bossElo);
    if (this.cleanMoves > (this.stats.bestStreak || 0)) {
      this.stats.bestStreak = this.cleanMoves;
    }
    if (this.cleanMoves > (this.stats.bossBestStreak[eloKey] || 0)) {
      this.stats.bossBestStreak[eloKey] = this.cleanMoves;
    }
    this._saveStats();
    this._saveActiveRun();
    this._renderStats();
    this._syncCoffeeBannerVisibility();
  }

  _recordBossDeath() {
    if (this._isInCryptBattle()) return;
    const eloKey = String(this.prefs.bossElo);
    this.stats.bossDeaths[eloKey] = (this.stats.bossDeaths[eloKey] || 0) + 1;
    this._saveStats();
  }

  _buildCurrentPgn(styleOverride = undefined) {
    const boss = this._getActiveBossMeta();
    const styleId = this._getEffectiveBossStyle(styleOverride);
    const bossTitle = this._formatActiveBossTitle(boss, styleId);
    const playerColor = this._getActivePlayerColor();
    const engineTag = styleId
      ? (this.engine.isMaiaReady() ? `${bossTitle} (Maia-3 ${boss.elo})` : `${bossTitle} (${boss.elo})`)
      : (this.engine.isMaiaReady() ? `Maia-3 ${boss.elo}` : `${boss.name} (${boss.elo})`);
    const trainerScroll = (!this._isInCryptBattle() && this.trainerScrollId && this.chess.startFen !== START_FEN)
      ? this._grimoireDataMod?.getGrimoireScroll(this.trainerScrollId)
      : null;
    const eventHeader = this._isInCryptBattle()
      ? buildCryptPgnEventHeader(this.cryptEncounter?.cursedSeal)
      : (trainerScroll ? `Chess Crypt — ${trainerScroll.name.en}` : 'Chess Crypt');
    return this.chess.pgn({
      Event: eventHeader,
      White: playerColor === 'w' ? 'Player' : engineTag,
      Black: playerColor === 'b' ? 'Player' : engineTag
    });
  }

  _buildMoveSlides(move, reverse = false) {
    if (!move) return { slides: [], restoredSqs: [] };
    const slides = [
      reverse ? { from: move.to, to: move.from } : { from: move.from, to: move.to }
    ];
    if (move.flags === 'k') {
      const rf = move.color === 'w' ? 63 : 7;
      const rt = move.color === 'w' ? 61 : 5;
      slides.push(reverse ? { from: rt, to: rf } : { from: rf, to: rt });
    } else if (move.flags === 'q') {
      const rf = move.color === 'w' ? 56 : 0;
      const rt = move.color === 'w' ? 59 : 3;
      slides.push(reverse ? { from: rt, to: rf } : { from: rf, to: rt });
    }

    const restoredSqs = [];
    if (reverse && move.captured) {
      const capSq = move.flags === 'e'
        ? (move.color === 'w' ? move.to + 8 : move.to - 8)
        : move.to;
      restoredSqs.push(capSq);
    }
    return { slides, restoredSqs };
  }

  _triggerBlunderDeath({ played, moveNumber, fenBefore, verdict }) {
    this._hidePositionalSlipPill();
    const isHeavyHit = canTriggerIroncladSeal({
      inCrypt: this._isInCryptBattle(),
      loadout: this.cryptEncounter?.loadout,
      ironcladUsed: this.ironcladUsed,
      verdict,
      isCursed: Boolean(this.cryptEncounter?.disableIronclad || this.cryptEncounter?.cursedSeal === 'iron_vow')
    });

    this.noHitEligible = false;
    this.focusCensorStreak = 0;
    if (!isHeavyHit) {
      this._recordBossDeath();
    }

    const myToken = this.turnToken;
    const fenAfter = this.chess.fen();
    const boss = this._getActiveBossMeta();
    const bossStyle = this._getEffectiveBossStyle();
    const bossTitle = this._formatActiveBossTitle(boss, bossStyle);
    const pgn = this._buildCurrentPgn(bossStyle);

    const explainer = this._explainerMod;
    if (!explainer) {
      const headline = isHeavyHit ? t('splash.heavyHit') : t('splash.youFell');
      this.postMortem = this._buildPostMortemPayload({
        badge: isHeavyHit ? t('pm.badgeHeavyHit') : t('pm.badgeBlunder'),
        allowUndo: true,
        allowResume: isHeavyHit,
        isHeavyHit,
        isBlunder: true,
        headline,
        copyText: pgn,
        bossElo: boss.elo,
        bossStyle,
        blunderCtx: { played, moveNumber, fenBefore, fenAfter, verdict, pgn, bossElo: boss.elo, bossStyle }
      });
      this._saveActiveRun();
      this._syncReplayVisualState();
      this._syncBoard();
      this._updateTurnUi(false);
      this._playAudio('playDefeat');
      this._showSplashOverlay({
        kind: 'died',
        title: isHeavyHit ? t('splash.heavyHit') : t('splash.youFell'),
        tag: isHeavyHit ? t('splash.heavyHitTag') : null,
        diagnosis: headline,
        promptKey: 'splash.promptBoardHtml'
      });
      return;
    }
    const analysis = explainer.analyzeBlunder({
      fenBefore,
      fenAfter,
      playedMove: played,
      moveNumber,
      verdict,
      punishPv: verdict.punishPv,
      missedBestPv: verdict.missedBestPv,
      pgn,
      bossName: bossTitle,
      bossElo: boss.elo,
      displayMode: this.prefs.displayMode,
      locale: this.prefs.locale
    });

    const blunderLogEntry = this._buildBlunderLogEntry({
      moveNumber,
      played,
      fenBefore,
      fenAfter,
      verdict
    });

    const gameSteps = explainer.buildGameHistorySteps({
      chess: this.chess,
      moveEvalLog: [...this.moveEvalLog, blunderLogEntry],
      playerColor: this._getActivePlayerColor(),
      finalEval: { cp: verdict.currCp ?? null, mate: verdict.currMate ?? null },
      displayMode: this.prefs.displayMode,
      locale: this.prefs.locale
    });

    this.postMortem = this._buildPostMortemPayload({
      badge: isHeavyHit ? t('pm.badgeHeavyHit') : analysis.badge,
      allowUndo: true,
      allowResume: isHeavyHit,
      isHeavyHit,
      isBlunder: true,
      isMultiMoveTactic: Boolean(analysis.isMultiMoveTactic),
      payoffStepIndex: analysis.payoffStepIndex ?? Math.max(0, analysis.steps.length - 1),
      headline: analysis.headline,
      bestLabel: analysis.bestLabel,
      bestPrincipleTag: analysis.bestPrincipleTag || null,
      evalBadge: analysis.evalBadge,
      copyText: analysis.copyText,
      primarySteps: analysis.steps,
      altSteps: analysis.altSteps,
      gameSteps,
      primaryLabel: analysis.primaryLabel,
      altLabel: analysis.altLabel,
      steps: analysis.steps,
      startStepIndex: analysis.startStepIndex,
      stepIndex: analysis.startStepIndex,
      autoPlayedOnce: false,
      bossElo: boss.elo,
      bossStyle,
      blunderCtx: { played, moveNumber, fenBefore, fenAfter, verdict, pgn, bossElo: boss.elo, bossStyle }
    });
    this._saveActiveRun();

    // Position the board at Step 1 (blunder + red punishment arrow) behind the splash
    this._syncReplayVisualState();
    this._renderPostMortemBoardStep(1, { animate: false, sound: false });
    this._updateTurnUi(false);

    this._playAudio('playDefeat');
    this._showSplashOverlay({
      kind: 'died',
      title: isHeavyHit ? t('splash.heavyHit') : t('splash.youFell'),
      tag: isHeavyHit ? t('splash.heavyHitTag') : null,
      diagnosis: analysis.headline,
      promptKey: 'splash.promptPunishHtml'
    });

    // Refine & extend punishment PV in the background while the YOU FELL splash reveals
    if (this.engine.isJudgeReady()) {
      this._refinePostMortemInBackground(myToken);
    }
  }

  _triggerMissedWinPause({ played, moveNumber, fenBefore, fenAfter = null, verdict }) {
    this._hideMissedWinPill();
    this._hidePositionalSlipPill();
    this._clearBossStagger();
    this._hideRiposteCue();
    this._hideForesightBanner({ keepRevealed: false });

    const myToken = this.turnToken;
    const resolvedFenAfter = fenAfter || this.chess.fen();
    const boss = this._getActiveBossMeta();
    const bossStyle = this._getEffectiveBossStyle();
    const bossTitle = this._formatActiveBossTitle(boss, bossStyle);
    const pgn = this._buildCurrentPgn(bossStyle);

    const explainer = this._explainerMod;
    if (!explainer) {
      this._showMissedWinPill({ played, moveNumber, fenBefore, fenAfter: resolvedFenAfter, verdict });
      this._triggerBossTurn();
      return;
    }
    const analysis = explainer.analyzeMissedWin({
      fenBefore,
      fenAfter: resolvedFenAfter,
      playedMove: played,
      moveNumber,
      verdict,
      missedBestPv: verdict.missedBestPv,
      punishPv: verdict.punishPv,
      pgn,
      bossName: bossTitle,
      bossElo: boss.elo,
      displayMode: this.prefs.displayMode,
      locale: this.prefs.locale
    });

    const gameSteps = explainer.buildGameHistorySteps({
      chess: this.chess,
      moveEvalLog: this.moveEvalLog,
      playerColor: this._getActivePlayerColor(),
      finalEval: { cp: verdict.currCp ?? null, mate: verdict.currMate ?? null },
      displayMode: this.prefs.displayMode,
      locale: this.prefs.locale
    });

    this.postMortem = this._buildPostMortemPayload({
      kind: 'missed',
      badge: analysis.badge,
      allowUndo: true,
      allowResume: true,
      allowRestart: undefined,
      isMissedWin: true,
      historyLenAtMissed: this.chess.history.length,
      headline: analysis.headline,
      bestLabel: analysis.bestLabel,
      bestPrincipleTag: analysis.bestPrincipleTag || null,
      evalBadge: analysis.evalBadge,
      copyText: analysis.copyText,
      primarySteps: analysis.steps,
      altSteps: analysis.altSteps,
      gameSteps,
      primaryLabel: analysis.primaryLabel,
      altLabel: analysis.altLabel,
      steps: analysis.steps,
      startStepIndex: analysis.startStepIndex,
      stepIndex: analysis.startStepIndex,
      bossElo: boss.elo,
      bossStyle,
      blunderCtx: { played, moveNumber, fenBefore, fenAfter: resolvedFenAfter, verdict, pgn, bossElo: boss.elo, bossStyle }
    });

    // Open unobstructed gold review card directly below the board (non-lethal pause, no death splash)
    this.dom.statusFooter.classList.add('hidden');
    this.dom.postMortemPanel.classList.remove('hidden');
    this._renderPostMortemPanel();
    this._renderPostMortemBoardStep(0, { animate: false, sound: false });
    this._updateTurnUi(false);

    if (this.postMortem.stepsExpanded && this.postMortem.steps.length > 1) {
      this._startPostMortemAutoplay(460);
    }
    if (this.engine.isJudgeReady()) {
      this._refinePostMortemInBackground(myToken);
    }
  }

  _renderMissedWinPillText() {
    const ctx = this.pendingMissedWin;
    if (!ctx || !this.dom.missedWinText) return;
    const isSimple = this._isSimpleMode();
    const principle = ctx.verdict?.missedBestUci && this._explainerMod
      ? this._explainerMod.classifyMovePrinciple(ctx.fenBefore, ctx.verdict.missedBestUci, {
        evalCp: ctx.verdict?.prevCp ?? null,
        evalMate: ctx.verdict?.prevMate ?? null,
        locale: this.prefs.locale
      })
      : null;
    const isRedundantMateTag = ctx.verdict?.reason === 'missed_mate' && principle?.key === 'deliver_mate';
    const tag = principle && !principle.isFallback && !isRedundantMateTag ? principle.shortTag : null;
    if (isSimple) {
      const kindLabel = ctx.verdict.reason === 'missed_mate'
        ? t('missedPill.simpleMate')
        : t('missedPill.simpleWin');
      this.dom.missedWinText.textContent = tag
        ? t('missedPill.withTag', { kind: kindLabel, tag })
        : t('missedPill.onMove', { kind: kindLabel, move: ctx.moveNumber });
    } else {
      const kindLabel = ctx.verdict.reason === 'missed_mate'
        ? t('missedPill.missedMate')
        : t('missedPill.missedWin');
      const bestWithTag = ctx.bestLabel
        ? (tag ? `${ctx.bestLabel} · ${tag}` : ctx.bestLabel)
        : null;
      this.dom.missedWinText.textContent = bestWithTag
        ? t('missedPill.withBest', { kind: kindLabel, best: bestWithTag })
        : t('missedPill.onMove', { kind: kindLabel, move: ctx.moveNumber });
    }
    if (this.dom.btnInspectMissed) {
      this.dom.btnInspectMissed.textContent = t('missedPill.inspect');
    }
  }

  _showMissedWinPill({ played, moveNumber, fenBefore, fenAfter, verdict }) {
    const boss = this._getActiveBossMeta();
    const bossStyle = this._getEffectiveBossStyle();
    const pgn = this._buildCurrentPgn(bossStyle);
    const beforeChess = new Chess(fenBefore);
    const bestSan = verdict.missedBestUci ? beforeChess.uciToSan(verdict.missedBestUci) : null;
    const prefix = played.color === 'w' ? `${moveNumber}. ` : `${moveNumber}... `;
    const bestLabel = bestSan ? `${prefix}${bestSan}` : null;

    this.pendingMissedWin = {
      played,
      moveNumber,
      fenBefore,
      fenAfter,
      verdict,
      pgn,
      bossElo: boss.elo,
      bossStyle,
      bestLabel,
      historyLenAtMissed: this.chess.history.length
    };

    this._renderMissedWinPillText();
    this.dom.missedWinBanner.classList.remove('hidden');

    clearTimeout(this.missedWinTimer);
    this.missedWinTimer = setTimeout(() => {
      this._hideMissedWinPill();
    }, 9000);
  }

  _hideMissedWinPill() {
    clearTimeout(this.missedWinTimer);
    this.pendingMissedWin = null;
    if (this.dom.missedWinBanner) {
      this.dom.missedWinBanner.classList.add('hidden');
    }
  }

  _showPositionalSlipPill() {
    if (this.overlayActive || this.postMortem || !this.dom.positionalSlipBanner) return;
    clearTimeout(this.positionalSlipTimer);
    this.positionalSlipTimer = null;
    this.dom.positionalSlipBanner.classList.remove('hidden');
    this.positionalSlipTimer = setTimeout(() => {
      this._hidePositionalSlipPill();
    }, 3200);
  }

  _hidePositionalSlipPill() {
    clearTimeout(this.positionalSlipTimer);
    this.positionalSlipTimer = null;
    if (this.dom.positionalSlipBanner) {
      this.dom.positionalSlipBanner.classList.add('hidden');
    }
  }

  _triggerBleedOutDeath({ currPlayer }) {
    this._hideMissedWinPill();
    this._hidePositionalSlipPill();
    this.noHitEligible = false;
    this._recordBossDeath();

    const boss = this._getActiveBossMeta();
    const bossStyle = this._getEffectiveBossStyle();
    const bossTitle = this._formatActiveBossTitle(boss, bossStyle);
    const currentFen = this.chess.fen();
    const currentCp = currPlayer?.cp ?? -450;
    const currentMate = currPlayer?.mate ?? null;
    const pgn = this._buildCurrentPgn(bossStyle);
    const finalEval = currPlayer ? { cp: currPlayer.cp ?? null, mate: currPlayer.mate ?? null } : null;
    const playerColor = this._getActivePlayerColor();

    const explainer = this._explainerMod;
    if (!explainer) {
      const headline = t('pm.badgeBledOut');
      this.postMortem = this._buildPostMortemPayload({
        badge: headline,
        isMistakeReview: true,
        isBleedOut: true,
        headline,
        copyText: pgn,
        userStepped: true,
        bossElo: boss.elo,
        bossStyle,
        bleedCtx: { currentFen, currentCp, currentMate, pgn, bossElo: boss.elo, bossStyle, finalEval }
      });
      this._saveActiveRun();
      this._syncReplayVisualState();
      this._syncBoard();
      this._updateTurnUi(false);
      this._playAudio('playDefeat');
      this._showSplashOverlay({
        kind: 'died',
        title: t('splash.youFell'),
        tag: t('splash.bledOut'),
        diagnosis: headline,
        promptKey: 'splash.promptBoardHtml'
      });
      return;
    }
    const analysis = explainer.analyzeBleedOut({
      moveEvalLog: this.moveEvalLog,
      currentFen,
      currentCp,
      currentMate,
      pgn,
      bossName: bossTitle,
      bossElo: boss.elo,
      playerColor,
      badge: t('pm.badgeBledOut'),
      isBleedOut: true,
      displayMode: this.prefs.displayMode,
      locale: this.prefs.locale
    });

    const gameSteps = explainer.buildGameHistorySteps({
      chess: this.chess,
      moveEvalLog: this.moveEvalLog,
      mistakePlies: analysis.mistakePlies,
      playerColor,
      finalEval,
      displayMode: this.prefs.displayMode,
      locale: this.prefs.locale
    });
    const hasGame = gameSteps.length > 0;
    const initialSteps = hasGame ? gameSteps : analysis.steps;
    const initialIdx = this._getDefaultBleedOutStepIndex(initialSteps);

    this.postMortem = this._buildPostMortemPayload({
      badge: analysis.badge,
      allowUndo: initialSteps.some((s) => s.rewindToPly !== null && s.rewindToPly !== undefined),
      isMistakeReview: true,
      isBleedOut: true,
      mistakesCount: analysis.mistakesCount,
      headline: analysis.headline,
      evalBadge: analysis.evalBadge,
      copyText: analysis.copyText,
      primarySteps: analysis.steps,
      gameSteps,
      primaryLabel: analysis.mistakesCount > 0 ? t('pm.mistakesCount', { n: analysis.mistakesCount }) : null,
      viewingGame: hasGame,
      steps: initialSteps,
      startStepIndex: initialIdx,
      stepIndex: initialIdx,
      userStepped: true,
      bossElo: boss.elo,
      bossStyle,
      bleedCtx: { currentFen, currentCp, currentMate, pgn, bossElo: boss.elo, bossStyle, finalEval }
    });
    this._saveActiveRun();

    this._syncReplayVisualState();
    if (initialSteps.length > 0) {
      this._renderPostMortemBoardStep(initialIdx, { animate: false, sound: false });
    }
    this._updateTurnUi(false);

    this._playAudio('playDefeat');
    this._showSplashOverlay({
      kind: 'died',
      title: t('splash.youFell'),
      tag: t('splash.bledOut'),
      diagnosis: analysis.headline,
      promptKey: 'splash.promptBleedHtml'
    });
  }

  async _openNonLethalMissedWinInspect() {
    const ctx = this.pendingMissedWin;
    if (!ctx || this.overlayActive || this.postMortem) return;
    this._hideMissedWinPill();
    this._hidePositionalSlipPill();
    this._clearBossStagger();
    this._hideRiposteCue();
    this._hideForesightBanner({ keepRevealed: false });

    // Pause any in-flight Boss move cleanly until the user clicks Resume or Rollback
    this.turnToken++;
    this._closeAllInfoPopovers();
    this._clearPendingBossDelay();
    const myToken = this.turnToken;
    this.engine.cancelAll();
    this.board.setInteractive(false);

    const explainer = this._explainerMod || await this._loadExplainer().catch(() => null);
    if (!explainer || myToken !== this.turnToken || this.overlayActive || this.postMortem) return;

    const boss = this._getActiveBossMeta(ctx.bossElo);
    const bossStyle = (this._isInCryptBattle() || this.prefs.bossStyles)
      ? this._getEffectiveBossStyle(ctx.bossStyle ?? this.activeBossStyle)
      : null;
    const bossTitle = this._formatActiveBossTitle(boss, bossStyle);
    const pgn = this._buildCurrentPgn(bossStyle);
    const analysis = explainer.analyzeMissedWin({
      fenBefore: ctx.fenBefore,
      fenAfter: ctx.fenAfter,
      playedMove: ctx.played,
      moveNumber: ctx.moveNumber,
      verdict: ctx.verdict,
      missedBestPv: ctx.verdict.missedBestPv,
      punishPv: ctx.verdict.punishPv,
      pgn,
      bossName: bossTitle,
      bossElo: boss.elo,
      displayMode: this.prefs.displayMode,
      locale: this.prefs.locale
    });

    const gameSteps = explainer.buildGameHistorySteps({
      chess: this.chess,
      moveEvalLog: this.moveEvalLog,
      playerColor: this._getActivePlayerColor(),
      finalEval: this.lastVitalityEval,
      displayMode: this.prefs.displayMode,
      locale: this.prefs.locale
    });

    this.postMortem = this._buildPostMortemPayload({
      kind: 'missed',
      badge: analysis.badge,
      allowUndo: true,
      allowResume: true,
      allowRestart: undefined,
      isMissedWin: true,
      historyLenAtMissed: ctx.historyLenAtMissed,
      headline: analysis.headline,
      bestLabel: analysis.bestLabel,
      bestPrincipleTag: analysis.bestPrincipleTag || null,
      evalBadge: analysis.evalBadge,
      copyText: analysis.copyText,
      primarySteps: analysis.steps,
      altSteps: analysis.altSteps,
      gameSteps,
      primaryLabel: analysis.primaryLabel,
      altLabel: analysis.altLabel,
      steps: analysis.steps,
      startStepIndex: analysis.startStepIndex,
      stepIndex: analysis.startStepIndex,
      bossElo: boss.elo,
      bossStyle,
      blunderCtx: {
        played: ctx.played,
        moveNumber: ctx.moveNumber,
        fenBefore: ctx.fenBefore,
        fenAfter: ctx.fenAfter,
        verdict: ctx.verdict,
        pgn,
        bossElo: boss.elo,
        bossStyle
      }
    });

    this.dom.statusFooter.classList.add('hidden');
    this.dom.postMortemPanel.classList.remove('hidden');
    this._renderPostMortemPanel();
    this._renderPostMortemBoardStep(0, { animate: false, sound: false });
    this._updateTurnUi(false);

    if (this.postMortem.stepsExpanded && this.postMortem.steps.length > 1) {
      this._startPostMortemAutoplay(460);
    }
    if (this.engine.isJudgeReady()) {
      this._refinePostMortemInBackground(myToken);
    }
  }

  _resumeFromNonLethalInspect() {
    if (!this.postMortem?.allowResume) return;
    const wasBleedOut = Boolean(this.postMortem.isMistakeReview);
    const wasHeavyHit = Boolean(this.postMortem.isHeavyHit);
    const heavyBlunderCtx = wasHeavyHit ? this.postMortem.blunderCtx : null;

    this.turnToken++;
    this._closeAllInfoPopovers();
    this._clearPendingBossDelay();
    this.engine.cancelAll();
    this.baselineFen = null;
    this.baselinePromise = null;
    this._exitPostMortem();

    if (wasBleedOut) {
      this.bleedOutContinued = true;
      this.deepLostStreak = 0;
    }

    if (wasHeavyHit) {
      this.ironcladUsed = true;
      this.cryptRelicsUsed = (this.cryptRelicsUsed || 0) + 1;
      this.noHitEligible = false;
      this.bleedOutContinued = true;
      this.deepLostStreak = 0;

      if (heavyBlunderCtx?.verdict && heavyBlunderCtx.played) {
        const plyIndex = this.chess.history.length;
        if (!this.moveEvalLog.some((e) => e.plyIndex === plyIndex)) {
          const v = heavyBlunderCtx.verdict;
          this.moveEvalLog.push({
            plyIndex,
            moveNumber: heavyBlunderCtx.moveNumber,
            played: heavyBlunderCtx.played,
            fenBefore: heavyBlunderCtx.fenBefore,
            fenAfter: heavyBlunderCtx.fenAfter,
            prevCp: v.prevCp,
            currCp: v.currCp,
            prevMate: v.prevMate,
            currMate: v.currMate,
            winDrop: v.winDrop,
            dropCp: v.dropCp,
            missedBestUci: v.missedBestUci,
            missedBestPv: v.missedBestPv,
            punishUci: v.punishUci,
            punishPv: v.punishPv,
            isBlunder: true,
            reason: v.reason || null
          });
        }
        this.evalBeforeBossMove = {
          cp: heavyBlunderCtx.verdict.currCp ?? null,
          mate: heavyBlunderCtx.verdict.currMate ?? null,
          ply: this.chess.history.length
        };
      }
      this._showToast(t('crypt.toastIroncladSpent'), 3600);
      this._renderBattleRelics();
      this._syncFlawlessBadge();
    }

    this.board.clearArrows();
    this.board.clearHighlights();
    this._syncBoard();
    this._syncGrimoireSparBanner();
    this._saveActiveRun();

    if (this.chess.isGameOver()) {
      this._updateTurnUi(false);
      return;
    }

    if (this.chess.turn !== this._getActivePlayerColor()) {
      this.board.setInteractive(false);
      this._triggerBossTurn();
    } else {
      this.board.setInteractive(true);
      this._updateTurnUi(false);
      this._primeBaselineEval();
      this._updateThreatArrow();
    }
  }

  async _refinePostMortemInBackground(myToken) {
    const pm = this.postMortem;
    if (!pm || (!pm.isBlunder && !pm.isMissedWin) || !pm.blunderCtx) return;
    const { played, moveNumber, fenBefore, fenAfter, verdict, bossElo } = pm.blunderCtx;

    // For Missed Wins, refine the winning line from fenBefore; for Blunders, refine punishment from fenAfter
    const targetFen = pm.isMissedWin ? fenBefore : fenAfter;
    const seedPv = pm.isMissedWin ? verdict.missedBestPv : verdict.punishPv;
    let refined = null;
    try {
      refined = await this.engine.refinePunishmentPv(targetFen, seedPv, {
        minPlies: pm.isMissedWin ? 5 : 4,
        maxPlies: 8,
        depth: 13,
        nodes: 45000,
        movetime: 260
      });
    } catch {
      return;
    }

    if (document.hidden || myToken !== this.turnToken || !this.postMortem || !this.postMortem.blunderCtx || !refined || !refined.pv?.length) {
      return;
    }

    // Never overwrite a Missed Win with the exact move the player actually played
    if (pm.isMissedWin && refined.bestMove?.toLowerCase() === played.uci?.toLowerCase()) {
      return;
    }

    const explainer = this._explainerMod;
    if (!explainer) return;
    const liveCtx = this.postMortem.blunderCtx;
    const boss = this._getActiveBossMeta(bossElo);
    const effStyle = this._getEffectiveBossStyle(liveCtx.bossStyle);
    const bossTitle = this._formatActiveBossTitle(boss, effStyle);
    const pgn = liveCtx.pgn || this._buildCurrentPgn(effStyle);
    let updated;
    let updatedVerdict;
    if (pm.isMissedWin) {
      const refinedPlayerEval = evalForColor(refined, played.color, played.color);
      updatedVerdict = {
        ...verdict,
        missedBestUci: refined.bestMove || verdict.missedBestUci,
        missedBestPv: refined.pv
      };
      if (refinedPlayerEval?.mate !== null && refinedPlayerEval.mate > 0) {
        updatedVerdict.reason = 'missed_mate';
        updatedVerdict.prevMate = refinedPlayerEval.mate;
        updatedVerdict.missedMateIn = Math.abs(refinedPlayerEval.mate);
      }
      updated = explainer.analyzeMissedWin({
        fenBefore,
        fenAfter,
        playedMove: played,
        moveNumber,
        verdict: updatedVerdict,
        missedBestPv: refined.pv,
        punishPv: verdict.punishPv,
        pgn,
        bossName: bossTitle,
        bossElo: boss.elo,
        displayMode: this.prefs.displayMode,
        locale: this.prefs.locale
      });
    } else {
      const refinedPlayerEval = evalForColor(refined, this.chess.turn, played.color);
      updatedVerdict = {
        ...verdict,
        punishUci: refined.bestMove || verdict.punishUci,
        punishPv: refined.pv
      };
      if (!pm.isHeavyHit && refinedPlayerEval?.mate !== null && refinedPlayerEval.mate < 0) {
        updatedVerdict.reason = 'mate';
        updatedVerdict.mateIn = Math.abs(refinedPlayerEval.mate);
        updatedVerdict.currMate = refinedPlayerEval.mate;
      }
      updated = explainer.analyzeBlunder({
        fenBefore,
        fenAfter,
        playedMove: played,
        moveNumber,
        verdict: updatedVerdict,
        punishPv: refined.pv,
        missedBestPv: verdict.missedBestPv,
        pgn,
        bossName: bossTitle,
        bossElo: boss.elo,
        displayMode: this.prefs.displayMode,
        locale: this.prefs.locale
      });
    }

    const cur = this.postMortem;
    const prevStepsLen = cur.steps.length;
    const prevPayoffIdx = cur.payoffStepIndex ?? Math.max(0, prevStepsLen - 1);
    cur.blunderCtx = { ...cur.blunderCtx, verdict: updatedVerdict };
    cur.badge = cur.isHeavyHit ? t('pm.badgeHeavyHit') : updated.badge;
    cur.headline = updated.headline;
    cur.bestLabel = updated.bestLabel;
    cur.bestPrincipleTag = updated.bestPrincipleTag || null;
    cur.evalBadge = updated.evalBadge;
    cur.copyText = updated.copyText;
    cur.primaryLabel = updated.primaryLabel;
    cur.altLabel = updated.altLabel;
    cur.primarySteps = updated.steps;
    cur.altSteps = updated.altSteps;
    if (cur.isBlunder) {
      cur.isMultiMoveTactic = Boolean(updated.isMultiMoveTactic);
      cur.payoffStepIndex = updated.payoffStepIndex ?? Math.max(0, updated.steps.length - 1);
    }
    if (cur.isMissedWin) {
      const logEntry = this.moveEvalLog.find((e) => e.plyIndex === cur.historyLenAtMissed);
      if (logEntry) {
        logEntry.missedBestUci = updatedVerdict.missedBestUci;
        logEntry.missedBestPv = updatedVerdict.missedBestPv;
        logEntry.prevMate = updatedVerdict.prevMate;
        logEntry.reason = updatedVerdict.reason || logEntry.reason;
      }
      cur.gameSteps = explainer.buildGameHistorySteps({
        chess: this.chess,
        moveEvalLog: this.moveEvalLog,
        playerColor: this._getActivePlayerColor(),
        finalEval: this.lastVitalityEval,
        displayMode: this.prefs.displayMode,
        locale: this.prefs.locale
      });
    } else if (cur.isBlunder) {
      const refinedBlunderEntry = this._buildBlunderLogEntry({
        moveNumber,
        played,
        fenBefore,
        fenAfter,
        verdict: updatedVerdict
      });
      cur.gameSteps = explainer.buildGameHistorySteps({
        chess: this.chess,
        moveEvalLog: [...this.moveEvalLog, refinedBlunderEntry],
        playerColor: this._getActivePlayerColor(),
        finalEval: { cp: updatedVerdict.currCp ?? null, mate: updatedVerdict.currMate ?? null },
        displayMode: this.prefs.displayMode,
        locale: this.prefs.locale
      });
    }
    if (cur.viewingAlt && (!cur.altSteps || cur.altSteps.length <= 1)) {
      cur.viewingAlt = false;
    }
    if (cur.viewingGame) {
      cur.steps = cur.gameSteps;
      cur.stepIndex = Math.min(cur.stepIndex, Math.max(0, cur.steps.length - 1));
    } else {
      cur.steps = cur.viewingAlt ? cur.altSteps : cur.primarySteps;
      cur.stepIndex = Math.min(cur.stepIndex, Math.max(0, cur.steps.length - 1));
    }

    if (this.overlayActive) {
      this.dom.overlayTitle.textContent = cur.isMissedWin
        ? cur.badge
        : (cur.isHeavyHit ? t('splash.heavyHit') : t('splash.youFell'));
      this.dom.overlayDiagnosis.textContent = cur.headline;
      this._renderPostMortemBoardStep(cur.startStepIndex, { animate: false, sound: false });
    } else {
      this._renderPostMortemPanel();
      if (cur.viewingGame) {
        if (!cur.playing) {
          this._renderPostMortemBoardStep(cur.stepIndex, { animate: false, sound: false });
        }
      } else {
        this._renderPostMortemBoardStep(cur.stepIndex, { animate: false, sound: false });
        const atPriorEnd = cur.stepIndex >= prevPayoffIdx || cur.stepIndex >= prevStepsLen - 1;
        const hasDeeperPayoff = cur.payoffStepIndex > prevPayoffIdx || cur.steps.length > prevStepsLen;
        if (
          cur.isBlunder &&
          !cur.userStepped &&
          !cur.viewingAlt &&
          cur.isMultiMoveTactic &&
          !cur.playing &&
          (!cur.autoPlayedOnce || (atPriorEnd && hasDeeperPayoff))
        ) {
          if (this._startPostMortemAutoplay(460, { stopAtPayoff: true, stepDelayMs: 950 })) {
            cur.autoPlayedOnce = true;
          }
        } else if (
          cur.isMissedWin &&
          cur.stepsExpanded &&
          !cur.userStepped &&
          !cur.viewingAlt &&
          !cur.playing &&
          cur.stepIndex === prevStepsLen - 1 &&
          cur.steps.length > prevStepsLen
        ) {
          this._startPostMortemAutoplay(450);
        }
      }
    }
    if (cur.isBlunder) {
      this._saveActiveRun();
    }
  }

  _computeBossDelayMs(chosenUci) {
    if (this.prefs.bossPace !== 'human') return 260;

    const ply = this.chess.history.length;
    const prevMove = ply > 0 ? this.chess.history[ply - 1]?.move : null;
    const legalMoves = this.chess.legalMoves();
    const chosenMove = chosenUci ? legalMoves.find((m) => m.uci === chosenUci) : null;

    // Forced single legal move
    if (legalMoves.length <= 1) {
      return Math.round(650 + Math.random() * 250);
    }

    // Immediate recapture on the square just captured
    if (prevMove?.captured && chosenMove?.captured && chosenMove.to === prevMove.to) {
      return Math.round(650 + Math.random() * 400);
    }

    // Early opening moves (first 4 full moves)
    if (ply < 8) {
      return Math.round(650 + Math.random() * 480);
    }

    // Complex midgame positions take a bit longer to ponder
    const bell = (Math.random() + Math.random()) / 2;
    if (ply >= 12 && legalMoves.length >= 22) {
      return Math.round(1050 + bell * 950);
    }

    return Math.round(800 + bell * 800);
  }

  async _triggerBossTurn() {
    if (!this._isInPlayableArena()) return;
    if (this._isTutorialOpen()) return;
    if (this.overlayActive || this._hasActiveOrPendingPostMortem() || this.chess.isGameOver()) return;
    const playerColor = this._getActivePlayerColor();
    if (this.chess.turn === playerColor) return;
    if (!this._enginesBootStarted) {
      this._bootEngines({ autoStartTurn: false });
    }

    const myToken = this.turnToken;
    this.board.setInteractive(false);

    if (document.hidden) {
      this._deferredBossTurn = { token: myToken, chosenUci: null, remainingMs: null, resumeBossThink: true, active: false };
      this._updateTurnUi(true, 'turn.paused');
      return;
    }

    const myThinkSeq = ++this._bossThinkSeq;
    this._bossThinkingToken = myToken;
    const startTs = performance.now();

    let chosenUci = null;

    try {
      // Wait for Maia-3 worker if it is still booting; cleanly cancelable on Restart/Side switch/Undo.
      if (this.maiaReadyState === 'loading' && this.maiaBootPromise) {
        this._updateTurnUi(true, 'turn.loadingBoss');
        await this.maiaBootPromise;
        if (
          myToken !== this.turnToken ||
          myThinkSeq !== this._bossThinkSeq ||
          this._isTutorialOpen() ||
          this.overlayActive ||
          this._hasActiveOrPendingPostMortem() ||
          this.chess.isGameOver() ||
          this.chess.turn === this._getActivePlayerColor()
        ) {
          return;
        }
      }

      // Only wait for Stockfish fallback if Maia-3 actually failed to initialize.
      if (!this.engine.isMaiaReady() && this.judgeReadyState === 'loading' && this.judgeBootPromise) {
        this._updateTurnUi(true, 'turn.loadingBoss');
        await this.judgeBootPromise;
        if (
          myToken !== this.turnToken ||
          myThinkSeq !== this._bossThinkSeq ||
          this._isTutorialOpen() ||
          this.overlayActive ||
          this._hasActiveOrPendingPostMortem() ||
          this.chess.isGameOver() ||
          this.chess.turn === this._getActivePlayerColor()
        ) {
          return;
        }
      }

      if (document.hidden) {
        this._deferredBossTurn = { token: myToken, chosenUci: null, remainingMs: null, resumeBossThink: true, active: false };
        this._updateTurnUi(true, 'turn.paused');
        return;
      }

      this._updateTurnUi(true);

      try {
        const style = this._getEffectiveBossStyle();
        const activeElo = this._getActiveBossElo();
        const openingBook = this._isInCryptBattle() ? this.cryptEncounter.openingBook : null;
        const blunderFilterCp = this._isInCryptBattle() ? this.cryptEncounter.blunderFilterCp : null;
        const styleOverrides = this._isInCryptBattle() ? (this.cryptEncounter.styleOverrides || null) : null;
        const picked = await this.engine.pickBossMove(this.chess, {
          selfElo: activeElo,
          oppoElo: activeElo,
          temperature: 1.0,
          style,
          styleOverrides,
          openingBook,
          blunderFilterCp
        });
        if (myToken !== this.turnToken || myThinkSeq !== this._bossThinkSeq || this.overlayActive || this._hasActiveOrPendingPostMortem()) return;
        if (document.hidden || this._deferredBossTurn?.resumeBossThink) return;
        if (picked === null) return;
        chosenUci = picked.uci || pickEmergencyLocalMove(this.chess);
      } catch {
        if (myToken !== this.turnToken || myThinkSeq !== this._bossThinkSeq || this.overlayActive || this._hasActiveOrPendingPostMortem()) return;
        if (document.hidden || this._deferredBossTurn?.resumeBossThink) return;
        chosenUci = pickEmergencyLocalMove(this.chess);
      }
    } finally {
      if (this._bossThinkingToken === myToken && myThinkSeq === this._bossThinkSeq) {
        this._bossThinkingToken = null;
      }
    }

    if (
      myToken !== this.turnToken ||
      myThinkSeq !== this._bossThinkSeq ||
      this._isTutorialOpen() ||
      this.overlayActive ||
      this._hasActiveOrPendingPostMortem() ||
      this.chess.isGameOver() ||
      this.chess.turn === this._getActivePlayerColor()
    ) {
      return;
    }

    const targetMs = this._computeBossDelayMs(chosenUci);
    const elapsed = performance.now() - startTs;
    const waitMs = Math.max(0, targetMs - elapsed);
    this._scheduleBossMoveCommit(myToken, chosenUci, waitMs);
  }

  _scheduleBossMoveCommit(myToken, chosenUci, waitMs) {
    if (
      myToken !== this.turnToken ||
      this._isTutorialOpen() ||
      this.overlayActive ||
      this._hasActiveOrPendingPostMortem() ||
      this.chess.isGameOver() ||
      this.chess.turn === this._getActivePlayerColor()
    ) {
      return;
    }

    if (document.hidden || this._isBlockingModalOpen()) {
      this._deferredBossTurn = {
        token: myToken,
        chosenUci,
        remainingMs: Math.min(Math.max(120, Math.round(waitMs)), 350),
        active: false
      };
      if (document.hidden) {
        this._updateTurnUi(true, 'turn.paused');
      }
      return;
    }

    this._clearPendingBossDelay();
    if (waitMs <= 0) {
      this._commitBossMove(myToken, chosenUci);
      return;
    }

    const deadline = performance.now() + waitMs;
    this._deferredBossTurn = { token: myToken, chosenUci, deadline, active: true };
    this._bossDelayTimer = setTimeout(() => {
      this._bossDelayTimer = null;
      this._deferredBossTurn = null;
      this._commitBossMove(myToken, chosenUci);
    }, waitMs);
  }

  _commitBossMove(myToken, chosenUci) {
    if (
      myToken !== this.turnToken ||
      this._isTutorialOpen() ||
      this.overlayActive ||
      this._hasActiveOrPendingPostMortem() ||
      this.chess.isGameOver() ||
      this.chess.turn === this._getActivePlayerColor()
    ) {
      return;
    }

    if (document.hidden || this._isBlockingModalOpen()) {
      this._deferredBossTurn = { token: myToken, chosenUci, remainingMs: 180, active: false };
      if (document.hidden) {
        this._updateTurnUi(true, 'turn.paused');
      }
      return;
    }

    const played = chosenUci ? this.chess.moveUci(chosenUci) : null;
    if (!played) {
      // Safety fallback if engine returned an illegal move
      const backup = pickEmergencyLocalMove(this.chess);
      if (backup) this.chess.moveUci(backup);
    }

    const lastMove = this.chess.history[this.chess.history.length - 1]?.move;
    this.board.clearArrows();
    this.board.clearHighlights();
    this._syncBoard({ animate: false });
    this._syncGrimoireSparBanner();
    this._saveActiveRun();

    try {
      if (lastMove) {
        const { slides } = this._buildMoveSlides(lastMove, false);
        this.board.animateTransition?.(slides, { duration: 240 });
        if (lastMove.captured) {
          this.board.flashCapture?.(lastMove.to);
        }
      }
    } catch {
      // Never let visual animation errors stall the turn loop
    }

    this._playAudio(
      this.chess.inCheck() ? 'playCheck' : lastMove?.captured ? 'playCapture' : 'playMove'
    );

    if (this.chess.isGameOver()) {
      this._handleGameEnd();
      return;
    }

    this._hideForesightBanner({ keepRevealed: false });
    this.board.setInteractive(true);
    this._syncFooterButtons();
    this._updateTurnUi(false);
    this._primeBaselineEval();
    this._updateThreatArrow();
  }

  _buildGameEndCopy({ kind, reason = null, earnedNoHit = false, moveCount = 1, bossElo, bossStyle = undefined }) {
    const boss = this._getActiveBossMeta(bossElo);
    const effStyle = this._getEffectiveBossStyle(bossStyle);
    const bossTitle = this._formatActiveBossTitle(boss, effStyle);
    const loc = getLocale();
    if (kind === 'victory') {
      const inCrypt = this._isInCryptBattle();
      const moveWord = loc === 'pl'
        ? (moveCount === 1 ? 'ruchu' : 'ruchach')
        : pluralEn(moveCount, 'move', 'moves');
      return {
        boss,
        bossTitle,
        bossStyle: effStyle,
        title: t('splash.triumph'),
        badge: earnedNoHit
          ? t(inCrypt ? 'pm.badgePureTriumph' : 'pm.badgeNoHitTriumph')
          : t('pm.badgeTriumph'),
        tag: earnedNoHit
          ? t(inCrypt ? 'splash.pure' : 'splash.noHit')
          : null,
        summary: t('summary.victory', { boss: bossTitle, elo: boss.elo, moves: moveCount, moveWord })
      };
    }
    if (kind === 'died' && reason === 'resign') {
      return {
        boss,
        bossTitle,
        bossStyle: effStyle,
        title: t('splash.youFell'),
        badge: t('pm.badgeResigned'),
        tag: null,
        summary: t('summary.resign', { boss: bossTitle, elo: boss.elo })
      };
    }
    if (kind === 'died') {
      return {
        boss,
        bossTitle,
        bossStyle: effStyle,
        title: t('splash.youFell'),
        badge: t('pm.badgeCheckmate'),
        tag: null,
        summary: t('summary.checkmateLoss', { boss: bossTitle, elo: boss.elo, moves: moveCount })
      };
    }

    const drawKeyMap = {
      stalemate: 'draw.stalemate',
      repetition: 'draw.repetition',
      'fifty-move': 'draw.fiftyMove',
      insufficient: 'draw.insufficient'
    };
    const drawReasonText = t(drawKeyMap[reason] || 'draw.generic');
    const isStalemate = reason === 'stalemate';
    return {
      boss,
      bossTitle,
      bossStyle: effStyle,
      title: isStalemate ? t('splash.stalemate') : t('splash.draw'),
      badge: isStalemate ? t('pm.badgeStalemate') : t('pm.badgeDraw'),
      tag: null,
      summary: t('summary.draw', { reason: drawReasonText, boss: bossTitle, elo: boss.elo })
    };
  }

  _handleGameEnd() {
    this._flushDirtyPrefs();
    this._hideMissedWinPill();
    this._hidePositionalSlipPill();
    this.board.setInteractive(false);
    this._recordHabitGameEnd();
    const res = this.chess.gameResult();
    const moveCount = Math.max(1, Math.ceil(this.chess.history.length / 2));
    const playerColor = this._getActivePlayerColor();
    const activeElo = this._getActiveBossElo();
    const inCrypt = this._isInCryptBattle();

    if (res.winner === playerColor) {
      if (inCrypt) {
        this._recordCryptVictory();
      } else {
        const eloKey = String(this.prefs.bossElo);
        this.stats.bossKills[eloKey] = (this.stats.bossKills[eloKey] || 0) + 1;
        this._saveStats();
        this._renderStats();
        this._syncCoffeeBannerVisibility();
      }

      this._playAudio('playTriumph');
      const earnedNoHit = inCrypt
        ? isPureCryptVictory({
          judgeReady: this.engine.isJudgeReady(),
          noHitEligible: this.noHitEligible,
          flasksSpent: this.flasksSpent,
          relicsUsed: this.cryptRelicsUsed
        })
        : (this._getActiveDeathMode() === 'blunder' && this.engine.isJudgeReady() && this.noHitEligible && this.flasksSpent === 0);
      this._enterNonBlunderPostMortem({
        kind: 'victory',
        reason: 'checkmate',
        earnedNoHit,
        moveCount,
        bossElo: activeElo
      });
      return;
    }

    if (res.winner && res.winner !== playerColor) {
      this._recordBossDeath();
      this._playAudio('playDefeat');
      this._enterNonBlunderPostMortem({
        kind: 'died',
        reason: 'checkmate',
        earnedNoHit: false,
        moveCount,
        bossElo: activeElo
      });
      return;
    }

    // Draw
    this._enterNonBlunderPostMortem({
      kind: 'draw',
      reason: res.reason || 'draw',
      earnedNoHit: false,
      moveCount,
      bossElo: activeElo
    });
  }

  _handleResign() {
    if (this.overlayActive || this._hasActiveOrPendingPostMortem() || this.chess.isGameOver()) return;
    this._flushDirtyPrefs();
    this._awaitingPlayerMoveJudge = false;
    this._activeJudgeContext = null;
    this._pausedMidJudge = null;
    this.turnToken++;
    this._closeAllInfoPopovers();
    this._clearPendingBossDelay();
    this.engine.cancelAll();
    this._hideMissedWinPill();
    this._hidePositionalSlipPill();
    this.board.setInteractive(false);
    this._recordHabitGameEnd();

    this._recordBossDeath();
    this._playAudio('playDefeat');
    this._enterNonBlunderPostMortem({
      kind: 'died',
      reason: 'resign',
      earnedNoHit: false,
      moveCount: Math.max(1, Math.ceil(this.chess.history.length / 2)),
      bossElo: this._getActiveBossElo()
    });
  }

  _enterMinimalNonBlunderPostMortem(args) {
    const { kind, reason = null, earnedNoHit = false, moveCount = 1, bossElo } = args;
    if (kind === 'died') {
      this.noHitEligible = false;
    }
    const copy = this._buildGameEndCopy({ kind, reason, earnedNoHit, moveCount, bossElo });
    const pgn = this._buildCurrentPgn(copy.bossStyle);
    const currentFen = this.chess.fen();
    const lastLogged = this.moveEvalLog.length > 0
      ? this.moveEvalLog[this.moveEvalLog.length - 1]
      : null;
    this.postMortem = this._buildPostMortemPayload({
      kind,
      badge: copy.badge,
      allowRestart: undefined,
      headline: copy.summary,
      copyText: pgn,
      userStepped: true,
      bossElo: copy.boss.elo,
      bossStyle: copy.bossStyle,
      gameEndCtx: {
        kind,
        reason,
        earnedNoHit,
        moveCount,
        bossElo: copy.boss.elo,
        bossStyle: copy.bossStyle,
        pgn,
        currentFen,
        lastLoggedCp: lastLogged?.currCp ?? null,
        lastLoggedMate: lastLogged?.currMate ?? null,
        finalEval: null
      }
    });
    this._saveActiveRun();
    this._syncReplayVisualState();
    this._updateTurnUi(false);
    this._showSplashOverlay({
      kind,
      title: copy.title,
      tag: copy.tag,
      diagnosis: copy.summary,
      promptKey: 'splash.promptBoardHtml'
    });
  }

  _enterNonBlunderPostMortem(args) {
    if (!this._explainerMod) {
      const myToken = this.turnToken;
      this._pendingPostMortemLoad = true;
      this.board.setInteractive(false);
      this._syncFooterButtons();
      this._loadExplainer()
        .then(() => {
          if (this.turnToken !== myToken || this.postMortem) return;
          this._pendingPostMortemLoad = false;
          this._enterNonBlunderPostMortem(args);
        })
        .catch(() => {
          if (this.turnToken !== myToken || this.postMortem) return;
          this._pendingPostMortemLoad = false;
          this._enterMinimalNonBlunderPostMortem(args);
        });
      return;
    }
    this._pendingPostMortemLoad = false;
    const { kind, reason = null, earnedNoHit = false, moveCount = 1, bossElo } = args;
    if (kind === 'died') {
      this.noHitEligible = false;
    }
    const currentFen = this.chess.fen();
    const lastLogged = this.moveEvalLog.length > 0
      ? this.moveEvalLog[this.moveEvalLog.length - 1]
      : null;
    const resolvedFinalEval = kind === 'victory'
      ? { cp: 1000, mate: 0, checkmate: 'win' }
      : kind === 'died' && reason === 'checkmate'
        ? { cp: -1000, mate: 0, checkmate: 'loss' }
        : kind === 'draw'
          ? { cp: 0, mate: null }
          : (this.lastVitalityEval ?? (lastLogged ? { cp: lastLogged.currCp ?? null, mate: lastLogged.currMate ?? null } : null));

    const res = this._computeGameEndAnalysis({
      kind,
      reason,
      earnedNoHit,
      moveCount,
      bossElo,
      bossStyle: undefined,
      currentFen,
      lastLoggedCp: lastLogged?.currCp ?? null,
      lastLoggedMate: lastLogged?.currMate ?? null,
      finalEval: resolvedFinalEval
    });

    const hasGame = res.gameSteps.length > 0;
    // Start viewing the full game timeline so Victory / Draw / Checkmate / Resign
    // can immediately step through every played move, with Mistakes filter if available.
    const initialSteps = hasGame ? res.gameSteps : (res.hasMistakes ? res.mistakeAnalysis.steps : []);
    const initialStep = initialSteps.length > 0 ? initialSteps.length - 1 : 0;

    this.postMortem = this._buildPostMortemPayload({
      kind,
      badge: res.badge,
      allowRestart: undefined,
      isMistakeReview: res.hasMistakes,
      mistakesCount: res.mistakeAnalysis?.mistakesCount || 0,
      headline: res.summary,
      copyText: res.copyText,
      primarySteps: res.hasMistakes ? res.mistakeAnalysis.steps : [],
      gameSteps: res.gameSteps,
      primaryLabel: res.hasMistakes ? t('pm.mistakesCount', { n: res.mistakeAnalysis.mistakesCount }) : null,
      viewingGame: hasGame,
      steps: initialSteps,
      startStepIndex: initialStep,
      stepIndex: initialStep,
      userStepped: true,
      bossElo: res.boss.elo,
      bossStyle: res.bossStyle,
      gameEndCtx: {
        kind,
        reason,
        earnedNoHit,
        moveCount,
        bossElo: res.boss.elo,
        bossStyle: res.bossStyle,
        pgn: res.pgn,
        currentFen,
        lastLoggedCp: lastLogged?.currCp ?? null,
        lastLoggedMate: lastLogged?.currMate ?? null,
        finalEval: res.finalEval
      }
    });
    this._saveActiveRun();

    this._syncReplayVisualState();
    this._updateTurnUi(false);
    this._showSplashOverlay({
      kind,
      title: res.title,
      tag: res.tag,
      diagnosis: res.summary,
      promptKey: 'splash.promptBoardHtml'
    });
  }

  _prepareUndoState({ exitPostMortem = false } = {}) {
    this._awaitingPlayerMoveJudge = false;
    this._activeJudgeContext = null;
    this._pausedMidJudge = null;
    this.turnToken++;
    this._closeAllInfoPopovers();
    this._clearPendingBossDelay();
    this.engine.cancelAll();
    this._hideMissedWinPill();
    this._hidePositionalSlipPill();
    this._clearBossStagger();
    this._clearDreadBellAlert();
    this._hideRiposteCue();
    this._clearGrimoireFeedback();
    this._hideForesightBanner({ keepRevealed: false });
    if (exitPostMortem) {
      this._exitPostMortem();
    }
    this._consumeFlask();
  }

  _finalizeUndoState(playerColor, { animateUndone = null } = {}) {
    this.moveEvalLog = this.moveEvalLog.filter((e) => e.plyIndex <= this.chess.history.length);
    this.deepLostStreak = 0;
    this.bleedOutContinued = false;
    const prevLogEval = this.moveEvalLog.length > 0 ? this.moveEvalLog[this.moveEvalLog.length - 1] : null;
    this._updateVitalityBar(prevLogEval ? { cp: prevLogEval.currCp ?? null, mate: prevLogEval.currMate ?? null } : null);

    this.noHitEligible = false;
    this.cleanMoves = 0;
    this.focusCensorStreak = 0;
    this.evalBeforeBossMove = (prevLogEval && prevLogEval.plyIndex === this.chess.history.length - 1)
      ? { cp: prevLogEval.currCp ?? null, mate: prevLogEval.currMate ?? null, ply: prevLogEval.plyIndex }
      : (this.chess.history.length === 1 && this.chess.startFen === START_FEN ? { cp: 0, mate: null, ply: 0 } : null);
    this.staggerEvaluatedPly = -1;
    this.dreadBellEvaluatedPly = -1;
    this.bossStaggerPreWin = null;
    this.baselineFen = null;
    this.baselinePromise = null;

    this.board.clearArrows();
    this.board.clearHighlights();
    this._syncBoard();
    this._syncGrimoireSparBanner();
    this._saveActiveRun();

    if (animateUndone) {
      try {
        const { slides, restoredSqs } = this._buildMoveSlides(animateUndone, true);
        this.board.animateTransition?.(slides, { duration: 240, restoredSqs });
        this.board.flashSquare?.(animateUndone.from);
      } catch {
        // Never let visual animation errors stall rollback
      }
      this._playAudio('playRollback');
    }

    if (this.chess.turn !== playerColor) {
      this.board.setInteractive(false);
      this._renderStats();
      this._updateTurnUi(false);
      this._triggerBossTurn();
    } else {
      this.board.setInteractive(true);
      this._renderStats();
      this._updateTurnUi(false);
      this._primeBaselineEval();
      this._updateThreatArrow();
    }
  }

  _handleUndoFromDeath() {
    if (!this.postMortem?.allowUndo || !this._hasFlaskAvailable()) return;
    const pm = this.postMortem;
    const historyLenAtMissed = pm.historyLenAtMissed ?? null;
    const activeStep = pm.isMistakeReview ? pm.steps[pm.stepIndex] : null;
    const rewindToPly = pm.isMistakeReview ? (activeStep?.rewindToPly ?? null) : null;
    if (pm.isMistakeReview && rewindToPly === null) return;

    this._prepareUndoState({ exitPostMortem: true });

    const playerColor = this._getActivePlayerColor();
    const minDecisionPly = getMinPlayerDecisionPly(this.chess.startFen, playerColor);

    let undone = null;
    if (rewindToPly !== null && this.chess.history.length > rewindToPly) {
      // Rewind back to just before the chosen turning-point leak (clamped to first player decision ply)
      const safeTarget = Math.max(minDecisionPly, rewindToPly);
      while (this.chess.history.length > safeTarget) {
        undone = this.chess.undo();
      }
    } else {
      // If rolling back from a non-lethal Souls missed-win inspect after Boss already replied, undo Boss reply too
      if (historyLenAtMissed !== null && this.chess.history.length > historyLenAtMissed) {
        while (this.chess.history.length > historyLenAtMissed) {
          this.chess.undo();
        }
      }
      // Step back 1 ply (the player's move) without stepping before first player decision ply
      if (this.chess.history.length > minDecisionPly) {
        undone = this.chess.undo();
      }
    }

    this._finalizeUndoState(playerColor, { animateUndone: undone });
  }

  _handleManualUndo() {
    if (!this._canManualUndo()) return;
    this._prepareUndoState();

    const playerColor = this._getActivePlayerColor();
    const minDecisionPly = getMinPlayerDecisionPly(this.chess.startFen, playerColor);

    // Undo back to player's turn without stepping past first player decision ply
    if (this.chess.turn === playerColor) {
      // Boss already replied -> undo Boss + Player (2 plies)
      if (this.chess.history.length > minDecisionPly) this.chess.undo();
      if (this.chess.history.length > minDecisionPly) this.chess.undo();
    } else {
      // Boss was thinking -> undo Player's move (1 ply)
      if (this.chess.history.length > minDecisionPly) this.chess.undo();
    }

    this._finalizeUndoState(playerColor);
  }

  _showSplashOverlay({ kind, title, diagnosis, tag = null, promptKey = 'splash.promptBoardHtml', prompt = '' }) {
    clearTimeout(this.splashDismissTimer);
    this._closeAllInfoPopovers();
    this.overlayActive = true;
    this.overlayPromptKey = promptKey || 'splash.promptBoardHtml';
    this.splashShownAt = performance.now();
    this.lastOverlayKind = kind;
    this.board.setInteractive(false);
    if (this.dom.appShell) this.dom.appShell.inert = true;

    this.dom.soulsOverlay.classList.remove('hidden', 'dismissing', 'state-died', 'state-victory', 'state-draw', 'state-missed');
    this.dom.soulsOverlay.classList.add(`state-${kind}`);

    this.dom.overlayTitle.textContent = title;
    this.dom.overlayDiagnosis.textContent = diagnosis || '';
    this.dom.overlayPrompt.innerHTML = prompt || t(this.overlayPromptKey);
    if (tag) {
      this.dom.overlayTag.textContent = tag;
      this.dom.overlayTag.classList.remove('hidden');
    } else {
      this.dom.overlayTag.classList.add('hidden');
    }

    this.dom.btnUndo.disabled = true;
    this.dom.btnResign.disabled = true;
    if (this.dom.btnForesight) this.dom.btnForesight.disabled = true;
    this._hidePositionalSlipPill();
    this._clearBossStagger();
    this._clearDreadBellAlert();
    this._hideRiposteCue();
    this._clearGrimoireFeedback();
    this._hideForesightBanner({ keepRevealed: false });
    if (document.activeElement && document.activeElement !== document.body) {
      document.activeElement.blur();
    }
  }

  _dismissSplashToPostMortem() {
    if (!this.overlayActive) return;
    // Brief guard so releasing a mouse drag right as YOU FELL appears won't accidentally skip it
    if (performance.now() - this.splashShownAt < 320) return;

    this.overlayActive = false;
    if (this.dom.appShell) this.dom.appShell.inert = false;
    this.dom.soulsOverlay.classList.add('dismissing');

    clearTimeout(this.splashDismissTimer);
    this.splashDismissTimer = setTimeout(() => {
      this.dom.soulsOverlay.classList.add('hidden');
      this.dom.soulsOverlay.classList.remove('dismissing');
    }, 190);

    if (!this.postMortem) return;

    const pm = this.postMortem;
    if (pm.steps.length > 0) {
      pm.stepIndex = Math.max(0, Math.min(pm.startStepIndex ?? 0, pm.steps.length - 1));
    }
    this.dom.statusFooter.classList.add('hidden');
    this.dom.postMortemPanel.classList.remove('hidden');
    this._renderPostMortemPanel();

    if (pm.steps.length > 0) {
      this._renderPostMortemBoardStep(pm.stepIndex, { animate: false, sound: false });
      if (pm.isBlunder && !pm.viewingGame && !pm.viewingAlt) {
        if (pm.isMultiMoveTactic && !pm.autoPlayedOnce && pm.steps.length > pm.startStepIndex + 1) {
          if (this._startPostMortemAutoplay(520, { stopAtPayoff: true, stepDelayMs: 950 })) {
            pm.autoPlayedOnce = true;
          }
        }
      } else if (pm.stepsExpanded && !pm.viewingGame && !pm.isMistakeReview && pm.steps.length > pm.startStepIndex + 1) {
        this._startPostMortemAutoplay(500);
      }
    }
  }

  _syncReplayVisualState() {
    const frame = this.dom.boardFrame;
    const banner = this.dom.replayBanner;
    const bannerText = this.dom.replayBannerText;
    const shell = this.dom.appShell;
    if (!frame || !banner || !bannerText) return;

    const pm = this.postMortem;
    frame.classList.remove('replay-active', 'replay-crimson', 'replay-gold', 'replay-slate');
    if (shell) shell.classList.toggle('replay-mode', Boolean(pm));
    if (this._isInCryptBattle()) {
      this._renderBattleRelics();
    }

    if (!pm) {
      banner.classList.add('hidden');
      return;
    }

    frame.classList.add('replay-active');
    banner.classList.remove('hidden');

    let theme = 'replay-slate';
    let label = t('replay.fullGame');

    if (pm.isBlunder && !pm.viewingGame && !pm.viewingAlt) {
      theme = 'replay-crimson';
      label = t('replay.blunder');
    } else if (pm.isBlunder && !pm.viewingGame && pm.viewingAlt) {
      theme = 'replay-gold';
      label = t('replay.bestLine');
    } else if (pm.isBleedOut) {
      theme = 'replay-crimson';
      label = pm.viewingGame ? t('replay.bleedGame') : t('replay.bleedMistakes');
    } else if (pm.isMissedWin && !pm.viewingGame) {
      theme = 'replay-gold';
      label = pm.viewingAlt ? t('replay.compareMove') : t('replay.missedWin');
    } else if (pm.kind === 'victory') {
      theme = 'replay-gold';
      label = t('replay.victory');
    } else if (!pm.viewingGame && pm.isMistakeReview) {
      theme = 'replay-crimson';
      label = t('replay.keyMistakes');
    } else {
      theme = 'replay-slate';
      label = t('replay.fullGame');
    }

    frame.classList.add(theme);
    bannerText.textContent = label;
  }

  _exitPostMortem() {
    clearTimeout(this.splashDismissTimer);
    clearTimeout(this.copyResetTimer);
    if (this.postMortem) {
      this._stopPostMortemAutoplay();
    }
    this.postMortem = null;
    this._pendingPostMortemSnapshot = null;
    this._pendingPostMortemLoad = false;
    this.replayVitalityEval = null;
    this.overlayActive = false;
    if (this.dom.appShell) this.dom.appShell.inert = false;

    this.dom.soulsOverlay.classList.add('hidden');
    this.dom.soulsOverlay.classList.remove('dismissing');
    this.dom.postMortemPanel.classList.add('hidden');
    this.dom.postMortemPanel.classList.remove('is-restored');
    this.dom.statusFooter.classList.remove('hidden');
    this.dom.btnPmCopy.classList.remove('copied');
    this.dom.btnPmCopyLabel.textContent = t('pm.copy');
    if (this.dom.btnPmCopyExt) this.dom.btnPmCopyExt.textContent = t('pm.copyExtAnalysis');
    if (this.dom.pmReplayCollapse) {
      this.dom.pmReplayCollapse.classList.remove('is-collapsed');
      this.dom.pmReplayCollapse.inert = false;
    }
    if (this.dom.pmCompactBeat) {
      this.dom.pmCompactBeat.classList.add('hidden');
    }
    if (this.dom.btnPmToggleSteps) {
      this.dom.btnPmToggleSteps.classList.add('hidden');
      this.dom.btnPmToggleSteps.setAttribute('aria-expanded', 'false');
    }
    this._syncReplayVisualState();
    this._updateVitalityBar(this.lastVitalityEval);
    this._syncGrimoireSparBanner();
  }

  _setPostMortemStepsExpanded(expanded) {
    const pm = this.postMortem;
    if (!pm) return;
    pm.stepsExpanded = Boolean(expanded);
    if (!pm.stepsExpanded) {
      this._stopPostMortemAutoplay();
    }
    this._renderPostMortemPanel();
    this._saveActiveRun();
  }

  _togglePostMortemSteps() {
    const pm = this.postMortem;
    if (!pm) return;
    this._setPostMortemStepsExpanded(!pm.stepsExpanded);
  }

  _rebuildOpenPostMortem({ resetExpandedForMode = false } = {}) {
    const pm = this.postMortem;
    if (!pm) return;

    const explainer = this._explainerMod;
    if (!explainer) return;
    const displayMode = this.prefs.displayMode;
    const locale = this.prefs.locale;
    const prevStepIndex = pm.stepIndex;
    const prevViewingAlt = pm.viewingAlt;
    const prevViewingGame = pm.viewingGame;

    const playerColor = this._getActivePlayerColor();

    if (pm.isBlunder && pm.blunderCtx) {
      const { played, moveNumber, fenBefore, fenAfter, verdict, bossElo, bossStyle } = pm.blunderCtx;
      const boss = this._getActiveBossMeta(bossElo);
      const effStyle = this._getEffectiveBossStyle(bossStyle);
      const bossTitle = this._formatActiveBossTitle(boss, effStyle);
      const pgn = this._buildCurrentPgn(effStyle);
      pm.blunderCtx.pgn = pgn;
      const updated = explainer.analyzeBlunder({
        fenBefore,
        fenAfter,
        playedMove: played,
        moveNumber,
        verdict,
        punishPv: verdict.punishPv,
        missedBestPv: verdict.missedBestPv,
        pgn,
        bossName: bossTitle,
        bossElo: boss.elo,
        displayMode,
        locale
      });
      const blunderLogEntry = this._buildBlunderLogEntry({
        moveNumber,
        played,
        fenBefore,
        fenAfter,
        verdict
      });
      pm.badge = pm.isHeavyHit ? t('pm.badgeHeavyHit') : updated.badge;
      pm.headline = updated.headline;
      pm.bestLabel = updated.bestLabel;
      pm.bestPrincipleTag = updated.bestPrincipleTag || null;
      pm.evalBadge = updated.evalBadge;
      pm.copyText = updated.copyText;
      pm.primarySteps = updated.steps;
      pm.altSteps = updated.altSteps;
      pm.primaryLabel = updated.primaryLabel;
      pm.altLabel = updated.altLabel;
      pm.isMultiMoveTactic = Boolean(updated.isMultiMoveTactic);
      pm.payoffStepIndex = updated.payoffStepIndex ?? Math.max(0, updated.steps.length - 1);
      pm.gameSteps = explainer.buildGameHistorySteps({
        chess: this.chess,
        moveEvalLog: [...this.moveEvalLog, blunderLogEntry],
        playerColor,
        finalEval: { cp: verdict.currCp ?? null, mate: verdict.currMate ?? null },
        displayMode,
        locale
      });
    } else if (pm.isMissedWin && pm.blunderCtx) {
      const { played, moveNumber, fenBefore, fenAfter, verdict, bossElo, bossStyle } = pm.blunderCtx;
      const boss = this._getActiveBossMeta(bossElo);
      const effStyle = this._getEffectiveBossStyle(bossStyle);
      const bossTitle = this._formatActiveBossTitle(boss, effStyle);
      const pgn = this._buildCurrentPgn(effStyle);
      pm.blunderCtx.pgn = pgn;
      const updated = explainer.analyzeMissedWin({
        fenBefore,
        fenAfter,
        playedMove: played,
        moveNumber,
        verdict,
        missedBestPv: verdict.missedBestPv,
        punishPv: verdict.punishPv,
        pgn,
        bossName: bossTitle,
        bossElo: boss.elo,
        displayMode,
        locale
      });
      pm.badge = pm.isHeavyHit ? t('pm.badgeHeavyHit') : updated.badge;
      pm.headline = updated.headline;
      pm.bestLabel = updated.bestLabel;
      pm.bestPrincipleTag = updated.bestPrincipleTag || null;
      pm.evalBadge = updated.evalBadge;
      pm.copyText = updated.copyText;
      pm.primarySteps = updated.steps;
      pm.altSteps = updated.altSteps;
      pm.primaryLabel = updated.primaryLabel;
      pm.altLabel = updated.altLabel;
      pm.gameSteps = explainer.buildGameHistorySteps({
        chess: this.chess,
        moveEvalLog: this.moveEvalLog,
        playerColor,
        finalEval: this.lastVitalityEval ?? { cp: verdict.currCp ?? null, mate: verdict.currMate ?? null },
        displayMode,
        locale
      });
    } else if (pm.bleedCtx) {
      const { currentFen, currentCp, currentMate, bossElo, bossStyle, finalEval } = pm.bleedCtx;
      const boss = this._getActiveBossMeta(bossElo);
      const effStyle = this._getEffectiveBossStyle(bossStyle);
      const bossTitle = this._formatActiveBossTitle(boss, effStyle);
      const pgn = this._buildCurrentPgn(effStyle);
      pm.bleedCtx.pgn = pgn;
      const updated = explainer.analyzeBleedOut({
        moveEvalLog: this.moveEvalLog,
        currentFen,
        currentCp,
        currentMate,
        pgn,
        bossName: bossTitle,
        bossElo: boss.elo,
        playerColor,
        badge: t('pm.badgeBledOut'),
        isBleedOut: true,
        displayMode,
        locale
      });
      pm.badge = pm.isHeavyHit ? t('pm.badgeHeavyHit') : updated.badge;
      pm.headline = updated.headline;
      pm.evalBadge = updated.evalBadge;
      pm.copyText = updated.copyText;
      pm.primarySteps = updated.steps;
      pm.mistakesCount = updated.mistakesCount;
      pm.primaryLabel = updated.mistakesCount > 0 ? t('pm.mistakesCount', { n: updated.mistakesCount }) : null;
      pm.gameSteps = explainer.buildGameHistorySteps({
        chess: this.chess,
        moveEvalLog: this.moveEvalLog,
        mistakePlies: updated.mistakePlies,
        playerColor,
        finalEval,
        displayMode,
        locale
      });
    } else if (pm.gameEndCtx) {
      const res = this._computeGameEndAnalysis(pm.gameEndCtx);
      pm.gameEndCtx.pgn = res.pgn;
      pm.badge = res.badge;
      pm.headline = res.summary;
      pm.copyText = res.copyText;
      pm.primarySteps = res.hasMistakes ? res.mistakeAnalysis.steps : [];
      pm.mistakesCount = res.mistakeAnalysis?.mistakesCount || 0;
      pm.primaryLabel = res.hasMistakes ? t('pm.mistakesCount', { n: res.mistakeAnalysis.mistakesCount }) : null;
      pm.gameSteps = res.gameSteps;
      if (this.overlayActive) {
        this.dom.overlayTitle.textContent = res.title;
        if (res.tag) {
          this.dom.overlayTag.textContent = res.tag;
          this.dom.overlayTag.classList.remove('hidden');
        }
      }
    }

    pm.viewingGame = Boolean(prevViewingGame && pm.gameSteps?.length > 0);
    pm.viewingAlt = Boolean(!pm.viewingGame && prevViewingAlt && pm.altSteps?.length > 1);
    pm.steps = pm.viewingGame
      ? pm.gameSteps
      : (pm.viewingAlt ? pm.altSteps : pm.primarySteps);
    pm.stepIndex = Math.max(0, Math.min(prevStepIndex, Math.max(0, pm.steps.length - 1)));

    if (resetExpandedForMode) {
      if (displayMode === 'simple') {
        pm.stepsExpanded = false;
        this._stopPostMortemAutoplay();
      } else {
        pm.stepsExpanded = true;
      }
    }

    if (this.overlayActive) {
      if (pm.isBlunder || pm.isBleedOut) {
        this.dom.overlayTitle.textContent = pm.isHeavyHit ? t('splash.heavyHit') : t('splash.youFell');
        if (pm.isBleedOut) {
          this.dom.overlayTag.textContent = t('splash.bledOut');
        } else if (pm.isHeavyHit) {
          this.dom.overlayTag.textContent = t('splash.heavyHitTag');
        }
      }
      this.dom.overlayDiagnosis.textContent = pm.headline;
      this.dom.overlayPrompt.innerHTML = t(this.overlayPromptKey || 'splash.promptBoardHtml');
      if (pm.steps.length > 0) {
        this._renderPostMortemBoardStep(pm.stepIndex, { animate: false, sound: false });
      }
    } else {
      this._renderPostMortemPanel();
      if (pm.steps.length > 0) {
        this._renderPostMortemBoardStep(pm.stepIndex, { animate: false, sound: false });
      }
    }
    this._updateVitalityBar(this.replayVitalityEval ?? this.lastVitalityEval, { isReplayPreview: true });
  }

  _isCompactSimpleBeatActive(pm) {
    return Boolean(
      pm &&
      this._isSimpleMode() &&
      !pm.stepsExpanded &&
      pm.isBlunder &&
      pm.isMultiMoveTactic &&
      !pm.viewingGame &&
      !pm.viewingAlt &&
      pm.steps?.length > (pm.startStepIndex ?? 0) + 1
    );
  }

  _canAutoplayPostMortem(pm) {
    if (!pm || !pm.steps?.length) return false;
    if (pm.viewingGame) return pm.steps.length > 1;
    if (pm.isMistakeReview) return false;
    return pm.steps.length > (pm.startStepIndex ?? 0) + 1;
  }

  _handlePostMortemGameToggle() {
    const pm = this.postMortem;
    if (!pm || !pm.gameSteps?.length || !pm.primarySteps?.length) return;
    this._stopPostMortemAutoplay();

    if (pm.viewingGame) {
      // Switch from Full Game to primary analysis / Mistakes filter
      const currentGameStep = pm.steps[pm.stepIndex] || null;
      pm.viewingGame = false;
      pm.viewingAlt = false;
      pm.steps = pm.primarySteps;
      let defaultIdx = pm.isMistakeReview
        ? this._getDefaultBleedOutStepIndex(pm.primarySteps)
        : (pm.isMissedWin ? 0 : 1);
      if (pm.isMistakeReview && currentGameStep && Number.isFinite(currentGameStep.ply)) {
        const matchIdx = pm.primarySteps.findIndex(
          (s) => !s.isCurrentPos && s.rewindToPly === currentGameStep.ply - 1
        );
        if (matchIdx >= 0) defaultIdx = matchIdx;
      }
      pm.startStepIndex = Math.min(defaultIdx, Math.max(0, pm.steps.length - 1));
      pm.stepIndex = pm.startStepIndex;
      pm.userStepped = true;
      this._renderPostMortemPanel();
      this._renderPostMortemBoardStep(pm.stepIndex, { animate: false, sound: false });
      this._updateTurnUi(false);
      return;
    }

    // Switch into Full Game playback; if currently on a Mistake chip, land right on that ply!
    const currentStep = pm.steps[pm.stepIndex] || null;
    let targetPly = pm.isBleedOut
      ? this._getDefaultBleedOutStepIndex(pm.gameSteps)
      : pm.gameSteps.length - 1;
    if (pm.isMistakeReview && currentStep && !currentStep.isCurrentPos && Number.isFinite(currentStep.rewindToPly)) {
      targetPly = Math.max(0, Math.min(pm.gameSteps.length - 1, currentStep.rewindToPly + 1));
    }

    pm.viewingGame = true;
    pm.viewingAlt = false;
    pm.steps = pm.gameSteps;
    pm.startStepIndex = targetPly;
    pm.stepIndex = targetPly;
    pm.userStepped = true;
    this._renderPostMortemPanel();
    this._renderPostMortemBoardStep(targetPly, { animate: false, sound: false });
    this._updateTurnUi(false);
  }

  _handlePostMortemLineToggle() {
    const pm = this.postMortem;
    if (!pm) return;
    this._stopPostMortemAutoplay();

    if (pm.altSteps && pm.altSteps.length > 1) {
      pm.viewingGame = false;
      pm.viewingAlt = !pm.viewingAlt;
      pm.steps = pm.viewingAlt ? pm.altSteps : pm.primarySteps;
      // Best line / Missed Win primary starts at Step 0 (Before); Punishment / Compare starts at Step 1 (Played move)
      const isShowingBest = (pm.isMissedWin && !pm.viewingAlt) || (!pm.isMissedWin && pm.viewingAlt);
      pm.startStepIndex = isShowingBest ? 0 : 1;
      pm.stepIndex = pm.startStepIndex;
      pm.userStepped = true;
      if (isShowingBest && this._isSimpleMode() && !pm.stepsExpanded) {
        pm.stepsExpanded = true;
      }
      this._renderPostMortemPanel();
      this._renderPostMortemBoardStep(pm.startStepIndex, { animate: false, sound: false });
      this._updateTurnUi(false);
      if (isShowingBest && pm.stepsExpanded && pm.steps.length > 1) {
        this._startPostMortemAutoplay(420);
      }
      return;
    }

    if (pm.steps.length > 0) {
      const target = (pm.stepIndex === 0 && pm.startStepIndex > 0) ? pm.startStepIndex : 0;
      this._goToPostMortemStep(target);
    }
  }

  _getDisplayedPostMortemHeadline(pm) {
    if (!pm) return '';
    if (this._isSimpleMode() && !pm.viewingGame) {
      if (pm.isBlunder) {
        if (pm.viewingAlt) {
          return pm.stepIndex === 0
            ? t('pm.simpleHeadlineBeforeAlt')
            : t('pm.simpleHeadlinePlayingAlt');
        }
        if (pm.stepIndex === 0 && pm.bestLabel) {
          return t('pm.simpleHeadlineBeforeBest');
        }
      } else if (pm.isMissedWin && pm.viewingAlt) {
        return t('pm.simpleHeadlineCompare');
      }
    }
    return pm.headline;
  }

  _renderPostMortemPanel() {
    const pm = this.postMortem;
    if (!pm) return;

    const isSimple = this._isSimpleMode();
    const panel = this.dom.postMortemPanel;
    const visualKind = (!pm.isMissedWin && !pm.viewingGame && pm.viewingAlt) ? 'missed' : pm.kind;
    panel.classList.remove('state-died', 'state-victory', 'state-draw', 'state-missed');
    panel.classList.add(`state-${visualKind}`);

    const showGameBadge = pm.viewingGame && (pm.isBlunder || pm.isMissedWin);
    this.dom.pmBadge.textContent = showGameBadge
      ? t('pm.badgeGameLog')
      : (!pm.isMissedWin && !pm.viewingGame && pm.viewingAlt)
        ? (isSimple ? t('pm.badgeBetterMove') : t('pm.badgeBestLine'))
        : pm.badge;
    this.dom.pmHeadline.textContent = this._getDisplayedPostMortemHeadline(pm);

    if (!isSimple && pm.evalBadge) {
      this.dom.pmEval.textContent = pm.evalBadge;
      this.dom.pmEval.classList.remove('hidden');
    } else {
      this.dom.pmEval.classList.add('hidden');
    }

    const hasAlt = Boolean(!pm.viewingGame && pm.altSteps && pm.altSteps.length > 1);
    const bestWithTag = pm.bestLabel
      ? (pm.bestPrincipleTag ? `${pm.bestLabel} · ${pm.bestPrincipleTag}` : pm.bestLabel)
      : null;
    let isBackToPunishBtn = false;
    if (hasAlt) {
      if (pm.viewingAlt) {
        this.dom.pmBestHint.textContent = `◂ ${pm.primaryLabel || t('pm.back')}`;
        this.dom.pmBestHint.title = t('pm.switchPrimaryTitle');
        isBackToPunishBtn = Boolean(pm.isBlunder);
      } else if (pm.isMissedWin) {
        this.dom.pmBestHint.textContent = pm.altLabel || (isSimple ? t('pm.yourMove') : t('pm.compareMove'));
        this.dom.pmBestHint.title = t('pm.compareTitle');
      } else {
        this.dom.pmBestHint.textContent = isSimple
          ? (pm.bestPrincipleTag ? t('pm.betterMoveBtnTag', { tag: pm.bestPrincipleTag }) : t('pm.betterMoveBtn'))
          : (bestWithTag ? t('pm.bestMoveBtn', { best: bestWithTag }) : t('pm.playBestLineBtn'));
        this.dom.pmBestHint.title = t('pm.watchBestTitle');
      }
      this.dom.pmBestHint.classList.remove('hidden');
    } else if (!pm.viewingGame && pm.bestLabel && !pm.isMissedWin) {
      if (isSimple) {
        isBackToPunishBtn = pm.stepIndex === 0;
        this.dom.pmBestHint.textContent = isBackToPunishBtn
          ? t('pm.backToPunish')
          : (pm.bestPrincipleTag ? t('pm.showBetterWithTag', { tag: pm.bestPrincipleTag }) : t('pm.showBetterMove'));
        this.dom.pmBestHint.title = isBackToPunishBtn ? t('pm.showPunishTitle') : t('pm.showBetterTitle');
      } else {
        this.dom.pmBestHint.textContent = t('pm.bestStaticBtn', { best: bestWithTag });
        this.dom.pmBestHint.title = t('pm.bestStaticTitle');
      }
      this.dom.pmBestHint.classList.remove('hidden');
    } else {
      this.dom.pmBestHint.classList.add('hidden');
    }
    this.dom.pmBestHint.classList.toggle('is-back-punish', isBackToPunishBtn);

    this._syncReplayVisualState();

    const hasReplay = pm.steps.length > 0;
    const isExpanded = !isSimple || Boolean(pm.stepsExpanded);
    const canToggleGame = Boolean(pm.gameSteps?.length > 1 && pm.primarySteps?.length > 0);
    if (canToggleGame && (isExpanded || pm.viewingGame)) {
      const movePlies = Math.max(0, pm.gameSteps.length - 1);
      const moveCount = Math.max(1, Math.ceil(movePlies / 2));
      if (pm.viewingGame) {
        if (pm.isMistakeReview) {
          this.dom.pmGameToggle.textContent = pm.mistakesCount > 0
            ? t('pm.mistakesCount', { n: pm.mistakesCount })
            : t('pm.mistakes');
          this.dom.pmGameToggle.title = t('pm.filterMistakesTitle');
        } else {
          const backLabel = pm.primaryLabel || t('pm.analysis');
          this.dom.pmGameToggle.textContent = `◂ ${backLabel}`;
          this.dom.pmGameToggle.title = t('pm.returnToTitle', { label: backLabel });
        }
      } else {
        const countLabel = isSimple ? moveCount : movePlies;
        this.dom.pmGameToggle.textContent = pm.isMistakeReview
          ? t('pm.fullGameCount', { n: countLabel })
          : t('pm.gameCount', { n: countLabel });
        this.dom.pmGameToggle.title = t('pm.browseGameTitle');
      }
      this.dom.pmGameToggle.classList.remove('hidden');
    } else {
      this.dom.pmGameToggle.classList.add('hidden');
    }

    if (this.dom.btnPmToggleSteps) {
      const showStepsToggle = isSimple && hasReplay;
      this.dom.btnPmToggleSteps.classList.toggle('hidden', !showStepsToggle);
      this.dom.btnPmToggleSteps.setAttribute('aria-expanded', String(isExpanded));
      if (this.dom.btnPmToggleStepsLabel) {
        this.dom.btnPmToggleStepsLabel.textContent = isExpanded ? t('pm.hideSteps') : t('pm.showSteps');
      }
    }

    const activeStep = pm.steps[pm.stepIndex] || null;
    const showRestart = pm.allowRestart !== undefined ? Boolean(pm.allowRestart) : !pm.allowResume;
    const hasResume = Boolean(pm.allowResume);
    const hasRollback = Boolean(pm.allowUndo);
    const hasCryptMap = Boolean(this.dom.btnPmCryptMap && this._isInCryptBattle());
    this.dom.btnPmResume.classList.toggle('hidden', !hasResume);
    this.dom.btnPmResume.classList.toggle('pm-btn-heavy-hit', Boolean(pm.isHeavyHit));
    this.dom.btnPmResume.title = pm.isHeavyHit ? t('pm.takeTheHitTitle') : t('pm.continueTitle');
    if (this.dom.btnPmResumeLabel) {
      this.dom.btnPmResumeLabel.textContent = pm.isHeavyHit ? t('pm.takeTheHit') : t('pm.continue');
    }
    this.dom.btnPmRollback.classList.toggle('hidden', !hasRollback);
    this.dom.btnPmRollback.classList.toggle('is-optional', hasResume);
    this.dom.btnPmRestart.classList.toggle('hidden', !showRestart);
    this.dom.btnPmRestartLabel.textContent = pm.kind === 'victory' ? t('pm.fightAgain') : t('pm.restart');
    if (this.dom.btnPmCryptMap) {
      this.dom.btnPmCryptMap.classList.toggle('hidden', !hasCryptMap);
      if (this.dom.btnPmCryptMapLabel) {
        this.dom.btnPmCryptMapLabel.textContent = t('pm.cryptMap');
      }
    }
    if (this.dom.pmActions) {
      const visibleBtnCount = 1 + Number(hasResume) + Number(hasRollback) + Number(showRestart) + Number(hasCryptMap);
      this.dom.pmActions.dataset.btnCount = String(visibleBtnCount);
      this.dom.pmActions.classList.toggle('has-resume', hasResume);
      this.dom.pmActions.classList.toggle('has-rollback', hasRollback);
      this.dom.pmActions.classList.toggle('has-restart', showRestart);
      this.dom.pmActions.classList.toggle('has-crypt-map', hasCryptMap);
      this.dom.pmActions.classList.toggle('is-heavy-hit', Boolean(pm.isHeavyHit));
    }
    this._syncPostMortemRollbackUi(pm, activeStep);
    const isTactical = pm.isBlunder || pm.isMissedWin || pm.isMistakeReview;
    if (!this.dom.btnPmCopy.classList.contains('copied')) {
      this.dom.btnPmCopyLabel.textContent = t('pm.copy');
      if (this.dom.btnPmCopyExt) {
        this.dom.btnPmCopyExt.textContent = isTactical ? t('pm.copyExtAnalysis') : t('pm.copyExtNotation');
      }
    } else {
      this.dom.btnPmCopyLabel.textContent = t('pm.copied');
      if (this.dom.btnPmCopyExt) {
        this.dom.btnPmCopyExt.textContent = '';
      }
    }

    this.dom.pmReplaySection.classList.toggle('hidden', !hasReplay);
    if (this.dom.pmReplayCollapse) {
      this.dom.pmReplayCollapse.classList.toggle('hidden', !hasReplay);
      const collapsed = hasReplay && !isExpanded;
      this.dom.pmReplayCollapse.classList.toggle('is-collapsed', collapsed);
      this.dom.pmReplayCollapse.inert = collapsed;
    }
    if (this.dom.pmCompactBeat) {
      this.dom.pmCompactBeat.classList.toggle('hidden', !this._isCompactSimpleBeatActive(pm));
    }
    this.dom.btnPmPlay.classList.toggle('hidden', !this._canAutoplayPostMortem(pm));

    if (hasReplay) {
      const frag = document.createDocumentFragment();
      for (const step of pm.steps) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.role = 'tab';
        chip.className = `pm-chip chip-${step.kind}`;
        chip.dataset.step = String(step.index);
        chip.textContent = step.chipLabel;
        chip.setAttribute('aria-selected', String(step.index === pm.stepIndex));
        if (step.index === pm.stepIndex) chip.classList.add('active');
        chip.addEventListener('click', () => this._goToPostMortemStep(step.index));
        frag.appendChild(chip);
      }
      this.dom.pmChips.replaceChildren(frag);
      this._syncPostMortemStepUi();
    }
  }

  _syncPostMortemRollbackUi(pm, step = null) {
    const hasFlask = this._hasFlaskAvailable();
    const hasValidTarget = !pm.isMistakeReview || (step?.rewindToPly !== null && step?.rewindToPly !== undefined);
    const canRollbackNow = Boolean(pm.allowUndo && hasFlask && hasValidTarget);

    this.dom.btnPmRollback.disabled = !canRollbackNow;
    this.dom.btnPmRollback.title = !hasFlask
      ? t('pm.rollbackNoChargeTitle')
      : !hasValidTarget
        ? t('pm.rollbackNoTargetTitle')
        : (pm.isMistakeReview && step?.rewindMoveNumber)
          ? t('pm.rollbackToMoveTitle', { move: step.rewindMoveNumber })
          : t('pm.rollbackDefaultTitle');
    if (this.dom.btnPmRollbackLabel) {
      this.dom.btnPmRollbackLabel.textContent = this._formatRollbackLabel(pm, step);
    }
    // Keep Restart restrained when Rollback or Continue is usable; promote to primary only when stuck or on game end
    const promoteRestart = !canRollbackNow && !pm.allowResume;
    this.dom.btnPmRestart.classList.toggle('pm-btn-primary', promoteRestart);
    this.dom.btnPmRestart.classList.toggle('pm-btn-danger-ghost', !promoteRestart);
  }

  _syncPostMortemStepUi() {
    const pm = this.postMortem;
    if (!pm || !pm.steps.length) return;

    const step = pm.steps[pm.stepIndex];
    this.dom.pmStepCaption.textContent = step?.caption || '';
    this.dom.pmStepCaption.title = step?.captionTitle || step?.caption || '';
    this.dom.btnPmBefore.disabled = pm.stepIndex <= 0;
    this.dom.btnPmBefore.title = pm.viewingGame ? t('pm.startPosTitle') : t('pm.beforeMoveTitle');
    this.dom.btnPmPrev.disabled = pm.stepIndex <= 0;
    this.dom.btnPmNext.disabled = pm.stepIndex >= pm.steps.length - 1;
    if (this.dom.btnPmEnd) {
      this.dom.btnPmEnd.disabled = pm.stepIndex >= pm.steps.length - 1;
      this.dom.btnPmEnd.title = pm.viewingGame ? t('pm.finalMoveTitle') : t('pm.lastStepTitle');
    }
    this.dom.btnPmPlay.disabled = !this._canAutoplayPostMortem(pm);

    if (pm.allowUndo) {
      this._syncPostMortemRollbackUi(pm, step);
    }

    if (this._isSimpleMode() && pm.isBlunder && !pm.viewingGame) {
      this.dom.pmHeadline.textContent = this._getDisplayedPostMortemHeadline(pm);
    }

    if (
      this._isSimpleMode() &&
      !pm.viewingGame &&
      !pm.isMissedWin &&
      pm.bestLabel &&
      !(pm.altSteps && pm.altSteps.length > 1)
    ) {
      const isBack = pm.stepIndex === 0;
      this.dom.pmBestHint.textContent = isBack
        ? t('pm.backToPunish')
        : (pm.bestPrincipleTag ? t('pm.showBetterWithTag', { tag: pm.bestPrincipleTag }) : t('pm.showBetterMove'));
      this.dom.pmBestHint.title = isBack
        ? t('pm.showPunishTitle')
        : t('pm.showBetterTitle');
      this.dom.pmBestHint.classList.toggle('is-back-punish', isBack);
    }

    this.dom.iconPmPlay.classList.toggle('hidden', pm.playing);
    this.dom.iconPmPause.classList.toggle('hidden', !pm.playing);
    this.dom.btnPmPlay.title = pm.playing ? t('pm.pauseTitle') : t('pm.playTitle');

    if (this.dom.pmCompactBeat) {
      const compactActive = this._isCompactSimpleBeatActive(pm);
      this.dom.pmCompactBeat.classList.toggle('hidden', !compactActive);
      if (compactActive) {
        if (this.dom.pmCompactCaption) {
          this.dom.pmCompactCaption.textContent = step?.caption || '';
          this.dom.pmCompactCaption.title = step?.captionTitle || step?.caption || '';
        }
        if (this.dom.iconPmCompactPlay) {
          this.dom.iconPmCompactPlay.classList.toggle('hidden', pm.playing);
        }
        if (this.dom.iconPmCompactPause) {
          this.dom.iconPmCompactPause.classList.toggle('hidden', !pm.playing);
        }
        if (this.dom.btnPmCompactPlay) {
          this.dom.btnPmCompactPlay.title = pm.playing ? t('pm.pauseTitle') : t('pm.playTitle');
          this.dom.btnPmCompactPlay.disabled = !this._canAutoplayPostMortem(pm);
        }
        if (this.dom.pmCompactCounter) {
          const payoffEnd = Math.min(pm.payoffStepIndex ?? (pm.steps.length - 1), pm.steps.length - 1);
          const endIdx = Math.max(pm.stepIndex, payoffEnd);
          const totalPv = Math.max(1, endIdx - 1);
          const curPv = Math.max(0, Math.min(totalPv, pm.stepIndex - 1));
          this.dom.pmCompactCounter.textContent = `${curPv}/${totalPv}`;
        }
      }
    }

    const replayVisible = !this._isSimpleMode() || Boolean(pm.stepsExpanded);
    for (const chip of this.dom.pmChips.querySelectorAll('.pm-chip')) {
      const active = Number(chip.dataset.step) === pm.stepIndex;
      chip.classList.toggle('active', active);
      chip.setAttribute('aria-selected', String(active));
      if (active && replayVisible) {
        chip.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
      }
    }
  }

  _renderPostMortemBoardStep(targetIndex, { prevIndex = null, animate = false, sound = false } = {}) {
    const pm = this.postMortem;
    if (!pm || !pm.steps.length) return;
    const clamped = Math.max(0, Math.min(pm.steps.length - 1, targetIndex));
    const step = pm.steps[clamped];
    const prevStep = prevIndex !== null ? pm.steps[prevIndex] : null;

    pm.stepIndex = clamped;
    const viewChess = new Chess(step.fen);
    this.board.sync(viewChess, step.lastMove);
    this.board.setArrows(step.arrows || []);
    const highlights = Array.isArray(step.highlights) ? [...step.highlights] : [];
    if (
      pm.isBlunder &&
      !pm.viewingGame &&
      !pm.viewingAlt &&
      pm.payoffStepIndex === clamped &&
      step.targetSquare !== null &&
      step.targetSquare !== undefined &&
      !highlights.some((h) => h.sq === step.targetSquare && h.kind === 'target')
    ) {
      highlights.push({ sq: step.targetSquare, kind: 'target' });
    }
    this.board.setHighlights(highlights);
    if (step && step.evalPlayer !== undefined) {
      this._updateVitalityBar(step.evalPlayer, { isReplayPreview: true });
    }

    if (animate && prevIndex !== null && Math.abs(clamped - prevIndex) === 1) {
      try {
        if (clamped === prevIndex + 1 && step.move) {
          const { slides } = this._buildMoveSlides(step.move, false);
          this.board.animateTransition?.(slides, { duration: 220 });
        } else if (clamped === prevIndex - 1 && prevStep?.move) {
          const { slides, restoredSqs } = this._buildMoveSlides(prevStep.move, true);
          this.board.animateTransition?.(slides, { duration: 200, restoredSqs });
        }
      } catch {
        // Never let visual animation errors stall post-mortem stepping/autoplay
      }
    }

    if (sound && prevIndex !== null) {
      if (clamped === prevIndex + 1 && step.move) {
        this._playAudio(
          viewChess.inCheck() ? 'playCheck' : step.move.captured ? 'playCapture' : 'playMove'
        );
      } else if (clamped === prevIndex - 1) {
        this._playAudio('playMove');
      }
    }

    this._syncPostMortemStepUi();
  }

  _goToPostMortemStep(targetIndex, { fromAutoplay = false, animate = true, sound = true } = {}) {
    const pm = this.postMortem;
    if (!pm || !pm.steps.length) return;
    const prevIndex = pm.stepIndex;

    if (!fromAutoplay) {
      pm.userStepped = true;
      this._stopPostMortemAutoplay();
    }

    if (targetIndex === prevIndex) {
      this._syncPostMortemStepUi();
      return;
    }

    this._renderPostMortemBoardStep(targetIndex, { prevIndex, animate, sound });
  }

  _startPostMortemAutoplay(initialDelayMs = 600, { stopAtPayoff = false, stopAtIndex = null, stepDelayMs = null } = {}) {
    const pm = this.postMortem;
    if (document.hidden || !this._canAutoplayPostMortem(pm)) return false;

    const resolveEndIndex = (targetPm) => {
      if (stopAtPayoff) {
        return Math.max(
          targetPm.startStepIndex ?? 0,
          Math.min(targetPm.payoffStepIndex ?? (targetPm.steps.length - 1), targetPm.steps.length - 1)
        );
      }
      if (stopAtIndex !== null && stopAtIndex !== undefined) {
        return Math.max(targetPm.startStepIndex ?? 0, Math.min(stopAtIndex, targetPm.steps.length - 1));
      }
      return targetPm.steps.length - 1;
    };

    this._stopPostMortemAutoplay();
    const endIndex = resolveEndIndex(pm);
    if (pm.stepIndex >= endIndex) return false;

    pm.playing = true;
    this._syncPostMortemStepUi();

    const tick = () => {
      if (!this.postMortem || !this.postMortem.playing) return;
      const curEnd = resolveEndIndex(this.postMortem);
      const next = this.postMortem.stepIndex + 1;
      if (next > curEnd || next >= this.postMortem.steps.length) {
        this._stopPostMortemAutoplay();
        return;
      }
      this._goToPostMortemStep(next, { fromAutoplay: true, animate: true, sound: true });
      if (!this.postMortem) return;
      if (this.postMortem.stepIndex >= resolveEndIndex(this.postMortem)) {
        this._stopPostMortemAutoplay();
      } else {
        const stepMs = stepDelayMs ?? (this.postMortem.viewingGame ? 650 : 950);
        this.postMortem.autoplayTimer = setTimeout(tick, stepMs);
      }
    };

    pm.autoplayTimer = setTimeout(tick, initialDelayMs);
    return true;
  }

  _stopPostMortemAutoplay() {
    const pm = this.postMortem;
    if (!pm) return;
    clearTimeout(pm.autoplayTimer);
    pm.autoplayTimer = null;
    if (pm.playing) {
      pm.playing = false;
      this._syncPostMortemStepUi();
    }
  }

  _togglePostMortemPlay() {
    const pm = this.postMortem;
    if (!this._canAutoplayPostMortem(pm)) return;
    if (pm.playing) {
      this._stopPostMortemAutoplay();
      return;
    }
    pm.userStepped = false;
    const playStart = pm.viewingGame ? 0 : (pm.startStepIndex ?? 0);
    const usePayoffStop = Boolean(
      pm.isBlunder &&
      !pm.viewingGame &&
      !pm.viewingAlt &&
      pm.isMultiMoveTactic &&
      this._isCompactSimpleBeatActive(pm)
    );
    const playEnd = usePayoffStop
      ? Math.min(pm.payoffStepIndex ?? (pm.steps.length - 1), pm.steps.length - 1)
      : pm.steps.length - 1;
    // If at the end (or before the replay's start index), jump cleanly to playStart before replaying
    if (pm.stepIndex >= playEnd || pm.stepIndex < playStart) {
      this._renderPostMortemBoardStep(playStart, { animate: false, sound: false });
    }
    this._startPostMortemAutoplay(360, {
      stopAtPayoff: usePayoffStop,
      stepDelayMs: pm.viewingGame ? 650 : 950
    });
  }

  async _copyPostMortemAnalysis() {
    const pm = this.postMortem;
    if (!pm || !pm.copyText) return;
    const isTactical = pm.isBlunder || pm.isMissedWin || pm.isMistakeReview;
    try {
      await navigator.clipboard.writeText(pm.copyText);
      this.dom.btnPmCopy.classList.add('copied');
      this.dom.btnPmCopyLabel.textContent = t('pm.copied');
      if (this.dom.btnPmCopyExt) this.dom.btnPmCopyExt.textContent = '';
      this._showToast(isTactical ? t('toast.analysisCopied') : t('toast.notationCopied'));
      clearTimeout(this.copyResetTimer);
      this.copyResetTimer = setTimeout(() => {
        this.dom.btnPmCopy.classList.remove('copied');
        if (this.postMortem) {
          const curTactical = this.postMortem.isBlunder || this.postMortem.isMissedWin || this.postMortem.isMistakeReview;
          this.dom.btnPmCopyLabel.textContent = t('pm.copy');
          if (this.dom.btnPmCopyExt) {
            this.dom.btnPmCopyExt.textContent = curTactical ? t('pm.copyExtAnalysis') : t('pm.copyExtNotation');
          }
        }
      }, 2000);
    } catch {
      this._showToast(t('toast.clipboardBlocked'));
    }
  }

  _showToast(message, durationMs = 3200, { variant = '' } = {}) {
    this.dom.toastBanner.textContent = message;
    this.dom.toastBanner.classList.remove('hidden', 'toast-badge', 'toast-mimic');
    if (variant === 'badge') {
      this.dom.toastBanner.classList.add('toast-badge');
    } else if (variant === 'mimic') {
      this.dom.toastBanner.classList.add('toast-mimic');
    }
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.dom.toastBanner.classList.add('hidden');
      this.dom.toastBanner.classList.remove('toast-badge', 'toast-mimic');
    }, durationMs);
  }

  _renderStats() {
    if (this.dom.statClean) {
      this.dom.statClean.textContent = String(this.cleanMoves);
    }
    if (this.dom.statBest) {
      if (this._isInCryptBattle()) {
        const nodeBest = Number(this.campaignState?.nodeMastery?.[this.cryptEncounter.nodeId]?.bestStreak) || 0;
        this.dom.statBest.textContent = String(Math.max(nodeBest, this.cleanMoves));
      } else {
        this.dom.statBest.textContent = String(this.stats.bestStreak || 0);
      }
    }
  }

  _renderBossLedger() {
    const frag = document.createDocumentFragment();
    const activeElo = Number(this.prefs.bossElo);
    for (const b of BOSS_ROSTER) {
      const boss = getBossMeta(b.elo);
      const eloKey = String(boss.elo);
      const k = Number(this.stats.bossKills[eloKey]) || 0;
      const d = Number(this.stats.bossDeaths[eloKey]) || 0;
      const s = Number(this.stats.bossBestStreak[eloKey]) || 0;

      const item = document.createElement('div');
      item.className = boss.elo === activeElo ? 'ledger-item is-current' : 'ledger-item';

      const bossEl = document.createElement('span');
      bossEl.className = 'ledger-boss';
      bossEl.textContent = `${boss.name} (${boss.elo})`;

      const metaEl = document.createElement('span');
      metaEl.className = 'ledger-meta';
      metaEl.textContent = t('settings.ledgerRowMeta', { kills: k, deaths: d, streak: s });

      item.append(bossEl, metaEl);
      frag.appendChild(item);
    }
    this.dom.bossLedger.replaceChildren(frag);
  }

  async _copyPgn() {
    const pgn = this._buildCurrentPgn();
    try {
      await navigator.clipboard.writeText(pgn);
      this._showToast(t('toast.pgnCopied'));
    } catch {
      this._showToast(t('toast.clipboardBlocked'));
    }
  }
}

new ChesscryptApp();
