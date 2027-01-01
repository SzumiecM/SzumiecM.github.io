/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chesscrypt — Zero-Dependency Interactive SVG Staunton Chessboard
 * Supports pointer drag-and-drop + click-to-move (desktop & mobile touch),
 * board flipping, legal move dots/rings, last-move & check highlights,
 * inline promotion picker, and crisp SVG arrows (punishment, best, threat).
 */

import { algebraicToSq, sqToAlgebraic } from './chess.js?v=2';
import { t, pieceForm } from './i18n.js?v=65';

const SVG_NS = 'http://www.w3.org/2000/svg';
const FILES = 'abcdefgh';

/**
 * Staunton SVG chess piece vector paths (viewBox 0 0 45 45), adapted (recolored
 * for dark obsidian/ash contrast) from Colin M.L. Burnett (User:Cburnett) on
 * Wikimedia Commons (https://commons.wikimedia.org/wiki/Category:SVG_chess_pieces),
 * used under GPL-2.0-or-later (elected as GPL-3.0; see vendor/THIRD_PARTY_LICENSES.md).
 */
function buildPieceSvg(color, type) {
  const isWhite = color === 'w';
  const fill = isWhite ? '#ede9df' : '#18181f';
  const stroke = isWhite ? '#1b1a22' : '#d6d3d1';
  const detail = isWhite ? '#1b1a22' : '#a8a29e';
  const sw = isWhite ? '1.65' : '1.5';

  let inner = '';
  switch (type) {
    case 'p':
      inner = `
        <path d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z"
          fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>
      `;
      break;

    case 'r':
      inner = `
        <g fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">
          <path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5"/>
          <path d="M34 14l-3 3H14l-3-3"/>
          <path d="M31 17v12.5H14V17"/>
          <path d="M31 29.5l1.5 2.5h-20l1.5-2.5"/>
          <path d="M11 14h23" fill="none" stroke="${detail}" stroke-width="1.2"/>
        </g>
      `;
      break;

    case 'n':
      inner = `
        <g fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">
          <path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21"/>
          <path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3"/>
          <circle cx="9.5" cy="25.5" r="0.8" fill="${detail}" stroke="none"/>
          <path d="M14.933 15.75a.5 1.5 30 1 1-.866-.5.5 1.5 30 1 1 .866.5z" fill="${detail}" stroke="${detail}" stroke-width="0.9"/>
        </g>
      `;
      break;

    case 'b':
      inner = `
        <g fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">
          <path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z"/>
          <path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z"/>
          <circle cx="22.5" cy="8" r="2.5"/>
          <path d="M17.5 26h10M15 30h15m-7.5-14.5v5M20 18h5" fill="none" stroke="${detail}" stroke-width="1.35"/>
        </g>
      `;
      break;

    case 'q':
      inner = `
        <g fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="6" cy="12" r="2.4"/>
          <circle cx="14" cy="9" r="2.4"/>
          <circle cx="22.5" cy="8" r="2.4"/>
          <circle cx="31" cy="9" r="2.4"/>
          <circle cx="39" cy="12" r="2.4"/>
          <path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z"/>
          <path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z"/>
          <path d="M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0" fill="none" stroke="${detail}" stroke-width="1.2"/>
        </g>
      `;
      break;

    case 'k':
      inner = `
        <g fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">
          <path d="M22.5 11.63V6M20 8h5" fill="none"/>
          <path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5"/>
          <path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z"/>
          <path d="M11.5 30c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0" fill="none" stroke="${detail}" stroke-width="1.2"/>
        </g>
      `;
      break;
  }

  return `<svg viewBox="0 0 45 45" class="piece-svg" aria-hidden="true">${inner}</svg>`;
}

const PIECE_CACHE = new Map();
function getPieceSvgMarkup(color, type) {
  const key = color + type;
  if (!PIECE_CACHE.has(key)) {
    PIECE_CACHE.set(key, buildPieceSvg(color, type));
  }
  return PIECE_CACHE.get(key);
}

export class SoulsBoard {
  constructor(mountEl, options = {}) {
    this.mountEl = mountEl;
    this.orientation = options.orientation || 'w';
    this.onMove = options.onMove || (() => {});
    this.interactive = true;
    this.chess = null;

    this.selectedSq = -1;
    this.legalFromSelected = [];
    this.lastMove = null; // { from: sq, to: sq }
    this.arrows = [];     // [{ from: 'e2', to: 'e4', kind: 'punish' | 'best' | 'threat' | 'blocked' | 'omen' }]
    this.highlights = []; // [{ sq: 0..63 | 'e4', kind: 'blunder' | 'target' | 'defender' | 'omen' }]
    this.dragState = null;
    this.pendingPromo = null;
    this._flashTimers = new Map();
    this._selectedVis = -1;
    this._activeHintVis = new Map();
    this._dragRaf = 0;
    this._pendingDragPos = null;

    this._buildDom();
    this._bindEvents();
  }

