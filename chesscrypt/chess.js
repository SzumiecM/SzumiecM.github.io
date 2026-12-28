/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chesscrypt — Zero-Dependency Chess Rules Engine
 * Complete standard FIDE rules: legal move generation, pins/checks, castling,
 * en passant, promotions, FEN, UCI, SAN, PGN, stalemate, 50-move, 3-fold repetition,
 * and insufficient material detection.
 */

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const FILES = 'abcdefgh';
const PIECE_CHARS = {
  w: { p: 'P', n: 'N', b: 'B', r: 'R', q: 'Q', k: 'K' },
  b: { p: 'p', n: 'n', b: 'b', r: 'r', q: 'q', k: 'k' }
};

const KNIGHT_DELTAS = [
  [-2, -1], [-2, 1], [-1, -2], [-1, 2],
  [1, -2], [1, 2], [2, -1], [2, 1]
];
const KING_DELTAS = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1],           [0, 1],
  [1, -1],  [1, 0],  [1, 1]
];
const BISHOP_DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const ROOK_DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const QUEEN_DIRS = [...BISHOP_DIRS, ...ROOK_DIRS];

/**
 * Square indices: 0 = a8, 7 = h8, 56 = a1, 63 = h1
 * row = Math.floor(sq / 8) (0 = rank 8 .. 7 = rank 1)
 * col = sq % 8            (0 = file a .. 7 = file h)
 */
export function sqToAlgebraic(sq) {
  const row = sq >> 3;
  const col = sq & 7;
  return FILES[col] + (8 - row);
}

export function algebraicToSq(str) {
  if (!str || str.length < 2) return -1;
  const col = FILES.indexOf(str[0]);
  const rank = Number(str[1]);
  if (col < 0 || rank < 1 || rank > 8) return -1;
  return (8 - rank) * 8 + col;
}

export function oppositeColor(c) {
  return c === 'w' ? 'b' : 'w';
}

function inBounds(r, c) {
  return r >= 0 && r < 8 && c >= 0 && c < 8;
}

export class Chess {
  constructor(fen = START_FEN) {
    this.load(fen);
  }

  load(fen = START_FEN) {
    const parts = fen.trim().split(/\s+/);
    if (parts.length < 4) throw new Error('Invalid FEN');

    const [placement, turn, castling, ep, half, full] = parts;
    const rows = placement.split('/');
    if (rows.length !== 8) throw new Error('Invalid FEN board rows');

    this.board = new Array(64).fill(null);
    for (let r = 0; r < 8; r++) {
      let c = 0;
      for (const ch of rows[r]) {
        if (ch >= '1' && ch <= '8') {
          c += Number(ch);
        } else {
          const color = ch === ch.toUpperCase() ? 'w' : 'b';
          const type = ch.toLowerCase();
          if (!'pnbrqk'.includes(type) || c >= 8) throw new Error('Invalid FEN piece');
          this.board[r * 8 + c] = { type, color };
          c++;
        }
      }
      if (c !== 8) throw new Error('Invalid FEN row width');
    }

    this.turn = turn === 'b' ? 'b' : 'w';
    this.castling = {
      wK: castling.includes('K'),
      wQ: castling.includes('Q'),
      bK: castling.includes('k'),
      bQ: castling.includes('q')
    };
    this.epSquare = ep && ep !== '-' ? algebraicToSq(ep) : -1;
    const parsedHalf = Number(half);
    const parsedFull = Number(full);
    this.halfMoves = Number.isFinite(parsedHalf) ? Math.max(0, Math.floor(parsedHalf)) : 0;
    this.fullMoves = Number.isFinite(parsedFull) ? Math.max(1, Math.floor(parsedFull)) : 1;

    this.startFen = this.fen();
    this.history = [];
    this.positionCounts = new Map();
    this._recordPosition();
    this._cachedMoves = null;
  }

  reset() {
    this.load(START_FEN);
  }

