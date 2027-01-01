/**
 * Doggos — Standing-Packed Belt & Unmistakable Pet/Arrow Renderer
 *
 * Visual Highlights:
 *  - Standing (90° vertical) squeezed Bones & Fishies:
 *      * Single Pipe (default): 18 individual standing snacks lined up left->right in exact order!
 *      * Twin Distinct Pipes (modifier): 9 standing snacks per side, NEVER mirrored, glowing NEXT pipe indicator!
 *      * Compact continuously-spinning oval belt packed tightly with 16–22 standing snacks!
 *  - Dogs vs. Cats instant readability: distinct Cat-ear tile silhouette + whiskers + mini-fish tag vs Dog snout + mini-bone tag!
 *  - Large bold exit arrows placed OUTSIDE the dimmed inner layer so blocked pets' directions are ALWAYS crystal-clear!
 *  - Smooth pet-to-bowl hop, smooth pipe forward slide, zero-snap treat entry & departure!
 */

import {
  svgEl,
  getBreedStyle,
  buildCatCardPath,
  createEmblemNode,
  createMiniFoodBadge,
  createPipeSpeciesIcon,
  createDogPortrait,
  createTreatSprite,
  createBoldArrow,
} from './svgTheme.js?v=5';
import {
  buildGridMap,
  inspectDogAction,
  getNextFeedSide,
  cloneState,
} from '../engine/sim.js?v=5';

const VB_W = 380;
const VB_H = 584;

// Top Feeder Pipe geometry (tightly-squeezed standing vertical snacks!)
const PIPE_Y = 23;
const SINGLE_PEEK_COUNT = 20;
const SINGLE_STEP = 14.4;
const SPECIES_PEEK_COUNT = 10;
const SPECIES_STEP = 14.5;
const SINGLE_MOUTH = { x: 322, y: 54 };
const LEFT_MOUTH = { x: 172, y: 54 };
const RIGHT_MOUTH = { x: 208, y: 54 };

// Compact, densely-packed Spinning Oval Belt (standing snacks sit shoulder-to-shoulder!)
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

// Roomier Kennel Yard departure grid (extra +12px vertical room for crisp 7x7 tiles!)
const YARD_X = 10;
const YARD_Y = 248;
const YARD_W = VB_W - 20;
const YARD_H = 328;

const IDLE_FRAME_MS = 33;

function sampleStadiumPoint(t) {
  let u = ((t % 1) + 1) % 1;
  let dist = u * BELT_PERIMETER;

  if (dist < BELT_STRAIGHT_LEN) {
    return {
      x: BELT_CX - BELT_HALF_STRAIGHT + dist,
      y: BELT_CY - BELT_RADIUS,
    };
  }
  dist -= BELT_STRAIGHT_LEN;

  if (dist < BELT_ARC_LEN) {
    const a = -Math.PI / 2 + (dist / BELT_ARC_LEN) * Math.PI;
    return {
      x: BELT_CX + BELT_HALF_STRAIGHT + Math.cos(a) * BELT_RADIUS,
      y: BELT_CY + Math.sin(a) * BELT_RADIUS,
    };
  }
  dist -= BELT_ARC_LEN;

  if (dist < BELT_STRAIGHT_LEN) {
    return {
      x: BELT_CX + BELT_HALF_STRAIGHT - dist,
      y: BELT_CY + BELT_RADIUS,
    };
  }
  dist -= BELT_STRAIGHT_LEN;

  const a = Math.PI / 2 + (dist / BELT_ARC_LEN) * Math.PI;
  return {
    x: BELT_CX - BELT_HALF_STRAIGHT + Math.cos(a) * BELT_RADIUS,
    y: BELT_CY + Math.sin(a) * BELT_RADIUS,
  };
}

export class DoggosRenderer {
  constructor(svgRoot, options = {}) {
    this.svg = svgRoot;
    this.svg.setAttribute('viewBox', `0 0 ${VB_W} ${VB_H}`);
    this.onDogTap = options.onDogTap || (() => {});
    this.sound = options.sound || null;

    this.palette = options.palette || 'default';
    this.reducedMotion = Boolean(options.reducedMotion);
    this.batterySaver = Boolean(options.batterySaver);
    this.speedMultiplier = options.speedMultiplier || 1;

    this.level = null;
    this.state = null;

    this.layers = {};
    this.ringSlots = [];
    this.bayNodes = [];
    this.bayMetrics = { w: 78, gap: 10, startX: 16 };
    this.dogNodes = new Map();
    this.leashNodes = [];
    this.leftPeekNodes = [];
    this.rightPeekNodes = [];
    this.fxPool = [];

    this.beltPhase = 0;
    this.rafId = null;
    this.lastFrameTime = 0;
    this.activeFx = [];
    this.hiddenRingSlots = new Map();
    this.pendingBayPets = new Map();
    this.leftPipeSlide = { startMs: 0, durMs: 120 };
    this.rightPipeSlide = { startMs: 0, durMs: 120 };
    this.leftPipeGlowExpire = 0;
    this.rightPipeGlowExpire = 0;

    this.playback = null;
    this.hintDogId = null;
    this.highlightBlockers = new Map();
    this.shakeDogs = new Map();
    this.bayPulseExpire = 0;
    this.bayPopExpire = [];

    this._onTick = this._onTick.bind(this);
    this._setupBaseLayers();
  }

