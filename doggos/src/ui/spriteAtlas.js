/**
 * Doggos — Procedural DPR-Sharp Canvas2D Sprite Atlas (Zero External Assets)
 *
 * Pre-rasterizes all 12 standing Bones/Fishies + 24 Dog/Cat portraits (Regular & Crowned Boss)
 * ONCE at crisp mobile DPR (up to 2x) into a single tiny GPU-resident offscreen canvas.
 *
 * During gameplay, animating 20 pipe snacks, 20 orbiting belt snacks, hopping pets, and FX
 * becomes pure GPU texture blits (`ctx.drawImage`) at ~0.2ms/frame instead of re-rasterizing
 * hundreds of live SVG DOM vector nodes on the CPU every tick.
 */

import { BREED_STYLES, getBreedStyle } from './svgTheme.js?v=11';

const NUM_CLASSES = BREED_STYLES.length; // 12

// Logical viewBox cell dimensions inside the sprite atlas
const TREAT_W = 28;
const TREAT_H = 36;
const TREAT_CX = TREAT_W / 2;
const TREAT_CY = TREAT_H / 2;

const PET_W = 50;
const PET_H = 56;
const PET_CX = PET_W / 2;
const PET_CY = 31; // Extra headroom for tall cat ears + golden Boss crown

const ATLAS_LOGICAL_W = Math.max(NUM_CLASSES * TREAT_W, NUM_CLASSES * PET_W); // 600
const ATLAS_LOGICAL_H = TREAT_H + PET_H * 2; // 148

const ROW_TREAT_Y = 0;
const ROW_PET_REG_Y = TREAT_H;
const ROW_PET_BOSS_Y = TREAT_H + PET_H;

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawPolygon(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i][0], pts[i][1]);
  }
  ctx.closePath();
}

function drawEmblem(ctx, emblem, fill, stroke, scale) {
  ctx.save();
  if (scale !== 1) ctx.scale(scale, scale);
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 0.85;
  ctx.lineJoin = 'round';

  const doStroke = stroke && stroke !== 'none';

  switch (emblem) {
    case 'circle':
      ctx.beginPath();
      ctx.arc(0, 0, 3.0, 0, Math.PI * 2);
      ctx.fill();
      if (doStroke) ctx.stroke();
      break;
    case 'diamond':
      drawPolygon(ctx, [[0, -3.8], [3.8, 0], [0, 3.8], [-3.8, 0]]);
      ctx.fill();
      if (doStroke) ctx.stroke();
      break;
    case 'triangle':
      drawPolygon(ctx, [[0, -3.6], [3.6, 3.0], [-3.6, 3.0]]);
      ctx.fill();
      if (doStroke) ctx.stroke();
      break;
    case 'square':
      drawRoundedRect(ctx, -2.8, -2.8, 5.6, 5.6, 0.9);
      ctx.fill();
      if (doStroke) ctx.stroke();
      break;
    case 'cross':
      drawPolygon(ctx, [
        [-3.1, -1.1], [-1.1, -1.1], [-1.1, -3.1], [1.1, -3.1],
        [1.1, -1.1], [3.1, -1.1], [3.1, 1.1], [1.1, 1.1],
        [1.1, 3.1], [-1.1, 3.1], [-1.1, 1.1], [-3.1, 1.1],
      ]);
      ctx.fill();
      if (doStroke) ctx.stroke();
      break;
    case 'ring':
      ctx.beginPath();
      ctx.arc(0, 0, 2.8, 0, Math.PI * 2);
      ctx.strokeStyle = fill;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      break;
    case 'hex':
      drawPolygon(ctx, [[0, -3.6], [3.1, -1.8], [3.1, 1.8], [0, 3.6], [-3.1, 1.8], [-3.1, -1.8]]);
      ctx.fill();
      if (doStroke) ctx.stroke();
      break;
    case 'chevron':
      drawPolygon(ctx, [[-3.3, 2.2], [0, -2.6], [3.3, 2.2], [1.6, 3.2], [0, 0.6], [-1.6, 3.2]]);
      ctx.fill();
      if (doStroke) ctx.stroke();
      break;
    case 'pentagon':
      drawPolygon(ctx, [[0, -3.7], [3.5, -1.1], [2.2, 3.1], [-2.2, 3.1], [-3.5, -1.1]]);
      ctx.fill();
      if (doStroke) ctx.stroke();
      break;
    case 'bowtie':
      drawPolygon(ctx, [[-3.5, -2.8], [0, -0.6], [3.5, -2.8], [3.5, 2.8], [0, 0.6], [-3.5, 2.8]]);
      ctx.fill();
      if (doStroke) ctx.stroke();
      break;
    case 'crescent':
      ctx.beginPath();
      ctx.arc(0, 0, 3.5, -0.95, 0.95, true);
      ctx.quadraticCurveTo(-0.9, 0, 2.0, -2.9);
      ctx.closePath();
      ctx.fill();
      if (doStroke) ctx.stroke();
      break;
    case 'star':
    default:
      drawPolygon(ctx, [
        [0, -4.0], [1.15, -1.15], [4.0, 0], [1.15, 1.15],
        [0, 4.0], [-1.15, 1.15], [-4.0, 0], [-1.15, -1.15],
      ]);
      ctx.fill();
      if (doStroke) ctx.stroke();
      break;
  }

  ctx.restore();
}