  clone() {
    const copy = Object.create(Chess.prototype);
    copy.board = this.board.map((p) => (p ? { type: p.type, color: p.color } : null));
    copy.turn = this.turn;
    copy.castling = { ...this.castling };
    copy.epSquare = this.epSquare;
    copy.halfMoves = this.halfMoves;
    copy.fullMoves = this.fullMoves;
    copy.startFen = this.startFen;
    copy.history = this.history.slice();
    copy.positionCounts = new Map(this.positionCounts);
    copy._cachedMoves = null;
    return copy;
  }

  _hasLegalEnPassant() {
    if (this.epSquare < 0) return false;
    const color = this.turn;
    const epR = this.epSquare >> 3;
    const epC = this.epSquare & 7;
    const pawnR = color === 'w' ? epR + 1 : epR - 1;
    if (pawnR < 0 || pawnR > 7) return false;

    for (const dc of [-1, 1]) {
      const pawnC = epC + dc;
      if (pawnC < 0 || pawnC > 7) continue;
      const fromSq = pawnR * 8 + pawnC;
      const p = this.board[fromSq];
      if (!p || p.color !== color || p.type !== 'p') continue;
      const m = { from: fromSq, to: this.epSquare, piece: 'p', color, captured: 'p', flags: 'e' };
      const saved = this._applyTemp(m);
      const kingSafe = !this.inCheck(color);
      this._revertTemp(m, saved);
      if (kingSafe) return true;
    }
    return false;
  }

  positionKey() {
    let key = '';
    for (let i = 0; i < 64; i++) {
      const p = this.board[i];
      key += p ? PIECE_CHARS[p.color][p.type] : '.';
    }
    const c =
      (this.castling.wK ? 'K' : '') +
      (this.castling.wQ ? 'Q' : '') +
      (this.castling.bK ? 'k' : '') +
      (this.castling.bQ ? 'q' : '');
    const epKey = this._hasLegalEnPassant() ? sqToAlgebraic(this.epSquare) : '-';
    return `${key} ${this.turn} ${c || '-'} ${epKey}`;
  }

  _recordPosition() {
    const k = this.positionKey();
    this.positionCounts.set(k, (this.positionCounts.get(k) || 0) + 1);
  }

  _unrecordPosition() {
    const k = this.positionKey();
    const n = (this.positionCounts.get(k) || 1) - 1;
    if (n <= 0) this.positionCounts.delete(k);
    else this.positionCounts.set(k, n);
  }

  fen() {
    const rows = [];
    for (let r = 0; r < 8; r++) {
      let row = '';
      let empty = 0;
      for (let c = 0; c < 8; c++) {
        const p = this.board[r * 8 + c];
        if (!p) {
          empty++;
        } else {
          if (empty > 0) {
            row += empty;
            empty = 0;
          }
          row += PIECE_CHARS[p.color][p.type];
        }
      }
      if (empty > 0) row += empty;
      rows.push(row);
    }
    const castling =
      (this.castling.wK ? 'K' : '') +
      (this.castling.wQ ? 'Q' : '') +
      (this.castling.bK ? 'k' : '') +
      (this.castling.bQ ? 'q' : '') || '-';
    const ep = this.epSquare >= 0 ? sqToAlgebraic(this.epSquare) : '-';
    return `${rows.join('/')} ${this.turn} ${castling} ${ep} ${this.halfMoves} ${this.fullMoves}`;
  }

  get(square) {
    const sq = typeof square === 'number' ? square : algebraicToSq(square);
    if (sq < 0 || sq > 63) return null;
    return this.board[sq];
  }

  findKing(color) {
    for (let i = 0; i < 64; i++) {
      const p = this.board[i];
      if (p && p.color === color && p.type === 'k') return i;
    }
    return -1;
  }