  _setupBaseLayers() {
    this.svg.textContent = '';

    this.layers.bg = svgEl('g', { class: 'layer-bg' });
    this.layers.belt = svgEl('g', { class: 'layer-belt' });
    this.layers.ring = svgEl('g', { class: 'layer-ring' });
    this.layers.bays = svgEl('g', { class: 'layer-bays' });
    this.layers.yard = svgEl('g', { class: 'layer-yard' });
    this.layers.dogs = svgEl('g', { class: 'layer-dogs' });
    this.layers.fx = svgEl('g', { class: 'layer-fx', 'pointer-events': 'none' });

    this.svg.appendChild(this.layers.bg);
    this.svg.appendChild(this.layers.belt);
    this.svg.appendChild(this.layers.ring);
    this.svg.appendChild(this.layers.bays);
    this.svg.appendChild(this.layers.yard);
    this.svg.appendChild(this.layers.dogs);
    this.svg.appendChild(this.layers.fx);

    for (let i = 0; i < 20; i++) {
      const g = svgEl('g', { opacity: 0 });
      this.layers.fx.appendChild(g);
      this.fxPool.push({ node: g, busy: false });
    }
  }

  _bayCenter(slotIndex) {
    const { w, gap, startX } = this.bayMetrics;
    return {
      x: startX + slotIndex * (w + gap) + w / 2,
      y: BAY_Y + BAY_H / 2,
    };
  }

  setPreferences({ palette, reducedMotion, batterySaver, speedMultiplier }) {
    const paletteChanged = palette && palette !== this.palette;
    if (palette) this.palette = palette;
    if (reducedMotion !== undefined) this.reducedMotion = Boolean(reducedMotion);
    if (batterySaver !== undefined) this.batterySaver = Boolean(batterySaver);
    if (speedMultiplier !== undefined) this.speedMultiplier = speedMultiplier;

    if (paletteChanged && this.level && this.state) {
      this.flushPlayback();
      this.mountLevel(this.level, this.state);
    } else if (this.state) {
      this.wake();
      this.syncState(this.state);
    }
  }

  isMotionMinimal() {
    return this.reducedMotion || this.batterySaver;
  }

  wake() {
    if (!this.isMotionMinimal() && !document.hidden && this.rafId === null && this.level) {
      this.lastFrameTime = performance.now();
      this.rafId = requestAnimationFrame(this._onTick);
    }
  }

  pause() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  flushPlayback() {
    this.hiddenRingSlots.clear();
    this.pendingBayPets.clear();
    if (!this.playback) return;
    const { finalState, onComplete } = this.playback;
    this.playback = null;
    this.syncState(finalState);
    if (onComplete) onComplete();
  }

  mountLevel(level, state) {
    this.playback = null;
    this.level = level;
    this.state = state;
    this.hintDogId = null;
    this.highlightBlockers.clear();
    this.shakeDogs.clear();
    this.hiddenRingSlots.clear();
    this.pendingBayPets.clear();
    this.activeFx = [];
    for (const p of this.fxPool) {
      p.busy = false;
      p.node.setAttribute('opacity', '0');
    }
    this.beltPhase = 0;

    this._buildBeltAndFeeders(level);
    this._buildRingPool(level);
    this._buildBays(level);
    this._buildYardAndDogs(level);
    this.syncState(state);
    this.wake();
  }