function drawTreatToCtx(ctx, colorId) {
  const st = getBreedStyle(colorId);
  ctx.save();

  if (st.species === 'cat') {
    // Standing Nose-Up Plump Fishie
    drawPolygon(ctx, [[0, 4.8], [-5.8, 12.0], [0, 9.4], [5.8, 12.0]]);
    ctx.fillStyle = st.fill;
    ctx.fill();
    ctx.strokeStyle = '#0b101b';
    ctx.lineWidth = 1.35;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Side fin
    ctx.beginPath();
    ctx.moveTo(-4.8, -1.5);
    ctx.quadraticCurveTo(-8.4, 0.5, -4.6, 3.2);
    ctx.closePath();
    ctx.fillStyle = st.deep;
    ctx.fill();
    ctx.strokeStyle = '#0b101b';
    ctx.lineWidth = 1.0;
    ctx.stroke();

    // Body ellipse
    ctx.beginPath();
    ctx.ellipse(0, -2.0, 5.6, 8.3, 0, 0, Math.PI * 2);
    ctx.fillStyle = st.fill;
    ctx.fill();
    ctx.strokeStyle = '#0b101b';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Eye
    ctx.beginPath();
    ctx.arc(2.0, -6.3, 1.85, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(2.1, -6.7, 0.95, 0, Math.PI * 2);
    ctx.fillStyle = '#0f172a';
    ctx.fill();

    // Gill line
    ctx.beginPath();
    ctx.moveTo(-3.0, -3.8);
    ctx.quadraticCurveTo(0, -2.4, 3.0, -3.8);
    ctx.strokeStyle = st.deep;
    ctx.lineWidth = 1.15;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Dual-coded emblem
    ctx.save();
    ctx.translate(0, 1.5);
    drawEmblem(ctx, st.emblem, st.ink, st.soft, 0.56);
    ctx.restore();
  } else {
    // Standing Vertical 4-Knuckle Cartoon Dog Bone
    ctx.fillStyle = '#0b101b';
    const knobs = [[-3.2, -7.8], [3.2, -7.8], [-3.2, 7.8], [3.2, 7.8]];
    for (let i = 0; i < knobs.length; i++) {
      ctx.beginPath();
      ctx.arc(knobs[i][0], knobs[i][1], 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    drawRoundedRect(ctx, -4.4, -7.8, 8.8, 15.6, 1.6);
    ctx.fill();

    // Bright breed color fill
    ctx.fillStyle = st.fill;
    for (let i = 0; i < knobs.length; i++) {
      ctx.beginPath();
      ctx.arc(knobs[i][0], knobs[i][1], 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillRect(-3.1, -7.8, 6.2, 15.6);

    // Gloss highlights
    ctx.save();
    ctx.globalAlpha = 0.6;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-3.8, -8.5, 1.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.4;
    drawRoundedRect(ctx, -2.0, -4.8, 1.3, 9.6, 0.65);
    ctx.fill();
    ctx.restore();

    // Dual-coded emblem
    drawEmblem(ctx, st.emblem, st.ink, st.soft, 0.56);
  }

  ctx.restore();
}

function drawPetToCtx(ctx, colorId, isBoss) {
  const st = getBreedStyle(colorId);
  ctx.save();

  if (st.species === 'cat') {
    // Tall sharp triangular Cat ears
    ctx.lineJoin = 'round';
    drawPolygon(ctx, [[-12, -2], [-16, -21.5], [-1.5, -10]]);
    ctx.fillStyle = st.fill;
    ctx.fill();
    ctx.strokeStyle = st.deep;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    drawPolygon(ctx, [[12, -2], [16, -21.5], [1.5, -10]]);
    ctx.fillStyle = st.fill;
    ctx.fill();
    ctx.stroke();

    drawPolygon(ctx, [[-10.5, -5], [-13, -16.5], [-4.5, -9.5]]);
    ctx.fillStyle = st.earInner || '#f9a8d4';
    ctx.fill();
    drawPolygon(ctx, [[10.5, -5], [13, -16.5], [4.5, -9.5]]);
    ctx.fill();

    // Tapered angular feline head
    const s = isBoss ? 1.12 : 1;
    ctx.beginPath();
    ctx.moveTo(-12.6 * s, -2 * s);
    ctx.quadraticCurveTo(-13 * s, -11 * s, 0, -10.5 * s);
    ctx.quadraticCurveTo(13 * s, -11 * s, 12.6 * s, -2 * s);
    ctx.quadraticCurveTo(11.5 * s, 8.5 * s, 0, 12.2 * s);
    ctx.quadraticCurveTo(-11.5 * s, 8.5 * s, -12.6 * s, -2 * s);
    ctx.closePath();
    ctx.fillStyle = st.fill;
    ctx.fill();
    ctx.strokeStyle = st.deep;
    ctx.lineWidth = 1.45;
    ctx.stroke();

    // Forehead tabby M-stripes
    ctx.save();
    ctx.globalAlpha = 0.72;
    ctx.strokeStyle = st.deep;
    ctx.lineWidth = 1.65;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-4.2, -9.2); ctx.lineTo(-3, -4.5);
    ctx.moveTo(0, -10); ctx.lineTo(0, -4);
    ctx.moveTo(4.2, -9.2); ctx.lineTo(3, -4.5);
    ctx.stroke();
    ctx.restore();

    // Wide high-contrast Cat whiskers
    ctx.strokeStyle = st.whisker || '#ffffff';
    ctx.lineWidth = 1.65;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-8.5, 1.2); ctx.lineTo(-19, -1.2);
    ctx.moveTo(-8.5, 4.0); ctx.lineTo(-19.5, 4.4);
    ctx.moveTo(-8, 6.8); ctx.lineTo(-17.8, 9.4);
    ctx.moveTo(8.5, 1.2); ctx.lineTo(19, -1.2);
    ctx.moveTo(8.5, 4.0); ctx.lineTo(19.5, 4.4);
    ctx.moveTo(8, 6.8); ctx.lineTo(17.8, 9.4);
    ctx.stroke();

    // Glowing almond Cat eyes + slit pupils
    const eyeCol = st.eyeFill || '#fef08a';
    for (const ex of [-5.2, 5.2]) {
      ctx.beginPath();
      ctx.ellipse(ex, -0.8, 3.4, 2.7, 0, 0, Math.PI * 2);
      ctx.fillStyle = eyeCol;
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.1;
      ctx.stroke();

      ctx.beginPath();
      ctx.ellipse(ex, -0.8, 1.0, 2.3, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#0f172a';
      ctx.fill();
    }

    // Pink triangle nose + ":3" smile
    drawPolygon(ctx, [[-2.5, 2.4], [2.5, 2.4], [0, 5.2]]);
    ctx.fillStyle = '#fb7185';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(-4.8, 6.8);
    ctx.quadraticCurveTo(-2.3, 9.5, 0, 6.5);
    ctx.quadraticCurveTo(2.3, 9.5, 4.8, 6.8);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.55;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
  } else {
    // DOG BREEDS
    if (colorId === 0) {
      // Gold Corgi rounded perk ears
      for (const [cx, angle] of [[-11, -22 * Math.PI / 180], [11, 22 * Math.PI / 180]]) {
        ctx.save();
        ctx.translate(cx, -10.5);
        ctx.rotate(angle);
        ctx.beginPath();
        ctx.ellipse(0, 0, 5, 8.2, 0, 0, Math.PI * 2);
        ctx.fillStyle = st.fill;
        ctx.fill();
        ctx.strokeStyle = st.deep;
        ctx.lineWidth = 1.3;
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(0, 0.5, 2.6, 4.8, 0, 0, Math.PI * 2);
        ctx.fillStyle = st.earInner;
        ctx.fill();
        ctx.restore();
      }
    } else if (colorId === 1) {
      // Sky Husky soft fur ears
      ctx.fillStyle = st.deep;
      ctx.beginPath(); ctx.moveTo(-12, -4); ctx.quadraticCurveTo(-13, -16, -3, -10.5); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(12, -4); ctx.quadraticCurveTo(13, -16, 3, -10.5); ctx.closePath(); ctx.fill();
      ctx.fillStyle = st.soft;
      ctx.beginPath(); ctx.moveTo(-10, -6); ctx.quadraticCurveTo(-10.5, -12.5, -5, -9); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(10, -6); ctx.quadraticCurveTo(10.5, -12.5, 5, -9); ctx.closePath(); ctx.fill();
    } else if (colorId === 2) {
      // Rose Poodle fluffy cloud ears + top puff
      ctx.fillStyle = st.deep;
      for (const [x, y, r] of [[-14, 0, 6.0], [-13.5, 5.5, 4.5], [14, 0, 6.0], [13.5, 5.5, 4.5]]) {
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(0, -12.5, 6.0, 0, Math.PI * 2);
      ctx.fillStyle = st.soft;
      ctx.fill();
      ctx.strokeStyle = st.deep;
      ctx.lineWidth = 1;
      ctx.stroke();
    } else if (colorId === 3 || colorId === 9) {
      // Mint Beagle / Violet Pup drooping floppy ears
      ctx.fillStyle = st.deep;
      for (const [cx, angle] of [[-13.8, 11 * Math.PI / 180], [13.8, -11 * Math.PI / 180]]) {
        ctx.save();
        ctx.translate(cx, 4.2);
        ctx.rotate(angle);
        ctx.beginPath();
        ctx.ellipse(0, 0, 5.6, 10.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    } else {
      // Dalmatian spotted floppy ears
      ctx.fillStyle = st.spots || '#1e293b';
      for (const [cx, angle] of [[-13.5, 14 * Math.PI / 180], [13.5, -14 * Math.PI / 180]]) {
        ctx.save();
        ctx.translate(cx, 2.5);
        ctx.rotate(angle);
        ctx.beginPath();
        ctx.ellipse(0, 0, 5.2, 9.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Round chunky Dog head
    ctx.beginPath();
    ctx.ellipse(0, 0.5, isBoss ? 14.0 : 12.6, isBoss ? 12.6 : 11.4, 0, 0, Math.PI * 2);
    ctx.fillStyle = st.fill;
    ctx.fill();
    ctx.strokeStyle = st.deep;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Big pale Dog snout/muzzle
    ctx.beginPath();
    ctx.ellipse(0, 5.4, 8.8, 6.1, 0, 0, Math.PI * 2);
    ctx.fillStyle = st.soft;
    ctx.fill();

    if (colorId === 1) {
      ctx.beginPath();
      ctx.moveTo(-9, -1);
      ctx.quadraticCurveTo(-5, -7, 0, -3);
      ctx.quadraticCurveTo(5, -7, 9, -1);
      ctx.quadraticCurveTo(9, 8, 0, 11);
      ctx.quadraticCurveTo(-9, 8, -9, -1);
      ctx.closePath();
      ctx.fillStyle = st.soft;
      ctx.fill();
    } else if (colorId === 3 || colorId === 9) {
      drawRoundedRect(ctx, -2.2, -8, 4.4, 10, 2);
      ctx.fillStyle = st.soft;
      ctx.fill();
    } else if (colorId === 5) {
      ctx.fillStyle = st.spots || '#1e293b';
      for (const [x, y, r] of [[-6.5, -4.5, 2.5], [7, -2.5, 1.9], [4, -7.5, 1.5]]) {
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      }
      drawRoundedRect(ctx, -8, 10, 16, 3.2, 1.6);
      ctx.fillStyle = st.collar;
      ctx.fill();
    }

    // Round puppy eyes
    for (const [ex, gx] of [[-4.8, -5.5], [4.8, 4.1]]) {
      ctx.beginPath(); ctx.arc(ex, -1.5, 2.35, 0, Math.PI * 2); ctx.fillStyle = '#0f172a'; ctx.fill();
      ctx.beginPath(); ctx.arc(gx, -2.2, 0.85, 0, Math.PI * 2); ctx.fillStyle = '#ffffff'; ctx.fill();
    }

    // Glossy nose + happy pink tongue
    ctx.beginPath(); ctx.ellipse(0, 3.2, 3.5, 2.4, 0, 0, Math.PI * 2); ctx.fillStyle = '#0f172a'; ctx.fill();
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.beginPath(); ctx.ellipse(-1.0, 2.5, 1.0, 0.6, 0, 0, Math.PI * 2); ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.restore();

    ctx.beginPath();
    ctx.moveTo(-3.5, 6.4);
    ctx.quadraticCurveTo(0, 9.1, 3.5, 6.4);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.45;
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-2.3, 7.2);
    ctx.quadraticCurveTo(0, 12.5, 2.3, 7.2);
    ctx.closePath();
    ctx.fillStyle = '#f43f5e';
    ctx.fill();
    ctx.strokeStyle = '#9f1239';
    ctx.lineWidth = 0.6;
    ctx.stroke();
  }

  // Boss Golden Crown
  if (isBoss) {
    ctx.save();
    ctx.translate(0, -16.8);
    drawPolygon(ctx, [[-8.5, 4], [-10, -3.5], [-4, 0.5], [0, -6], [4, 0.5], [10, -3.5], [8.5, 4]]);
    ctx.fillStyle = '#fbbf24';
    ctx.fill();
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 1.15;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 1.2, 1.4, 0, Math.PI * 2);
    ctx.fillStyle = '#ef4444';
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

export class SpriteAtlas {
  constructor(dpr = Math.min(window.devicePixelRatio || 2, 2)) {
    this.dpr = Math.max(1, Math.min(dpr, 2));
    this.canvas = document.createElement('canvas');
    this.canvas.width = Math.ceil(ATLAS_LOGICAL_W * this.dpr);
    this.canvas.height = Math.ceil(ATLAS_LOGICAL_H * this.dpr);

    const ctx = this.canvas.getContext('2d');
    if (ctx) {
      ctx.scale(this.dpr, this.dpr);
      for (let c = 0; c < NUM_CLASSES; c++) {
        // Row 0: Standing Treat (Bone or Fish)
        ctx.save();
        ctx.translate(c * TREAT_W + TREAT_CX, ROW_TREAT_Y + TREAT_CY);
        drawTreatToCtx(ctx, c);
        ctx.restore();

        // Row 1: Regular Pet Portrait
        ctx.save();
        ctx.translate(c * PET_W + PET_CX, ROW_PET_REG_Y + PET_CY);
        drawPetToCtx(ctx, c, false);
        ctx.restore();

        // Row 2: Crowned Boss Pet Portrait
        ctx.save();
        ctx.translate(c * PET_W + PET_CX, ROW_PET_BOSS_Y + PET_CY);
        drawPetToCtx(ctx, c, true);
        ctx.restore();
      }
    }
  }

  /**
   * Blit a crisp standing Bone or Fish centered at (x, y) in viewBox coordinates.
   */
  drawTreat(ctx, colorId, x, y, scale = 1, alpha = 1, rotation = 0) {
    const idx = ((colorId % NUM_CLASSES) + NUM_CLASSES) % NUM_CLASSES;
    const sx = idx * TREAT_W * this.dpr;
    const sy = ROW_TREAT_Y * this.dpr;
    const sw = TREAT_W * this.dpr;
    const sh = TREAT_H * this.dpr;
    const dw = TREAT_W * scale;
    const dh = TREAT_H * scale;

    if (alpha < 0.999 || rotation !== 0) {
      ctx.save();
      if (alpha < 0.999) ctx.globalAlpha = alpha;
      ctx.translate(x, y);
      if (rotation !== 0) ctx.rotate(rotation);
      ctx.drawImage(this.canvas, sx, sy, sw, sh, -dw / 2, -dh / 2, dw, dh);
      ctx.restore();
    } else {
      ctx.drawImage(this.canvas, sx, sy, sw, sh, x - dw / 2, y - dh / 2, dw, dh);
    }
  }

  /**
   * Blit a crisp Dog or Cat portrait centered at (x, y) with optional squash/stretch!
   */
  drawPet(ctx, colorId, isBoss, x, y, scaleX = 1, scaleY = 1, alpha = 1) {
    const idx = ((colorId % NUM_CLASSES) + NUM_CLASSES) % NUM_CLASSES;
    const sx = idx * PET_W * this.dpr;
    const sy = (isBoss ? ROW_PET_BOSS_Y : ROW_PET_REG_Y) * this.dpr;
    const sw = PET_W * this.dpr;
    const sh = PET_H * this.dpr;
    const dw = PET_W * scaleX;
    const dh = PET_H * scaleY;

    if (alpha < 0.999) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.drawImage(this.canvas, sx, sy, sw, sh, x - PET_CX * scaleX, y - PET_CY * scaleY, dw, dh);
      ctx.restore();
    } else {
      ctx.drawImage(this.canvas, sx, sy, sw, sh, x - PET_CX * scaleX, y - PET_CY * scaleY, dw, dh);
    }
  }
}