  isSquareAttacked(sq, byColor) {
    const r = sq >> 3;
    const c = sq & 7;

    // Pawn attacks: a pawn of byColor attacks sq from the opposite pawn-advance direction
    const pawnRow = byColor === 'w' ? r + 1 : r - 1;
    if (pawnRow >= 0 && pawnRow < 8) {
      if (c > 0) {
        const p = this.board[pawnRow * 8 + (c - 1)];
        if (p && p.color === byColor && p.type === 'p') return true;
      }
      if (c < 7) {
        const p = this.board[pawnRow * 8 + (c + 1)];
        if (p && p.color === byColor && p.type === 'p') return true;
      }
    }

    // Knight attacks
    for (const [dr, dc] of KNIGHT_DELTAS) {
      const nr = r + dr;
      const nc = c + dc;
      if (inBounds(nr, nc)) {
        const p = this.board[nr * 8 + nc];
        if (p && p.color === byColor && p.type === 'n') return true;
      }
    }

    // King attacks
    for (const [dr, dc] of KING_DELTAS) {
      const nr = r + dr;
      const nc = c + dc;
      if (inBounds(nr, nc)) {
        const p = this.board[nr * 8 + nc];
        if (p && p.color === byColor && p.type === 'k') return true;
      }
    }

    // Diagonal sliders (bishop / queen)
    for (const [dr, dc] of BISHOP_DIRS) {
      let nr = r + dr;
      let nc = c + dc;
      while (inBounds(nr, nc)) {
        const p = this.board[nr * 8 + nc];
        if (p) {
          if (p.color === byColor && (p.type === 'b' || p.type === 'q')) return true;
          break;
        }
        nr += dr;
        nc += dc;
      }
    }

    // Orthogonal sliders (rook / queen)
    for (const [dr, dc] of ROOK_DIRS) {
      let nr = r + dr;
      let nc = c + dc;
      while (inBounds(nr, nc)) {
        const p = this.board[nr * 8 + nc];
        if (p) {
          if (p.color === byColor && (p.type === 'r' || p.type === 'q')) return true;
          break;
        }
        nr += dr;
        nc += dc;
      }
    }

    return false;
  }

  inCheck(color = this.turn) {
    const kSq = this.findKing(color);
    if (kSq < 0) return false;
    return this.isSquareAttacked(kSq, oppositeColor(color));
  }