  _buildDom() {
    this.mountEl.innerHTML = '';
    this.mountEl.classList.add('sb-root');

    this.gridEl = document.createElement('div');
    this.gridEl.className = 'sb-grid';
    this.mountEl.appendChild(this.gridEl);

    this.squareEls = new Array(64);
    this._sqState = new Array(64).fill(null);
    this._lastArrowSig = '';
    for (let i = 0; i < 64; i++) {
      const sqEl = document.createElement('div');
      sqEl.className = 'sb-sq';
      sqEl.dataset.visualIndex = String(i);
      this.gridEl.appendChild(sqEl);
      this.squareEls[i] = sqEl;
    }

    // SVG Arrow overlay (viewBox 0..800 x 0..800, each square is 100x100)
    this.arrowSvg = document.createElementNS(SVG_NS, 'svg');
    this.arrowSvg.setAttribute('viewBox', '0 0 800 800');
    this.arrowSvg.setAttribute('class', 'sb-arrows');
    this.arrowSvg.setAttribute('aria-hidden', 'true');
    this.mountEl.appendChild(this.arrowSvg);

    // Floating drag piece layer
    this.dragGhostEl = document.createElement('div');
    this.dragGhostEl.className = 'sb-drag-ghost hidden';
    this.mountEl.appendChild(this.dragGhostEl);

    // Inline promotion overlay
    this.promoEl = document.createElement('div');
    this.promoEl.className = 'sb-promo hidden';
    this.promoEl.setAttribute('role', 'dialog');
    this.promoEl.setAttribute('aria-label', t('board.choosePromotionAria'));
    this.mountEl.appendChild(this.promoEl);
  }

  _visualToSq(visIdx) {
    return this.orientation === 'w' ? visIdx : 63 - visIdx;
  }

  _sqToVisual(sq) {
    return this.orientation === 'w' ? sq : 63 - sq;
  }

  setOrientation(color, { render = true, resetTransition = false } = {}) {
    this.orientation = color === 'b' ? 'b' : 'w';
    this._cancelDrag();
    this.clearSelection();
    if (resetTransition) {
      this._prevBoardSnap = null;
      this._prevLastMove = null;
    }
    if (render) {
      this.render();
    }
  }

  setInteractive(enabled) {
    this.interactive = Boolean(enabled);
    this.mountEl.classList.toggle('sb-locked', !this.interactive);
    if (!this.interactive) {
      this._cancelDrag();
      this.clearSelection();
    }
  }

  setArrows(arrows) {
    this.arrows = Array.isArray(arrows) ? arrows : [];
    this._renderArrows();
  }

  clearArrows() {
    this.arrows = [];
    this._renderArrows();
  }

  setHighlights(highlights) {
    this.highlights = Array.isArray(highlights) ? highlights : [];
    this._applyCustomHighlights();
  }

  clearHighlights() {
    this.highlights = [];
    this._applyCustomHighlights();
  }

