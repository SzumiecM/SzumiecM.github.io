/**
 * Doggos — Ultra-Efficient 3-Layer Hybrid SVG + Sprite-Atlas Canvas Renderer
 *
 * Architecture (Mobile Battery & Thermal First, Rich Animations Always):
 *  - Layer 1 (`#svgBoard`, 380x584): Event-driven static Kennel Yard, Feeding Bowls, & Belt Frame.
 *      * ZERO per-frame JS DOM mutations, ZERO per-frame getAttribute() reads!
 *      * Yard updates ONLY on DISPATCH/UNLOCK (never during FEED/BOARD combos).
 *      * Shakes, hints, blocker flashes, & bowl bounces run on GPU CSS @keyframes.
 *  - Layer 2 (`#beltCanvas`, 380x162): Compact top-strip GPU Sprite-Atlas Canvas.
 *      * Blits moving belt treads, 20 sliding pipe snacks, & 20 orbiting belt snacks via `drawImage`
 *        at ~0.2ms/frame (72% fewer pixels than full-screen redraw, zero SVG re-rasterization!).
 *      * Cruises cleanly at 30fps while thinking, ramps to silky 60fps on any interaction.
 *  - Layer 3 (`#fxCanvas`, 380x584): On-demand 60fps Juicy FX & Particle Canvas.
 *      * Completely asleep (0 draws, 0 clears) when idle!
 *      * Powers squash-and-stretch pet hops, snack flights, chomp crumbs, depart hearts/crowns,
 *        key-gate unlock bursts, and Level Clear confetti!
 */

import {
  svgEl,
  getBreedStyle,
  buildCatCardPath,
  createMiniFoodBadge,
  createPipeSpeciesIcon,
  createKeyBadge,
  createDogPortrait,
  createBoldArrow,
} from './svgTheme.js?v=9';
import { SpriteAtlas } from './spriteAtlas.js?v=9';
import {
  buildGridMap,
  inspectDogAction,
  getNextFeedSide,
  pickBoardingBayIndex,
  pullOneTreatToRing,
  settleState,
  updateGameStatus,
} from '../engine/sim.js?v=9';
import { isCatColor } from '../engine/config.js?v=9';

const VB_W = 380;
const VB_H = 584;
const BELT_CANVAS_H = 162; // Covers y: 0..162 (Pipe + Spinning Oval Belt ONLY!)

// Top Feeder Pipe geometry (standing squeezed vertical snacks)
const PIPE_Y = 23;
const SINGLE_PEEK_COUNT = 20;
const SINGLE_STEP = 14.4;
const SPECIES_PEEK_COUNT = 10;
const SPECIES_STEP = 14.5;
const SINGLE_MOUTH = { x: 322, y: 54 };
const LEFT_MOUTH = { x: 172, y: 54 };
const RIGHT_MOUTH = { x: 208, y: 54 };

// Compact, densely-packed Spinning Oval Belt
const BELT_CX = 190;
const BELT_CY = 105;
const BELT_HALF_STRAIGHT = 94;
const BELT_RADIUS = 33;
const BELT_STRAIGHT_LEN = BELT_HALF_STRAIGHT * 2;
const BELT_ARC_LEN = Math.PI * BELT_RADIUS;
const BELT_PERIMETER = BELT_STRAIGHT_LEN * 2 + BELT_ARC_LEN * 2;

// Dynamic 3 / 4 / 5 Feeding Bowls
const BAY_Y = 166;
const BAY_H = 72;

// Roomy Kennel Yard departure grid
const YARD_X = 10;
const YARD_Y = 248;
const YARD_W = VB_W - 20;
const YARD_H = 328;

// Cruise smoothly at ~30fps when idle; instantly full 60fps during any FX/particles/combo!
const IDLE_FRAME_MS = 32;

// Reusable scratch point (zero heap allocations in rAF loop)
const _pt = { x: 0, y: 0 };

function sampleStadiumPointOut(t, out) {
  let u = t % 1;
  if (u < 0) u += 1;
  let dist = u * BELT_PERIMETER;

  if (dist < BELT_STRAIGHT_LEN) {
    out.x = BELT_CX - BELT_HALF_STRAIGHT + dist;
    out.y = BELT_CY - BELT_RADIUS;
    return out;
  }
  dist -= BELT_STRAIGHT_LEN;

  if (dist < BELT_ARC_LEN) {
    const a = -Math.PI / 2 + (dist / BELT_ARC_LEN) * Math.PI;
    out.x = BELT_CX + BELT_HALF_STRAIGHT + Math.cos(a) * BELT_RADIUS;
    out.y = BELT_CY + Math.sin(a) * BELT_RADIUS;
    return out;
  }
  dist -= BELT_ARC_LEN;

  if (dist < BELT_STRAIGHT_LEN) {
    out.x = BELT_CX + BELT_HALF_STRAIGHT - dist;
    out.y = BELT_CY + BELT_RADIUS;
    return out;
  }
  dist -= BELT_STRAIGHT_LEN;

  const a = Math.PI / 2 + (dist / BELT_ARC_LEN) * Math.PI;
  out.x = BELT_CX - BELT_HALF_STRAIGHT + Math.cos(a) * BELT_RADIUS;
  out.y = BELT_CY + Math.sin(a) * BELT_RADIUS;
  return out;
}

function buildStadiumPath2D(r) {
  const p = new Path2D();
  const lx = BELT_CX - BELT_HALF_STRAIGHT;
  const rx = BELT_CX + BELT_HALF_STRAIGHT;
  p.moveTo(lx, BELT_CY - r);
  p.lineTo(rx, BELT_CY - r);
  p.arc(rx, BELT_CY, r, -Math.PI / 2, Math.PI / 2, false);
  p.lineTo(lx, BELT_CY + r);
  p.arc(lx, BELT_CY, r, Math.PI / 2, (Math.PI * 3) / 2, false);
  p.closePath();
  return p;
}

function drawRoundedStrokeRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawHeart(ctx, x, y, size, color, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.scale(size / 10, size / 10);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, 3);
  ctx.bezierCurveTo(-5, -2, -6, -7, -2.5, -7);
  ctx.bezierCurveTo(-0.5, -7, 0, -5, 0, -4);
  ctx.bezierCurveTo(0, -5, 0.5, -7, 2.5, -7);
  ctx.bezierCurveTo(6, -7, 5, -2, 0, 3);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawStar(ctx, x, y, r, color, alpha, rot) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const rad = i % 2 === 0 ? r : r * 0.42;
    const a = (i * Math.PI) / 4;
    if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
    else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export class DoggosRenderer {
  constructor(stageEl, svgRoot, beltCanvas, fxCanvas, options = {}) {
    this.stageEl = stageEl;
    this.wrapEl = stageEl.parentElement;
    this.svg = svgRoot;
    this.svg.setAttribute('viewBox', `0 0 ${VB_W} ${VB_H}`);

    this.beltCanvas = beltCanvas;
    this.fxCanvas = fxCanvas;
    this.beltCtx = beltCanvas.getContext('2d');
    this.fxCtx = fxCanvas.getContext('2d');

    this.dpr = Math.max(1, Math.min(window.devicePixelRatio || 2, 2));
    this.atlas = new SpriteAtlas(this.dpr);
    this.beltTrackPath = typeof Path2D !== 'undefined' ? buildStadiumPath2D(BELT_RADIUS) : null;
    this.stageScale = 1;

    this.onDogTap = options.onDogTap || (() => {});
    this.onProgress = options.onProgress || null;
    this.onSettledStatus = options.onSettledStatus || null;
    this.onUnlockGate = options.onUnlockGate || null;
    this.sound = options.sound || null;

    this.reducedMotion = Boolean(options.reducedMotion);
    this.batterySaver = Boolean(options.batterySaver);
    this.speedMultiplier = options.speedMultiplier || 1;
    this.modalPaused = false;

    this.level = null;
    this.state = null;

    this.layers = {};
    this.bayNodes = [];
    this.bayMetrics = { w: 78, gap: 10, startX: 16 };
    this.dogNodes = new Map();
    this.leashNodes = [];

    this.beltPhase = 0;
    this.rafId = null;
    this.lastFrameTime = 0;
    this.activeFx = [];
    this.particles = [];
    this.fxCanvasDirty = false;

    this.hiddenRingSlots = new Map();
    this.pendingBayPets = new Map();
    this.leftPipeSlide = { startMs: 0, durMs: 120 };
    this.rightPipeSlide = { startMs: 0, durMs: 120 };
    this.leftPipeGlowExpire = 0;
    this.rightPipeGlowExpire = 0;

    // Concurrent Multi-Bowl Live Stepper state
    this.pendingFeedSides = [];
    this.nextFeedAt = 0;
    this.inFlightBoardCount = 0;
    this.liveSimActive = false;
    this.didLiveStepSinceSettle = false;
    this.mountGeneration = 0;
    this.reportedEndStatus = null;

    this.hintDogId = null;
    this.blockerTimers = new Map();
    this.shakeTimers = new Map();
    this.bayWarnTimer = null;

    this._onTick = this._onTick.bind(this);
    this._onResize = this._onResize.bind(this);

    this._setupBaseLayers();
    this._initResizeHandling();
  }

  _setupBaseLayers() {
    this.svg.textContent = '';

    this.layers.bg = svgEl('g', { class: 'layer-bg' });
    this.layers.belt = svgEl('g', { class: 'layer-belt' });
    this.layers.bays = svgEl('g', { class: 'layer-bays' });
    this.layers.yard = svgEl('g', { class: 'layer-yard' });
    this.layers.dogs = svgEl('g', { class: 'layer-dogs' });

    this.svg.appendChild(this.layers.bg);
    this.svg.appendChild(this.layers.belt);
    this.svg.appendChild(this.layers.bays);
    this.svg.appendChild(this.layers.yard);
    this.svg.appendChild(this.layers.dogs);
  }

  _initResizeHandling() {
    this._onResize();
    if (typeof ResizeObserver !== 'undefined' && this.wrapEl) {
      this.resizeObserver = new ResizeObserver(() => this._onResize());
      this.resizeObserver.observe(this.wrapEl);
    } else {
      window.addEventListener('resize', this._onResize, { passive: true });
    }
  }

  _onResize() {
    if (!this.wrapEl) return;
    const rect = this.wrapEl.getBoundingClientRect();
    const wrapW = Math.max(180, rect.width);
    const wrapH = Math.max(280, rect.height);

    const scale = Math.min(wrapW / VB_W, wrapH / VB_H);
    const stageW = Math.max(1, Math.floor(VB_W * scale));
    const stageH = Math.max(1, Math.floor(VB_H * scale));
    const beltCssH = stageH * (BELT_CANVAS_H / VB_H);

    this.stageScale = stageW / VB_W;
    this.stageEl.style.width = `${stageW}px`;
    this.stageEl.style.height = `${stageH}px`;

    const dpr = Math.max(1, Math.min(window.devicePixelRatio || 2, 2));
    if (Math.abs(dpr - this.dpr) > 0.1) {
      this.dpr = dpr;
      this.atlas = new SpriteAtlas(dpr);
    }

    const bW = Math.max(1, Math.round(stageW * this.dpr));
    const bH = Math.max(1, Math.round(beltCssH * this.dpr));
    if (this.beltCanvas.width !== bW || this.beltCanvas.height !== bH) {
      this.beltCanvas.width = bW;
      this.beltCanvas.height = bH;
    }

    const fW = Math.max(1, Math.round(stageW * this.dpr));
    const fH = Math.max(1, Math.round(stageH * this.dpr));
    if (this.fxCanvas.width !== fW || this.fxCanvas.height !== fH) {
      this.fxCanvas.width = fW;
      this.fxCanvas.height = fH;
    }

    if (this.beltCtx) {
      const sx = bW / VB_W;
      const sy = bH / BELT_CANVAS_H;
      this.beltCtx.setTransform(sx, 0, 0, sy, 0, 0);
    }
    if (this.fxCtx) {
      const sx = fW / VB_W;
      const sy = fH / VB_H;
      this.fxCtx.setTransform(sx, 0, 0, sy, 0, 0);
    }

    if (this.state) {
      this._drawBeltCanvas(performance.now());
    }
  }

  _bayCenter(slotIndex) {
    const { w, gap, startX } = this.bayMetrics;
    return {
      x: startX + slotIndex * (w + gap) + w / 2,
      y: BAY_Y + BAY_H / 2,
    };
  }

  setPreferences({ reducedMotion, batterySaver, speedMultiplier }) {
    const wasMinimal = this.isMotionMinimal();
    if (reducedMotion !== undefined) this.reducedMotion = Boolean(reducedMotion);
    if (batterySaver !== undefined) this.batterySaver = Boolean(batterySaver);
    if (speedMultiplier !== undefined) this.speedMultiplier = speedMultiplier;

    if (this.isMotionMinimal()) {
      if (!wasMinimal) {
        this.flushLiveToSettled();
      }
      this.pause();
    } else {
      this.wake();
    }
    if (this.state) {
      this._drawBeltCanvas(performance.now());
    }
  }

  /**
   * Synchronously finish any in-flight pet hops / treat flights and settle state cleanly
   * (prevents half-departed full bowls when switching into Battery Saver / Reduced Motion mid-flight).
   */
  flushLiveToSettled() {
    this.activeFx.length = 0;
    this.particles.length = 0;
    this.pendingBayPets.clear();
    this.hiddenRingSlots.clear();
    this.inFlightBoardCount = 0;
    this.nextFeedAt = 0;

    if (this.fxCtx && this.fxCanvasDirty) {
      this.fxCtx.clearRect(0, 0, VB_W, VB_H);
      this.fxCanvasDirty = false;
    }

    const st = this.state;
    if (!st) return;

    const hadQueuedWork = this.liveSimActive || this.pendingFeedSides.length > 0;
    if (st.status === 'PLAYING') {
      settleState(st, null, this.pendingFeedSides);
    }
    this.pendingFeedSides.length = 0;
    this.liveSimActive = false;
    this.didLiveStepSinceSettle = false;

    for (let i = 0; i < st.bays.length; i++) {
      st.bays[i].displayFilled = st.bays[i].filled;
      st.bays[i].arrivingUntil = 0;
      st.bays[i].nextBoardAt = 0;
    }

    this.syncState(st, { yard: true, bays: true, counts: true });
    this._drawBeltCanvas(performance.now());

    if ((st.status === 'WON' || st.status === 'LOST') && this.reportedEndStatus !== st.status) {
      this.reportedEndStatus = st.status;
      if (this.onSettledStatus) this.onSettledStatus(st.status);
    } else if (hadQueuedWork && st.status === 'PLAYING' && this.onSettledStatus) {
      this.onSettledStatus('PLAYING');
    }
  }

  setModalPaused(flag) {
    this.modalPaused = Boolean(flag);
    if (this.modalPaused) {
      // Allow celebration confetti to finish if running; otherwise pause immediately
      if (this.particles.length === 0 && this.activeFx.length === 0) {
        this.pause();
      }
    } else {
      this.wake();
    }
  }

  isMotionMinimal() {
    return this.reducedMotion || this.batterySaver;
  }

  wake() {
    if (document.hidden || this.rafId !== null || !this.level) return;
    const hasFx = this._hasActiveLiveWork();
    if (this.isMotionMinimal() && !hasFx) return;
    if (this.modalPaused && !hasFx) return;
    this.lastFrameTime = performance.now();
    this.rafId = requestAnimationFrame(this._onTick);
  }

  _hasActiveLiveWork() {
    if (this.activeFx.length > 0 || this.particles.length > 0) return true;
    if (this.pendingBayPets.size > 0 || this.hiddenRingSlots.size > 0 || this.inFlightBoardCount > 0) return true;
    if (this.liveSimActive && this.state && this.state.status === 'PLAYING') return true;
    return false;
  }

  pause() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  mountLevel(level, state) {
    this.mountGeneration++;
    this.level = level;
    this.state = state;
    this.hintDogId = null;
    this._clearAllTimers();
    this.hiddenRingSlots.clear();
    this.pendingBayPets.clear();
    this.pendingFeedSides.length = 0;
    this.nextFeedAt = 0;
    this.inFlightBoardCount = 0;
    this.liveSimActive = state.status === 'PLAYING' && this._canLiveStepNow(0);
    this.didLiveStepSinceSettle = false;
    this.reportedEndStatus = null;
    this.activeFx.length = 0;
    this.particles.length = 0;
    if (this.fxCtx && this.fxCanvasDirty) {
      this.fxCtx.clearRect(0, 0, VB_W, VB_H);
      this.fxCanvasDirty = false;
    }
    this.beltPhase = 0;

    // Initialize displayFilled on any already-docked bays (e.g. hydrated mid-game cache)
    for (let i = 0; i < state.bays.length; i++) {
      if (state.bays[i].displayFilled === undefined) {
        state.bays[i].displayFilled = state.bays[i].filled;
      }
    }

    this._buildStaticBeltFrame(level);
    this._buildBays(level);
    this._buildYardAndDogs(level);
    this.syncState(state, { yard: true, bays: true, counts: true });
    this._onResize();
    this.wake();
  }

  _clearAllTimers() {
    for (const id of this.blockerTimers.values()) clearTimeout(id);
    this.blockerTimers.clear();
    for (const id of this.shakeTimers.values()) clearTimeout(id);
    this.shakeTimers.clear();
    if (this.bayWarnTimer) {
      clearTimeout(this.bayWarnTimer);
      this.bayWarnTimer = null;
    }
  }

  _buildStaticBeltFrame(level) {
    const g = this.layers.belt;
    g.textContent = '';

    if (level.pipeMode === 'single') {
      // Static single pipe shell
      g.appendChild(svgEl('path', {
        d: 'M 14,6 L 326,6 Q 336,6 336,16 L 336,61 L 308,61 L 308,40 L 14,40 Q 8,40 8,34 L 8,12 Q 8,6 14,6 Z',
        fill: '#151c2c',
        stroke: 'rgba(255,255,255,0.14)',
        'stroke-width': 1.3,
        'stroke-linejoin': 'round',
      }));
      // Drop chevron
      g.appendChild(svgEl('path', {
        d: 'M 317,45 L 322,51 L 327,45',
        fill: 'none',
        stroke: '#fbbf24',
        'stroke-width': 2.2,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      }));
      // Tail count pill on far left
      const pill = svgEl('g', { transform: `translate(24, ${PIPE_Y})` });
      pill.appendChild(svgEl('rect', { x: -15, y: -10, width: 30, height: 20, rx: 6, fill: '#0b101b', stroke: 'rgba(255,255,255,0.16)', 'stroke-width': 1 }));
      this.leftCountText = svgEl('text', { x: 0, y: 3.3, 'text-anchor': 'middle', 'font-size': 8.2, 'font-weight': 800, fill: '#cbd5e1' });
      pill.appendChild(this.leftCountText);
      g.appendChild(pill);
      this.rightCountText = null;
    } else {
      // SPECIES SPLIT PIPES (Left = Bones ONLY, Right = Fish ONLY)
      g.appendChild(svgEl('path', {
        d: 'M 10,6 L 176,6 Q 185,6 185,15 L 185,56 L 159,56 L 159,40 L 10,40 Q 5,40 5,34 L 5,12 Q 5,6 10,6 Z',
        fill: '#171c2b',
        stroke: 'rgba(250,204,21,0.34)',
        'stroke-width': 1.4,
        'stroke-linejoin': 'round',
      }));
      g.appendChild(svgEl('path', {
        d: 'M 370,6 L 204,6 Q 195,6 195,15 L 195,56 L 221,56 L 221,40 L 370,40 Q 375,40 375,34 L 375,12 Q 375,6 370,6 Z',
        fill: '#131d2d',
        stroke: 'rgba(56,189,248,0.34)',
        'stroke-width': 1.4,
        'stroke-linejoin': 'round',
      }));
      g.appendChild(svgEl('path', { d: 'M 167,43.5 L 172,49.5 L 177,43.5', fill: 'none', stroke: '#facc15', 'stroke-width': 2.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
      g.appendChild(svgEl('path', { d: 'M 203,43.5 L 208,49.5 L 213,43.5', fill: 'none', stroke: '#38bdf8', 'stroke-width': 2.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));

      const makeSpeciesPill = (x, species, accent) => {
        const b = svgEl('g', { transform: `translate(${x}, 49)` });
        b.appendChild(svgEl('rect', { x: -34, y: -7.5, width: 68, height: 15, rx: 6, fill: '#0b101b', stroke: accent, 'stroke-width': 1 }));
        const icon = createPipeSpeciesIcon(species);
        icon.setAttribute('transform', 'translate(-20, 0) scale(0.85)');
        b.appendChild(icon);
        const txt = svgEl('text', { x: 8, y: 3, 'text-anchor': 'middle', 'font-size': 7.8, 'font-weight': 800, fill: '#e2e8f0' });
        b.appendChild(txt);
        g.appendChild(b);
        return txt;
      };
      this.leftCountText = makeSpeciesPill(40, 'dog', 'rgba(250,204,21,0.45)');
      this.rightCountText = makeSpeciesPill(340, 'cat', 'rgba(56,189,248,0.45)');
    }

    // Static Belt Track outer shell & dark inner island (moving dashes + snacks draw on beltCanvas!)
    const outerR = BELT_RADIUS + 18;
    const innerR = BELT_RADIUS - 18;
    const stadiumPath = (r) => {
      const lx = BELT_CX - BELT_HALF_STRAIGHT;
      const rx = BELT_CX + BELT_HALF_STRAIGHT;
      return `M ${lx},${BELT_CY - r} L ${rx},${BELT_CY - r} A ${r},${r} 0 0,1 ${rx},${BELT_CY + r} L ${lx},${BELT_CY + r} A ${r},${r} 0 0,1 ${lx},${BELT_CY - r} Z`;
    };

    g.appendChild(svgEl('path', {
      d: stadiumPath(outerR),
      fill: '#151c2c',
      stroke: 'rgba(255,255,255,0.14)',
      'stroke-width': 1.6,
    }));
    g.appendChild(svgEl('path', {
      d: stadiumPath(innerR),
      fill: '#0e1320',
      stroke: 'rgba(255,255,255,0.09)',
      'stroke-width': 1.2,
    }));

    this.centerCountText = svgEl('text', {
      x: BELT_CX,
      y: BELT_CY - 1,
      'text-anchor': 'middle',
      'font-size': 17,
      'font-weight': 800,
      fill: '#f8fafc',
    });
    this.centerSubText = svgEl('text', {
      x: BELT_CX,
      y: BELT_CY + 12,
      'text-anchor': 'middle',
      'font-size': 8.5,
      'font-weight': 700,
      'letter-spacing': '0.06em',
      fill: '#94a3b8',
    });
    this.centerSubText.textContent = level.hasCats ? 'SNACKS LEFT' : 'BONES LEFT';
    g.appendChild(this.centerCountText);
    g.appendChild(this.centerSubText);
  }

  _buildBays(level) {
    const g = this.layers.bays;
    g.textContent = '';
    this.bayNodes = [];

    const k = level.maxBays;
    const gap = k >= 5 ? 6 : k === 3 ? 14 : 10;
    const w = k >= 5 ? 65 : k === 3 ? 96 : 78;
    const startX = (VB_W - (w * k + gap * (k - 1))) / 2;
    this.bayMetrics = { w, gap, startX };

    for (let i = 0; i < k; i++) {
      const x = startX + i * (w + gap);
      const y = BAY_Y;
      const bayG = svgEl('g', { class: 'bay-slot', transform: `translate(${x}, ${y})` });
      const inner = svgEl('g', { class: 'bay-inner' });
      bayG.appendChild(inner);

      const bg = svgEl('rect', {
        x: 0,
        y: 0,
        width: w,
        height: BAY_H,
        rx: 13,
        fill: '#141a28',
        stroke: 'rgba(255,255,255,0.13)',
        'stroke-width': 1.5,
      });
      inner.appendChild(bg);

      const emptyIcon = svgEl('g', { transform: `translate(${w / 2}, 33)`, opacity: 0.35 });
      emptyIcon.appendChild(svgEl('path', {
        d: 'M-13,0 L-9,10 L9,10 L13,0 Z',
        fill: 'none',
        stroke: '#94a3b8',
        'stroke-width': 1.6,
        'stroke-dasharray': '3 3',
        'stroke-linejoin': 'round',
      }));
      inner.appendChild(emptyIcon);

      const dogScale = k >= 5 ? 0.84 : 0.94;
      const dogHolder = svgEl('g', { transform: `translate(${w / 2}, 28) scale(${dogScale})` });
      inner.appendChild(dogHolder);

      const bowlRim = svgEl('rect', {
        x: 6,
        y: 45,
        width: w - 12,
        height: 11,
        rx: 5.5,
        fill: '#1e293b',
        opacity: 0,
      });
      inner.appendChild(bowlRim);

      const pipsG = svgEl('g', { transform: `translate(${w / 2}, 63)` });
      inner.appendChild(pipsG);

      const countText = svgEl('text', {
        x: w / 2,
        y: 53.5,
        'text-anchor': 'middle',
        'font-size': 8.8,
        'font-weight': 800,
        fill: '#0f172a',
      });
      inner.appendChild(countText);

      const keyBadge = svgEl('g', { transform: `translate(${w - 10}, 10)`, opacity: 0 });
      keyBadge.appendChild(createKeyBadge());
      inner.appendChild(keyBadge);

      g.appendChild(bayG);
      this.bayNodes.push({
        root: bayG,
        inner,
        bg,
        emptyIcon,
        dogHolder,
        bowlRim,
        pipsG,
        countText,
        keyBadge,
        w,
        popToggle: false,
        lastDogId: -1,
        lastFilled: -1,
      });
    }
  }

  _triggerBayPop(baySlot) {
    if (this.isMotionMinimal()) return;
    const ui = this.bayNodes[baySlot];
    if (!ui) return;
    ui.popToggle = !ui.popToggle;
    ui.inner.classList.remove('bay-pop-a', 'bay-pop-b');
    ui.inner.classList.add(ui.popToggle ? 'bay-pop-a' : 'bay-pop-b');
  }

  _buildYardAndDogs(level) {
    const yardG = this.layers.yard;
    const dogsG = this.layers.dogs;
    yardG.textContent = '';
    dogsG.textContent = '';
    this.dogNodes.clear();
    this.leashNodes = [];

    yardG.appendChild(svgEl('rect', {
      x: YARD_X,
      y: YARD_Y,
      width: YARD_W,
      height: YARD_H,
      rx: 16,
      fill: '#121826',
      stroke: 'rgba(255,255,255,0.08)',
      'stroke-width': 1.4,
    }));

    const pad = 7;
    const availW = YARD_W - pad * 2;
    const availH = YARD_H - pad * 2;
    this.cellGap = (level.cols >= 7 || level.rows >= 7) ? 3.5 : (level.cols >= 6 || level.rows >= 6) ? 4.5 : 6;
    const maxCellW = (availW - this.cellGap * (level.cols - 1)) / level.cols;
    const maxCellH = (availH - this.cellGap * (level.rows - 1)) / level.rows;
    this.cellSize = Math.floor(Math.min(maxCellW, maxCellH, 66));

    const totalW = this.cellSize * level.cols + this.cellGap * (level.cols - 1);
    const totalH = this.cellSize * level.rows + this.cellGap * (level.rows - 1);
    this.gridOriginX = YARD_X + Math.floor((YARD_W - totalW) / 2);
    this.gridOriginY = YARD_Y + Math.floor((YARD_H - totalH) / 2);

    for (let r = 0; r < level.rows; r++) {
      for (let c = 0; c < level.cols; c++) {
        const cx = this.gridOriginX + c * (this.cellSize + this.cellGap) + this.cellSize / 2;
        const cy = this.gridOriginY + r * (this.cellSize + this.cellGap) + this.cellSize / 2;
        yardG.appendChild(svgEl('circle', { cx, cy, r: 1.8, fill: 'rgba(255,255,255,0.06)' }));
      }
    }

    const compact = this.cellSize <= 48;

    for (let i = 0; i < level.dogs.length; i++) {
      const dog = level.dogs[i];
      const st = getBreedStyle(dog.color);
      const isCat = st.species === 'cat';
      const minR = Math.min(...dog.cells.map((p) => p[0]));
      const maxR = Math.max(...dog.cells.map((p) => p[0]));
      const minC = Math.min(...dog.cells.map((p) => p[1]));
      const maxC = Math.max(...dog.cells.map((p) => p[1]));

      const x = this.gridOriginX + minC * (this.cellSize + this.cellGap);
      const y = this.gridOriginY + minR * (this.cellSize + this.cellGap);
      const w = (maxC - minC + 1) * this.cellSize + (maxC - minC) * this.cellGap;
      const h = (maxR - minR + 1) * this.cellSize + (maxR - minR) * this.cellGap;

      const tileG = svgEl('g', {
        class: 'dog-tile',
        transform: `translate(${x}, ${y})`,
        tabindex: '0',
        role: 'button',
        'data-dog-id': dog.id,
        'aria-label': `${dog.isBoss ? 'Boss ' : ''}${st.name} (${isCat ? 'eats Fish' : 'eats Bones'}), needs ${dog.capacity}, facing ${dog.dir}`,
      });

      const shakeG = svgEl('g', { class: 'dog-shake' });
      tileG.appendChild(shakeG);

      const bodyG = svgEl('g', { class: 'dog-body' });
      shakeG.appendChild(bodyG);

      const radius = compact ? 9 : 11;
      let cardRect;
      if (isCat) {
        const catPath = buildCatCardPath(w, h, radius);
        bodyG.appendChild(svgEl('path', { d: catPath, transform: 'translate(0, 2.5)', fill: st.deep, opacity: 0.82 }));
        cardRect = svgEl('path', {
          d: catPath,
          fill: '#0f1324',
          stroke: st.fill,
          'stroke-width': compact ? 2.2 : 2.5,
          'stroke-linejoin': 'round',
        });
        bodyG.appendChild(cardRect);
        bodyG.appendChild(svgEl('path', { d: catPath, fill: st.fill, opacity: 0.24 }));
      } else {
        bodyG.appendChild(svgEl('rect', { x: 0, y: 2.5, width: w, height: h, rx: radius, fill: st.deep, opacity: 0.78 }));
        cardRect = svgEl('rect', {
          x: 0,
          y: 0,
          width: w,
          height: h,
          rx: radius,
          fill: '#1e273a',
          stroke: st.fill,
          'stroke-width': compact ? 2.1 : 2.4,
        });
        bodyG.appendChild(cardRect);
        bodyG.appendChild(svgEl('rect', {
          x: 1.5,
          y: 1.5,
          width: w - 3,
          height: h - 3,
          rx: radius - 1.5,
          fill: st.fill,
          opacity: 0.14,
        }));
      }

      let faceOffX = 0;
      let faceOffY = 1;
      const shift = compact ? 4.2 : 5.2;
      if (dog.dir === 'N') faceOffY = shift;
      else if (dog.dir === 'S') faceOffY = -shift + 1;
      else if (dog.dir === 'E') faceOffX = -shift;
      else if (dog.dir === 'W') faceOffX = shift;

      const portraitScale = Math.min(w, h) / (dog.isBoss ? 46 : 53);
      const portraitWrap = svgEl('g', {
        transform: `translate(${(w / 2 + faceOffX).toFixed(1)}, ${(h / 2 + faceOffY).toFixed(1)}) scale(${portraitScale.toFixed(2)})`,
      });
      portraitWrap.appendChild(createDogPortrait(dog.color, dog.isBoss));
      bodyG.appendChild(portraitWrap);

      // Corner badge: crisp Mini-Fish (Cats) / Mini-Bone (Dogs)
      const cornerPos = dog.dir === 'W' ? { cx: w - 8, cy: h - 8 } : { cx: 8, cy: h - 8 };
      const badgeWrap = svgEl('g', { transform: `translate(${cornerPos.cx}, ${cornerPos.cy}) scale(${compact ? 0.8 : 0.92})` });
      badgeWrap.appendChild(createMiniFoodBadge(st.species, st.fill));
      bodyG.appendChild(badgeWrap);

      // Boss capacity badge
      if (dog.isBoss) {
        const capW = dog.capacity >= 10 ? 22 : 17;
        const capG = svgEl('g', { transform: `translate(${w - capW / 2 - 3}, ${h - 9})` });
        capG.appendChild(svgEl('rect', { x: -capW / 2, y: -6.5, width: capW, height: 13, rx: 6.5, fill: '#fbbf24', stroke: '#78350f', 'stroke-width': 1 }));
        const capTxt = svgEl('text', { x: 0, y: 3.3, 'text-anchor': 'middle', 'font-size': 8.8, 'font-weight': 900, fill: '#1c1204' });
        capTxt.textContent = String(dog.capacity);
        capG.appendChild(capTxt);
        bodyG.appendChild(capG);
      }

      if (dog.isKey) {
        const keyPos = dog.dir === 'E' ? { kx: 9, ky: 9 } : { kx: w - 9, ky: 9 };
        const keyG = svgEl('g', { transform: `translate(${keyPos.kx}, ${keyPos.ky}) scale(${compact ? 0.9 : 1})` });
        keyG.appendChild(createKeyBadge());
        bodyG.appendChild(keyG);
      }

      let gateG = null;
      if (dog.lockedByKeyId !== null && dog.lockedByKeyId !== undefined) {
        gateG = svgEl('g', { class: 'dog-gate' });
        gateG.appendChild(svgEl('rect', {
          x: 1,
          y: 1,
          width: w - 2,
          height: h - 2,
          rx: radius - 1,
          fill: 'rgba(15, 23, 42, 0.52)',
          stroke: '#fbbf24',
          'stroke-width': 1.5,
          'stroke-dasharray': '4 3',
        }));
        gateG.appendChild(svgEl('line', { x1: w * 0.32, y1: 4, x2: w * 0.32, y2: h - 4, stroke: 'rgba(251,191,36,0.45)', 'stroke-width': 1.8 }));
        gateG.appendChild(svgEl('line', { x1: w * 0.68, y1: 4, x2: w * 0.68, y2: h - 4, stroke: 'rgba(251,191,36,0.45)', 'stroke-width': 1.8 }));
        const lockBadge = svgEl('g', { transform: `translate(${w / 2}, ${h / 2}) scale(${compact ? 0.88 : 1})` });
        lockBadge.appendChild(svgEl('rect', { x: -6.5, y: -2, width: 13, height: 9.8, rx: 2.3, fill: '#fbbf24', stroke: '#451a03', 'stroke-width': 1.1 }));
        lockBadge.appendChild(svgEl('path', { d: 'M-3.6,-2 V-5.8 A3.6,3.6 0 0,1 3.6,-5.8 V-2', fill: 'none', stroke: '#fbbf24', 'stroke-width': 2.1 }));
        lockBadge.appendChild(svgEl('circle', { cx: 0, cy: 2.3, r: 1.35, fill: '#1c1204' }));
        lockBadge.appendChild(svgEl('rect', { x: -0.65, y: 2.8, width: 1.3, height: 2.6, rx: 0.5, fill: '#1c1204' }));
        gateG.appendChild(lockBadge);
        bodyG.appendChild(gateG);
      }

      const fxRing = svgEl('rect', {
        class: 'fx-ring',
        x: -2,
        y: -2,
        width: w + 4,
        height: h + 4,
        rx: radius + 2,
        fill: 'none',
        stroke: '#fbbf24',
        'stroke-width': 2.8,
        opacity: 0,
      });
      shakeG.appendChild(fxRing);

      let arrX = w / 2;
      let arrY = 3.5;
      if (dog.dir === 'S') { arrX = w / 2; arrY = h - 3.5; }
      else if (dog.dir === 'E') { arrX = w - 3.5; arrY = h / 2; }
      else if (dog.dir === 'W') { arrX = 3.5; arrY = h / 2; }
      const arrowScale = dog.isBoss ? 1.12 : (compact ? 0.9 : 1.0);
      const arrowWrap = svgEl('g', {
        transform: `translate(${arrX.toFixed(1)}, ${arrY.toFixed(1)}) scale(${arrowScale})`,
        class: 'dog-arrow',
      });
      const arrowNode = createBoldArrow(dog.dir);
      arrowWrap.appendChild(arrowNode);
      shakeG.appendChild(arrowWrap);

      const arrowBg = arrowNode.querySelector('.arrow-bg');
      const arrowGlyph = arrowNode.querySelector('.arrow-glyph');

      // Tap-without-drag handler: snappy tap response, never blocks mobile pull-to-refresh swipes!
      let downX = 0;
      let downY = 0;
      let downId = -1;
      tileG.addEventListener('pointerdown', (ev) => {
        if (ev.button !== undefined && ev.button !== 0) return;
        downId = ev.pointerId;
        downX = ev.clientX;
        downY = ev.clientY;
      });
      tileG.addEventListener('pointerup', (ev) => {
        if (ev.pointerId !== downId) return;
        downId = -1;
        const dx = ev.clientX - downX;
        const dy = ev.clientY - downY;
        if (dx * dx + dy * dy <= 196) { // 14px tap slop
          this.wake();
          this.onDogTap(dog.id);
        }
      });
      tileG.addEventListener('pointercancel', () => {
        downId = -1;
      });
      tileG.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          this.wake();
          this.onDogTap(dog.id);
        }
      });

      dogsG.appendChild(tileG);
      this.dogNodes.set(dog.id, {
        dog,
        root: tileG,
        shakeG,
        bodyG,
        cardRect,
        fxRing,
        arrowWrap,
        arrowBg,
        arrowGlyph,
        gateG,
        shakeToggle: false,
        cx: x + w / 2,
        cy: y + h / 2,
      });
    }

    // Best Buddies leashes
    for (let i = 0; i < level.dogs.length; i++) {
      const a = level.dogs[i];
      if (a.buddyId !== null && a.buddyId !== undefined && a.buddyId > a.id) {
        const nodeA = this.dogNodes.get(a.id);
        const nodeB = this.dogNodes.get(a.buddyId);
        if (nodeA && nodeB) {
          const midX = (nodeA.cx + nodeB.cx) / 2;
          const midY = (nodeA.cy + nodeB.cy) / 2 + 4;
          const leash = svgEl('g', { class: 'buddy-leash', 'pointer-events': 'none' });
          leash.appendChild(svgEl('path', {
            d: `M ${nodeA.cx},${nodeA.cy} Q ${midX},${midY} ${nodeB.cx},${nodeB.cy}`,
            fill: 'none',
            stroke: '#f43f5e',
            'stroke-width': 3.6,
            'stroke-linecap': 'round',
            'stroke-dasharray': '4 3',
          }));
          leash.appendChild(svgEl('circle', { cx: midX, cy: midY - 1, r: 6, fill: '#f43f5e', stroke: '#fff1f2', 'stroke-width': 1.1 }));
          const txt = svgEl('text', { x: midX, y: midY + 1.8, 'text-anchor': 'middle', 'font-size': 7, 'font-weight': 900, fill: '#ffffff' });
          txt.textContent = '×2';
          leash.appendChild(txt);
          dogsG.appendChild(leash);
          this.leashNodes.push({ idA: a.id, idB: a.buddyId, node: leash });
        }
      }
    }
  }

  /**
   * Selective DOM sync — only updates the exact layers that actually changed!
   * During FEED/BOARD combos, skips the 46-pet kennel yard completely!
   */
  syncState(state, dirty = { yard: true, bays: true, counts: true }) {
    this.state = state;
    if (!this.level) return;

    const now = performance.now();

    if (dirty.counts !== false) {
      const leftRem = Math.max(0, this.level.leftQueue.length - state.leftIdx);
      const rightRem = Math.max(0, this.level.rightQueue.length - state.rightIdx);
      const totalLeft = leftRem + rightRem + state.ringOccupancy;
      this.centerCountText.textContent = String(totalLeft);
      if (this.onProgress) {
        this.onProgress(state.completedDogs, this.level.dogs.length);
      }
      if (this.level.pipeMode === 'single') {
        this.leftCountText.textContent = leftRem > SINGLE_PEEK_COUNT ? `+${leftRem - SINGLE_PEEK_COUNT}` : String(leftRem);
      } else {
        this.leftCountText.textContent = `BONES ${leftRem}`;
        this.rightCountText.textContent = `FISH ${rightRem}`;
      }
    }

    if (dirty.bays !== false) {
      this._syncBays(state, now);
    }

    if (dirty.yard) {
      this._syncYard(state);
    }

    // Immediately reflect pipe/belt changes on the crisp GPU belt canvas
    this._drawBeltCanvas(now);
  }

  _syncBays(state, now) {
    const bayByVisualSlot = new Map();
    for (let i = 0; i < state.bays.length; i++) {
      bayByVisualSlot.set(state.bays[i].slotIndex, state.bays[i]);
    }

    for (let s = 0; s < this.bayNodes.length; s++) {
      const ui = this.bayNodes[s];
      const bay = bayByVisualSlot.get(s);
      const waitingForHop = (this.pendingBayPets.get(s) || 0) > now;

      if (!bay || waitingForHop) {
        if (ui.lastDogId !== -1) {
          ui.dogHolder.textContent = '';
          ui.pipsG.textContent = '';
          ui.countText.textContent = '';
          ui.bowlRim.setAttribute('opacity', '0');
          ui.keyBadge.setAttribute('opacity', '0');
          ui.emptyIcon.setAttribute('opacity', '0.35');
          ui.bg.setAttribute('stroke', 'rgba(255,255,255,0.13)');
          ui.bg.setAttribute('fill', '#141a28');
          ui.lastDogId = -1;
          ui.lastFilled = -1;
        }
      } else {
        const st = getBreedStyle(bay.color);
        if (ui.lastDogId !== bay.dogId) {
          ui.dogHolder.textContent = '';
          ui.dogHolder.appendChild(createDogPortrait(bay.color, bay.isBoss));
          ui.emptyIcon.setAttribute('opacity', '0');
          ui.bg.setAttribute('stroke', st.fill);
          ui.bg.setAttribute('fill', '#182133');
          ui.bowlRim.setAttribute('fill', st.fill);
          ui.bowlRim.setAttribute('opacity', '1');
          ui.keyBadge.setAttribute('opacity', bay.isKey ? '1' : '0');
          ui.lastDogId = bay.dogId;
          ui.lastFilled = -1;
        }
        const shownFilled = bay.displayFilled !== undefined ? bay.displayFilled : bay.filled;
        if (ui.lastFilled !== shownFilled) {
          ui.countText.textContent = `${shownFilled}/${bay.capacity}`;
          ui.countText.setAttribute('fill', st.ink);
          this._renderBayPips(ui.pipsG, shownFilled, bay.capacity, st.fill, ui.w);
          ui.lastFilled = shownFilled;
        }
      }
    }
  }

  _syncYard(state) {
    const gridMap = buildGridMap(this.level.rows, this.level.cols, this.level.dogs, state.dispatched);
    for (const [dogId, ui] of this.dogNodes.entries()) {
      if (state.dispatched[dogId]) {
        ui.root.style.display = 'none';
        ui.root.setAttribute('tabindex', '-1');
        continue;
      }

      ui.root.style.display = '';
      const info = inspectDogAction(state, dogId, gridMap);
      const isUnlocked = ui.dog.lockedByKeyId === null || ui.dog.lockedByKeyId === undefined || state.unlockedKeyIds.has(ui.dog.lockedByKeyId);
      const st = getBreedStyle(ui.dog.color);

      if (ui.gateG) {
        ui.gateG.style.display = isUnlocked ? 'none' : '';
      }

      if (info.canTap) {
        ui.root.setAttribute('tabindex', '0');
        ui.bodyG.setAttribute('opacity', '1');
        ui.cardRect.setAttribute('stroke-width', '2.6');
        ui.arrowWrap.setAttribute('opacity', '1');
        if (ui.arrowBg) {
          ui.arrowBg.setAttribute('fill', '#070a12');
          ui.arrowBg.setAttribute('stroke', st.fill);
        }
        if (ui.arrowGlyph) ui.arrowGlyph.setAttribute('fill', '#ffffff');
      } else {
        ui.root.setAttribute('tabindex', '0');
        ui.bodyG.setAttribute('opacity', isUnlocked ? '0.56' : '0.46');
        ui.cardRect.setAttribute('stroke-width', '1.5');
        ui.arrowWrap.setAttribute('opacity', '0.94');
        if (ui.arrowBg) {
          ui.arrowBg.setAttribute('fill', '#090d16');
          ui.arrowBg.setAttribute('stroke', 'rgba(226,232,240,0.42)');
        }
        if (ui.arrowGlyph) ui.arrowGlyph.setAttribute('fill', '#e2e8f0');
      }
    }

    for (let i = 0; i < this.leashNodes.length; i++) {
      const l = this.leashNodes[i];
      const bothPresent = !state.dispatched[l.idA] && !state.dispatched[l.idB];
      l.node.style.display = bothPresent ? '' : 'none';
    }
  }

  _renderBayPips(container, filled, capacity, fillColor, bayW) {
    container.textContent = '';
    const maxDots = Math.min(capacity, 8);
    const maxSpan = bayW - 16;
    const step = maxDots > 1 ? Math.min(9, maxSpan / (maxDots - 1)) : 0;
    const startX = -((maxDots - 1) * step) / 2;
    const filledDots = Math.round((filled / capacity) * maxDots);

    for (let i = 0; i < maxDots; i++) {
      container.appendChild(svgEl('circle', {
        cx: startX + i * step,
        cy: 0,
        r: maxDots <= 4 ? 3.1 : 2.1,
        fill: i < filledDots ? fillColor : 'rgba(255,255,255,0.16)',
      }));
    }
  }

  /**
   * Layer 2 Render: Compact Top Strip (380x162) — Belt Treads + Pipe Snacks + Orbiting Snacks!
   * Pure GPU texture blits via SpriteAtlas (~0.2ms/frame, zero DOM writes, zero allocations).
   */
  _drawBeltCanvas(now) {
    const ctx = this.beltCtx;
    if (!ctx || !this.level || !this.state) return;

    const lv = this.level;
    const st = this.state;

    ctx.clearRect(0, 0, VB_W, BELT_CANVAS_H);

    // 1. Moving belt conveyor dashes (GPU Path2D stroke in compact strip!)
    if (this.beltTrackPath) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 11]);
      ctx.lineDashOffset = -(this.beltPhase * BELT_PERIMETER) % 18;
      ctx.stroke(this.beltTrackPath);
      ctx.restore();
    }

    // 2. Top Feeder Pipe(s): NEXT highlight + smoothly sliding standing snacks
    if (lv.pipeMode === 'single') {
      const leftRem = Math.max(0, lv.leftQueue.length - st.leftIdx);
      if (leftRem > 0) {
        const glowing = this.leftPipeGlowExpire > now;
        ctx.save();
        drawRoundedStrokeRect(ctx, 313, 9, 18, 28, 5.5);
        ctx.fillStyle = glowing ? 'rgba(251,191,36,0.28)' : 'rgba(251,191,36,0.15)';
        ctx.fill();
        ctx.strokeStyle = glowing ? '#fde047' : '#fbbf24';
        ctx.lineWidth = glowing ? 1.8 : 1.4;
        ctx.stroke();
        ctx.restore();
      }

      const tL = (now - this.leftPipeSlide.startMs) / this.leftPipeSlide.durMs;
      const slideDx = (tL >= 0 && tL < 1) ? -(1 - tL) * (1 - tL) * SINGLE_STEP : 0;

      ctx.save();
      ctx.beginPath();
      ctx.rect(40, 7, 294, 32);
      ctx.clip();
      for (let i = 0; i < SINGLE_PEEK_COUNT; i++) {
        const treat = lv.leftQueue[st.leftIdx + i];
        if (!treat) break;
        const x = 322 - i * SINGLE_STEP + slideDx;
        if (x < 34) continue;
        const sc = i === 0 ? 0.92 : 0.83;
        const alpha = i >= SINGLE_PEEK_COUNT - 2 ? 0.78 : 1;
        this.atlas.drawTreat(ctx, treat.color, x, PIPE_Y, sc, alpha);
      }
      ctx.restore();
    } else {
      // Species Split Pipes (Left = Bones, Right = Fish)
      const leftRem = Math.max(0, lv.leftQueue.length - st.leftIdx);
      const rightRem = Math.max(0, lv.rightQueue.length - st.rightIdx);
      const isSpecies = lv.pipeMode === 'species';
      const nextSide = isSpecies ? null : getNextFeedSide(st);

      const leftAlpha = isSpecies
        ? (leftRem > 0 ? (this.leftPipeGlowExpire > now ? 1 : 0.65) : 0.14)
        : (nextSide === 'L' ? 1 : 0.16);
      const rightAlpha = isSpecies
        ? (rightRem > 0 ? (this.rightPipeGlowExpire > now ? 1 : 0.65) : 0.14)
        : (nextSide === 'R' ? 1 : 0.16);

      // Left NEXT box (Bones)
      ctx.save();
      ctx.globalAlpha = leftAlpha;
      drawRoundedStrokeRect(ctx, 163, 9, 18, 28, 5.5);
      ctx.fillStyle = 'rgba(250,204,21,0.18)';
      ctx.fill();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = this.leftPipeGlowExpire > now ? 1.9 : 1.4;
      ctx.stroke();
      ctx.restore();

      // Right NEXT box (Fish)
      ctx.save();
      ctx.globalAlpha = rightAlpha;
      drawRoundedStrokeRect(ctx, 199, 9, 18, 28, 5.5);
      ctx.fillStyle = 'rgba(56,189,248,0.18)';
      ctx.fill();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = this.rightPipeGlowExpire > now ? 1.9 : 1.4;
      ctx.stroke();
      ctx.restore();

      const tL = (now - this.leftPipeSlide.startMs) / this.leftPipeSlide.durMs;
      const slideL = (tL >= 0 && tL < 1) ? -(1 - tL) * (1 - tL) * SPECIES_STEP : 0;
      const tR = (now - this.rightPipeSlide.startMs) / this.rightPipeSlide.durMs;
      const slideR = (tR >= 0 && tR < 1) ? (1 - tR) * (1 - tR) * SPECIES_STEP : 0;

      // Left Bone Pipe snacks
      ctx.save();
      ctx.beginPath();
      ctx.rect(7, 7, 176, 32);
      ctx.clip();
      for (let i = 0; i < SPECIES_PEEK_COUNT; i++) {
        const treat = lv.leftQueue[st.leftIdx + i];
        if (!treat) break;
        const x = 172 - i * SPECIES_STEP + slideL;
        if (x < 4) continue;
        const sc = i === 0 ? 0.90 : 0.81;
        const alpha = i >= SPECIES_PEEK_COUNT - 2 ? 0.78 : 1;
        this.atlas.drawTreat(ctx, treat.color, x, PIPE_Y, sc, alpha);
      }
      ctx.restore();

      // Right Fish Pipe snacks
      ctx.save();
      ctx.beginPath();
      ctx.rect(197, 7, 176, 32);
      ctx.clip();
      for (let i = 0; i < SPECIES_PEEK_COUNT; i++) {
        const treat = lv.rightQueue[st.rightIdx + i];
        if (!treat) break;
        const x = 208 + i * SPECIES_STEP + slideR;
        if (x > 376) continue;
        const sc = i === 0 ? 0.90 : 0.81;
        const alpha = i >= SPECIES_PEEK_COUNT - 2 ? 0.78 : 1;
        this.atlas.drawTreat(ctx, treat.color, x, PIPE_Y, sc, alpha);
      }
      ctx.restore();
    }

    // 3. Orbiting Standing Belt Snacks
    const R = st.ring.length;
    const ringScale = R >= 20 ? 0.94 : 1.0;
    for (let i = 0; i < R; i++) {
      const treat = st.ring[i];
      if (!treat) continue;
      const hideUntil = this.hiddenRingSlots.get(i);
      if (hideUntil && hideUntil > now) continue;
      sampleStadiumPointOut(i / R + this.beltPhase, _pt);
      this.atlas.drawTreat(ctx, treat.color, _pt.x, _pt.y, ringScale, 1);
    }
  }

  /**
   * Layer 3 Render: On-Demand 60fps Juicy FX & Particles (sleeps at 0% cost when idle!).
   */
  _drawFxCanvas(now, dt) {
    const ctx = this.fxCtx;
    if (!ctx) return;

    const hasAnything = this.activeFx.length > 0 || this.particles.length > 0;
    if (!hasAnything) {
      if (this.fxCanvasDirty) {
        ctx.clearRect(0, 0, VB_W, VB_H);
        this.fxCanvasDirty = false;
      }
      return;
    }

    ctx.clearRect(0, 0, VB_W, VB_H);
    this.fxCanvasDirty = true;

    // 1. Active FX flights (squash-stretch pet hops, treat arcs, happy departures, glow rings)
    for (let i = this.activeFx.length - 1; i >= 0; i--) {
      const fx = this.activeFx[i];
      if (now < fx.startMs) continue;
      const t = (now - fx.startMs) / fx.durMs;
      if (t >= 1) {
        if (fx.onEnd) fx.onEnd(now);
        this.activeFx.splice(i, 1);
        continue;
      }

      if (fx.kind === 'petHop') {
        // Silky parabolic hop with ground shadow + expressive cartoon squash-and-stretch!
        const ease = 1 - Math.pow(1 - t, 2.6);
        const arc = Math.sin(t * Math.PI);
        const x = fx.x0 + (fx.x1 - fx.x0) * ease;
        const groundY = fx.y0 + (fx.y1 - fx.y0) * ease;
        const y = groundY - arc * 34;

        // Soft shadow tracking below the hopping pet
        ctx.save();
        ctx.globalAlpha = 0.28 * (1 - arc * 0.45);
        ctx.fillStyle = '#020617';
        ctx.beginPath();
        ctx.ellipse(x, groundY + 12, 14 * (1 - arc * 0.22), 5 * (1 - arc * 0.22), 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Squash on launch/landing, stretch upward mid-air!
        const stretch = t < 0.18
          ? -0.14 * (1 - t / 0.18)
          : t > 0.84
            ? -0.16 * ((t - 0.84) / 0.16)
            : 0.16 * arc;
        const scX = (0.94 + arc * 0.18) * (1 - stretch * 0.65);
        const scY = (0.94 + arc * 0.18) * (1 + stretch);
        this.atlas.drawPet(ctx, fx.color, fx.isBoss, x, y, scX, scY, 1);
      } else if (fx.kind === 'feed') {
        const ease = 1 - Math.pow(1 - t, 2.5);
        sampleStadiumPointOut(fx.targetRingSlot / this.level.ringCapacity + this.beltPhase, _pt);
        const x = fx.x0 + (_pt.x - fx.x0) * ease;
        const y = fx.y0 + (_pt.y - fx.y0) * ease - Math.sin(t * Math.PI) * 8;
        const sc = 0.78 + Math.sin(t * Math.PI * 0.65) * 0.26;
        this.atlas.drawTreat(ctx, fx.color, x, y, sc, 1);
      } else if (fx.kind === 'board') {
        const ease = 1 - Math.pow(1 - t, 2.8);
        const arc = Math.sin(t * Math.PI);
        const x = fx.x0 + (fx.x1 - fx.x0) * ease;
        const y = fx.y0 + (fx.y1 - fx.y0) * ease - arc * 18;
        const sc = 0.96 + arc * 0.14 - t * 0.12;
        const rot = (fx.x1 - fx.x0) * 0.004 * arc;
        this.atlas.drawTreat(ctx, fx.color, x, y, sc, 1, rot);
      } else if (fx.kind === 'depart') {
        const ease = 1 - Math.pow(1 - t, 2.4);
        const x = fx.x0;
        const y = fx.y0 - ease * 48;
        const pop = t < 0.25 ? 1 + Math.sin((t / 0.25) * Math.PI) * 0.22 : 1.05 - t * 0.1;
        const alpha = t < 0.55 ? 1 : Math.max(0, 1 - (t - 0.55) / 0.45);
        this.atlas.drawPet(ctx, fx.color, fx.isBoss, x, y, pop, pop, alpha);
      } else if (fx.kind === 'ring') {
        const ease = 1 - Math.pow(1 - t, 2.2);
        ctx.save();
        ctx.globalAlpha = (1 - t) * 0.85;
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = Math.max(0.8, 3.2 * (1 - t));
        ctx.beginPath();
        ctx.arc(fx.x0, fx.y0, fx.r0 + (fx.r1 - fx.r0) * ease, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 2. Crisp GPU Particles (chomp crumbs, happy hearts, unlock stars, celebration confetti!)
    const sec = dt * 0.001;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.particles.splice(i, 1);
        continue;
      }
      const u = p.age / p.life;
      p.vy += p.gravity * sec;
      p.x += p.vx * sec;
      p.y += p.vy * sec;
      p.rot += p.vrot * sec;

      const alpha = u < 0.7 ? 1 : Math.max(0, 1 - (u - 0.7) / 0.3);

      if (p.shape === 'heart') {
        drawHeart(ctx, p.x, p.y, p.size * (0.8 + u * 0.3), p.color, alpha);
      } else if (p.shape === 'star') {
        drawStar(ctx, p.x, p.y, p.size * (1 - u * 0.35), p.color, alpha, p.rot);
      } else if (p.shape === 'confetti') {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        const flip = Math.cos(p.age * 0.012 + p.phase);
        ctx.fillRect(-p.size * 0.65, -p.size * 0.32 * flip, p.size * 1.3, p.size * 0.64 * Math.max(0.25, Math.abs(flip)));
        ctx.restore();
      } else {
        // Round crumb / sparkle dot
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1 - u * 0.45), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  _spawnBurst(x, y, color, count, opts = {}) {
    if (this.isMotionMinimal()) return;
    if (this.particles.length > 96) return;
    const shape = opts.shape || 'dot';
    const speedMin = opts.speedMin ?? 28;
    const speedMax = opts.speedMax ?? 75;
    const gravity = opts.gravity ?? 150;
    const life = opts.life ?? 360;
    const size = opts.size ?? 2.8;

    for (let i = 0; i < count; i++) {
      const a = (opts.spreadUp ? -Math.PI * 0.88 + Math.random() * Math.PI * 0.76 : Math.random() * Math.PI * 2);
      const spd = speedMin + Math.random() * (speedMax - speedMin);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - (opts.lift ?? 18),
        gravity,
        age: 0,
        life: life * (0.8 + Math.random() * 0.4),
        size: size * (0.8 + Math.random() * 0.4),
        color: Array.isArray(color) ? color[i % color.length] : color,
        shape,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 8,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  celebrateWin() {
    if (this.isMotionMinimal()) return;
    const palette = ['#facc15', '#38bdf8', '#f43f5e', '#4ade80', '#a855f7', '#ffffff'];
    for (let i = 0; i < 38; i++) {
      this.particles.push({
        x: 36 + Math.random() * (VB_W - 72),
        y: 120 + Math.random() * 140,
        vx: (Math.random() - 0.5) * 140,
        vy: -(110 + Math.random() * 160),
        gravity: 320,
        age: 0,
        life: 1050 + Math.random() * 450,
        size: 5 + Math.random() * 3.5,
        color: palette[i % palette.length],
        shape: 'confetti',
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 10,
        phase: Math.random() * Math.PI * 2,
      });
    }
    this.wake();
  }

  /**
   * Immediately launch 1 pet (or 2 leashed buddies) into open bowl(s) concurrently!
   * Never locks other bowls and never fast-forwards any already-eating pets!
   */
  dispatchLivePets(dispatchedBays) {
    this.clearHint();
    this.liveSimActive = true;
    this.didLiveStepSinceSettle = true;
    this.wake();

    const now = performance.now();
    const spd = this.speedMultiplier || 1;
    const hopDur = Math.round(215 / spd);
    const gen = this.mountGeneration;

    let firstCat = false;
    for (let i = 0; i < dispatchedBays.length; i++) {
      const bay = dispatchedBays[i];
      const ui = this.dogNodes.get(bay.dogId);
      const st = getBreedStyle(bay.color);
      if (i === 0 && st.species === 'cat') firstCat = true;

      const delayMs = i * Math.round(45 / spd);
      const startMs = now + delayMs;
      const landMs = startMs + hopDur;

      bay.displayFilled = 0;
      bay.arrivingUntil = landMs;
      bay.nextBoardAt = landMs + Math.round(24 / spd);
      this.pendingBayPets.set(bay.slotIndex, landMs);

      const toPt = this._bayCenter(bay.slotIndex);
      const fromPt = ui ? { x: ui.cx, y: ui.cy } : { x: toPt.x, y: toPt.y + 80 };

      this._spawnBurst(fromPt.x, fromPt.y + 8, [st.soft, '#ffffff'], 4, {
        speedMin: 18,
        speedMax: 44,
        gravity: 60,
        life: 240,
        size: 2.6,
      });

      const baySlot = bay.slotIndex;
      this.activeFx.push({
        kind: 'petHop',
        color: bay.color,
        isBoss: bay.isBoss,
        x0: fromPt.x,
        y0: fromPt.y,
        x1: toPt.x,
        y1: toPt.y - 6,
        startMs,
        durMs: hopDur,
        onEnd: () => {
          if (this.mountGeneration !== gen) return;
          this.pendingBayPets.delete(baySlot);
          if (this.state) this._syncBays(this.state, performance.now());
          this._triggerBayPop(baySlot);
        },
      });
    }

    if (this.sound) this.sound.tap(firstCat);
    // Immediately update the yard so tapped pet disappears and unblocked pets behind it light up right away!
    if (this.state) {
      this.syncState(this.state, { yard: true, bays: false, counts: false });
    }
  }

  _canLiveStepNow(now) {
    const st = this.state;
    const lv = this.level;
    if (!st || !lv || st.status !== 'PLAYING') return false;
    const hasPipe = st.leftIdx < lv.leftQueue.length || st.rightIdx < lv.rightQueue.length;
    if (st.ringOccupancy < lv.ringCapacity && hasPipe) return true;
    for (let b = 0; b < st.bays.length; b++) {
      const bay = st.bays[b];
      if (bay.filled >= bay.capacity) return true; // waiting for last bite to land & depart
      for (let s = 0; s < st.ring.length; s++) {
        const t = st.ring[s];
        if (t && t.color === bay.color && (bay.capacity - bay.filled) >= t.value) return true;
      }
    }
    return false;
  }

  _departBay(bay, now) {
    const st = this.state;
    if (!st) return;
    const idx = st.bays.indexOf(bay);
    if (idx === -1) return;

    st.bays.splice(idx, 1);
    st.completedDogs++;

    const spd = this.speedMultiplier || 1;
    const pt = this._bayCenter(bay.slotIndex);
    const breed = getBreedStyle(bay.color);
    const depDur = Math.round(340 / spd);

    this.activeFx.push({
      kind: 'depart',
      color: bay.color,
      isBoss: bay.isBoss,
      x0: pt.x,
      y0: pt.y - 6,
      startMs: now,
      durMs: depDur,
    });
    this.activeFx.push({
      kind: 'ring',
      color: bay.isBoss ? '#fbbf24' : breed.fill,
      x0: pt.x,
      y0: pt.y - 4,
      r0: 10,
      r1: bay.isBoss ? 44 : 34,
      startMs: now,
      durMs: Math.round(320 / spd),
    });
    this._spawnBurst(pt.x, pt.y - 12, bay.isBoss ? ['#fbbf24', '#fde047', '#ffffff'] : ['#fb7185', '#fda4af', breed.fill], bay.isBoss ? 10 : 6, {
      shape: bay.isBoss ? 'star' : 'heart',
      spreadUp: true,
      speedMin: 24,
      speedMax: 72,
      gravity: 50,
      lift: 32,
      life: bay.isBoss ? 540 : 460,
      size: bay.isBoss ? 5.6 : 6.2,
    });

    if (this.sound) this.sound.depart(bay.isBoss);

    let unlockedAny = false;
    if (bay.isKey && !st.unlockedKeyIds.has(bay.dogId)) {
      st.unlockedKeyIds.add(bay.dogId);
      unlockedAny = true;
      for (const [, ui] of this.dogNodes.entries()) {
        if (ui.dog.lockedByKeyId === bay.dogId && !st.dispatched[ui.dog.id]) {
          this.activeFx.push({
            kind: 'ring',
            color: '#fbbf24',
            x0: ui.cx,
            y0: ui.cy,
            r0: 6,
            r1: 30,
            startMs: now,
            durMs: 360,
          });
          this._spawnBurst(ui.cx, ui.cy, ['#fbbf24', '#fef08a', '#ffffff'], 9, {
            shape: 'star',
            speedMin: 30,
            speedMax: 84,
            gravity: 120,
            life: 440,
            size: 4.5,
          });
        }
      }
      if (this.sound) this.sound.unlockGate();
      if (this.onUnlockGate) this.onUnlockGate();
    }

    // Departing frees a bowl (sync yard if key unlocked, or if single pets / 2-bowl buddies just became tappable!)
    this.liveSimActive = true;
    this.didLiveStepSinceSettle = true;
    this.syncState(st, { yard: unlockedAny || st.bays.length >= this.level.maxBays - 2, bays: true, counts: true });
  }

  /**
   * Concurrent Multi-Bowl Live Stepper tick:
   *  - Refills open belt slots smoothly from pipe(s)
   *  - Boards matching landed snacks into ANY landed bowl concurrently (strict closest-to-full priority!)
   *  - Checks Win / Loss ONLY when 100% visually & logically settled!
   */
  _stepLiveSim(now) {
    const st = this.state;
    const lv = this.level;
    if (!st || !lv || st.status !== 'PLAYING') return;

    const spd = this.speedMultiplier || 1;
    const gen = this.mountGeneration;

    // 1. Smoothly pull 1 snack from feeder pipe(s) whenever a belt slot is open
    if (now >= this.nextFeedAt && st.ringOccupancy < lv.ringCapacity) {
      const hasPipe = st.leftIdx < lv.leftQueue.length || st.rightIdx < lv.rightQueue.length;
      if (hasPipe) {
        const prefSide = this.pendingFeedSides.length > 0 ? this.pendingFeedSides.shift() : null;
        const pulled = pullOneTreatToRing(st, prefSide);
        if (pulled) {
          if (pulled.side === 'L') {
            this.leftPipeSlide = { startMs: now, durMs: Math.round(125 / spd) };
            this.leftPipeGlowExpire = now + 320;
          } else {
            this.rightPipeSlide = { startMs: now, durMs: Math.round(125 / spd) };
            this.rightPipeGlowExpire = now + 320;
          }
          const flyDur = Math.round(155 / spd);
          const fromPt = lv.pipeMode === 'single'
            ? SINGLE_MOUTH
            : (pulled.side === 'L' ? LEFT_MOUTH : RIGHT_MOUTH);
          this.hiddenRingSlots.set(pulled.slot, now + flyDur);
          this.activeFx.push({
            kind: 'feed',
            color: pulled.treat.color,
            x0: fromPt.x,
            y0: fromPt.y,
            targetRingSlot: pulled.slot,
            startMs: now,
            durMs: flyDur,
          });
          this.nextFeedAt = now + Math.round(46 / spd);
          this.didLiveStepSinceSettle = true;
          this.syncState(st, { yard: false, bays: false, counts: true });
        }
      }
    }

    // 2. Concurrent multi-bowl boarding (all already-landed bowls with remaining appetite compete fairly!)
    const landedBays = [];
    for (let b = 0; b < st.bays.length; b++) {
      const bay = st.bays[b];
      if ((bay.arrivingUntil || 0) <= now && bay.filled < bay.capacity) {
        landedBays.push(bay);
      }
    }

    if (landedBays.length > 0) {
      let boardedAny = false;
      for (let s = 0; s < st.ring.length; s++) {
        const treat = st.ring[s];
        if (!treat) continue;
        // Wait until a freshly-fed snack visually lands on the belt before boarding!
        if ((this.hiddenRingSlots.get(s) || 0) > now) continue;

        const chosenIdx = pickBoardingBayIndex(landedBays, treat);
        if (chosenIdx === -1) continue;

        const targetBay = landedBays[chosenIdx];
        // Respect per-bowl bite cadence without ever spilling to a secondary same-color bowl!
        if ((targetBay.nextBoardAt || 0) > now) continue;

        sampleStadiumPointOut(s / st.ring.length + this.beltPhase, _pt);
        const fromX = _pt.x;
        const fromY = _pt.y;
        const toPt = this._bayCenter(targetBay.slotIndex);

        // Commit logically right away so conservation is 100% exact at every millisecond!
        st.ring[s] = null;
        st.ringOccupancy = Math.max(0, st.ringOccupancy - 1);
        targetBay.filled += treat.value;
        targetBay.nextBoardAt = now + Math.round(98 / spd);
        this.pendingFeedSides.push(isCatColor(treat.color) ? 'R' : 'L');
        this.inFlightBoardCount++;
        boardedAny = true;

        const breed = getBreedStyle(treat.color);
        const baySlot = targetBay.slotIndex;
        const biteVal = treat.value;
        const boardDur = Math.round(170 / spd);

        this.activeFx.push({
          kind: 'board',
          color: treat.color,
          x0: fromX,
          y0: fromY,
          x1: toPt.x,
          y1: toPt.y + 8,
          startMs: now,
          durMs: boardDur,
          onEnd: (endNow) => {
            if (this.mountGeneration !== gen) return;
            this.inFlightBoardCount = Math.max(0, this.inFlightBoardCount - 1);
            targetBay.displayFilled = Math.min(targetBay.capacity, (targetBay.displayFilled || 0) + biteVal);
            this._triggerBayPop(baySlot);
            this._spawnBurst(toPt.x, toPt.y + 10, [breed.fill, breed.soft, '#ffffff'], 6, {
              spreadUp: true,
              speedMin: 26,
              speedMax: 74,
              gravity: 210,
              life: 320,
              size: 2.5,
            });
            if (targetBay.displayFilled >= targetBay.capacity) {
              this._departBay(targetBay, endNow);
            } else if (this.state) {
              this._syncBays(this.state, endNow);
            }
          },
        });

        if (this.sound) this.sound.board(targetBay.filled / Math.max(1, targetBay.capacity));

        // If this bowl just hit logical capacity, remove it from eligible list for subsequent slots this frame
        if (targetBay.filled >= targetBay.capacity) {
          landedBays.splice(chosenIdx, 1);
          if (landedBays.length === 0) break;
        }
      }

      if (boardedAny) {
        this.didLiveStepSinceSettle = true;
        this.syncState(st, { yard: false, bays: false, counts: true });
      }
    }

    // 3. Check Win / Loss ONLY ONCE when 100% visually & logically settled (zero idle polling!)
    if (
      this.pendingBayPets.size === 0 &&
      this.hiddenRingSlots.size === 0 &&
      this.inFlightBoardCount === 0 &&
      !this._canLiveStepNow(now)
    ) {
      updateGameStatus(st);
      this.liveSimActive = false;
      if ((st.status === 'WON' || st.status === 'LOST') && this.reportedEndStatus !== st.status) {
        this.reportedEndStatus = st.status;
        this.didLiveStepSinceSettle = false;
        if (this.onSettledStatus) this.onSettledStatus(st.status);
      } else if (st.status === 'PLAYING' && this.didLiveStepSinceSettle) {
        this.didLiveStepSinceSettle = false;
        if (this.onSettledStatus) this.onSettledStatus('PLAYING');
      }
    }
  }

  showJammedBowls(durationMs = 750) {
    for (let i = 0; i < this.bayNodes.length; i++) {
      this.bayNodes[i].root.classList.add('bay-warn');
    }
    if (this.bayWarnTimer) clearTimeout(this.bayWarnTimer);
    this.bayWarnTimer = setTimeout(() => {
      for (let i = 0; i < this.bayNodes.length; i++) {
        this.bayNodes[i].root.classList.remove('bay-warn');
      }
      this.bayWarnTimer = null;
    }, durationMs);
  }

  showBlockedFeedback(dogId, blockedInfo) {
    // Pure GPU CSS animations (zero JS per-frame DOM reads!)
    if (!this.isMotionMinimal()) {
      const ui = this.dogNodes.get(dogId);
      if (ui) {
        ui.shakeToggle = !ui.shakeToggle;
        ui.shakeG.classList.remove('is-shaking-a', 'is-shaking-b');
        ui.shakeG.classList.add(ui.shakeToggle ? 'is-shaking-a' : 'is-shaking-b');
        if (this.shakeTimers.has(dogId)) clearTimeout(this.shakeTimers.get(dogId));
        this.shakeTimers.set(dogId, setTimeout(() => {
          ui.shakeG.classList.remove('is-shaking-a', 'is-shaking-b');
          this.shakeTimers.delete(dogId);
        }, 300));
      }
    }

    const highlightTarget = (bid, dur) => {
      const ui = this.dogNodes.get(bid);
      if (!ui) return;
      ui.fxRing.classList.add('is-blocker');
      if (this.blockerTimers.has(bid)) clearTimeout(this.blockerTimers.get(bid));
      this.blockerTimers.set(bid, setTimeout(() => {
        ui.fxRing.classList.remove('is-blocker');
        this.blockerTimers.delete(bid);
      }, dur));
    };

    if (blockedInfo.blockerIds && blockedInfo.blockerIds.length > 0) {
      for (const bid of blockedInfo.blockerIds) highlightTarget(bid, 720);
    }
    if (blockedInfo.lockedBy !== null && blockedInfo.lockedBy !== undefined) {
      highlightTarget(blockedInfo.lockedBy, 860);
    }
    if (blockedInfo.reason === 'BOWLS_FULL' || blockedInfo.reason === 'NEED_TWO_BOWLS') {
      for (let i = 0; i < this.bayNodes.length; i++) {
        this.bayNodes[i].root.classList.add('bay-warn');
      }
      if (this.bayWarnTimer) clearTimeout(this.bayWarnTimer);
      this.bayWarnTimer = setTimeout(() => {
        for (let i = 0; i < this.bayNodes.length; i++) {
          this.bayNodes[i].root.classList.remove('bay-warn');
        }
        this.bayWarnTimer = null;
      }, 650);
    }
  }

  showHint(dogId) {
    this.clearHint();
    this.hintDogId = dogId;
    const ui = this.dogNodes.get(dogId);
    if (ui) ui.fxRing.classList.add('is-hint');
  }

  clearHint() {
    if (this.hintDogId !== null) {
      const prev = this.dogNodes.get(this.hintDogId);
      if (prev) prev.fxRing.classList.remove('is-hint');
      this.hintDogId = null;
    }
  }

  _onTick(now) {
    if (document.hidden) {
      this.rafId = null;
      return;
    }

    let needBaySync = false;
    for (const [baySlot, exp] of this.pendingBayPets.entries()) {
      if (now >= exp) {
        this.pendingBayPets.delete(baySlot);
        needBaySync = true;
      }
    }
    for (const [ringIdx, exp] of this.hiddenRingSlots.entries()) {
      if (now >= exp) {
        this.hiddenRingSlots.delete(ringIdx);
      }
    }
    if (needBaySync && this.state) {
      this._syncBays(this.state, now);
    }

    // Advance concurrent multi-bowl live simulation ONLY when active work is pending (0 idle CPU/GC!)
    if (this.liveSimActive && (!this.isMotionMinimal() || this.inFlightBoardCount > 0 || this.pendingBayPets.size > 0)) {
      this._stepLiveSim(now);
    }

    const hasActiveMotion =
      this.liveSimActive ||
      this.activeFx.length > 0 ||
      this.particles.length > 0 ||
      this.pendingBayPets.size > 0 ||
      this.hiddenRingSlots.size > 0 ||
      this.inFlightBoardCount > 0 ||
      (now - this.leftPipeSlide.startMs) < this.leftPipeSlide.durMs ||
      (now - this.rightPipeSlide.startMs) < this.rightPipeSlide.durMs ||
      this.leftPipeGlowExpire > now ||
      this.rightPipeGlowExpire > now;

    // If modal is open or motion is minimal, finish active FX/confetti then sleep at 0% CPU!
    if ((this.isMotionMinimal() || this.modalPaused) && !hasActiveMotion) {
      if (this.fxCanvasDirty && this.fxCtx) {
        this.fxCtx.clearRect(0, 0, VB_W, VB_H);
        this.fxCanvasDirty = false;
      }
      this.rafId = null;
      return;
    }

    const dt = now - this.lastFrameTime;
    if (!hasActiveMotion && dt < IDLE_FRAME_MS) {
      this.rafId = requestAnimationFrame(this._onTick);
      return;
    }

    this.lastFrameTime = now;
    const clampedDt = Math.min(dt, 80);

    // Belt spins smoothly and continuously via GPU sprite blits!
    if (!this.isMotionMinimal()) {
      const beltSpeed = 0.000068 * (this.speedMultiplier === 2 ? 1.4 : 1);
      this.beltPhase = (this.beltPhase + clampedDt * beltSpeed) % 1;
      this._drawBeltCanvas(now);
    }

    // Layer 3 FX Canvas (completely skipped when activeFx & particles are empty!)
    this._drawFxCanvas(now, clampedDt);

    this.rafId = requestAnimationFrame(this._onTick);
  }
}