  _generatePseudoMoves(color = this.turn) {
    const moves = [];
    const enemy = oppositeColor(color);

    for (let sq = 0; sq < 64; sq++) {
      const p = this.board[sq];
      if (!p || p.color !== color) continue;

      const r = sq >> 3;
      const c = sq & 7;

      if (p.type === 'p') {
        const dir = color === 'w' ? -1 : 1;
        const startRow = color === 'w' ? 6 : 1;
        const promoRow = color === 'w' ? 0 : 7;
        const nr = r + dir;

        // Forward 1
        if (inBounds(nr, c) && !this.board[nr * 8 + c]) {
          const to = nr * 8 + c;
          if (nr === promoRow) {
            for (const promo of ['q', 'r', 'b', 'n']) {
              moves.push({ from: sq, to, piece: 'p', color, promotion: promo, flags: 'p' });
            }
          } else {
            moves.push({ from: sq, to, piece: 'p', color, flags: 'n' });
            // Forward 2
            const nr2 = r + dir * 2;
            if (r === startRow && !this.board[nr2 * 8 + c]) {
              moves.push({ from: sq, to: nr2 * 8 + c, piece: 'p', color, flags: 'b' });
            }
          }
        }

        // Captures & en passant
        for (const dc of [-1, 1]) {
          const nc = c + dc;
          if (!inBounds(nr, nc)) continue;
          const to = nr * 8 + nc;
          const target = this.board[to];
          if (target && target.color === enemy) {
            if (nr === promoRow) {
              for (const promo of ['q', 'r', 'b', 'n']) {
                moves.push({
                  from: sq, to, piece: 'p', color,
                  captured: target.type, promotion: promo, flags: 'cp'
                });
              }
            } else {
              moves.push({
                from: sq, to, piece: 'p', color,
                captured: target.type, flags: 'c'
              });
            }
          } else if (to === this.epSquare) {
            moves.push({
              from: sq, to, piece: 'p', color,
              captured: 'p', flags: 'e'
            });
          }
        }
      } else if (p.type === 'n') {
        for (const [dr, dc] of KNIGHT_DELTAS) {
          const nr = r + dr;
          const nc = c + dc;
          if (!inBounds(nr, nc)) continue;
          const to = nr * 8 + nc;
          const target = this.board[to];
          if (!target) {
            moves.push({ from: sq, to, piece: 'n', color, flags: 'n' });
          } else if (target.color === enemy) {
            moves.push({ from: sq, to, piece: 'n', color, captured: target.type, flags: 'c' });
          }
        }
      } else if (p.type === 'b' || p.type === 'r' || p.type === 'q') {
        const dirs = p.type === 'b' ? BISHOP_DIRS : p.type === 'r' ? ROOK_DIRS : QUEEN_DIRS;
        for (const [dr, dc] of dirs) {
          let nr = r + dr;
          let nc = c + dc;
          while (inBounds(nr, nc)) {
            const to = nr * 8 + nc;
            const target = this.board[to];
            if (!target) {
              moves.push({ from: sq, to, piece: p.type, color, flags: 'n' });
            } else {
              if (target.color === enemy) {
                moves.push({ from: sq, to, piece: p.type, color, captured: target.type, flags: 'c' });
              }
              break;
            }
            nr += dr;
            nc += dc;
          }
        }
      } else if (p.type === 'k') {
        for (const [dr, dc] of KING_DELTAS) {
          const nr = r + dr;
          const nc = c + dc;
          if (!inBounds(nr, nc)) continue;
          const to = nr * 8 + nc;
          const target = this.board[to];
          if (!target) {
            moves.push({ from: sq, to, piece: 'k', color, flags: 'n' });
          } else if (target.color === enemy) {
            moves.push({ from: sq, to, piece: 'k', color, captured: target.type, flags: 'c' });
          }
        }

        // Castling
        if (color === 'w' && sq === 60) {
          if (
            this.castling.wK &&
            !this.board[61] && !this.board[62] &&
            this.board[63]?.type === 'r' && this.board[63]?.color === 'w' &&
            !this.isSquareAttacked(60, 'b') &&
            !this.isSquareAttacked(61, 'b') &&
            !this.isSquareAttacked(62, 'b')
          ) {
            moves.push({ from: 60, to: 62, piece: 'k', color: 'w', flags: 'k' });
          }
          if (
            this.castling.wQ &&
            !this.board[59] && !this.board[58] && !this.board[57] &&
            this.board[56]?.type === 'r' && this.board[56]?.color === 'w' &&
            !this.isSquareAttacked(60, 'b') &&
            !this.isSquareAttacked(59, 'b') &&
            !this.isSquareAttacked(58, 'b')
          ) {
            moves.push({ from: 60, to: 58, piece: 'k', color: 'w', flags: 'q' });
          }
        } else if (color === 'b' && sq === 4) {
          if (
            this.castling.bK &&
            !this.board[5] && !this.board[6] &&
            this.board[7]?.type === 'r' && this.board[7]?.color === 'b' &&
            !this.isSquareAttacked(4, 'w') &&
            !this.isSquareAttacked(5, 'w') &&
            !this.isSquareAttacked(6, 'w')
          ) {
            moves.push({ from: 4, to: 6, piece: 'k', color: 'b', flags: 'k' });
          }
          if (
            this.castling.bQ &&
            !this.board[3] && !this.board[2] && !this.board[1] &&
            this.board[0]?.type === 'r' && this.board[0]?.color === 'b' &&
            !this.isSquareAttacked(4, 'w') &&
            !this.isSquareAttacked(3, 'w') &&
            !this.isSquareAttacked(2, 'w')
          ) {
            moves.push({ from: 4, to: 2, piece: 'k', color: 'b', flags: 'q' });
          }
        }
      }
    }

    return moves;
  }

  _applyTemp(m) {
    const saved = {
      fromPiece: this.board[m.from],
      toPiece: this.board[m.to],
      epCapturedSq: -1,
      epCapturedPiece: null,
      rookFrom: -1,
      rookTo: -1
    };

    this.board[m.from] = null;
    this.board[m.to] = { type: m.promotion || m.piece, color: m.color };

    if (m.flags === 'e') {
      const capSq = m.color === 'w' ? m.to + 8 : m.to - 8;
      saved.epCapturedSq = capSq;
      saved.epCapturedPiece = this.board[capSq];
      this.board[capSq] = null;
    } else if (m.flags === 'k') {
      const rf = m.color === 'w' ? 63 : 7;
      const rt = m.color === 'w' ? 61 : 5;
      saved.rookFrom = rf;
      saved.rookTo = rt;
      this.board[rt] = this.board[rf];
      this.board[rf] = null;
    } else if (m.flags === 'q') {
      const rf = m.color === 'w' ? 56 : 0;
      const rt = m.color === 'w' ? 59 : 3;
      saved.rookFrom = rf;
      saved.rookTo = rt;
      this.board[rt] = this.board[rf];
      this.board[rf] = null;
    }

    return saved;
  }