  /**
   * Smoothly slide pieces from their previous squares into their newly rendered squares,
   * and fade in any pieces restored during backward stepping or rollback.
   */
  animateTransition(slides = [], { duration = 220, restoredSqs = [] } = {}) {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return;
    if (!this.gridEl || typeof Element.prototype.animate !== 'function') return;

    const sqSize = this.gridEl.getBoundingClientRect().width / 8;
    if (!sqSize || sqSize <= 0) return;

    for (const s of slides) {
      const fromSq = typeof s.from === 'number' ? s.from : algebraicToSq(s.from);
      const toSq = typeof s.to === 'number' ? s.to : algebraicToSq(s.to);
      if (fromSq < 0 || toSq < 0 || fromSq === toSq) continue;

      const fVis = this._sqToVisual(fromSq);
      const tVis = this._sqToVisual(toSq);
      const sqEl = this.squareEls[tVis];
      const pieceEl = sqEl?.querySelector('.sb-piece');
      if (!pieceEl) continue;

      if (typeof pieceEl.getAnimations === 'function') {
        for (const prev of pieceEl.getAnimations()) prev.cancel();
      }

      const dx = ((fVis & 7) - (tVis & 7)) * sqSize;
      const dy = ((fVis >> 3) - (tVis >> 3)) * sqSize;
      pieceEl.style.zIndex = '4';
      const anim = pieceEl.animate(
        [
          { transform: `translate(${dx}px, ${dy}px)` },
          { transform: 'translate(0px, 0px)' }
        ],
        { duration, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
      );
      const clearZ = () => {
        if (pieceEl.style.zIndex === '4') pieceEl.style.zIndex = '';
      };
      anim.onfinish = clearZ;
      anim.oncancel = clearZ;
    }

    for (const rawSq of restoredSqs) {
      const sq = typeof rawSq === 'number' ? rawSq : algebraicToSq(rawSq);
      if (sq < 0 || sq > 63) continue;
      const vis = this._sqToVisual(sq);
      const pieceEl = this.squareEls[vis]?.querySelector('.sb-piece');
      if (!pieceEl) continue;
      if (typeof pieceEl.getAnimations === 'function') {
        for (const prev of pieceEl.getAnimations()) prev.cancel();
      }
      pieceEl.animate(
        [
          { opacity: 0, transform: 'scale(0.72)' },
          { opacity: 1, transform: 'scale(1)' }
        ],
        { duration: Math.min(200, duration), easing: 'ease-out' }
      );
    }
  }

  _pulseSquare(sq, className, duration) {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return;
    const idx = typeof sq === 'number' ? sq : algebraicToSq(sq);
    if (idx < 0 || idx > 63) return;
    const sqEl = this.squareEls[this._sqToVisual(idx)];
    if (!sqEl) return;
    const timerKey = `${idx}:${className}`;
    const prevTimer = this._flashTimers.get(timerKey);
    if (prevTimer) clearTimeout(prevTimer);
    sqEl.classList.remove(className);
    void sqEl.offsetWidth;
    sqEl.classList.add(className);
    const timer = setTimeout(() => {
      sqEl.classList.remove(className);
      if (this._flashTimers.get(timerKey) === timer) {
        this._flashTimers.delete(timerKey);
      }
    }, duration);
    this._flashTimers.set(timerKey, timer);
  }

  flashSquare(sq, duration = 450) {
    this._pulseSquare(sq, 'sb-rollback-pulse', duration);
  }

  flashCapture(sq, duration = 640) {
    this._pulseSquare(sq, 'sb-capture-pulse', duration);
  }

  clearSelection({ keepDragFlag = false } = {}) {
    this.selectedSq = -1;
    this.legalFromSelected = [];
    this._hidePromotion({ keepDragFlag });
    this._updateHighlights();
  }

  _snapshotBoard(chess) {
    if (!chess?.board) return null;
    const snap = new Array(64);
    for (let i = 0; i < 64; i++) {
      const p = chess.board[i];
      snap[i] = p ? `${p.color}${p.type}` : '';
    }
    return snap;
  }

  _detectAutoSlides(prevSnap, nextSnap, lastMove) {
    if (!prevSnap || !nextSnap || !lastMove) return [];
    const fromSq = typeof lastMove.from === 'number' ? lastMove.from : algebraicToSq(lastMove.from);
    const toSq = typeof lastMove.to === 'number' ? lastMove.to : algebraicToSq(lastMove.to);
    if (fromSq < 0 || fromSq > 63 || toSq < 0 || toSq > 63 || fromSq === toSq) return [];

    // Guard: skip if this exact move was already rendered
    if (this._prevLastMove && this._prevLastMove.from === fromSq && this._prevLastMove.to === toSq) {
      return [];
    }

    // Guard: only animate clean single-ply transitions (2 normal, 3 en passant, 4 castling)
    let diffCount = 0;
    for (let i = 0; i < 64; i++) {
      if (prevSnap[i] !== nextSnap[i]) diffCount++;
    }
    if (diffCount < 2 || diffCount > 4) return [];

    const movedBefore = prevSnap[fromSq];
    const landedNow = nextSnap[toSq];
    if (!movedBefore || !landedNow || prevSnap[toSq] === landedNow) return [];
    if (movedBefore[0] !== landedNow[0]) return [];

    const slides = [];
    const dragged = this._justDraggedMove;
    const wasDragged = Boolean(dragged && dragged.from === fromSq && dragged.to === toSq);
    if (!wasDragged) {
      slides.push({ from: fromSq, to: toSq });
    }

    // Detect castling rook slide so the rook glides smoothly too (even when dragging the King)
    if (movedBefore[1] === 'k' && (fromSq >> 3) === (toSq >> 3) && Math.abs((fromSq & 7) - (toSq & 7)) === 2) {
      const rankBase = fromSq & ~7;
      const isKingside = (toSq & 7) > (fromSq & 7);
      const rookFrom = rankBase + (isKingside ? 7 : 0);
      const rookTo = rankBase + (isKingside ? 5 : 3);
      if (prevSnap[rookFrom] === `${movedBefore[0]}r` && nextSnap[rookTo] === `${movedBefore[0]}r`) {
        slides.push({ from: rookFrom, to: rookTo });
      }
    }

    return slides;
  }

  sync(chess, lastMove = null, { animate = true } = {}) {
    this._cancelDrag();
    const prevSnap = this._prevBoardSnap || null;
    const nextSnap = this._snapshotBoard(chess);
    const autoSlides = animate ? this._detectAutoSlides(prevSnap, nextSnap, lastMove) : [];
    this._justDraggedMove = null;

    this.chess = chess;
    this.lastMove = lastMove;
    this.selectedSq = -1;
    this.legalFromSelected = [];
    this._hidePromotion();
    this.render();

    this._prevBoardSnap = nextSnap;
    this._prevLastMove = lastMove
      ? {
          from: typeof lastMove.from === 'number' ? lastMove.from : algebraicToSq(lastMove.from),
          to: typeof lastMove.to === 'number' ? lastMove.to : algebraicToSq(lastMove.to)
        }
      : null;

    if (autoSlides.length > 0) {
      this.animateTransition(autoSlides, { duration: 185 });
    }
  }

  render() {
    if (!this.chess) return;

    const checkColor = this.chess.inCheck() ? this.chess.turn : null;
    const checkKingSq = checkColor ? this.chess.findKing(checkColor) : -1;

    for (let vis = 0; vis < 64; vis++) {
      const sq = this._visualToSq(vis);
      const sqEl = this.squareEls[vis];
      const r = sq >> 3;
      const c = sq & 7;
      const isDark = ((r + c) & 1) === 1;
      const isLast = Boolean(this.lastMove && (this.lastMove.from === sq || this.lastMove.to === sq));
      const isCheck = sq === checkKingSq;

      const visRow = vis >> 3;
      const visCol = vis & 7;
      const rankLabel = visCol === 0 ? String(8 - r) : '';
      const fileLabel = visRow === 7 ? FILES[c] : '';
      const piece = this.chess.board[sq];
      const pieceKey = piece ? `${piece.color}${piece.type}` : '';

      let prev = this._sqState[vis];
      if (!prev) {
        prev = {
          sq: -1,
          isDark: null,
          isLast: false,
          isCheck: false,
          rankLabel: '',
          fileLabel: '',
          pieceKey: '',
          rankEl: null,
          fileEl: null,
          pieceEl: null
        };
        this._sqState[vis] = prev;
      }

      if (prev.sq !== sq) {
        sqEl.dataset.sq = String(sq);
        prev.sq = sq;
      }
      if (prev.isDark !== isDark) {
        sqEl.classList.toggle('sb-dark', isDark);
        sqEl.classList.toggle('sb-light', !isDark);
        prev.isDark = isDark;
      }
      if (prev.isLast !== isLast) {
        sqEl.classList.toggle('sb-last', isLast);
        prev.isLast = isLast;
      }
      if (prev.isCheck !== isCheck) {
        sqEl.classList.toggle('sb-check', isCheck);
        prev.isCheck = isCheck;
      }
      if (sqEl.style.zIndex !== '') {
        sqEl.style.zIndex = '';
      }

      if (prev.rankLabel !== rankLabel) {
        if (rankLabel) {
          if (!prev.rankEl) {
            prev.rankEl = document.createElement('span');
            prev.rankEl.className = 'sb-coord sb-rank';
            sqEl.appendChild(prev.rankEl);
          }
          prev.rankEl.textContent = rankLabel;
        } else if (prev.rankEl) {
          prev.rankEl.remove();
          prev.rankEl = null;
        }
        prev.rankLabel = rankLabel;
      }

      if (prev.fileLabel !== fileLabel) {
        if (fileLabel) {
          if (!prev.fileEl) {
            prev.fileEl = document.createElement('span');
            prev.fileEl.className = 'sb-coord sb-file';
            sqEl.appendChild(prev.fileEl);
          }
          prev.fileEl.textContent = fileLabel;
        } else if (prev.fileEl) {
          prev.fileEl.remove();
          prev.fileEl = null;
        }
        prev.fileLabel = fileLabel;
      }

      if (prev.pieceKey !== pieceKey) {
        if (pieceKey) {
          if (!prev.pieceEl) {
            prev.pieceEl = document.createElement('div');
            prev.pieceEl.className = 'sb-piece';
            sqEl.appendChild(prev.pieceEl);
          }
          prev.pieceEl.dataset.color = piece.color;
          prev.pieceEl.dataset.type = piece.type;
          prev.pieceEl.innerHTML = getPieceSvgMarkup(piece.color, piece.type);
        } else if (prev.pieceEl) {
          prev.pieceEl.remove();
          prev.pieceEl = null;
        }
        prev.pieceKey = pieceKey;
      }
    }

    this._updateHighlights();
    this._applyCustomHighlights();
    this._renderArrows();
  }

  _applyCustomHighlights() {
    const map = new Map();
    for (const h of this.highlights) {
      const sq = typeof h.sq === 'number' ? h.sq : algebraicToSq(h.sq);
      if (sq < 0 || sq > 63) continue;
      if (!map.has(sq)) map.set(sq, new Set());
      map.get(sq).add(h.kind);
    }

    for (let vis = 0; vis < 64; vis++) {
      const sq = this._visualToSq(vis);
      const sqEl = this.squareEls[vis];
      const kinds = map.get(sq);
      sqEl.classList.toggle('sb-hl-blunder', Boolean(kinds?.has('blunder')));
      sqEl.classList.toggle('sb-hl-target', Boolean(kinds?.has('target')));
      sqEl.classList.toggle('sb-hl-defender', Boolean(kinds?.has('defender')));
      sqEl.classList.toggle('sb-hl-omen', Boolean(kinds?.has('omen')));
    }
  }

  _updateHighlights() {
    const nextSelectedVis = this.selectedSq >= 0 ? this._sqToVisual(this.selectedSq) : -1;
    if (this._selectedVis !== nextSelectedVis) {
      if (this._selectedVis >= 0 && this.squareEls[this._selectedVis]) {
        this.squareEls[this._selectedVis].classList.remove('sb-selected');
      }
      if (nextSelectedVis >= 0 && this.squareEls[nextSelectedVis]) {
        this.squareEls[nextSelectedVis].classList.add('sb-selected');
      }
      this._selectedVis = nextSelectedVis;
    }

    const nextHintVis = new Map();
    for (const m of this.legalFromSelected) {
      const vis = this._sqToVisual(m.to);
      if (!nextHintVis.has(vis)) {
        nextHintVis.set(vis, m.captured ? 'capture' : 'dot');
      }
    }

    // Remove hints only from visual squares that are no longer legal destinations or changed kind
    for (const [vis, prev] of this._activeHintVis.entries()) {
      const nextKind = nextHintVis.get(vis);
      if (nextKind !== prev.kind) {
        prev.el.remove();
        this._activeHintVis.delete(vis);
      }
    }

    // Add hints only on newly active destination visual squares
    for (const [vis, kind] of nextHintVis.entries()) {
      if (this._activeHintVis.has(vis)) continue;
      const sqEl = this.squareEls[vis];
      if (!sqEl) continue;
      const hint = document.createElement('span');
      hint.className = kind === 'capture' ? 'sb-hint sb-hint-capture' : 'sb-hint sb-hint-dot';
      sqEl.appendChild(hint);
      this._activeHintVis.set(vis, { kind, el: hint });
    }
  }

  _renderArrows() {
    const sig = this.arrows.length
      ? `${this.orientation}|${this.arrows.map((a) => `${a.from}:${a.to}:${a.kind || 'punish'}`).join(',')}`
      : '';
    if (sig === this._lastArrowSig) return;
    this._lastArrowSig = sig;
    this.arrowSvg.innerHTML = '';
    if (!this.arrows.length) return;

    const styles = {
      punish: { color: '#d94848', opacity: 0.88, shaftW: 13.5, headLen: 33, headHalfW: 19.5, dashed: false },
      best: { color: '#d8a23e', opacity: 0.9, shaftW: 13.5, headLen: 33, headHalfW: 19.5, dashed: false },
      played: { color: '#94a0b2', opacity: 0.66, shaftW: 10, headLen: 26, headHalfW: 15, dashed: false },
      playedMistake: { color: '#c84244', opacity: 0.76, shaftW: 11, headLen: 28, headHalfW: 16.5, dashed: false },
      threat: { color: '#cf4e4e', opacity: 0.66, shaftW: 10.5, headLen: 27, headHalfW: 15.5, dashed: false },
      blocked: { color: '#dfc07a', opacity: 0.78, shaftW: 9, headLen: 25, headHalfW: 14.5, dashed: true },
      omen: { color: '#9dbce0', opacity: 0.84, shaftW: 11.5, headLen: 29, headHalfW: 17, dashed: false }
    };

    const fmt = (n) => n.toFixed(1);

    for (const arrow of this.arrows) {
      const fromSq = typeof arrow.from === 'number' ? arrow.from : algebraicToSq(arrow.from);
      const toSq = typeof arrow.to === 'number' ? arrow.to : algebraicToSq(arrow.to);
      if (fromSq < 0 || toSq < 0 || fromSq === toSq) continue;

      const fVis = this._sqToVisual(fromSq);
      const tVis = this._sqToVisual(toSq);

      const x1 = (fVis & 7) * 100 + 50;
      const y1 = (fVis >> 3) * 100 + 50;
      const x2 = (tVis & 7) * 100 + 50;
      const y2 = (tVis >> 3) * 100 + 50;

      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy);
      if (len < 1) continue;

      const ux = dx / len;
      const uy = dy / len;
      // Left-hand perpendicular unit normal
      const nx = -uy;
      const ny = ux;

      const style = styles[arrow.kind] || styles.punish;
      const startOffset = 15;
      const tipOffset = 16;
      const headLen = Math.min(style.headLen, Math.max(18, (len - startOffset - tipOffset) * 0.48));
      const halfW = style.shaftW / 2;
      const headHalfW = style.headHalfW;

      const sx = x1 + ux * startOffset;
      const sy = y1 + uy * startOffset;
      const tipX = x2 - ux * tipOffset;
      const tipY = y2 - uy * tipOffset;
      const baseX = tipX - ux * headLen;
      const baseY = tipY - uy * headLen;

      // Wrap in a single group opacity so fill + outline composite cleanly with zero overlap seams
      const g = document.createElementNS(SVG_NS, 'g');
      g.setAttribute('opacity', String(style.opacity));
      g.setAttribute('data-arrow-kind', arrow.kind || 'punish');

      if (style.dashed) {
        // Dashed shaft terminates cleanly right at arrowhead base (zero overlap)
        const line = document.createElementNS(SVG_NS, 'line');
        line.setAttribute('x1', fmt(sx));
        line.setAttribute('y1', fmt(sy));
        line.setAttribute('x2', fmt(baseX));
        line.setAttribute('y2', fmt(baseY));
        line.setAttribute('stroke', style.color);
        line.setAttribute('stroke-width', fmt(style.shaftW));
        line.setAttribute('stroke-linecap', 'round');
        line.setAttribute('stroke-dasharray', '18 13');
        g.appendChild(line);

        const head = document.createElementNS(SVG_NS, 'path');
        const headD = [
          `M ${fmt(tipX)} ${fmt(tipY)}`,
          `L ${fmt(baseX + nx * headHalfW)} ${fmt(baseY + ny * headHalfW)}`,
          `L ${fmt(baseX - nx * headHalfW)} ${fmt(baseY - ny * headHalfW)}`,
          'Z'
        ].join(' ');
        head.setAttribute('d', headD);
        head.setAttribute('fill', style.color);
        head.setAttribute('stroke', '#0b0b0e');
        head.setAttribute('stroke-opacity', '0.45');
        head.setAttribute('stroke-width', '2.4');
        head.setAttribute('stroke-linejoin', 'round');
        head.setAttribute('paint-order', 'stroke fill');
        g.appendChild(head);
      } else {
        // Single unified seamless polygon: semicircular tail cap -> shaft -> sculpted arrowhead -> shaft
        const tL_x = sx + nx * halfW;
        const tL_y = sy + ny * halfW;
        const tR_x = sx - nx * halfW;
        const tR_y = sy - ny * halfW;

        const bL_x = baseX + nx * halfW;
        const bL_y = baseY + ny * halfW;
        const bR_x = baseX - nx * halfW;
        const bR_y = baseY - ny * halfW;

        // Slight 3px barb sweep adds a crisp dark-fantasy spearhead silhouette
        const barbX = baseX - ux * 3;
        const barbY = baseY - uy * 3;
        const wL_x = barbX + nx * headHalfW;
        const wL_y = barbY + ny * headHalfW;
        const wR_x = barbX - nx * headHalfW;
        const wR_y = barbY - ny * headHalfW;

        const d = [
          `M ${fmt(tR_x)} ${fmt(tR_y)}`,
          `A ${fmt(halfW)} ${fmt(halfW)} 0 0 0 ${fmt(tL_x)} ${fmt(tL_y)}`,
          `L ${fmt(bL_x)} ${fmt(bL_y)}`,
          `L ${fmt(wL_x)} ${fmt(wL_y)}`,
          `L ${fmt(tipX)} ${fmt(tipY)}`,
          `L ${fmt(wR_x)} ${fmt(wR_y)}`,
          `L ${fmt(bR_x)} ${fmt(bR_y)}`,
          'Z'
        ].join(' ');

        const path = document.createElementNS(SVG_NS, 'path');
        path.setAttribute('d', d);
        path.setAttribute('fill', style.color);
        path.setAttribute('stroke', '#0b0b0e');
        path.setAttribute('stroke-opacity', '0.45');
        path.setAttribute('stroke-width', '2.6');
        path.setAttribute('stroke-linejoin', 'round');
        path.setAttribute('paint-order', 'stroke fill');
        g.appendChild(path);
      }

      this.arrowSvg.appendChild(g);
    }
  }

