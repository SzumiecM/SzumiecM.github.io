/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chess Crypt — Interactive First-Time Onboarding Tutorial Modal (v3.2)
 *
 * Visual-first, ultra-concise 4-step hands-on onboarding (zero scrolling across
 * desktop & mobile, animated moving guide arrows, authentic YOU FELL & STAGGERED
 * overlays, and real miniature Post-Mortem panel):
 *   1. Welcome (logo + 3 ultra-short preview items)
 *   2. Blunder & Rewind:
 *      - Animated crimson guide arrow d1 -> d5 -> player plays Qd5??
 *      - Authentic YOU FELL / POLEGŁEŚ crimson splash
 *      - Compact real Post-Mortem panel (`Show better move`, chips, `Rollback (1)`)
 *      - Animated gold guide arrow a1 -> c1 -> player plays Rc1 -> SAVED
 *   3. Stagger & Riposte:
 *      - Boss Knight slides c6 -> e5 + dramatic golden STAGGERED overlay flash
 *      - Animated gold capture arrow f3 -> e5 + optional Foresight hint -> Nxe5!
 *   4. Vitality strip + two parallel equal-weight mode launch buttons
 *
 * Strict CSP safe (zero inline styles), zero infinite animations, zero setInterval.
 */

import { Chess, algebraicToSq } from '../chess.js?v=2';
import { SoulsBoard } from '../board.js?v=60';
import { loc } from '../data/loc.js?v=1';
import { TUTORIAL_STEPS } from '../data/tutorial.js?v=8';
import { t, getLocale } from '../i18n.js?v=54';

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function sqCenterWhite(alg) {
  const sq = algebraicToSq(alg);
  const r = sq >> 3;
  const c = sq & 7;
  return { x: c * 100 + 50, y: r * 100 + 50 };
}

function createHourglassSvg(className = 'tutorial-btn-icon') {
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
    svgEl('path', { d: 'M5 2h14' }),
    svgEl('path', { d: 'M5 22h14' }),
    svgEl('path', { d: 'M6 2v4.5a6 6 0 0 0 4 5.5 6 6 0 0 0-4 5.5V22' }),
    svgEl('path', { d: 'M18 2v4.5a6 6 0 0 1-4 5.5 6 6 0 0 1 4 5.5V22' })
  );
  return svg;
}

function createRollbackSvg(className = 'tutorial-btn-icon') {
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
    svgEl('polyline', { points: '9 14 4 9 9 4' }),
    svgEl('path', { d: 'M20 20v-7a4 4 0 0 0-4-4H4' })
  );
  return svg;
}

function createEyeSvg(className = 'tutorial-btn-icon') {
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
    svgEl('path', { d: 'M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12z' }),
    svgEl('circle', { cx: '12', cy: '12', r: '3' })
  );
  return svg;
}

function createModeIconSvg(modeId) {
  const svg = svgEl('svg', {
    class: 'tutorial-mode-icon',
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.8',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true'
  });
  if (modeId === 'crypt') {
    svg.append(
      svgEl('path', { d: 'M4 20h16' }),
      svgEl('path', { d: 'M6 20V11a6 6 0 0 1 12 0v9' }),
      svgEl('path', { d: 'M12 5V2.5' }),
      svgEl('path', { d: 'M9.5 14.5h5' }),
      svgEl('path', { d: 'M12 12v5' })
    );
  } else {
    svg.append(
      svgEl('circle', { cx: '12', cy: '12', r: '8.5' }),
      svgEl('path', { d: 'M12 7v5l3.2 2.2' })
    );
  }
  return svg;
}