  _revertTemp(m, saved) {
    this.board[m.from] = saved.fromPiece;
    this.board[m.to] = saved.toPiece;
    if (saved.epCapturedSq >= 0) {
      this.board[saved.epCapturedSq] = saved.epCapturedPiece;
    }
    if (saved.rookFrom >= 0) {
      this.board[saved.rookFrom] = this.board[saved.rookTo];
      this.board[saved.rookTo] = null;
    }
  }

  legalMoves(fromSqFilter = null) {
    if (!this._cachedMoves) {
      const pseudo = this._generatePseudoMoves(this.turn);
      const legal = [];
      for (const m of pseudo) {
        const saved = this._applyTemp(m);
        const kingInCheck = this.inCheck(m.color);
        this._revertTemp(m, saved);
        if (!kingInCheck) {
          m.fromAlg = sqToAlgebraic(m.from);
          m.toAlg = sqToAlgebraic(m.to);
          m.uci = m.fromAlg + m.toAlg + (m.promotion || '');
          legal.push(m);
        }
      }
      this._cachedMoves = legal;
    }

    if (fromSqFilter === null) return this._cachedMoves;
    const sq = typeof fromSqFilter === 'number' ? fromSqFilter : algebraicToSq(fromSqFilter);
    return this._cachedMoves.filter((m) => m.from === sq);
  }

  _formatSan(m, allLegal) {
    let san = '';
    if (m.flags === 'k') {
      san = 'O-O';
    } else if (m.flags === 'q') {
      san = 'O-O-O';
    } else {
      if (m.piece !== 'p') {
        san += m.piece.toUpperCase();
        // Disambiguation
        const same = allLegal.filter(
          (other) => other !== m && other.piece === m.piece && other.to === m.to
        );
        if (same.length > 0) {
          const fromFile = m.from & 7;
          const fromRank = m.from >> 3;
          const fileConflict = same.some((o) => (o.from & 7) === fromFile);
          const rankConflict = same.some((o) => (o.from >> 3) === fromRank);
          if (!fileConflict) {
            san += FILES[fromFile];
          } else if (!rankConflict) {
            san += String(8 - fromRank);
          } else {
            san += m.fromAlg;
          }
        }
      } else if (m.captured) {
        san += m.fromAlg[0];
      }

      if (m.captured) san += 'x';
      san += m.toAlg;
      if (m.promotion) san += '=' + m.promotion.toUpperCase();
    }
    return san;
  }

  /**
   * Format an arbitrary legal UCI move in the current position as SAN without mutating state.
   */
  uciToSan(uci) {
    if (!uci || uci.length < 4) return uci || '';
    const all = this.legalMoves();
    const m = all.find((x) => x.uci === uci.toLowerCase());
    if (!m) return uci;

    let san = this._formatSan(m, all);
    const saved = this._applyTemp(m);
    const prevEp = this.epSquare;
    this.epSquare = m.flags === 'b' ? (m.from + m.to) >> 1 : -1;
    const opp = oppositeColor(m.color);
    if (this.inCheck(opp)) {
      const oppPseudo = this._generatePseudoMoves(opp);
      let hasReply = false;
      for (const om of oppPseudo) {
        const s2 = this._applyTemp(om);
        if (!this.inCheck(opp)) hasReply = true;
        this._revertTemp(om, s2);
        if (hasReply) break;
      }
      san += hasReply ? '+' : '#';
    }
    this.epSquare = prevEp;
    this._revertTemp(m, saved);
    return san;
  }