  _buildBeltAndFeeders(level) {
    const g = this.layers.belt;
    g.textContent = '';
    this.leftPeekNodes = [];
    this.rightPeekNodes = [];
    this.leftNextGlow = null;
    this.rightNextGlow = null;
    this.leftPipeShell = null;
    this.rightPipeShell = null;

    if (level.pipeMode === 'single') {
      // SINGLE CRYSTAL-CLEAR PIPE: 20 tightly-squeezed STANDING snacks marching left -> right!
      g.appendChild(svgEl('path', {
        d: 'M 14,6 L 326,6 Q 336,6 336,16 L 336,61 L 308,61 L 308,40 L 14,40 Q 8,40 8,34 L 8,12 Q 8,6 14,6 Z',
        fill: '#151c2c',
        stroke: 'rgba(255,255,255,0.14)',
        'stroke-width': 1.3,
        'stroke-linejoin': 'round',
      }));

      // NEXT highlight box on slot 0 (rightmost before drop)
      this.leftNextGlow = svgEl('rect', {
        x: 313,
        y: 9,
        width: 18,
        height: 28,
        rx: 5.5,
        fill: 'rgba(251,191,36,0.16)',
        stroke: '#fbbf24',
        'stroke-width': 1.4,
      });
      g.appendChild(this.leftNextGlow);
      g.appendChild(svgEl('path', {
        d: 'M 317,45 L 322,51 L 327,45',
        fill: 'none',
        stroke: '#fbbf24',
        'stroke-width': 2.2,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      }));

      this.leftPipeGroup = svgEl('g', { class: 'pipe-slide-left' });
      g.appendChild(this.leftPipeGroup);
      for (let i = 0; i < SINGLE_PEEK_COUNT; i++) {
        const x = 322 - i * SINGLE_STEP;
        const slot = svgEl('g', { transform: `translate(${x.toFixed(1)}, ${PIPE_Y})` });
        this.leftPipeGroup.appendChild(slot);
        this.leftPeekNodes.push(slot);
      }

      // Tail count pill on far left
      const pill = svgEl('g', { transform: `translate(24, ${PIPE_Y})` });
      pill.appendChild(svgEl('rect', { x: -15, y: -10, width: 30, height: 20, rx: 6, fill: '#0b101b', stroke: 'rgba(255,255,255,0.16)', 'stroke-width': 1 }));
      this.leftCountText = svgEl('text', { x: 0, y: 3.3, 'text-anchor': 'middle', 'font-size': 8.2, 'font-weight': 800, fill: '#cbd5e1' });
      pill.appendChild(this.leftCountText);
      g.appendChild(pill);
      this.rightCountText = null;
      this.rightPipeGroup = null;
    } else {
      // SPECIES SPLIT PIPES MODIFIER:
      //  Left Pipe  = BONES ONLY (Dogs) -> refills whenever a Dog eats a Bone!
      //  Right Pipe = FISH ONLY  (Cats) -> refills whenever a Cat eats a Fish!
      this.leftPipeShell = svgEl('path', {
        d: 'M 10,6 L 176,6 Q 185,6 185,15 L 185,56 L 159,56 L 159,40 L 10,40 Q 5,40 5,34 L 5,12 Q 5,6 10,6 Z',
        fill: '#171c2b',
        stroke: 'rgba(250,204,21,0.34)',
        'stroke-width': 1.4,
        'stroke-linejoin': 'round',
      });
      g.appendChild(this.leftPipeShell);

      this.rightPipeShell = svgEl('path', {
        d: 'M 370,6 L 204,6 Q 195,6 195,15 L 195,56 L 221,56 L 221,40 L 370,40 Q 375,40 375,34 L 375,12 Q 375,6 370,6 Z',
        fill: '#131d2d',
        stroke: 'rgba(56,189,248,0.34)',
        'stroke-width': 1.4,
        'stroke-linejoin': 'round',
      });
      g.appendChild(this.rightPipeShell);

      // Left Bone Drop indicator (warm gold)
      this.leftNextGlow = svgEl('g', { opacity: 0.72 });
      this.leftNextGlow.appendChild(svgEl('rect', { x: 163, y: 9, width: 18, height: 28, rx: 5.5, fill: 'rgba(250,204,21,0.14)', stroke: '#facc15', 'stroke-width': 1.4 }));
      this.leftNextGlow.appendChild(svgEl('path', { d: 'M 167,43.5 L 172,49.5 L 177,43.5', fill: 'none', stroke: '#facc15', 'stroke-width': 2.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
      g.appendChild(this.leftNextGlow);

      // Right Fish Drop indicator (cool sky cyan)
      this.rightNextGlow = svgEl('g', { opacity: 0.72 });
      this.rightNextGlow.appendChild(svgEl('rect', { x: 199, y: 9, width: 18, height: 28, rx: 5.5, fill: 'rgba(56,189,248,0.14)', stroke: '#38bdf8', 'stroke-width': 1.4 }));
      this.rightNextGlow.appendChild(svgEl('path', { d: 'M 203,43.5 L 208,49.5 L 213,43.5', fill: 'none', stroke: '#38bdf8', 'stroke-width': 2.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
      g.appendChild(this.rightNextGlow);

      this.leftPipeGroup = svgEl('g', { class: 'pipe-slide-left' });
      this.rightPipeGroup = svgEl('g', { class: 'pipe-slide-right' });
      g.appendChild(this.leftPipeGroup);
      g.appendChild(this.rightPipeGroup);

      for (let i = 0; i < SPECIES_PEEK_COUNT; i++) {
        const lx = 172 - i * SPECIES_STEP;
        const rx = 208 + i * SPECIES_STEP;
        const lSlot = svgEl('g', { transform: `translate(${lx.toFixed(1)}, ${PIPE_Y})` });
        const rSlot = svgEl('g', { transform: `translate(${rx.toFixed(1)}, ${PIPE_Y})` });
        this.leftPipeGroup.appendChild(lSlot);
        this.rightPipeGroup.appendChild(rSlot);
        this.leftPeekNodes.push(lSlot);
        this.rightPeekNodes.push(rSlot);
      }

      // Species label pills tucked neatly under Left (BONES) and Right (FISH) pipes!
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

    // COMPACT, PACKED SPINNING OVAL TREAT BELT (standing snacks sit shoulder-to-shoulder!)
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

    this.beltDashPath = svgEl('path', {
      d: stadiumPath(BELT_RADIUS),
      fill: 'none',
      stroke: 'rgba(255,255,255,0.15)',
      'stroke-width': 2,
      'stroke-dasharray': '7 11',
    });
    g.appendChild(this.beltDashPath);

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

  _buildRingPool(level) {
    const g = this.layers.ring;
    g.textContent = '';
    this.ringSlots = [];

    for (let i = 0; i < level.ringCapacity; i++) {
      const slotG = svgEl('g', { class: 'ring-slot' });
      g.appendChild(slotG);
      this.ringSlots.push({
        node: slotG,
        treatId: -1,
        color: -1,
      });
    }
  }

  _buildBays(level) {
    const g = this.layers.bays;
    g.textContent = '';
    this.bayNodes = [];
    this.bayPopExpire = new Array(level.maxBays).fill(0);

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

      const roof = svgEl('path', {
        d: `M 12,2 L ${w / 2},-4 L ${w - 12},2`,
        fill: 'none',
        stroke: 'rgba(255,255,255,0.16)',
        'stroke-width': 2,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      });
      inner.appendChild(roof);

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
      keyBadge.appendChild(svgEl('circle', { cx: 0, cy: 0, r: 7, fill: '#fbbf24', stroke: '#78350f', 'stroke-width': 1 }));
      keyBadge.appendChild(svgEl('path', { d: 'M-2.5,-0.5 A2,2 0 1,1 0.7,1.4 L3.1,1.4 M2,1.4 L2,3', fill: 'none', stroke: '#1c1204', 'stroke-width': 1.25, 'stroke-linecap': 'round' }));
      inner.appendChild(keyBadge);

      g.appendChild(bayG);
      this.bayNodes.push({
        root: bayG,
        inner,
        bg,
        roof,
        emptyIcon,
        dogHolder,
        bowlRim,
        pipsG,
        countText,
        keyBadge,
        w,
        lastDogId: -1,
        lastFilled: -1,
      });
    }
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
    const isHighContrast = this.palette === 'highContrast';

    for (let i = 0; i < level.dogs.length; i++) {
      const dog = level.dogs[i];
      const st = getBreedStyle(dog.color, this.palette);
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

      // Shake wrapper holds BOTH the dimmable card AND the always-readable arrow!
      const shakeG = svgEl('g', { class: 'dog-shake' });
      tileG.appendChild(shakeG);

      // Dimmable body group (blocked tiles dim this body, NOT the exit arrow!)
      const bodyG = svgEl('g', { class: 'dog-body' });
      shakeG.appendChild(bodyG);

      const radius = compact ? 9 : 11;
      let cardRect;
      if (isCat) {
        // CAT TILE: Unmistakable pointed Cat-Ear top silhouette + sleek deep obsidian frame!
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
        bodyG.appendChild(svgEl('path', {
          d: catPath,
          fill: st.fill,
          opacity: 0.24,
        }));
      } else {
        // DOG TILE: Cozy rounded pillow frame + warm slate backing!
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

      // Pet portrait shifted cleanly away from exit arrow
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
      portraitWrap.appendChild(createDogPortrait(dog.color, this.palette, dog.isBoss));
      bodyG.appendChild(portraitWrap);

      // Corner badge: Mini-Fish (Cats) / Mini-Bone (Dogs) OR Geometric Emblem in High-Contrast mode!
      const cornerPos = dog.dir === 'W' ? { cx: w - 8, cy: h - 8 } : { cx: 8, cy: h - 8 };
      const badgeWrap = svgEl('g', { transform: `translate(${cornerPos.cx}, ${cornerPos.cy}) scale(${compact ? 0.8 : 0.92})` });
      if (isHighContrast) {
        badgeWrap.appendChild(svgEl('circle', { cx: 0, cy: 0, r: 6.4, fill: st.fill, stroke: '#0b101b', 'stroke-width': 1 }));
        badgeWrap.appendChild(createEmblemNode(st.emblem, st.ink, 'none', 0.82));
      } else {
        badgeWrap.appendChild(createMiniFoodBadge(st.species, st.fill));
      }
      bodyG.appendChild(badgeWrap);

      // Boss capacity badge (8 or 16 in bright gold)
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
        const keyG = svgEl('g', { transform: `translate(${w - 8.5}, 8.5)` });
        keyG.appendChild(svgEl('circle', { cx: 0, cy: 0, r: 6.8, fill: '#fbbf24', stroke: '#78350f', 'stroke-width': 1 }));
        keyG.appendChild(svgEl('path', { d: 'M-2.4,-0.4 A1.9,1.9 0 1,1 0.6,1.2 L3,1.2 M1.9,1.2 L1.9,2.8', fill: 'none', stroke: '#1c1204', 'stroke-width': 1.25, 'stroke-linecap': 'round' }));
        bodyG.appendChild(keyG);
      }

      // Fenced gate overlay
      let gateG = null;
      if (dog.lockedByKeyId !== null && dog.lockedByKeyId !== undefined) {
        gateG = svgEl('g', { class: 'dog-gate' });
        gateG.appendChild(svgEl('rect', {
          x: 1,
          y: 1,
          width: w - 2,
          height: h - 2,
          rx: radius - 1,
          fill: 'rgba(15, 23, 42, 0.5)',
          stroke: '#fbbf24',
          'stroke-width': 1.5,
          'stroke-dasharray': '4 3',
        }));
        gateG.appendChild(svgEl('line', { x1: w * 0.32, y1: 4, x2: w * 0.32, y2: h - 4, stroke: 'rgba(251,191,36,0.45)', 'stroke-width': 1.8 }));
        gateG.appendChild(svgEl('line', { x1: w * 0.68, y1: 4, x2: w * 0.68, y2: h - 4, stroke: 'rgba(251,191,36,0.45)', 'stroke-width': 1.8 }));
        const lockBadge = svgEl('g', { transform: `translate(${w / 2}, ${h / 2}) scale(${compact ? 0.85 : 1})` });
        lockBadge.appendChild(svgEl('rect', { x: -6.5, y: -2, width: 13, height: 9.5, rx: 2.2, fill: '#fbbf24', stroke: '#78350f', 'stroke-width': 1 }));
        lockBadge.appendChild(svgEl('path', { d: 'M-3.6,-2 V-5.8 A3.6,3.6 0 0,1 3.6,-5.8 V-2', fill: 'none', stroke: '#fbbf24', 'stroke-width': 2 }));
        gateG.appendChild(lockBadge);
        bodyG.appendChild(gateG);
      }

      // Highlight ring (blocker flash & solver hint)
      const fxRing = svgEl('rect', {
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

      // LARGE UN-DIMMED DIRECTIONAL ARROW mounted cleanly on the exit edge (ALWAYS crisp!)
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

      const handleActivate = (ev) => {
        ev.preventDefault();
        this.wake();
        this.onDogTap(dog.id);
      };
      tileG.addEventListener('pointerdown', handleActivate);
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

  syncState(state) {
    this.state = state;
    if (!this.level) return;

    const now = performance.now();
    const leftRem = Math.max(0, this.level.leftQueue.length - state.leftIdx);
    const rightRem = Math.max(0, this.level.rightQueue.length - state.rightIdx);
    const totalLeft = leftRem + rightRem + state.ringOccupancy;
    this.centerCountText.textContent = String(totalLeft);

    if (this.level.pipeMode === 'single') {
      this.leftCountText.textContent = leftRem > SINGLE_PEEK_COUNT ? `+${leftRem - SINGLE_PEEK_COUNT}` : String(leftRem);
      this._syncPeekSlots(this.leftPeekNodes, this.level.leftQueue, state.leftIdx, 0.88);
    } else {
      this.leftCountText.textContent = `BONES ${leftRem}`;
      this.rightCountText.textContent = `FISH ${rightRem}`;
      this._syncPeekSlots(this.leftPeekNodes, this.level.leftQueue, state.leftIdx, 0.86);
      this._syncPeekSlots(this.rightPeekNodes, this.level.rightQueue, state.rightIdx, 0.86);

      if (this.level.pipeMode === 'species') {
        if (this.leftNextGlow) this.leftNextGlow.setAttribute('opacity', leftRem > 0 ? (this.leftPipeGlowExpire > now ? '1' : '0.68') : '0.16');
        if (this.rightNextGlow) this.rightNextGlow.setAttribute('opacity', rightRem > 0 ? (this.rightPipeGlowExpire > now ? '1' : '0.68') : '0.16');
      } else {
        const nextSide = getNextFeedSide(state);
        if (this.leftNextGlow) this.leftNextGlow.setAttribute('opacity', nextSide === 'L' ? '1' : '0.16');
        if (this.rightNextGlow) this.rightNextGlow.setAttribute('opacity', nextSide === 'R' ? '1' : '0.16');
      }
    }

    // Sync tightly-packed standing belt snacks
    const ringScale = this.level.ringCapacity >= 20 ? 0.94 : 1.0;
    for (let i = 0; i < this.ringSlots.length; i++) {
      const slot = this.ringSlots[i];
      const treat = state.ring[i];
      if (!treat) {
        if (slot.treatId !== -1) {
          slot.node.textContent = '';
          slot.treatId = -1;
          slot.color = -1;
        }
      } else if (slot.treatId !== treat.id) {
        slot.node.textContent = '';
        const sprite = createTreatSprite(treat.color, this.palette);
        sprite.setAttribute('transform', `scale(${ringScale})`);
        slot.node.appendChild(sprite);
        slot.treatId = treat.id;
        slot.color = treat.color;
      }
      const hideUntil = this.hiddenRingSlots.get(i) || 0;
      slot.node.setAttribute('opacity', hideUntil > now ? '0' : '1');
    }
    this._positionRingSlots();

    // Sync 3 / 4 / 5 Feeding Bowls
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
          ui.roof.setAttribute('stroke', 'rgba(255,255,255,0.16)');
          ui.lastDogId = -1;
          ui.lastFilled = -1;
        }
      } else {
        const st = getBreedStyle(bay.color, this.palette);
        if (ui.lastDogId !== bay.dogId) {
          ui.dogHolder.textContent = '';
          ui.dogHolder.appendChild(createDogPortrait(bay.color, this.palette, bay.isBoss));
          ui.emptyIcon.setAttribute('opacity', '0');
          ui.bg.setAttribute('stroke', st.fill);
          ui.bg.setAttribute('fill', '#182133');
          ui.roof.setAttribute('stroke', st.fill);
          ui.bowlRim.setAttribute('fill', st.fill);
          ui.bowlRim.setAttribute('opacity', '1');
          ui.keyBadge.setAttribute('opacity', bay.isKey ? '1' : '0');
          ui.lastDogId = bay.dogId;
          ui.lastFilled = -1;
        }
        if (ui.lastFilled !== bay.filled) {
          ui.countText.textContent = `${bay.filled}/${bay.capacity}`;
          ui.countText.setAttribute('fill', st.ink);
          this._renderBayPips(ui.pipsG, bay.filled, bay.capacity, st.fill, ui.w);
          ui.lastFilled = bay.filled;
        }
      }
    }

    // Sync kennel yard pets — dim ONLY bodyG on blocked tiles; keep directional arrows ALWAYS readable!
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
      const st = getBreedStyle(ui.dog.color, this.palette);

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
        // Keep arrow crisp & unmistakable even when blocked so players can plan 3 moves ahead!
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

  _syncPeekSlots(peekNodes, queue, startIdx, baseScale) {
    for (let i = 0; i < peekNodes.length; i++) {
      const slot = peekNodes[i];
      const treat = queue[startIdx + i];
      slot.textContent = '';
      if (treat) {
        const sprite = createTreatSprite(treat.color, this.palette);
        const sc = i === 0 ? baseScale * 1.05 : baseScale * 0.94;
        sprite.setAttribute('transform', `scale(${sc.toFixed(2)})`);
        if (i >= peekNodes.length - 2) sprite.setAttribute('opacity', '0.8');
        slot.appendChild(sprite);
      }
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

  _positionRingSlots() {
    const R = this.ringSlots.length;
    if (R === 0) return;
    for (let i = 0; i < R; i++) {
      const slot = this.ringSlots[i];
      if (slot.treatId === -1) continue;
      const t = (i / R + this.beltPhase) % 1;
      const pt = sampleStadiumPoint(t);
      slot.node.setAttribute('transform', `translate(${pt.x.toFixed(1)}, ${pt.y.toFixed(1)})`);
    }
  }

  playTransition(prevState, finalState, events, onComplete = null, onUnlock = null) {
    this.hintDogId = null;
    this.wake();

    if (this.isMotionMinimal() || !events || events.length === 0) {
      this.syncState(finalState);
      if (this.sound) this.sound.tap(false);
      if (onComplete) onComplete();
      return;
    }

    const visState = cloneState(prevState);
    const queue = [];
    const now = performance.now();
    const spd = this.speedMultiplier || 1;
    const hopDur = Math.round(210 / spd);

    let firstCat = false;
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.type === 'DISPATCH') {
        const ui = this.dogNodes.get(ev.dogId);
        const st = getBreedStyle(ev.color, this.palette);
        if (st.species === 'cat') firstCat = true;
        visState.dispatched[ev.dogId] = 1;
        visState.bays.push({
          dogId: ev.dogId,
          color: ev.color,
          capacity: ev.capacity,
          filled: 0,
          dockOrder: visState.nextDockOrder++,
          slotIndex: ev.baySlot,
          isBoss: ev.isBoss,
          isKey: ev.isKey,
        });

        const toPt = this._bayCenter(ev.baySlot);
        const fromPt = ui ? { x: ui.cx, y: ui.cy } : { x: toPt.x, y: toPt.y + 80 };
        this.pendingBayPets.set(ev.baySlot, now + hopDur);
        this.bayPopExpire[ev.baySlot] = now + hopDur + 140;
        this._spawnPetHopFx(ev.color, ev.isBoss, fromPt.x, fromPt.y, toPt.x, toPt.y - 6, now, hopDur);
      } else {
        queue.push(ev);
      }
    }

    if (this.sound) this.sound.tap(firstCat);
    this.syncState(visState);

    this.playback = {
      visState,
      finalState,
      queue,
      index: 0,
      nextStepAt: now + hopDur + Math.round(30 / spd),
      onComplete,
      onUnlock,
    };
  }

  _stepPlayback(now) {
    const pb = this.playback;
    if (!pb || now < pb.nextStepAt) return;

    const spd = this.speedMultiplier || 1;
    const ev = pb.queue[pb.index++];
    const vs = pb.visState;

    if (!ev) {
      const done = pb.onComplete;
      const finalSt = pb.finalState;
      this.playback = null;
      this.hiddenRingSlots.clear();
      this.pendingBayPets.clear();
      this.syncState(finalSt);
      if (done) done();
      return;
    }

    let delay = 40;

    if (ev.type === 'FEED') {
      if (ev.side === 'L') {
        vs.leftIdx = Math.min(vs.level.leftQueue.length, vs.leftIdx + 1);
        this.leftPipeSlide = { startMs: now, durMs: Math.round(125 / spd) };
        this.leftPipeGlowExpire = now + 340;
      } else {
        vs.rightIdx = Math.min(vs.level.rightQueue.length, vs.rightIdx + 1);
        this.rightPipeSlide = { startMs: now, durMs: Math.round(125 / spd) };
        this.rightPipeGlowExpire = now + 340;
      }
      vs.ring[ev.slot] = { id: ev.treat.id, color: ev.treat.color, value: ev.treat.value };
      vs.ringOccupancy++;

      const flyDur = Math.round(165 / spd);
      const fromPt = this.level.pipeMode === 'single'
        ? SINGLE_MOUTH
        : (ev.side === 'L' ? LEFT_MOUTH : RIGHT_MOUTH);
      this.hiddenRingSlots.set(ev.slot, now + flyDur);
      this._spawnFeedFlyFx(ev.treat, fromPt.x, fromPt.y, ev.slot, now, flyDur);
      this.syncState(vs);
      delay = Math.round(45 / spd);
    } else if (ev.type === 'BOARD') {
      const fromPt = sampleStadiumPoint((ev.slot / vs.ring.length + this.beltPhase) % 1);
      const toPt = this._bayCenter(ev.baySlot);
      vs.ring[ev.slot] = null;
      vs.ringOccupancy = Math.max(0, vs.ringOccupancy - 1);
      this.hiddenRingSlots.delete(ev.slot);

      const bay = vs.bays.find((b) => b.dogId === ev.dogId);
      if (bay) bay.filled = ev.filled;
      this.bayPopExpire[ev.baySlot] = now + 150;

      this._spawnTreatToBayFx(ev.treat, fromPt.x, fromPt.y, toPt.x, toPt.y, now, Math.round(185 / spd));
      if (this.sound) this.sound.board(ev.filled / Math.max(1, ev.capacity));
      this.syncState(vs);
      delay = Math.round(115 / spd);
    } else if (ev.type === 'DEPART') {
      const idx = vs.bays.findIndex((b) => b.dogId === ev.dogId);
      if (idx !== -1) vs.bays.splice(idx, 1);
      vs.completedDogs++;
      const pt = this._bayCenter(ev.baySlot);
      this._spawnDepartPetFx(pt.x, pt.y - 6, ev.color, ev.isBoss, now, Math.round(310 / spd));
      if (this.sound) this.sound.depart(ev.isBoss);
      this.syncState(vs);
      delay = Math.round(180 / spd);
    } else if (ev.type === 'UNLOCK') {
      vs.unlockedKeyIds.add(ev.keyDogId);
      if (this.sound) this.sound.unlockGate();
      if (pb.onUnlock) pb.onUnlock();
      this.syncState(vs);
      delay = Math.round(170 / spd);
    }

    if (pb.index >= pb.queue.length) {
      pb.nextStepAt = now + Math.round(180 / spd);
    } else {
      pb.nextStepAt = now + delay;
    }
  }

  _spawnPetHopFx(colorId, isBoss, x0, y0, x1, y1, startMs, durMs) {
    const slot = this.fxPool.find((p) => !p.busy);
    if (!slot) return;
    slot.busy = true;
    slot.node.textContent = '';
    slot.node.appendChild(createDogPortrait(colorId, this.palette, isBoss));
    this.activeFx.push({ slot, x0, y0, x1, y1, startMs, durMs, kind: 'petHop' });
  }

  _spawnFeedFlyFx(treat, x0, y0, targetRingSlot, startMs, durMs) {
    const slot = this.fxPool.find((p) => !p.busy);
    if (!slot) return;
    slot.busy = true;
    slot.node.textContent = '';
    slot.node.appendChild(createTreatSprite(treat.color, this.palette));
    this.activeFx.push({ slot, x0, y0, targetRingSlot, startMs, durMs, kind: 'feed' });
  }

  _spawnTreatToBayFx(treat, x0, y0, x1, y1, startMs, durMs) {
    const slot = this.fxPool.find((p) => !p.busy);
    if (!slot) return;
    slot.busy = true;
    slot.node.textContent = '';
    slot.node.appendChild(createTreatSprite(treat.color, this.palette));
    this.activeFx.push({ slot, x0, y0, x1, y1, startMs, durMs, kind: 'board' });
  }

  _spawnDepartPetFx(x, y, colorId, isBoss, startMs, durMs) {
    const slot = this.fxPool.find((p) => !p.busy);
    if (!slot) return;
    slot.busy = true;
    slot.node.textContent = '';
    slot.node.appendChild(createDogPortrait(colorId, this.palette, isBoss));
    const heart = svgEl('text', { x: 14, y: -12, 'text-anchor': 'middle', 'font-size': isBoss ? 18 : 14, 'font-weight': 900, fill: isBoss ? '#fbbf24' : '#fb7185' });
    heart.textContent = isBoss ? '👑' : '♥';
    slot.node.appendChild(heart);
    this.activeFx.push({ slot, x0: x, y0: y, x1: x, y1: y - 52, startMs, durMs, kind: 'depart' });
  }

  showBlockedFeedback(dogId, blockedInfo) {
    this.wake();
    const now = performance.now();

    if (!this.isMotionMinimal()) {
      this.shakeDogs.set(dogId, { startMs: now, durMs: 260 });
    }
    if (blockedInfo.blockerIds && blockedInfo.blockerIds.length > 0) {
      for (const bid of blockedInfo.blockerIds) this.highlightBlockers.set(bid, now + 700);
    }
    if (blockedInfo.lockedBy !== null && blockedInfo.lockedBy !== undefined) {
      this.highlightBlockers.set(blockedInfo.lockedBy, now + 850);
    }
    if (blockedInfo.reason === 'BOWLS_FULL' || blockedInfo.reason === 'NEED_TWO_BOWLS') {
      this.bayPulseExpire = now + 650;
    }

    if (this.isMotionMinimal()) {
      this._applyStaticHighlights(now);
      setTimeout(() => {
        this.highlightBlockers.clear();
        this._applyStaticHighlights(performance.now());
      }, 650);
    }
  }

  showHint(dogId) {
    this.hintDogId = dogId;
    this.wake();
    if (this.isMotionMinimal()) {
      this._applyStaticHighlights(performance.now());
    }
  }

  clearHint() {
    this.hintDogId = null;
    if (this.isMotionMinimal()) {
      this._applyStaticHighlights(performance.now());
    }
  }

  _applyStaticHighlights(now) {
    for (const [dogId, ui] of this.dogNodes.entries()) {
      const expire = this.highlightBlockers.get(dogId) || 0;
      if (expire > now) {
        ui.fxRing.setAttribute('stroke', '#f97316');
        ui.fxRing.setAttribute('opacity', '1');
      } else if (this.hintDogId === dogId) {
        ui.fxRing.setAttribute('stroke', '#38bdf8');
        ui.fxRing.setAttribute('opacity', '1');
      } else {
        ui.fxRing.setAttribute('opacity', '0');
      }
    }
  }

  _onTick(now) {
    if (document.hidden || this.isMotionMinimal()) {
      this.rafId = null;
      return;
    }

    let needSync = false;
    for (const [baySlot, exp] of this.pendingBayPets.entries()) {
      if (now >= exp) {
        this.pendingBayPets.delete(baySlot);
        needSync = true;
      }
    }
    for (const [ringIdx, exp] of this.hiddenRingSlots.entries()) {
      if (now >= exp) {
        this.hiddenRingSlots.delete(ringIdx);
        if (this.ringSlots[ringIdx]) this.ringSlots[ringIdx].node.setAttribute('opacity', '1');
      }
    }
    if (needSync && this.state) this.syncState(this.state);

    if (this.playback) {
      this._stepPlayback(now);
    }

    const hasBusyFx =
      Boolean(this.playback) ||
      this.activeFx.length > 0 ||
      this.shakeDogs.size > 0 ||
      this.highlightBlockers.size > 0 ||
      this.hintDogId !== null ||
      this.bayPulseExpire > now ||
      this.bayPopExpire.some((t) => t > now) ||
      (now - this.leftPipeSlide.startMs) < this.leftPipeSlide.durMs ||
      (now - this.rightPipeSlide.startMs) < this.rightPipeSlide.durMs ||
      this.leftPipeGlowExpire > now ||
      this.rightPipeGlowExpire > now;

    const dt = now - this.lastFrameTime;
    if (!hasBusyFx && dt < IDLE_FRAME_MS) {
      this.rafId = requestAnimationFrame(this._onTick);
      return;
    }

    this.lastFrameTime = now;
    const clampedDt = Math.min(dt, 80);

    // Inner belt spins continuously clockwise!
    const beltSpeed = 0.000068 * (this.speedMultiplier === 2 ? 1.4 : 1);
    this.beltPhase = (this.beltPhase + clampedDt * beltSpeed) % 1;
    this._positionRingSlots();

    if (this.beltDashPath) {
      const dashOffset = -(this.beltPhase * BELT_PERIMETER) % 18;
      this.beltDashPath.setAttribute('stroke-dashoffset', dashOffset.toFixed(1));
    }

    // Smooth pipe conveyor slide & Species Split feed glow
    if (this.leftPipeGroup) {
      const tL = (now - this.leftPipeSlide.startMs) / this.leftPipeSlide.durMs;
      if (tL < 1) {
        const dx = -(1 - tL) * (this.level.pipeMode === 'single' ? SINGLE_STEP : SPECIES_STEP);
        this.leftPipeGroup.setAttribute('transform', `translate(${dx.toFixed(1)}, 0)`);
      } else if (this.leftPipeGroup.getAttribute('transform')) {
        this.leftPipeGroup.setAttribute('transform', '');
      }
    }
    if (this.rightPipeGroup) {
      const tR = (now - this.rightPipeSlide.startMs) / this.rightPipeSlide.durMs;
      if (tR < 1) {
        const dx = (1 - tR) * SPECIES_STEP;
        this.rightPipeGroup.setAttribute('transform', `translate(${dx.toFixed(1)}, 0)`);
      } else if (this.rightPipeGroup.getAttribute('transform')) {
        this.rightPipeGroup.setAttribute('transform', '');
      }
    }
    if (this.level && this.level.pipeMode === 'species') {
      if (this.leftPipeShell) {
        this.leftPipeShell.setAttribute('stroke', this.leftPipeGlowExpire > now ? '#facc15' : 'rgba(250,204,21,0.34)');
      }
      if (this.rightPipeShell) {
        this.rightPipeShell.setAttribute('stroke', this.rightPipeGlowExpire > now ? '#38bdf8' : 'rgba(56,189,248,0.34)');
      }
    }

    // Bowl bounce pop
    for (let s = 0; s < this.bayNodes.length; s++) {
      const exp = this.bayPopExpire[s];
      if (exp > now) {
        const rem = Math.min(1, (exp - now) / 150);
        const dy = -Math.sin(rem * Math.PI) * 3.8;
        this.bayNodes[s].inner.setAttribute('transform', `translate(0, ${dy.toFixed(1)})`);
      } else if (exp > 0) {
        this.bayPopExpire[s] = 0;
        this.bayNodes[s].inner.setAttribute('transform', '');
      }
    }

    // Shakes
    for (const [dogId, sh] of this.shakeDogs.entries()) {
      const ui = this.dogNodes.get(dogId);
      const t = (now - sh.startMs) / sh.durMs;
      if (!ui || t >= 1) {
        if (ui) ui.shakeG.setAttribute('transform', '');
        this.shakeDogs.delete(dogId);
      } else {
        const dx = Math.sin(t * Math.PI * 5) * (1 - t) * 4.5;
        ui.shakeG.setAttribute('transform', `translate(${dx.toFixed(1)}, 0)`);
      }
    }

    // Blocker highlights & hint pulse
    for (const [dogId, ui] of this.dogNodes.entries()) {
      const expire = this.highlightBlockers.get(dogId) || 0;
      if (expire > now) {
        const pulse = 0.55 + 0.45 * Math.sin(now * 0.025);
        ui.fxRing.setAttribute('stroke', '#f97316');
        ui.fxRing.setAttribute('opacity', pulse.toFixed(2));
      } else {
        if (expire > 0) this.highlightBlockers.delete(dogId);
        if (this.hintDogId === dogId) {
          const pulse = 0.45 + 0.55 * Math.sin(now * 0.008);
          ui.fxRing.setAttribute('stroke', '#38bdf8');
          ui.fxRing.setAttribute('opacity', pulse.toFixed(2));
        } else if (ui.fxRing.getAttribute('opacity') !== '0') {
          ui.fxRing.setAttribute('opacity', '0');
        }
      }
    }

    // Bay full pulse
    if (this.bayPulseExpire > now) {
      const glow = (Math.sin(now * 0.03) > 0) ? '#f97316' : 'rgba(255,255,255,0.22)';
      for (let i = 0; i < this.bayNodes.length; i++) this.bayNodes[i].bg.setAttribute('stroke', glow);
    } else if (this.bayPulseExpire > 0) {
      this.bayPulseExpire = 0;
      for (let i = 0; i < this.bayNodes.length; i++) this.bayNodes[i].lastDogId = -1;
      if (this.state) this.syncState(this.state);
    }

    // Pooled FX flights
    for (let i = this.activeFx.length - 1; i >= 0; i--) {
      const fx = this.activeFx[i];
      if (now < fx.startMs) continue;
      const t = (now - fx.startMs) / fx.durMs;
      if (t >= 1) {
        fx.slot.node.setAttribute('opacity', '0');
        fx.slot.busy = false;
        this.activeFx.splice(i, 1);
      } else {
        const ease = 1 - Math.pow(1 - t, 3);
        let x1 = fx.x1;
        let y1 = fx.y1;
        if (fx.kind === 'feed') {
          const livePt = sampleStadiumPoint((fx.targetRingSlot / this.ringSlots.length + this.beltPhase) % 1);
          x1 = livePt.x;
          y1 = livePt.y;
        }
        const x = fx.x0 + (x1 - fx.x0) * ease;
        const arcH = fx.kind === 'petHop' ? 28 : fx.kind === 'board' ? 14 : 0;
        const y = fx.y0 + (y1 - fx.y0) * ease - Math.sin(t * Math.PI) * arcH;
        const sc = fx.kind === 'petHop'
          ? (0.85 + Math.sin(t * Math.PI) * 0.28)
          : fx.kind === 'depart'
            ? (0.95 + t * 0.25)
            : (0.94 - t * 0.08);
        const op = fx.kind === 'depart' ? (1 - t) : 1;
        fx.slot.node.setAttribute('transform', `translate(${x.toFixed(1)}, ${y.toFixed(1)}) scale(${sc.toFixed(2)})`);
        fx.slot.node.setAttribute('opacity', op.toFixed(2));
      }
    }

    this.rafId = requestAnimationFrame(this._onTick);
  }
}