function prefersReducedMotion() {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export class TutorialModal {
  constructor(dialogEl, options = {}) {
    this.dialogEl = dialogEl;
    this.onComplete = options.onComplete || (() => {});
    this.isInCryptBattle = options.isInCryptBattle || (() => false);
    this.onPlayCue = options.onPlayCue || (() => {});

    this.stepIndex = 0;
    this.blunderPhase = 'prompt_blunder'; // 'prompt_blunder' | 'blunder_landing' | 'blunder_splash' | 'blunder_shown' | 'rewound' | 'completed'
    this.blunderPmStep = 1; // 0 = Before (gold Rc1), 1 = Qd5?? (red Nxd5!), 2 = Nxd5! (captured)
    this.blunderWrongNudge = false;

    this.staggerPhase = 'stagger_intro'; // 'stagger_intro' | 'stagger_active' | 'riposte_landed'
    this.staggerForesightShown = false;
    this.staggerWrongNudge = false;

    this._pendingCloseOutcome = null;
    this._closeNotified = true;
    this._backdropPointerDown = false;
    this._splashPointerDown = false;
    this._liveAnnounceRaf = 0;
    this._splashFocusRaf = 0;
    this._blunderSplashTimer = 0;
    this._staggerIntroTimer = 0;
    this._staggerRevealTimer = 0;
    this._guideRunnerAnim = null;

    this._cacheDom();
    this.miniBoard = null;

    this._bindEvents();
  }

  _ensureMiniBoard() {
    if (!this.miniBoard && this._dom.boardMount) {
      this.miniBoard = new SoulsBoard(this._dom.boardMount, {
        orientation: 'w',
        onMove: (moveSpec) => this._handleBoardMove(moveSpec)
      });
      this.miniBoard.setInteractive(false);
    }
    return this.miniBoard;
  }

  _cacheDom() {
    const q = (id) => this.dialogEl?.querySelector(`#${id}`) || null;
    this._dom = {
      header: this.dialogEl?.querySelector('.tutorial-header') || null,
      footer: this.dialogEl?.querySelector('.tutorial-footer') || null,
      heading: q('tutorialHeading'),
      stepCounter: q('tutorialStepCounter'),
      stepDots: q('tutorialStepDots'),
      btnCloseX: q('btnCloseTutorialX'),
      body: q('tutorialBody'),
      liveRegion: q('tutorialLiveRegion'),
      boardStage: q('tutorialBoardStage'),
      boardBadgeBar: q('tutorialBoardBadgeBar'),
      boardFrame: this.dialogEl?.querySelector('.tutorial-board-frame') || null,
      boardMount: q('tutorialBoardMount'),
      guideSvg: q('tutorialGuideSvg'),
      guideBeadLayer: q('tutorialGuideBeadLayer'),
      guideBead: q('tutorialGuideBead'),
      staggerOverlay: q('tutorialStaggerOverlay'),
      staggerTitle: q('tutorialStaggerTitle'),
      staggerSub: q('tutorialStaggerSub'),
      interactivePanel: q('tutorialInteractivePanel'),
      staticStage: q('tutorialStaticStage'),
      btnSkip: q('btnTutorialSkip'),
      btnBack: q('btnTutorialBack'),
      btnNext: q('btnTutorialNext'),
      blunderSplash: q('tutorialBlunderSplash'),
      splashTitle: q('tutorialSplashTitle'),
      splashDiagnosis: q('tutorialSplashDiagnosis'),
      splashPrompt: q('tutorialSplashPrompt')
    };
  }

  _bindEvents() {
    if (!this.dialogEl) return;

    this._dom.btnCloseX?.addEventListener('click', () => {
      this.close({ targetMode: null, dismissed: true });
    });

    this._dom.btnSkip?.addEventListener('click', () => {
      this.close({ targetMode: null, dismissed: true });
    });

    this._dom.btnBack?.addEventListener('click', () => {
      if (this.stepIndex > 0) {
        this._goToStep(this.stepIndex - 1);
      }
    });

    this._dom.btnNext?.addEventListener('click', () => {
      if (!this._canAdvance()) return;
      if (this.stepIndex < TUTORIAL_STEPS.length - 1) {
        this._goToStep(this.stepIndex + 1);
      }
    });

    this._dom.blunderSplash?.addEventListener('pointerdown', () => {
      this._splashPointerDown = true;
    });

    this._dom.blunderSplash?.addEventListener('click', (e) => {
      const isKeyboardActivate = e.detail === 0;
      const wasSplashDown = this._splashPointerDown;
      this._splashPointerDown = false;
      if (isKeyboardActivate || wasSplashDown) {
        this._dismissBlunderSplash();
      }
    });

    this.dialogEl.addEventListener('cancel', (e) => {
      if (TUTORIAL_STEPS[this.stepIndex]?.kind === 'interactive_blunder' && this.blunderPhase === 'blunder_splash') {
        e.preventDefault();
        this._dismissBlunderSplash();
      }
    });

    this.dialogEl.addEventListener('pointerdown', (e) => {
      this._backdropPointerDown = e.target === this.dialogEl;
    });

    this.dialogEl.addEventListener('click', (e) => {
      const wasBackdropDown = this._backdropPointerDown;
      this._backdropPointerDown = false;
      if (e.target === this.dialogEl && wasBackdropDown) {
        this.close({ targetMode: null, dismissed: true });
      }
    });

    this._dom.staggerOverlay?.addEventListener('animationend', (e) => {
      if (e.target === this._dom.staggerOverlay) {
        this._hideStaggerOverlay();
      }
    });

    this.dialogEl.addEventListener('close', () => {
      this._cancelPendingFrames();
      this._hideStaggerOverlay();
      this._clearGuideOverlay();
      this._setSplashInert(false);
      if (this._closeNotified) return;
      this._closeNotified = true;
      const outcome = this._pendingCloseOutcome || { targetMode: null, dismissed: true };
      this._pendingCloseOutcome = null;
      if (this.miniBoard) {
        this.miniBoard.setInteractive(false);
      }
      this._dom.blunderSplash?.classList.add('hidden');
      this.onComplete(outcome);
    });
  }

  _cancelPendingFrames() {
    if (this._liveAnnounceRaf) {
      cancelAnimationFrame(this._liveAnnounceRaf);
      this._liveAnnounceRaf = 0;
    }
    if (this._splashFocusRaf) {
      cancelAnimationFrame(this._splashFocusRaf);
      this._splashFocusRaf = 0;
    }
    if (this._blunderSplashTimer) {
      clearTimeout(this._blunderSplashTimer);
      this._blunderSplashTimer = 0;
    }
    if (this._staggerIntroTimer) {
      clearTimeout(this._staggerIntroTimer);
      this._staggerIntroTimer = 0;
    }
    if (this._staggerRevealTimer) {
      clearTimeout(this._staggerRevealTimer);
      this._staggerRevealTimer = 0;
    }
    if (this._guideRunnerAnim) {
      try { this._guideRunnerAnim.cancel(); } catch { /* ignore */ }
      this._guideRunnerAnim = null;
    }
  }

  _hideStaggerOverlay() {
    const el = this._dom.staggerOverlay;
    if (!el) return;
    el.classList.add('hidden');
    el.classList.remove('is-playing');
  }

  _triggerStaggerOverlay(step, locale) {
    const el = this._dom.staggerOverlay;
    if (!el || !step || step.kind !== 'interactive_stagger') return;
    if (this._dom.staggerTitle) {
      this._dom.staggerTitle.textContent = loc(step.staggerOverlayTitle, locale);
    }
    if (this._dom.staggerSub) {
      this._dom.staggerSub.textContent = loc(step.staggerOverlaySub, locale);
    }
    if (prefersReducedMotion()) {
      el.classList.add('hidden');
      return;
    }
    const wasPlaying = el.classList.contains('is-playing') && !el.classList.contains('hidden');
    el.classList.remove('hidden', 'is-playing');
    if (wasPlaying) {
      void el.offsetWidth;
    }
    el.classList.add('is-playing');
  }

  _clearGuideOverlay() {
    if (this._guideRunnerAnim) {
      try { this._guideRunnerAnim.cancel(); } catch { /* ignore */ }
      this._guideRunnerAnim = null;
    }
    const svg = this._dom.guideSvg;
    if (svg) {
      svg.replaceChildren();
      svg.classList.add('hidden');
      delete svg.dataset.guideKind;
    }
    const beadLayer = this._dom.guideBeadLayer;
    if (beadLayer) {
      beadLayer.classList.add('hidden');
      delete beadLayer.dataset.guideKind;
    }
  }

  /**
   * Renders a static cached SVG arrow + origin/target rings (zero animated SVG
   * children, so Blink never re-rasterizes the SVG per frame) paired with a
   * pure HTML GPU-composited gliding bead (`translate(col*100%, row*100%)`).
   */
  _renderGuideOverlay({ from, to, tone = 'gold', showRings = true, captureTarget = false } = {}) {
    if (this._guideRunnerAnim) {
      try { this._guideRunnerAnim.cancel(); } catch { /* ignore */ }
      this._guideRunnerAnim = null;
    }
    const svg = this._dom.guideSvg;
    if (!svg || !from || !to) {
      this._clearGuideOverlay();
      return;
    }

    const fromSq = algebraicToSq(from);
    const toSq = algebraicToSq(to);
    const p1 = sqCenterWhite(from);
    const p2 = sqCenterWhite(to);
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const len = Math.hypot(dx, dy);
    if (len < 1) {
      this._clearGuideOverlay();
      return;
    }

    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy;
    const ny = ux;

    const startOffset = showRings ? 36 : 20;
    const tipOffset = showRings ? 22 : 16;
    const headLen = 36;
    const headHalfW = 20;

    const sx = p1.x + ux * startOffset;
    const sy = p1.y + uy * startOffset;
    const tipX = p2.x - ux * tipOffset;
    const tipY = p2.y - uy * tipOffset;
    const baseX = tipX - ux * headLen;
    const baseY = tipY - uy * headLen;
    const shaftEndX = baseX + ux * 6;
    const shaftEndY = baseY + uy * 6;

    const fmt = (n) => n.toFixed(1);
    const headPoints = [
      `${fmt(tipX)},${fmt(tipY)}`,
      `${fmt(baseX + nx * headHalfW)},${fmt(baseY + ny * headHalfW)}`,
      `${fmt(baseX - nx * headHalfW)},${fmt(baseY - ny * headHalfW)}`
    ].join(' ');

    svg.replaceChildren();
    svg.classList.remove('hidden');
    svg.dataset.guideKind = tone;

    const g = svgEl('g', { class: `tg-group is-${tone}` });

    if (showRings) {
      g.append(
        svgEl('circle', {
          class: 'tg-origin-ring',
          cx: fmt(p1.x),
          cy: fmt(p1.y),
          r: '42'
        }),
        svgEl('circle', {
          class: captureTarget ? 'tg-target-ring is-capture' : 'tg-target-ring',
          cx: fmt(p2.x),
          cy: fmt(p2.y),
          r: captureTarget ? '42' : '32'
        })
      );
    }

    g.append(
      svgEl('line', {
        class: 'tg-track',
        x1: fmt(sx),
        y1: fmt(sy),
        x2: fmt(shaftEndX),
        y2: fmt(shaftEndY)
      }),
      svgEl('line', {
        class: 'tg-flow',
        x1: fmt(sx),
        y1: fmt(sy),
        x2: fmt(shaftEndX),
        y2: fmt(shaftEndY)
      }),
      svgEl('polygon', {
        class: 'tg-head',
        points: headPoints
      })
    );

    svg.appendChild(g);

    // Pure HTML GPU-composited gliding bead: 1 square = 100% of bead size -> zero layout reads!
    const beadLayer = this._dom.guideBeadLayer;
    const bead = this._dom.guideBead;
    if (beadLayer && bead) {
      if (prefersReducedMotion() || typeof bead.animate !== 'function') {
        beadLayer.classList.add('hidden');
        delete beadLayer.dataset.guideKind;
      } else {
        beadLayer.dataset.guideKind = tone;
        beadLayer.classList.remove('hidden');
        const fromColPct = (fromSq & 7) * 100;
        const fromRowPct = (fromSq >> 3) * 100;
        const toColPct = (toSq & 7) * 100;
        const toRowPct = (toSq >> 3) * 100;
        const mid1Col = fromColPct + (toColPct - fromColPct) * 0.14;
        const mid1Row = fromRowPct + (toRowPct - fromRowPct) * 0.14;
        const mid2Col = fromColPct + (toColPct - fromColPct) * 0.86;
        const mid2Row = fromRowPct + (toRowPct - fromRowPct) * 0.86;

        this._guideRunnerAnim = bead.animate(
          [
            { transform: `translate3d(${fromColPct}%, ${fromRowPct}%, 0) scale(0.7)`, opacity: 0 },
            { transform: `translate3d(${mid1Col.toFixed(1)}%, ${mid1Row.toFixed(1)}%, 0) scale(1)`, opacity: 1, offset: 0.16 },
            { transform: `translate3d(${mid2Col.toFixed(1)}%, ${mid2Row.toFixed(1)}%, 0) scale(1)`, opacity: 1, offset: 0.84 },
            { transform: `translate3d(${toColPct}%, ${toRowPct}%, 0) scale(0.65)`, opacity: 0 }
          ],
          {
            duration: 1050,
            iterations: 12,
            easing: 'cubic-bezier(0.22, 0.8, 0.28, 1)',
            fill: 'forwards'
          }
        );
      }
    }
  }

  isOpen() {
    return Boolean(this.dialogEl?.open);
  }

  open() {
    if (!this.dialogEl) return;
    this._cancelPendingFrames();
    this._hideStaggerOverlay();
    this.stepIndex = 0;
    this.blunderPhase = 'prompt_blunder';
    this.blunderPmStep = 1;
    this.blunderWrongNudge = false;
    this.staggerPhase = 'stagger_intro';
    this.staggerForesightShown = false;
    this.staggerWrongNudge = false;
    this._pendingCloseOutcome = null;
    this._closeNotified = false;
    this._backdropPointerDown = false;

    this.render({ syncBoard: true });
    if (this._dom.liveRegion) {
      this._dom.liveRegion.textContent = '';
    }
    if (!this.dialogEl.open) {
      this.dialogEl.showModal();
    }
    if (this._dom.body) {
      this._dom.body.scrollTop = 0;
    }
  }

  close({ targetMode = null, dismissed = true } = {}) {
    if (!this.dialogEl) return;
    this._cancelPendingFrames();
    this._hideStaggerOverlay();
    this._pendingCloseOutcome = { targetMode, dismissed };
    if (this.dialogEl.open) {
      this.dialogEl.close();
    } else if (!this._closeNotified) {
      this._closeNotified = true;
      const outcome = this._pendingCloseOutcome;
      this._pendingCloseOutcome = null;
      this.onComplete(outcome);
    }
  }

  refresh() {
    if (!this.isOpen()) return;
    this.render({ syncBoard: false });
  }

  _setSplashInert(isInert) {
    const val = Boolean(isInert);
    for (const el of [this._dom.header, this._dom.boardStage, this._dom.staticStage, this._dom.footer]) {
      if (el) el.inert = val;
    }
  }

  _showWrongMoveNudge(message) {
    if (!this._dom.interactivePanel || !message) return;
    let nudge = this._dom.interactivePanel.querySelector('#tutorialFeedback');
    if (!nudge) {
      nudge = document.createElement('p');
      nudge.id = 'tutorialFeedback';
      nudge.className = 'tutorial-editorial-callout is-nudge';
      nudge.dataset.tone = 'nudge';
      this._dom.interactivePanel.append(nudge);
    }
    nudge.textContent = message;
  }

  _goToStep(nextIndex) {
    const clamped = Math.max(0, Math.min(TUTORIAL_STEPS.length - 1, nextIndex));
    if (clamped === this.stepIndex) return;
    this._cancelPendingFrames();
    this._hideStaggerOverlay();
    if (this.blunderPhase === 'blunder_landing') {
      this.blunderPhase = 'blunder_shown';
      this.blunderPmStep = 1;
    }
    this.stepIndex = clamped;
    this.blunderWrongNudge = false;
    this.staggerWrongNudge = false;
    const targetStep = TUTORIAL_STEPS[this.stepIndex];
    if (targetStep?.kind === 'interactive_stagger' && this.staggerPhase !== 'riposte_landed') {
      this.staggerPhase = 'stagger_intro';
      this.staggerForesightShown = false;
    }
    this.render({ syncBoard: true });
    if (this._dom.body) {
      this._dom.body.scrollTop = 0;
    }
  }

  _currentPhaseName() {
    const step = TUTORIAL_STEPS[this.stepIndex];
    if (!step) return '';
    if (step.kind === 'interactive_blunder') return this.blunderPhase;
    if (step.kind === 'interactive_stagger') return this.staggerPhase;
    return step.kind;
  }

  _boardFrameMode() {
    const step = TUTORIAL_STEPS[this.stepIndex];
    if (!step) return 'locked';
    if (step.kind === 'interactive_blunder') {
      if (this.blunderPhase === 'prompt_blunder') return 'blunder_prompt';
      if (this.blunderPhase === 'rewound') return 'interactive';
      return 'locked';
    }
    if (step.kind === 'interactive_stagger') {
      return this.staggerPhase === 'stagger_active' ? 'interactive' : 'locked';
    }
    return 'locked';
  }

  _canAdvance() {
    const step = TUTORIAL_STEPS[this.stepIndex];
    if (!step) return false;
    if (step.kind === 'interactive_blunder') {
      return this.blunderPhase === 'completed';
    }
    if (step.kind === 'interactive_stagger') {
      return this.staggerPhase === 'riposte_landed';
    }
    return this.stepIndex < TUTORIAL_STEPS.length - 1;
  }

  _announceLive(message) {
    if (!this._dom.liveRegion || !message) return;
    if (this._liveAnnounceRaf) {
      cancelAnimationFrame(this._liveAnnounceRaf);
      this._liveAnnounceRaf = 0;
    }
    this._dom.liveRegion.textContent = '';
    const targetRegion = this._dom.liveRegion;
    this._liveAnnounceRaf = requestAnimationFrame(() => {
      this._liveAnnounceRaf = 0;
      if (this.isOpen() && targetRegion) {
        targetRegion.textContent = message;
      }
    });
  }

  _dismissBlunderSplash() {
    if (this.blunderPhase !== 'blunder_splash') return;
    if (this._splashFocusRaf) {
      cancelAnimationFrame(this._splashFocusRaf);
      this._splashFocusRaf = 0;
    }
    this.blunderPhase = 'blunder_shown';
    this.blunderPmStep = 1;
    const step = TUTORIAL_STEPS[this.stepIndex];
    this.render({ syncBoard: false });
    if (step?.puzzle && this.miniBoard) {
      this._clearGuideOverlay();
      this.miniBoard.setArrows([{ from: step.puzzle.punishFrom, to: step.puzzle.punishTo, kind: 'punish' }]);
    }
    if (step?.phases?.blunder_shown) {
      this._announceLive(loc(step.phases.blunder_shown.pmHeadlinePunish, getLocale()));
    }
    this._dom.interactivePanel?.querySelector('#btnTutorialRewind')?.focus({ preventScroll: true });
  }

  _setBlunderPmStep(targetStep, { focusId = null } = {}) {
    const step = TUTORIAL_STEPS[this.stepIndex];
    if (!step || step.kind !== 'interactive_blunder' || this.blunderPhase !== 'blunder_shown') return;
    const clamped = Math.max(0, Math.min(2, targetStep));
    if (clamped === this.blunderPmStep) return;
    const prevPmStep = this.blunderPmStep;
    this.blunderPmStep = clamped;
    this.onPlayCue('playMove');
    this.render({
      syncBoard: true,
      animateMove: true,
      animateRollbackSlide: prevPmStep === 1 && clamped === 0
    });
    const locale = getLocale();
    const phase = step.phases.blunder_shown;
    const msg = clamped === 0
      ? loc(phase.pmHeadlineBefore, locale)
      : clamped === 2
        ? loc(phase.pmHeadlineCaptured, locale)
        : loc(phase.pmHeadlinePunish, locale);
    this._announceLive(msg);
    if (focusId) {
      this._dom.interactivePanel?.querySelector(`#${focusId}`)?.focus({ preventScroll: true });
    }
  }

  _handlePmBestToggle() {
    if (this.blunderPmStep === 0) {
      this._setBlunderPmStep(1, { focusId: 'btnTutorialPmBest' });
    } else {
      this._setBlunderPmStep(0, { focusId: 'btnTutorialPmBest' });
    }
  }

  _handleRewindClick() {
    const step = TUTORIAL_STEPS[this.stepIndex];
    if (!step || step.kind !== 'interactive_blunder' || this.blunderPhase !== 'blunder_shown') return;
    const shouldGlideQueenBack = this.blunderPmStep === 1;
    this.blunderPhase = 'rewound';
    this.blunderWrongNudge = false;
    this.onPlayCue('playRollback');
    this.render({ syncBoard: true, animateRollbackSlide: shouldGlideQueenBack });
    this._announceLive(loc(step.phases.rewound.action, getLocale()));
    this._dom.boardMount?.focus({ preventScroll: true });
  }

  _handleForesightClick() {
    const step = TUTORIAL_STEPS[this.stepIndex];
    if (!step || step.kind !== 'interactive_stagger' || this.staggerPhase !== 'stagger_active') return;
    if (this.staggerForesightShown) return;
    this.staggerForesightShown = true;
    this.staggerWrongNudge = false;
    this.onPlayCue('playForesight');
    this.render({ syncBoard: false });
    this._announceLive(`${t('tutorial.foresightLabel')} ${loc(step.foresightPrinciple, getLocale())}`);
    this._dom.interactivePanel?.querySelector('#tutorialForesightPill')?.focus({ preventScroll: true });
  }

  _handleBoardMove(moveSpec) {
    if (!moveSpec || !moveSpec.from || !moveSpec.to) return;
    const step = TUTORIAL_STEPS[this.stepIndex];
    if (!step) return;
    const locale = getLocale();
    const uci = `${moveSpec.from}${moveSpec.to}`;

    if (step.kind === 'interactive_blunder') {
      if (this.blunderPhase === 'prompt_blunder') {
        if (uci === step.puzzle.blunderUci) {
          this.blunderPhase = 'blunder_landing';
          this._splashPointerDown = false;
          this.blunderPmStep = 1;
          this.blunderWrongNudge = false;
          if (this._dom.body) {
            this._dom.body.dataset.stepPhase = 'blunder_landing';
          }
          if (this._dom.boardFrame) {
            this._dom.boardFrame.classList.remove('is-interactive', 'is-blunder-prompt');
          }
          this.onPlayCue('playMove');
          this._syncBoardForCurrentStep({ animateMove: true });
          const revealDelay = prefersReducedMotion() ? 0 : 210;
          if (this._blunderSplashTimer) {
            clearTimeout(this._blunderSplashTimer);
          }
          const showSplash = () => {
            this._blunderSplashTimer = 0;
            if (!this.isOpen() || this.blunderPhase !== 'blunder_landing') return;
            this.blunderPhase = 'blunder_splash';
            this._splashPointerDown = false;
            if (this._dom.body) {
              this._dom.body.dataset.stepPhase = 'blunder_splash';
            }
            const currLocale = getLocale();
            this._renderBlunderSplash(step, currLocale);
            this.onPlayCue('playDefeat');
            this._announceLive(
              `${loc(step.phases.blunder_shown.splashTitle, currLocale)}. ${loc(step.phases.blunder_shown.splashDiagnosis, currLocale)}.`
            );
            if (this._splashFocusRaf) {
              cancelAnimationFrame(this._splashFocusRaf);
            }
            this._splashFocusRaf = requestAnimationFrame(() => {
              this._splashFocusRaf = 0;
              if (this.isOpen() && this.blunderPhase === 'blunder_splash') {
                this._dom.blunderSplash?.focus({ preventScroll: true });
              }
            });
          };
          if (revealDelay === 0) {
            showSplash();
          } else {
            this._blunderSplashTimer = setTimeout(showSplash, revealDelay);
          }
        } else {
          this.blunderWrongNudge = true;
          this.miniBoard?.clearSelection();
          const msg = loc(step.phases.prompt_blunder.wrongMoveNudge, locale);
          this._showWrongMoveNudge(msg);
          this._announceLive(msg);
        }
        return;
      }

      if (this.blunderPhase === 'rewound') {
        if (uci === step.puzzle.safeUci) {
          this.blunderPhase = 'completed';
          this.blunderWrongNudge = false;
          this.onPlayCue('playMove');
          this.render({ syncBoard: true, animateMove: true });
          this._announceLive(loc(step.phases.completed.action, locale));
          this._dom.btnNext?.focus();
        } else {
          this.blunderWrongNudge = true;
          this.miniBoard?.clearSelection();
          const msg = loc(step.phases.rewound.wrongMoveNudge, locale);
          this._showWrongMoveNudge(msg);
          this._announceLive(msg);
        }
        return;
      }
    }

    if (step.kind === 'interactive_stagger' && this.staggerPhase === 'stagger_active') {
      if (uci === step.puzzle.riposteUci) {
        this._hideStaggerOverlay();
        this.staggerPhase = 'riposte_landed';
        this.staggerWrongNudge = false;
        this.onPlayCue('playRiposte');
        this.render({ syncBoard: true, animateMove: true });
        this._announceLive(loc(step.phases.riposte_landed.action, locale));
        this._dom.btnNext?.focus();
      } else {
        this.staggerWrongNudge = true;
        this.miniBoard?.clearSelection();
        const msg = loc(step.phases.stagger_active.wrongMoveNudge, locale);
        this._showWrongMoveNudge(msg);
        this._announceLive(msg);
      }
    }
  }

  _syncBoardForCurrentStep({ animateMove = false, animateRollbackSlide = false } = {}) {
    if (!this._ensureMiniBoard()) return;
    const step = TUTORIAL_STEPS[this.stepIndex];
    if (!step) return;
    const locale = getLocale();

    if (step.kind === 'interactive_blunder') {
      const {
        beforeFen,
        blunderUci,
        blunderFrom,
        blunderTo,
        punishUci,
        punishFrom,
        punishTo,
        safeUci,
        safeFrom,
        safeTo
      } = step.puzzle;
      if (!animateMove) {
        this.miniBoard.setOrientation('w', { render: false, resetTransition: true });
      }
      this.miniBoard.clearArrows();

      if (this.blunderPhase === 'prompt_blunder') {
        const chess = new Chess(beforeFen);
        this.miniBoard.sync(chess, null);
        this.miniBoard.clearHighlights();
        this._renderGuideOverlay({ from: blunderFrom, to: blunderTo, tone: 'crimson', showRings: true });
        this.miniBoard.setInteractive(true);
        return;
      }

      if (
        this.blunderPhase === 'blunder_landing' ||
        this.blunderPhase === 'blunder_splash' ||
        this.blunderPhase === 'blunder_shown'
      ) {
        // Post-Mortem summary & splash are non-interactive -> never show pulsing guide overlay!
        this._clearGuideOverlay();

        if (this.blunderPhase === 'blunder_shown' && this.blunderPmStep === 0) {
          const chess = new Chess(beforeFen);
          this.miniBoard.sync(chess, null);
          if (animateRollbackSlide && !prefersReducedMotion()) {
            this.miniBoard.animateTransition?.(
              [{ from: algebraicToSq(blunderTo), to: algebraicToSq(blunderFrom) }],
              { duration: 220 }
            );
          }
          this.miniBoard.clearHighlights();
          this.miniBoard.setArrows([{ from: safeFrom, to: safeTo, kind: 'best' }]);
          this.miniBoard.setInteractive(false);
          return;
        }

        if (this.blunderPhase === 'blunder_shown' && this.blunderPmStep === 2) {
          const chess = new Chess(beforeFen);
          chess.moveUci(blunderUci);
          const punished = chess.moveUci(punishUci);
          this.miniBoard.sync(chess, punished ? { from: punished.from, to: punished.to } : null);
          this.miniBoard.setHighlights([{ sq: punishTo, kind: 'blunder' }]);
          this.miniBoard.setInteractive(false);
          return;
        }

        // Post-Mortem Step 1 (default): Qd5?? played + static crimson Nxd5! threat arrow
        const chess = new Chess(beforeFen);
        const moved = chess.moveUci(blunderUci);
        this.miniBoard.sync(chess, moved ? { from: moved.from, to: moved.to } : null);
        this.miniBoard.setHighlights([{ sq: blunderTo, kind: 'blunder' }]);
        if (this.blunderPhase === 'blunder_shown') {
          this.miniBoard.setArrows([{ from: punishFrom, to: punishTo, kind: 'punish' }]);
        }
        this.miniBoard.setInteractive(false);
        return;
      }

      if (this.blunderPhase === 'rewound') {
        const chess = new Chess(beforeFen);
        this.miniBoard.sync(chess, null);
        if (animateRollbackSlide && !prefersReducedMotion()) {
          this.miniBoard.animateTransition?.(
            [{ from: algebraicToSq(blunderTo), to: algebraicToSq(blunderFrom) }],
            { duration: 220 }
          );
        }
        this.miniBoard.clearHighlights();
        this._renderGuideOverlay({ from: safeFrom, to: safeTo, tone: 'gold', showRings: true });
        this.miniBoard.setInteractive(true);
        return;
      }

      // Phase completed (Rc1 played)
      const chess = new Chess(beforeFen);
      const moved = chess.moveUci(safeUci);
      this.miniBoard.sync(chess, moved ? { from: moved.from, to: moved.to } : null);
      this.miniBoard.clearHighlights();
      this._clearGuideOverlay();
      this.miniBoard.setInteractive(false);
      return;
    }

    if (step.kind === 'interactive_stagger') {
      const {
        beforeStaggerFen,
        staggerFen,
        bossBlunderFrom,
        bossBlunderTo,
        riposteUci,
        riposteFrom,
        riposteTo
      } = step.puzzle;
      if (!animateMove) {
        this.miniBoard.setOrientation('w', { render: false, resetTransition: true });
      }
      this.miniBoard.clearArrows();

      if (this.staggerPhase === 'stagger_intro') {
        const preChess = new Chess(beforeStaggerFen);
        this.miniBoard.sync(preChess, null);
        this.miniBoard.clearHighlights();
        this._clearGuideOverlay();
        this.miniBoard.setInteractive(false);
        if (this._staggerIntroTimer) {
          clearTimeout(this._staggerIntroTimer);
        }
        if (this._staggerRevealTimer) {
          clearTimeout(this._staggerRevealTimer);
        }
        // Beat 1 (350ms): show Knight calmly on c6 -> Beat 2: smoothly slide c6 -> e5 ->
        // Beat 3 (+250ms after slide lands): playBossStagger + STAGGERED overlay + GPU guide arrow
        const moveDelay = prefersReducedMotion() ? 140 : 350;
        const staggerAfterSlide = prefersReducedMotion() ? 40 : 250;
        this._staggerIntroTimer = setTimeout(() => {
          this._staggerIntroTimer = 0;
          if (!this.isOpen() || TUTORIAL_STEPS[this.stepIndex]?.kind !== 'interactive_stagger') return;
          if (this.staggerPhase !== 'stagger_intro') return;
          const lastMove = {
            from: algebraicToSq(bossBlunderFrom),
            to: algebraicToSq(bossBlunderTo)
          };
          this.miniBoard.sync(new Chess(staggerFen), lastMove);
          this.onPlayCue('playMove');

          this._staggerRevealTimer = setTimeout(() => {
            this._staggerRevealTimer = 0;
            if (!this.isOpen() || TUTORIAL_STEPS[this.stepIndex]?.kind !== 'interactive_stagger') return;
            if (this.staggerPhase !== 'stagger_intro') return;
            this.staggerPhase = 'stagger_active';
            this.render({ syncBoard: false });
            this._renderGuideOverlay({
              from: riposteFrom,
              to: riposteTo,
              tone: 'gold',
              showRings: true,
              captureTarget: true
            });
            this.miniBoard.setInteractive(true);
            this.onPlayCue('playBossStagger');
            this._triggerStaggerOverlay(step, getLocale());
            this._announceLive(loc(step.phases.stagger_active.action, getLocale()));
          }, staggerAfterSlide);
        }, moveDelay);
        return;
      }

      if (this.staggerPhase === 'stagger_active') {
        const lastMove = {
          from: algebraicToSq(bossBlunderFrom),
          to: algebraicToSq(bossBlunderTo)
        };
        const chess = new Chess(staggerFen);
        this.miniBoard.sync(chess, lastMove);
        this.miniBoard.clearHighlights();
        this._renderGuideOverlay({
          from: riposteFrom,
          to: riposteTo,
          tone: 'gold',
          showRings: true,
          captureTarget: true
        });
        this.miniBoard.setInteractive(true);
        return;
      }

      // Phase riposte_landed (Nxe5!)
      const chess = new Chess(staggerFen);
      const moved = chess.moveUci(riposteUci);
      this.miniBoard.sync(chess, moved ? { from: moved.from, to: moved.to } : null);
      this.miniBoard.clearHighlights();
      this._clearGuideOverlay();
      this.miniBoard.setInteractive(false);
      return;
    }

    this._clearGuideOverlay();
    this.miniBoard.setInteractive(false);
  }

  render({ syncBoard = false, animateMove = false, animateRollbackSlide = false } = {}) {
    if (!this.dialogEl) return;
    const locale = getLocale();
    const step = TUTORIAL_STEPS[this.stepIndex];
    if (!step) return;

    const total = TUTORIAL_STEPS.length;
    const current = this.stepIndex + 1;

    if (this._dom.heading) {
      this._dom.heading.textContent = loc(step.eyebrow, locale);
    }

    if (this._dom.stepCounter) {
      this._dom.stepCounter.textContent = t('tutorial.stepCounter', { current, total });
    }

    if (this._dom.stepDots) {
      this._dom.stepDots.replaceChildren();
      for (let i = 0; i < total; i++) {
        const dot = document.createElement('span');
        dot.className = 'tutorial-dot';
        if (i === this.stepIndex) dot.classList.add('is-active');
        else if (i < this.stepIndex) dot.classList.add('is-done');
        dot.setAttribute('aria-hidden', 'true');
        this._dom.stepDots.appendChild(dot);
      }
    }

    if (this._dom.body) {
      this._dom.body.dataset.stepIndex = String(this.stepIndex);
      this._dom.body.dataset.stepId = step.id;
      this._dom.body.dataset.stepPhase = this._currentPhaseName();
    }

    const isInteractiveBoard = step.kind === 'interactive_blunder' || step.kind === 'interactive_stagger';
    this._dom.boardStage?.classList.toggle('hidden', !isInteractiveBoard);
    this._dom.staticStage?.classList.toggle('hidden', isInteractiveBoard);

    if (this._dom.boardFrame) {
      const mode = this._boardFrameMode();
      this._dom.boardFrame.classList.toggle('is-interactive', mode === 'interactive' || mode === 'blunder_prompt');
      this._dom.boardFrame.classList.toggle('is-blunder-prompt', mode === 'blunder_prompt');
    }

    if (isInteractiveBoard) {
      if (step.kind === 'interactive_blunder') {
        this._renderBlunderPanel(step, locale);
      } else {
        this._renderStaggerPanel(step, locale);
      }
      if (syncBoard) {
        this._syncBoardForCurrentStep({ animateMove, animateRollbackSlide });
      }
    } else if (step.kind === 'welcome') {
      this._clearGuideOverlay();
      this._renderWelcomeStep(step, locale);
    } else if (step.kind === 'finale') {
      this._clearGuideOverlay();
      this._renderFinaleStep(step, locale);
    }

    this._renderFooter(step);
    this._renderBlunderSplash(step, locale);
  }

  _renderBlunderSplash(step, locale) {
    if (!this._dom.blunderSplash) return;
    const showSplash = step.kind === 'interactive_blunder' && this.blunderPhase === 'blunder_splash';
    this._dom.blunderSplash.classList.toggle('hidden', !showSplash);
    this._setSplashInert(showSplash);
    if (!showSplash) return;

    const phase = step.phases.blunder_shown;
    if (this._dom.splashTitle) {
      this._dom.splashTitle.textContent = loc(phase.splashTitle, locale);
    }
    if (this._dom.splashDiagnosis) {
      this._dom.splashDiagnosis.textContent = loc(phase.splashDiagnosis, locale);
    }
    if (this._dom.splashPrompt) {
      this._dom.splashPrompt.textContent = loc(phase.splashPrompt, locale);
    }
  }

  _renderWelcomeStep(step, locale) {
    if (!this._dom.staticStage) return;
    this._dom.staticStage.replaceChildren();

    const wrap = document.createElement('div');
    wrap.className = 'tutorial-welcome';

    const lockupWrap = document.createElement('div');
    lockupWrap.className = 'tutorial-lockup-wrap';
    lockupWrap.setAttribute('aria-hidden', 'true');

    const img = document.createElement('img');
    img.className = 'tutorial-lockup';
    img.src = 'logo-lockup.svg?v=4';
    img.alt = '';
    img.width = 148;
    img.height = 106;
    lockupWrap.appendChild(img);

    const kicker = document.createElement('span');
    kicker.className = 'tutorial-welcome-kicker';
    kicker.textContent = t('tutorial.welcomeTag');

    const title = document.createElement('h3');
    title.className = 'tutorial-welcome-title';
    title.textContent = loc(step.title, locale);

    const lead = document.createElement('p');
    lead.className = 'tutorial-welcome-lead';
    lead.textContent = loc(step.lead, locale);

    const list = document.createElement('ol');
    list.className = 'tutorial-welcome-list';
    step.previewItems.forEach((item, idx) => {
      const li = document.createElement('li');
      li.className = 'tutorial-welcome-item';
      const num = document.createElement('span');
      num.className = 'tutorial-welcome-num';
      num.setAttribute('aria-hidden', 'true');
      num.textContent = String(idx + 1);
      const txt = document.createElement('span');
      txt.textContent = loc(item, locale);
      li.append(num, txt);
      list.appendChild(li);
    });

    wrap.append(lockupWrap, kicker, title, lead, list);
    this._dom.staticStage.appendChild(wrap);
  }

  _renderBlunderPanel(step, locale) {
    const isPromptDisplay =
      this.blunderPhase === 'prompt_blunder' ||
      this.blunderPhase === 'blunder_landing' ||
      this.blunderPhase === 'blunder_splash';
    const isBlunderDisplay = this.blunderPhase === 'blunder_shown';
    const phaseKey = isPromptDisplay ? 'prompt_blunder' : this.blunderPhase;
    const phase = step.phases[phaseKey];
    const chargesLeft = isPromptDisplay || isBlunderDisplay ? 1 : 0;
    const tone = isPromptDisplay || isBlunderDisplay
      ? 'crimson'
      : this.blunderPhase === 'rewound'
        ? 'turn'
        : 'gold';

    if (this._dom.boardBadgeBar) {
      this._dom.boardBadgeBar.replaceChildren();

      const statusLabel = document.createElement('span');
      statusLabel.id = 'tutorialStatusPill';
      statusLabel.className = `tutorial-status-label is-${tone}`;
      statusLabel.dataset.tone = tone;
      const dot = document.createElement('span');
      dot.className = 'tutorial-status-dot';
      dot.setAttribute('aria-hidden', 'true');
      statusLabel.append(dot, document.createTextNode(loc(phase.badge, locale)));

      const hourglassCounter = document.createElement('span');
      hourglassCounter.id = 'tutorialHourglassPill';
      hourglassCounter.className = `tutorial-hourglass-counter${chargesLeft === 0 ? ' is-spent' : ''}`;
      hourglassCounter.dataset.charges = String(chargesLeft);
      hourglassCounter.append(
        createHourglassSvg('tutorial-pill-icon'),
        document.createTextNode(`${t('tutorial.hourglassLabel')}: ${chargesLeft}`)
      );

      this._dom.boardBadgeBar.append(statusLabel, hourglassCounter);
    }

    if (!this._dom.interactivePanel) return;
    this._dom.interactivePanel.replaceChildren();

    if (isPromptDisplay) {
      const actionLine = document.createElement('p');
      actionLine.className = 'tutorial-action-prompt is-crimson';
      actionLine.textContent = loc(phase.action, locale);
      this._dom.interactivePanel.append(actionLine);

      if (this.blunderWrongNudge) {
        const nudge = document.createElement('p');
        nudge.id = 'tutorialFeedback';
        nudge.className = 'tutorial-editorial-callout is-nudge';
        nudge.dataset.tone = 'nudge';
        nudge.textContent = loc(phase.wrongMoveNudge, locale);
        this._dom.interactivePanel.append(nudge);
      }
      return;
    }

    if (isBlunderDisplay) {
      // Compact real-game Post-Mortem panel — fits in 1 screen with zero scrolling!
      const pmPanel = document.createElement('div');
      pmPanel.id = 'tutorialPmPanel';
      pmPanel.className = 'postmortem-panel is-restored tutorial-pm-panel';

      const pmHead = document.createElement('div');
      pmHead.className = 'pm-head';

      const pmTitleRow = document.createElement('div');
      pmTitleRow.className = 'pm-title-row';

      const pmBadge = document.createElement('span');
      pmBadge.className = 'pm-badge';
      pmBadge.textContent = t('pm.badgeBlunder');

      const pmTools = document.createElement('div');
      pmTools.className = 'pm-title-tools';

      const isViewingBefore = this.blunderPmStep === 0;
      const btnBest = document.createElement('button');
      btnBest.type = 'button';
      btnBest.id = 'btnTutorialPmBest';
      btnBest.className = `pm-best-btn${isViewingBefore ? ' is-back-punish' : ''}`;
      btnBest.textContent = isViewingBefore ? t('pm.backToPunish') : t('pm.showBetterMove');
      btnBest.addEventListener('click', () => this._handlePmBestToggle());

      pmTools.append(btnBest);
      pmTitleRow.append(pmBadge, pmTools);

      const pmHeadline = document.createElement('p');
      pmHeadline.id = 'tutorialPmHeadline';
      pmHeadline.className = 'pm-headline';
      pmHeadline.textContent = this.blunderPmStep === 0
        ? loc(phase.pmHeadlineBefore, locale)
        : this.blunderPmStep === 2
          ? loc(phase.pmHeadlineCaptured, locale)
          : loc(phase.pmHeadlinePunish, locale);

      pmHead.append(pmTitleRow, pmHeadline);

      const pmControlsRow = document.createElement('div');
      pmControlsRow.className = 'tutorial-pm-controls-row';

      const pmChips = document.createElement('div');
      pmChips.className = 'pm-chips';
      pmChips.setAttribute('role', 'tablist');
      pmChips.setAttribute('aria-label', t('pm.chipsAria'));

      const chipSpecs = [
        { idx: 0, id: 'btnTutorialPmBefore', label: loc(phase.pmBeforeChip, locale), cls: 'chip-before' },
        { idx: 1, id: 'btnTutorialPmBlunder', label: step.puzzle.blunderSan, cls: 'chip-blunder' },
        { idx: 2, id: 'btnTutorialPmPunish', label: step.puzzle.punishSan, cls: 'chip-reply' }
      ];

      for (const spec of chipSpecs) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.id = spec.id;
        chip.className = `pm-chip ${spec.cls}${this.blunderPmStep === spec.idx ? ' active' : ''}`;
        chip.setAttribute('role', 'tab');
        chip.setAttribute('aria-selected', String(this.blunderPmStep === spec.idx));
        chip.textContent = spec.label;
        chip.addEventListener('click', () => this._setBlunderPmStep(spec.idx, { focusId: spec.id }));
        pmChips.append(chip);
      }

      const pmActions = document.createElement('div');
      pmActions.className = 'pm-actions';

      const btnRewind = document.createElement('button');
      btnRewind.type = 'button';
      btnRewind.id = 'btnTutorialRewind';
      btnRewind.className = 'pm-btn pm-btn-rollback tutorial-pm-rollback';
      btnRewind.append(
        createRollbackSvg('tutorial-btn-icon'),
        document.createTextNode(`${t('pm.rollback')} (1)`)
      );
      btnRewind.addEventListener('click', () => this._handleRewindClick());

      pmActions.append(btnRewind);
      pmControlsRow.append(pmChips, pmActions);
      pmPanel.append(pmHead, pmControlsRow);
      this._dom.interactivePanel.append(pmPanel);
      return;
    }

    if (this.blunderPhase === 'rewound') {
      const actionLine = document.createElement('p');
      actionLine.className = 'tutorial-action-prompt is-turn';
      actionLine.textContent = loc(phase.action, locale);
      this._dom.interactivePanel.append(actionLine);

      if (this.blunderWrongNudge) {
        const nudge = document.createElement('p');
        nudge.id = 'tutorialFeedback';
        nudge.className = 'tutorial-editorial-callout is-nudge';
        nudge.dataset.tone = 'nudge';
        nudge.textContent = loc(phase.wrongMoveNudge, locale);
        this._dom.interactivePanel.append(nudge);
      }
      return;
    }

    if (this.blunderPhase === 'completed') {
      const success = document.createElement('p');
      success.id = 'tutorialFeedback';
      success.className = 'tutorial-action-prompt is-success';
      success.dataset.tone = 'success';
      success.textContent = loc(phase.action, locale);
      this._dom.interactivePanel.append(success);
    }
  }

  _renderStaggerPanel(step, locale) {
    const phase = step.phases[this.staggerPhase];
    const isIntro = this.staggerPhase === 'stagger_intro';
    const isRiposte = this.staggerPhase === 'riposte_landed';

    if (this._dom.boardBadgeBar) {
      this._dom.boardBadgeBar.replaceChildren();

      const statusLabel = document.createElement('span');
      statusLabel.id = 'tutorialStatusPill';
      const tone = isIntro ? 'neutral' : isRiposte ? 'riposte' : 'stagger';
      statusLabel.className = `tutorial-status-label is-${tone}`;
      statusLabel.dataset.tone = tone;
      const dot = document.createElement('span');
      dot.className = 'tutorial-status-dot';
      dot.setAttribute('aria-hidden', 'true');
      statusLabel.append(dot, document.createTextNode(loc(phase.badge, locale)));

      this._dom.boardBadgeBar.append(statusLabel);
    }

    if (!this._dom.interactivePanel) return;
    this._dom.interactivePanel.replaceChildren();

    if (isIntro) {
      const watchLine = document.createElement('p');
      watchLine.className = 'tutorial-action-prompt is-neutral';
      watchLine.textContent = loc(phase.action, locale);
      this._dom.interactivePanel.append(watchLine);
      return;
    }

    // Real in-game Stagger / Riposte golden banner!
    const banner = document.createElement('div');
    banner.id = 'tutorialStaggerBanner';
    banner.className = isRiposte ? 'riposte-banner tutorial-live-banner' : 'stagger-banner tutorial-live-banner';

    const sigil = document.createElement('span');
    sigil.className = isRiposte ? 'riposte-sigil' : 'stagger-sigil';
    sigil.setAttribute('aria-hidden', 'true');
    sigil.textContent = '✦';

    const badge = document.createElement('span');
    badge.className = isRiposte ? 'riposte-badge' : 'stagger-badge';
    badge.textContent = isRiposte
      ? loc(step.phases.riposte_landed.badge, locale).replace(/^✦\s*/, '')
      : loc(step.staggerOverlayTitle, locale);

    const sep = document.createElement('span');
    sep.className = isRiposte ? 'riposte-sep' : 'stagger-sep';
    sep.setAttribute('aria-hidden', 'true');
    sep.textContent = '·';

    const prompt = document.createElement('span');
    prompt.className = isRiposte ? 'riposte-prompt' : 'stagger-prompt';
    prompt.textContent = loc(phase.bannerPrompt, locale);

    banner.append(sigil, badge, sep, prompt);
    this._dom.interactivePanel.append(banner);

    if (!isRiposte) {
      const actionLine = document.createElement('p');
      actionLine.className = 'tutorial-action-prompt is-turn';
      actionLine.textContent = loc(phase.action, locale);
      this._dom.interactivePanel.append(actionLine);

      if (!this.staggerForesightShown) {
        const btnForesight = document.createElement('button');
        btnForesight.type = 'button';
        btnForesight.id = 'btnTutorialForesight';
        btnForesight.className = 'tutorial-action-btn tutorial-foresight-btn';
        btnForesight.append(
          createEyeSvg(),
          document.createTextNode(t('tutorial.foresightBtn'))
        );
        btnForesight.addEventListener('click', () => this._handleForesightClick());
        this._dom.interactivePanel.append(btnForesight);
      } else {
        const principle = document.createElement('p');
        principle.id = 'tutorialForesightPill';
        principle.className = 'tutorial-editorial-callout is-hint';
        principle.tabIndex = -1;

        const label = document.createElement('strong');
        label.textContent = `${t('tutorial.foresightLabel')} `;
        principle.append(label, document.createTextNode(loc(step.foresightPrinciple, locale)));
        this._dom.interactivePanel.append(principle);
      }

      if (this.staggerWrongNudge) {
        const nudge = document.createElement('p');
        nudge.id = 'tutorialFeedback';
        nudge.className = 'tutorial-editorial-callout is-nudge';
        nudge.dataset.tone = 'nudge';
        nudge.textContent = loc(phase.wrongMoveNudge, locale);
        this._dom.interactivePanel.append(nudge);
      }
    } else {
      const success = document.createElement('p');
      success.id = 'tutorialFeedback';
      success.className = 'tutorial-action-prompt is-success';
      success.dataset.tone = 'success';
      success.textContent = loc(phase.action, locale);
      this._dom.interactivePanel.append(success);
    }
  }

  _renderFinaleStep(step, locale) {
    if (!this._dom.staticStage) return;
    this._dom.staticStage.replaceChildren();

    const wrap = document.createElement('div');
    wrap.className = 'tutorial-finale-stage';

    const vitSection = document.createElement('section');
    vitSection.className = 'tutorial-vitality-strip';

    const vitHead = document.createElement('h3');
    vitHead.className = 'tutorial-section-heading';
    vitHead.textContent = loc(step.vitality.heading, locale);

    const vitGrid = document.createElement('div');
    vitGrid.className = 'tutorial-vitality-stages';

    for (const st of step.vitality.stages) {
      const item = document.createElement('div');
      item.className = `tutorial-vit-stage is-${st.key}`;

      const lbl = document.createElement('span');
      lbl.className = 'tutorial-vit-label';
      lbl.textContent = loc(st.label, locale);

      const bar = document.createElement('div');
      bar.className = 'tutorial-vit-bar';
      bar.setAttribute('aria-hidden', 'true');

      const fill = document.createElement('span');
      fill.className = `tutorial-vit-fill is-${st.key}`;
      bar.appendChild(fill);

      item.append(lbl, bar);
      vitGrid.appendChild(item);
    }

    const vitDesc = document.createElement('p');
    vitDesc.className = 'tutorial-vit-desc';
    vitDesc.textContent = loc(step.vitality.desc, locale);

    vitSection.append(vitHead, vitGrid, vitDesc);

    const launchSection = document.createElement('section');
    launchSection.className = 'tutorial-launch-section';

    const chooseTitle = document.createElement('h3');
    chooseTitle.className = 'tutorial-choose-heading';
    chooseTitle.textContent = loc(step.chooseHeading, locale);

    const ctaRow = document.createElement('div');
    ctaRow.className = 'tutorial-launch-grid';

    const buildLaunchButton = ({ id, modeId, extraClass, mainLabel, tagText, descText, targetMode }) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = id;
      btn.className = `tutorial-launch-btn ${extraClass}`;

      const top = document.createElement('span');
      top.className = 'tutorial-launch-top';

      const titleGroup = document.createElement('span');
      titleGroup.className = 'tutorial-launch-title-group';
      const main = document.createElement('span');
      main.className = 'tutorial-launch-main';
      main.textContent = mainLabel;
      titleGroup.append(createModeIconSvg(modeId), main);

      const chevron = document.createElement('span');
      chevron.className = 'tutorial-launch-arrow';
      chevron.setAttribute('aria-hidden', 'true');
      chevron.textContent = '›';

      top.append(titleGroup, chevron);

      const tag = document.createElement('span');
      tag.className = 'tutorial-launch-tag';
      tag.textContent = tagText;

      const desc = document.createElement('span');
      desc.className = 'tutorial-launch-desc';
      desc.textContent = descText;

      btn.append(top, tag, desc);
      btn.addEventListener('click', () => {
        this.close({ targetMode, dismissed: false });
      });
      return btn;
    };

    const btnCrypt = buildLaunchButton({
      id: 'btnTutorialEnterCrypt',
      modeId: 'crypt',
      extraClass: 'is-crypt',
      mainLabel: t('tutorial.enterCrypt'),
      tagText: loc(step.cryptTag, locale),
      descText: loc(this.isInCryptBattle() ? step.cryptResumeDesc : step.cryptDesc, locale),
      targetMode: 'crypt'
    });

    const btnTrainer = buildLaunchButton({
      id: 'btnTutorialStartTrainer',
      modeId: 'trainer',
      extraClass: 'is-trainer',
      mainLabel: t('tutorial.startTrainer'),
      tagText: loc(step.trainerTag, locale),
      descText: loc(step.trainerDesc, locale),
      targetMode: 'trainer'
    });

    ctaRow.append(btnTrainer, btnCrypt);

    const note = document.createElement('p');
    note.className = 'tutorial-replay-note';
    note.innerHTML = t('tutorial.replayNoteHtml');

    launchSection.append(chooseTitle, ctaRow, note);
    wrap.append(vitSection, launchSection);
    this._dom.staticStage.appendChild(wrap);
  }

  _renderFooter(step) {
    const isFirst = this.stepIndex === 0;
    const isWelcome = step.kind === 'welcome';
    const isLast = step.kind === 'finale';

    if (this._dom.btnSkip) {
      this._dom.btnSkip.textContent = t('tutorial.skip');
    }

    if (this._dom.btnBack) {
      this._dom.btnBack.textContent = `‹ ${t('tutorial.back')}`;
      this._dom.btnBack.classList.toggle('hidden', isFirst);
    }

    if (this._dom.btnNext) {
      this._dom.btnNext.textContent = isWelcome
        ? `${t('tutorial.startBtn')} ›`
        : `${t('tutorial.next')} ›`;
      this._dom.btnNext.classList.toggle('hidden', isLast);
      this._dom.btnNext.disabled = !this._canAdvance();
    }
  }
}