  move(spec) {
    const all = this.legalMoves();
    let match = null;

    if (typeof spec === 'string') {
      const clean = spec.trim().toLowerCase();
      match = all.find((m) => m.uci === clean);
    } else if (spec && typeof spec === 'object') {
      const from = typeof spec.from === 'number' ? spec.from : algebraicToSq(spec.from);
      const to = typeof spec.to === 'number' ? spec.to : algebraicToSq(spec.to);
      const promo = spec.promotion ? spec.promotion.toLowerCase() : undefined;
      match = all.find(
        (m) => m.from === from && m.to === to && (m.promotion || undefined) === (m.promotion ? (promo || 'q') : undefined)
      );
    }

    if (!match) return null;

    const baseSan = this._formatSan(match, all);

    // Save state snapshot for O(1) exact undo
    const snapshot = {
      move: { ...match },
      uci: match.uci,
      san: baseSan,
      fromPiece: this.board[match.from],
      toPiece: this.board[match.to],
      castling: { ...this.castling },
      epSquare: this.epSquare,
      halfMoves: this.halfMoves,
      fullMoves: this.fullMoves,
      fenBefore: this.fen()
    };

    // Mutate board
    this.board[match.from] = null;
    this.board[match.to] = { type: match.promotion || match.piece, color: match.color };

    if (match.flags === 'e') {
      const capSq = match.color === 'w' ? match.to + 8 : match.to - 8;
      snapshot.epCapturedSq = capSq;
      snapshot.epCapturedPiece = this.board[capSq];
      this.board[capSq] = null;
    } else if (match.flags === 'k') {
      const rf = match.color === 'w' ? 63 : 7;
      const rt = match.color === 'w' ? 61 : 5;
      this.board[rt] = this.board[rf];
      this.board[rf] = null;
    } else if (match.flags === 'q') {
      const rf = match.color === 'w' ? 56 : 0;
      const rt = match.color === 'w' ? 59 : 3;
      this.board[rt] = this.board[rf];
      this.board[rf] = null;
    }

    // Update castling rights
    if (match.from === 60 || match.to === 60) { this.castling.wK = false; this.castling.wQ = false; }
    if (match.from === 4 || match.to === 4) { this.castling.bK = false; this.castling.bQ = false; }
    if (match.from === 63 || match.to === 63) this.castling.wK = false;
    if (match.from === 56 || match.to === 56) this.castling.wQ = false;
    if (match.from === 7 || match.to === 7) this.castling.bK = false;
    if (match.from === 0 || match.to === 0) this.castling.bQ = false;

    // Update en passant square
    if (match.flags === 'b') {
      this.epSquare = (match.from + match.to) >> 1;
    } else {
      this.epSquare = -1;
    }

    // Halfmove & fullmove clocks
    if (match.piece === 'p' || match.captured) {
      this.halfMoves = 0;
    } else {
      this.halfMoves++;
    }
    if (this.turn === 'b') {
      this.fullMoves++;
    }

    this.turn = oppositeColor(this.turn);
    this._cachedMoves = null;
    this._recordPosition();

    // Append check / checkmate suffix to SAN
    if (this.inCheck()) {
      snapshot.san += this.legalMoves().length === 0 ? '#' : '+';
    }
    snapshot.move.san = snapshot.san;
    snapshot.fenAfter = this.fen();
    this.history.push(snapshot);

    return snapshot.move;
  }

  moveUci(uci) {
    return this.move(uci);
  }

  undo() {
    if (this.history.length === 0) return null;
    this._unrecordPosition();
    const snap = this.history.pop();
    const m = snap.move;

    this.turn = m.color;
    this.castling = { ...snap.castling };
    this.epSquare = snap.epSquare;
    this.halfMoves = snap.halfMoves;
    this.fullMoves = snap.fullMoves;

    this.board[m.from] = snap.fromPiece;
    this.board[m.to] = snap.toPiece;

    if (m.flags === 'e' && snap.epCapturedSq >= 0) {
      this.board[snap.epCapturedSq] = snap.epCapturedPiece;
    } else if (m.flags === 'k') {
      const rf = m.color === 'w' ? 63 : 7;
      const rt = m.color === 'w' ? 61 : 5;
      this.board[rf] = this.board[rt];
      this.board[rt] = null;
    } else if (m.flags === 'q') {
      const rf = m.color === 'w' ? 56 : 0;
      const rt = m.color === 'w' ? 59 : 3;
      this.board[rf] = this.board[rt];
      this.board[rt] = null;
    }

    this._cachedMoves = null;
    return m;
  }