  _pointToSq(clientX, clientY) {
    const rect = this.gridEl.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    if (x < 0 || y < 0 || x >= rect.width || y >= rect.height) return -1;
    const col = Math.min(7, Math.max(0, Math.floor((x / rect.width) * 8)));
    const row = Math.min(7, Math.max(0, Math.floor((y / rect.height) * 8)));
    return this._visualToSq(row * 8 + col);
  }

  _bindEvents() {
    this.gridEl.addEventListener('pointerdown', (e) => {
      if (!this.interactive || !this.chess || this.pendingPromo) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;

      const sq = this._pointToSq(e.clientX, e.clientY);
      if (sq < 0) return;

      // If a square is already selected and user taps a legal destination, move immediately
      if (this.selectedSq >= 0) {
        const destMoves = this.legalFromSelected.filter((m) => m.to === sq);
        if (destMoves.length > 0) {
          this._commitOrPromote(destMoves);
          return;
        }
      }

      const piece = this.chess.board[sq];
      if (!piece || piece.color !== this.chess.turn) {
        this.clearSelection();
        return;
      }

      // Select piece & begin potential drag
      const moves = this.chess.legalMoves(sq);
      const wasAlreadySelected = this.selectedSq === sq;
      this.selectedSq = sq;
      this.legalFromSelected = moves;
      this._updateHighlights();

      const vis = this._sqToVisual(sq);
      const sourcePieceEl = this.squareEls[vis].querySelector('.sb-piece');

      this.dragState = {
        pointerId: e.pointerId,
        fromSq: sq,
        startX: e.clientX,
        startY: e.clientY,
        active: false,
        wasAlreadySelected,
        piece,
        sourcePieceEl,
        mountRect: null
      };

      try {
        this.gridEl.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if capture unsupported
      }
    });

    const invalidateDragRect = () => {
      if (this.dragState) {
        this.dragState.mountRect = null;
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', invalidateDragRect, { passive: true });
      window.addEventListener('scroll', invalidateDragRect, { passive: true, capture: true });
    }

    this.gridEl.addEventListener('pointermove', (e) => {
      if (!this.dragState || e.pointerId !== this.dragState.pointerId) return;
      const dist = Math.hypot(e.clientX - this.dragState.startX, e.clientY - this.dragState.startY);

      if (!this.dragState.active && dist > 6) {
        this.dragState.active = true;
        if (this.dragState.sourcePieceEl) {
          this.dragState.sourcePieceEl.classList.add('sb-dragging-origin');
        }
        const mountRect = this.mountEl.getBoundingClientRect();
        this.dragState.mountRect = mountRect;
        const sqSize = (mountRect.width || this.gridEl.getBoundingClientRect().width) / 8;
        this.dragGhostEl.style.width = `${sqSize * 1.12}px`;
        this.dragGhostEl.style.height = `${sqSize * 1.12}px`;
        this.dragGhostEl.dataset.color = this.dragState.piece.color;
        this.dragGhostEl.innerHTML = getPieceSvgMarkup(this.dragState.piece.color, this.dragState.piece.type);
        // Position synchronously before unhiding so the ghost never flashes for 1 frame at a stale spot
        this.dragGhostEl.style.transform = `translate(${e.clientX - mountRect.left}px, ${e.clientY - mountRect.top}px) translate(-50%, -50%)`;
        this.dragGhostEl.classList.remove('hidden');
        return;
      }

      if (this.dragState.active) {
        const rect = this.dragState.mountRect || (this.dragState.mountRect = this.mountEl.getBoundingClientRect());
        this._pendingDragPos = { x: e.clientX - rect.left, y: e.clientY - rect.top };
        if (!this._dragRaf) {
          this._dragRaf = requestAnimationFrame(() => {
            this._dragRaf = 0;
            const pos = this._pendingDragPos;
            this._pendingDragPos = null;
            if (!pos || !this.dragState?.active) return;
            this.dragGhostEl.style.transform = `translate(${pos.x}px, ${pos.y}px) translate(-50%, -50%)`;
          });
        }
      }
    });

    const finishPointer = (e) => {
      if (!this.dragState || e.pointerId !== this.dragState.pointerId) return;
      const state = this.dragState;
      this.dragState = null;
      if (this._dragRaf) {
        cancelAnimationFrame(this._dragRaf);
        this._dragRaf = 0;
      }
      this._pendingDragPos = null;

      try {
        this.gridEl.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }

      if (state.sourcePieceEl) {
        state.sourcePieceEl.classList.remove('sb-dragging-origin');
      }
      this.dragGhostEl.classList.add('hidden');
      this.dragGhostEl.innerHTML = '';

      if (state.active) {
        const dropSq = this._pointToSq(e.clientX, e.clientY);
        const destMoves = this.legalFromSelected.filter((m) => m.to === dropSq);
        if (destMoves.length > 0) {
          this._justDraggedMove = { from: state.fromSq, to: dropSq };
          this._commitOrPromote(destMoves);
        } else if (dropSq !== state.fromSq) {
          this.clearSelection();
        }
      } else if (state.wasAlreadySelected) {
        // Tapping the same selected piece toggles selection off
        this.clearSelection();
      }
    };

    this.gridEl.addEventListener('pointerup', finishPointer);
    this.gridEl.addEventListener('pointercancel', () => this._cancelDrag());
  }

  _cancelDrag() {
    if (this._dragRaf) {
      cancelAnimationFrame(this._dragRaf);
      this._dragRaf = 0;
    }
    this._pendingDragPos = null;
    if (!this.dragState) return;
    if (this.dragState.sourcePieceEl) {
      this.dragState.sourcePieceEl.classList.remove('sb-dragging-origin');
    }
    this.dragGhostEl.classList.add('hidden');
    this.dragGhostEl.innerHTML = '';
    this.dragState = null;
  }

  _commitOrPromote(destMoves) {
    if (destMoves.length === 1 && !destMoves[0].promotion) {
      const m = destMoves[0];
      this.clearSelection({ keepDragFlag: true });
      this.onMove({ from: m.fromAlg, to: m.toAlg });
      return;
    }

    // Multiple promotion options -> open inline chooser
    const color = destMoves[0].color;
    const toSq = destMoves[0].to;
    const vis = this._sqToVisual(toSq);
    const visCol = vis & 7;
    const isTop = (vis >> 3) === 0;

    this.pendingPromo = destMoves;
    this.promoEl.innerHTML = '';
    this.promoEl.classList.remove('hidden');

    const card = document.createElement('div');
    card.className = 'sb-promo-column';
    card.style.left = `${visCol * 12.5}%`;
    if (isTop) {
      card.style.top = '0';
      card.style.bottom = 'auto';
    } else {
      card.style.top = 'auto';
      card.style.bottom = '0';
    }

    this.promoEl.setAttribute('aria-label', t('board.choosePromotionAria'));
    const order = isTop ? ['q', 'r', 'b', 'n'] : ['n', 'b', 'r', 'q'];
    for (const pType of order) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sb-promo-btn';
      btn.dataset.color = color;
      btn.setAttribute('aria-label', t('board.promoteToAria', { piece: pieceForm(pType, 'acc') }));
      btn.innerHTML = getPieceSvgMarkup(color, pType);
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (!this.pendingPromo) return;
        const chosen = this.pendingPromo.find((m) => m.promotion === pType);
        this._hidePromotion({ keepDragFlag: true });
        this.clearSelection({ keepDragFlag: true });
        if (chosen) {
          this.onMove({ from: chosen.fromAlg, to: chosen.toAlg, promotion: chosen.promotion });
        }
      });
      card.appendChild(btn);
    }

    this.promoEl.appendChild(card);
    this.promoEl.onclick = () => {
      this._hidePromotion();
      this.clearSelection();
    };
  }

  _hidePromotion({ keepDragFlag = false } = {}) {
    this.pendingPromo = null;
    if (!keepDragFlag) {
      this._justDraggedMove = null;
    }
    this.promoEl.classList.add('hidden');
    this.promoEl.innerHTML = '';
    this.promoEl.onclick = null;
  }
}

export function squareName(sq) {
  return sqToAlgebraic(sq);
}