  isCheckmate() {
    return this.inCheck() && this.legalMoves().length === 0;
  }

  isStalemate() {
    return !this.inCheck() && this.legalMoves().length === 0;
  }

  isThreefoldRepetition() {
    return (this.positionCounts.get(this.positionKey()) || 0) >= 3;
  }

  isFiftyMoveRule() {
    return this.halfMoves >= 100;
  }

  isInsufficientMaterial() {
    const pieces = [];
    for (let i = 0; i < 64; i++) {
      const p = this.board[i];
      if (!p || p.type === 'k') continue;
      if (p.type === 'p' || p.type === 'r' || p.type === 'q') return false;
      pieces.push({ ...p, sq: i });
    }
    if (pieces.length <= 1) return true; // K vs K, K+N vs K, K+B vs K
    if (pieces.length === 2 && pieces[0].type === 'b' && pieces[1].type === 'b') {
      // Two bishops on the same square color
      const c0 = ((pieces[0].sq >> 3) + (pieces[0].sq & 7)) & 1;
      const c1 = ((pieces[1].sq >> 3) + (pieces[1].sq & 7)) & 1;
      if (c0 === c1) return true;
    }
    return false;
  }

  isDraw() {
    if (this.isCheckmate()) return false;
    return (
      this.isStalemate() ||
      this.isThreefoldRepetition() ||
      this.isFiftyMoveRule() ||
      this.isInsufficientMaterial()
    );
  }

  isGameOver() {
    return this.isCheckmate() || this.isDraw();
  }

  gameResult() {
    if (this.isCheckmate()) {
      return {
        over: true,
        winner: oppositeColor(this.turn),
        reason: 'checkmate'
      };
    }
    if (this.isStalemate()) return { over: true, winner: null, reason: 'stalemate' };
    if (this.isThreefoldRepetition()) return { over: true, winner: null, reason: 'repetition' };
    if (this.isFiftyMoveRule()) return { over: true, winner: null, reason: 'fifty-move' };
    if (this.isInsufficientMaterial()) return { over: true, winner: null, reason: 'insufficient' };
    return { over: false, winner: null, reason: null };
  }

  uciHistory() {
    return this.history.map((h) => h.uci);
  }

  fenHistory(maxCount = 8) {
    const fens = [this.startFen, ...this.history.map((h) => h.fenAfter)];
    return fens.slice(-maxCount);
  }

  pgn(headers = {}) {
    const date = new Date().toISOString().slice(0, 10).replace(/-/g, '.');
    const res = this.gameResult();
    let resultTag = '*';
    if (res.over) {
      resultTag = res.winner === 'w' ? '1-0' : res.winner === 'b' ? '0-1' : '1/2-1/2';
    }
    const merged = {
      Event: 'Chess Crypt',
      Site: 'szumiecm.github.io/chesscrypt',
      Date: date,
      White: headers.White || 'Player',
      Black: headers.Black || 'Boss',
      Result: resultTag,
      ...headers
    };
    const escapePgnVal = (v) => String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    const headLines = Object.entries(merged).map(([k, v]) => `[${k} "${escapePgnVal(v)}"]`);
    if (this.startFen !== START_FEN) {
      headLines.push('[SetUp "1"]');
      headLines.push(`[FEN "${escapePgnVal(this.startFen)}"]`);
    }

    const tokens = [];
    const startParts = this.startFen.split(/\s+/);
    let moveNum = Math.max(1, Number(startParts[5]) || 1);
    for (let i = 0; i < this.history.length; i++) {
      const h = this.history[i];
      if (h.move.color === 'w') {
        tokens.push(`${moveNum}. ${h.san}`);
      } else {
        if (i === 0) tokens.push(`${moveNum}... ${h.san}`);
        else tokens.push(h.san);
        moveNum++;
      }
    }
    tokens.push(merged.Result);
    return `${headLines.join('\n')}\n\n${tokens.join(' ')}\n`;
  }
}
