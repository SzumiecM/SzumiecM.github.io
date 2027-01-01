/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chesscrypt — Deterministic Tactical Blunder & Missed-Win Explainer
 * Pure vanilla JS, zero external calls, zero hallucinations.
 * Diffs pre/post-move attack-defense geometry and settles Stockfish's refutation
 * or missed winning PV into a concise 1-line diagnosis + step-by-step board replay
 * + AI-ready clipboard export.
 */

import { Chess, sqToAlgebraic, oppositeColor } from './chess.js?v=2';
import {
  getLocale,
  normalizeLocale,
  t,
  pluralPl,
  pluralEn,
  pieceForm,
  pieceGenderPl,
  yourPiecePl,
  withPieceInsPl
} from './i18n.js?v=64';

const PIECE_VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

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

function inBounds(r, c) {
  return r >= 0 && r < 8 && c >= 0 && c < 8;
}

function resolveLoc(locale) {
  return normalizeLocale(locale) || getLocale();
}

function pieceName(type, locale = 'en') {
  return pieceForm(type, 'nom', locale);
}

function pieceTitle(type, locale = 'en') {
  return pieceForm(type, 'title', locale);
}

/**
 * Returns { text, gender } for Simple-mode headline subject.
 * In Polish, "Ruch <ins>" is always masculine ('m') while "Roszada" is feminine ('f'),
 * allowing every past-tense verb to agree cleanly without assuming player gender.
 */
function movedPieceActor(move, locale = 'en') {
  if (locale === 'pl') {
    if (!move) return { text: 'Twój ruch', gender: 'm' };
    if (move.flags === 'k' || move.flags === 'q') return { text: 'Roszada', gender: 'f' };
    return { text: `Ruch ${pieceForm(move.piece, 'ins', 'pl')}`, gender: 'm' };
  }
  if (!move) return { text: 'Your move', gender: 'n' };
  if (move.flags === 'k' || move.flags === 'q') return { text: 'Castling', gender: 'n' };
  return { text: `Your ${pieceTitle(move.piece, 'en')} move`, gender: 'n' };
}

function verbPl(actor, mascForm, femForm) {
  return actor.gender === 'f' ? femForm : mascForm;
}

function simpleMoveClause(move, { isPlayer = false, pastTense = false, locale = 'en' } = {}) {
  if (locale === 'pl') {
    if (!move) return isPlayer ? 'Wykonujesz ruch' : 'Boss wykonuje ruch';
    if (move.flags === 'k' || move.flags === 'q') {
      return isPlayer ? 'Robisz roszadę' : 'Boss robi roszadę';
    }
    if (move.promotion) {
      const promoAcc = pieceForm(move.promotion, 'acc', 'pl');
      return isPlayer ? `Promujesz na ${promoAcc}` : `Boss promuje na ${promoAcc}`;
    }
    if (move.captured) {
      if (isPlayer) {
        return `Bijesz ${pieceForm(move.captured, 'acc', 'pl')} rywala`;
      }
      return `Boss bije ${yourPiecePl(move.captured, 'acc')}`;
    }
    const ins = pieceForm(move.piece, 'ins', 'pl');
    return isPlayer ? `Ruszasz ${ins}` : `Boss rusza ${ins}`;
  }

  const mover = isPlayer ? 'You' : 'Boss';
  if (!move) return `${mover} ${pastTense ? 'moved' : 'moves'}`;
  if (move.flags === 'k' || move.flags === 'q') {
    return `${mover} ${pastTense ? 'castled' : (isPlayer ? 'castle' : 'castles')}`;
  }
  if (move.promotion) {
    const promo = pieceName(move.promotion, 'en');
    return `${mover} ${pastTense ? `promoted to a ${promo}` : (isPlayer ? `promote to a ${promo}` : `promotes to a ${promo}`)}`;
  }
  if (move.captured) {
    const cap = pieceName(move.captured, 'en');
    const target = isPlayer ? `their ${cap}` : `your ${cap}`;
    return `${mover} ${pastTense ? `captured ${target}` : (isPlayer ? `capture ${target}` : `captures ${target}`)}`;
  }
  const p = pieceName(move.piece, 'en');
  return `${mover} ${pastTense ? `moved ${isPlayer ? 'your' : 'its'} ${p}` : (isPlayer ? `move your ${p}` : `moves its ${p}`)}`;
}

function formatMoveLabel(moveNumber, color, san) {
  const prefix = color === 'w' ? `${moveNumber}. ` : `${moveNumber}... `;
  return `${prefix}${san}`;
}

function formatChipMove(moveNumber, color, san) {
  return color === 'w' ? `${moveNumber}.${san}` : `${moveNumber}…${san}`;
}

function formatEvalScore(cp, mate) {
  if (mate !== null && mate !== undefined) {
    return mate > 0 ? `+M${mate}` : `-M${Math.abs(mate)}`;
  }
  if (cp === null || cp === undefined) return '0.0';
  const pawns = cp / 100;
  return `${pawns >= 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

/**
 * Total material balance from `perspectiveColor`'s point of view.
 */
function materialBalance(chess, perspectiveColor) {
  let score = 0;
  for (let sq = 0; sq < 64; sq++) {
    const p = chess.board[sq];
    if (!p) continue;
    const v = PIECE_VALUES[p.type] || 0;
    score += p.color === perspectiveColor ? v : -v;
  }
  return score;
}

/**
 * True if `midSq` lies strictly between `aSq` and `bSq` on a rank, file, or diagonal.
 */
function isStrictlyBetween(aSq, bSq, midSq) {
  if (midSq === aSq || midSq === bSq) return false;
  const ar = aSq >> 3, ac = aSq & 7;
  const br = bSq >> 3, bc = bSq & 7;
  const mr = midSq >> 3, mc = midSq & 7;

  const dr = br - ar;
  const dc = bc - ac;
  const isStraight = dr === 0 || dc === 0;
  const isDiag = Math.abs(dr) === Math.abs(dc);
  if (!isStraight && !isDiag) return false;

  const sr = Math.sign(dr);
  const sc = Math.sign(dc);
  let r = ar + sr;
  let c = ac + sc;
  while (inBounds(r, c) && (r !== br || c !== bc)) {
    if (r === mr && c === mc) return true;
    r += sr;
    c += sc;
  }
  return false;
}

/**
 * Find all pieces of `color` attacking (or defending) `sq`.
 * When `respectPins` is true, filters out pieces pinned to their own king
 * along another ray (cannot legally move to `sq`).
 */
export function attackersOf(chess, sq, color, { respectPins = true } = {}) {
  const r = sq >> 3;
  const c = sq & 7;
  const found = [];

  // Pawns
  const pawnRow = color === 'w' ? r + 1 : r - 1;
  if (pawnRow >= 0 && pawnRow < 8) {
    for (const dc of [-1, 1]) {
      const nc = c + dc;
      if (inBounds(pawnRow, nc)) {
        const from = pawnRow * 8 + nc;
        const p = chess.board[from];
        if (p && p.color === color && p.type === 'p') {
          found.push({ sq: from, type: 'p', color });
        }
      }
    }
  }

  // Knights
  for (const [dr, dc] of KNIGHT_DELTAS) {
    const nr = r + dr, nc = c + dc;
    if (inBounds(nr, nc)) {
      const from = nr * 8 + nc;
      const p = chess.board[from];
      if (p && p.color === color && p.type === 'n') {
        found.push({ sq: from, type: 'n', color });
      }
    }
  }

  // King
  for (const [dr, dc] of KING_DELTAS) {
    const nr = r + dr, nc = c + dc;
    if (inBounds(nr, nc)) {
      const from = nr * 8 + nc;
      const p = chess.board[from];
      if (p && p.color === color && p.type === 'k') {
        found.push({ sq: from, type: 'k', color });
      }
    }
  }

  // Diagonal sliders (bishop / queen)
  for (const [dr, dc] of BISHOP_DIRS) {
    let nr = r + dr, nc = c + dc;
    while (inBounds(nr, nc)) {
      const from = nr * 8 + nc;
      const p = chess.board[from];
      if (p) {
        if (p.color === color && (p.type === 'b' || p.type === 'q')) {
          found.push({ sq: from, type: p.type, color });
        }
        break;
      }
      nr += dr;
      nc += dc;
    }
  }

  // Orthogonal sliders (rook / queen)
  for (const [dr, dc] of ROOK_DIRS) {
    let nr = r + dr, nc = c + dc;
    while (inBounds(nr, nc)) {
      const from = nr * 8 + nc;
      const p = chess.board[from];
      if (p) {
        if (p.color === color && (p.type === 'r' || p.type === 'q')) {
          found.push({ sq: from, type: p.type, color });
        }
        break;
      }
      nr += dr;
      nc += dc;
    }
  }

  if (!respectPins || found.length === 0) return found;

  // Verify legality against self-check / pin (including en passant horizontal pin)
  return found.filter((att) => {
    const savedFrom = chess.board[att.sq];
    const savedTo = chess.board[sq];
    const isEpCapture = color === chess.turn && att.type === 'p' && sq === chess.epSquare && !savedTo;
    const epCapSq = isEpCapture ? (((att.sq >> 3) << 3) | (sq & 7)) : -1;
    const savedEp = epCapSq >= 0 ? chess.board[epCapSq] : null;
    chess.board[att.sq] = null;
    chess.board[sq] = savedFrom;
    if (epCapSq >= 0) chess.board[epCapSq] = null;
    const exposed = chess.inCheck(color);
    chess.board[att.sq] = savedFrom;
    chess.board[sq] = savedTo;
    if (epCapSq >= 0) chess.board[epCapSq] = savedEp;
    return !exposed;
  });
}

function capturedSquareOf(move) {
  if (!move) return -1;
  if (move.flags === 'e') {
    return ((move.from >> 3) << 3) | (move.to & 7);
  }
  return move.to;
}

/**
 * List squares attacked by the single piece sitting on `fromSq`.
 */
function squaresAttackedByPiece(chess, fromSq) {
  const p = chess.board[fromSq];
  if (!p) return [];
  const r = fromSq >> 3;
  const c = fromSq & 7;
  const targets = [];

  if (p.type === 'p') {
    const nr = r + (p.color === 'w' ? -1 : 1);
    for (const dc of [-1, 1]) {
      const nc = c + dc;
      if (inBounds(nr, nc)) targets.push(nr * 8 + nc);
    }
  } else if (p.type === 'n') {
    for (const [dr, dc] of KNIGHT_DELTAS) {
      const nr = r + dr, nc = c + dc;
      if (inBounds(nr, nc)) targets.push(nr * 8 + nc);
    }
  } else if (p.type === 'k') {
    for (const [dr, dc] of KING_DELTAS) {
      const nr = r + dr, nc = c + dc;
      if (inBounds(nr, nc)) targets.push(nr * 8 + nc);
    }
  } else {
    const dirs = p.type === 'b' ? BISHOP_DIRS : p.type === 'r' ? ROOK_DIRS : QUEEN_DIRS;
    for (const [dr, dc] of dirs) {
      let nr = r + dr, nc = c + dc;
      while (inBounds(nr, nc)) {
        const sq = nr * 8 + nc;
        targets.push(sq);
        if (chess.board[sq]) break;
        nr += dr;
        nc += dc;
      }
    }
  }

  return targets;
}

function hasDecisiveMotif(step, victimColor) {
  if (!step || !step.fen || !step.move) return false;
  const chess = new Chess(step.fen);
  if (detectFork(chess, step.move, victimColor)) return true;
  if (detectPinOrSkewer(chess, step.move, victimColor)) return true;
  const disc = detectDiscoveredAttack(chess, step.move, victimColor);
  if (disc && (disc.isCheck || (PIECE_VALUES[disc.target.type] || 0) >= 3)) return true;
  return false;
}

/**
 * Symmetric PV settler: walks a Stockfish PV from `startFen` watching
 * `benefactorColor`'s tactical gain (mate, promotion, or net material gain >= 2),
 * never cutting off mid-recapture or while the benefactor's last-moved piece is
 * hanging/attacked (e.g. poisoned recapture + quiet damage-control reply).
 * Used identically for opponent punishment PVs AND player missed-win PVs.
 */
function settleTacticalLine(startFen, rawPv, benefactorColor, { expectMate = false } = {}) {
  const victimColor = oppositeColor(benefactorColor);
  const sim = new Chess(startFen);
  const startMat = materialBalance(sim, benefactorColor);
  const maxLimit = expectMate ? Math.min(20, Math.max(8, (rawPv || []).length)) : 8;
  const played = [];

  for (const uci of (rawPv || [])) {
    if (played.length >= maxLimit || sim.isGameOver()) break;
    const moveNum = sim.fullMoves;
    const m = sim.moveUci(uci);
    if (!m) break;
    const matGain = materialBalance(sim, benefactorColor) - startMat;
    const isCheck = sim.inCheck();
    const isMate = sim.isCheckmate();
    played.push({
      move: m,
      moveNumber: moveNum,
      fen: sim.fen(),
      matGain,
      isCheck,
      isMate,
      isCapture: Boolean(m.captured),
      isPromo: Boolean(m.promotion)
    });
    if (isMate) break;
  }

  if (played.length === 0) return [];

  // If checkmate occurs inside the PV, show the complete mating sequence
  if (played[played.length - 1].isMate) {
    return played;
  }

  let stop = expectMate ? Math.min(played.length, Math.max(6, played.length)) : Math.min(played.length, 3);

  // If the tactical payoff hasn't landed yet by ply 3 (e.g. 5-ply fork Qh5+ g6 Qxe5+ Qe7 Qxh8), extend to it
  if (!expectMate && played[stop - 1].matGain < 2) {
    for (let i = stop; i < played.length; i++) {
      stop = i + 1;
      if (played[i].matGain >= 2 || played[i].isPromo || played[i].isMate) {
        break;
      }
    }
  }

  // Quiet setup follow-up: if ply 0 is a non-capture setup move (e.g. 12. c4 Qf6 13. Rb1),
  // allow extending up to ply 4-5 when ply 3 or 4 lands a capture, check, promo, or decisive motif.
  if (played.length >= 4 && !played[0].isCapture) {
    const setupMax = Math.min(played.length, 5);
    for (let i = Math.max(3, stop); i < setupMax; i++) {
      const cand = played[i];
      if (
        cand.isCapture ||
        cand.isCheck ||
        cand.isPromo ||
        cand.isMate ||
        (cand.move.color === benefactorColor && hasDecisiveMotif(cand, victimColor))
      ) {
        stop = i + 1;
      }
    }
  }

  const isAttackedValuableBenefactor = (step) => {
    if (!step || step.move.color !== benefactorColor) return false;
    const landedType = step.move.promotion || step.move.piece;
    const landedVal = PIECE_VALUES[landedType] || 0;
    if (landedVal < 3 && !step.isCapture) return false;
    return attackersOf(new Chess(step.fen), step.move.to, victimColor, { respectPins: false })
      .some((a) => a.type !== 'k');
  };

  // Never stop mid-exchange while recaptures, counter-captures, checks, or attacked
  // benefactor pieces with quiet damage-control replies are still resolving
  while (stop < played.length) {
    const last = played[stop - 1];
    const next = played[stop];
    const sameSquareRecapture = next.isCapture && next.move.to === last.move.to;
    const counterCapture = last.isCapture && (next.isCapture || next.isCheck);
    const benefactorPieceAttacked = isAttackedValuableBenefactor(last);
    const activeTactic =
      next.isPromo ||
      next.isMate ||
      sameSquareRecapture ||
      counterCapture ||
      benefactorPieceAttacked;
    const unsettledAfterVictimReply =
      last.move.color === victimColor && (next.isCapture || next.isCheck || next.isPromo);
    if (activeTactic || unsettledAfterVictimReply) {
      stop++;
    } else {
      break;
    }
  }

  // Trim trailing quiet plies past ply 3 once material and motifs have settled,
  // preserving quiet damage-control replies to an attacked benefactor piece and decisive motif blows.
  while (!expectMate && stop > 3) {
    const tail = played[stop - 1];
    const prev = played[stop - 2];
    const isDamageControlReply =
      tail.move.color === victimColor && isAttackedValuableBenefactor(prev);
    const isMotifBlow = tail.move.color === benefactorColor && hasDecisiveMotif(tail, victimColor);
    if (
      !tail.isCapture &&
      !tail.isCheck &&
      !tail.isPromo &&
      !isDamageControlReply &&
      !isMotifBlow &&
      tail.matGain === prev.matGain
    ) {
      stop--;
    } else {
      break;
    }
  }

  return played.slice(0, stop);
}

/**
 * Format a UCI PV list from `startFen` into readable SAN move text.
 */
export function formatPvSan(startFen, uciList, maxPlies = 6) {
  const sim = new Chess(startFen);
  const parts = [];
  let needBlackNumber = true;

  for (const uci of (uciList || []).slice(0, maxPlies)) {
    if (sim.isGameOver()) break;
    const moveNum = sim.fullMoves;
    const side = sim.turn;
    const m = sim.moveUci(uci);
    if (!m) break;
    if (side === 'w') {
      parts.push(`${moveNum}. ${m.san}`);
      needBlackNumber = false;
    } else if (needBlackNumber) {
      parts.push(`${moveNum}... ${m.san}`);
      needBlackNumber = false;
    } else {
      parts.push(m.san);
    }
  }
  return parts.join(' ');
}

function detectBackRankMate(settled, victimColor) {
  const last = settled[settled.length - 1];
  if (!last || !last.isMate) return false;
  const endChess = new Chess(last.fen);
  const kSq = endChess.findKing(victimColor);
  if (kSq < 0) return false;
  const kRow = kSq >> 3;
  const backRow = victimColor === 'w' ? 7 : 0;
  if (kRow !== backRow) return false;

  const shieldRow = victimColor === 'w' ? 6 : 1;
  const kCol = kSq & 7;
  let ownPawnsBlocking = 0;
  for (let dc = -1; dc <= 1; dc++) {
    const nc = kCol + dc;
    if (!inBounds(shieldRow, nc)) continue;
    const p = endChess.board[shieldRow * 8 + nc];
    if (p && p.color === victimColor && p.type === 'p') {
      ownPawnsBlocking++;
    }
  }
  return ownPawnsBlocking >= 2;
}

/**
 * Check whether `victimColor` can still legally recapture on `targetSq` if the
 * forking piece at `attackerSq` captures `targetSq`. Simulating `attackerSq -> targetSq`
 * first prevents a checking piece from falsely marking every defender on the board
 * as "pinned / illegal" under `attackersOf(..., { respectPins: true })`.
 */
function canRecaptureForkTarget(afterMoveChess, attackerSq, targetSq, victimColor) {
  const savedAtt = afterMoveChess.board[attackerSq];
  const savedTarget = afterMoveChess.board[targetSq];
  afterMoveChess.board[attackerSq] = null;
  afterMoveChess.board[targetSq] = savedAtt;
  let defenders = [];
  try {
    defenders = attackersOf(afterMoveChess, targetSq, victimColor, { respectPins: true });
  } finally {
    afterMoveChess.board[attackerSq] = savedAtt;
    afterMoveChess.board[targetSq] = savedTarget;
  }
  if (defenders.length === 0) return false;

  // If the victim is in check and the King is the ONLY defender of `targetSq`, verify
  // whether any legal reply to the check keeps `targetSq` defended (or saves it).
  if (
    defenders.length === 1 &&
    defenders[0].type === 'k' &&
    afterMoveChess.inCheck(victimColor) &&
    afterMoveChess.turn === victimColor
  ) {
    const legalReplies = afterMoveChess.legalMoves();
    if (legalReplies.length > 0) {
      for (const reply of legalReplies) {
        if (reply.from === targetSq || reply.to === attackerSq) {
          return true;
        }
        const simReply = afterMoveChess.clone();
        if (!simReply.moveUci(reply.uci)) continue;
        const a = simReply.board[attackerSq];
        const t = simReply.board[targetSq];
        if (!a || !t || t.color !== victimColor) return true;
        simReply.board[attackerSq] = null;
        simReply.board[targetSq] = a;
        const stillDef = attackersOf(simReply, targetSq, victimColor, { respectPins: true }).length > 0;
        simReply.board[attackerSq] = a;
        simReply.board[targetSq] = t;
        if (stillDef) return true;
      }
      return false;
    }
  }

  return true;
}

function detectFork(afterMoveChess, move, victimColor) {
  const attackerColor = oppositeColor(victimColor);
  const movedType = move.promotion || move.piece;
  const attackerVal = PIECE_VALUES[movedType] || 0;
  const attackedSquares = squaresAttackedByPiece(afterMoveChess, move.to);
  const targets = [];

  for (const sq of attackedSquares) {
    const p = afterMoveChess.board[sq];
    if (!p || p.color !== victimColor) continue;
    const isKing = p.type === 'k';
    const targetVal = PIECE_VALUES[p.type] || 0;
    const defended = isKing ? false : canRecaptureForkTarget(afterMoveChess, move.to, sq, victimColor);
    const isThreat =
      isKing ||
      (targetVal >= 3 && !defended) ||
      (targetVal > attackerVal && targetVal >= 3);
    if (isThreat) {
      targets.push({ sq, type: p.type, val: isKing ? 100 : targetVal });
    }
  }

  if (targets.length < 2) return null;
  targets.sort((a, b) => b.val - a.val);
  const nonKing = targets.filter((t) => t.type !== 'k');
  if (!nonKing.length) return null;

  // Don't report a fork if the forker is just hanging for free without delivering check
  const forkerDefenders = attackersOf(afterMoveChess, move.to, attackerColor).length;
  const forkerAttackers = attackersOf(afterMoveChess, move.to, victimColor).length;
  if (forkerAttackers > 0 && forkerDefenders === 0 && !afterMoveChess.inCheck(victimColor) && attackerVal >= 3) {
    return null;
  }

  return targets.slice(0, 2);
}

function detectPinOrSkewer(afterMoveChess, move, victimColor) {
  const movedType = move.promotion || move.piece;
  if (!['b', 'r', 'q'].includes(movedType)) return null;
  const dirs = movedType === 'b' ? BISHOP_DIRS : movedType === 'r' ? ROOK_DIRS : QUEEN_DIRS;
  const r0 = move.to >> 3;
  const c0 = move.to & 7;

  let best = null;
  for (const [dr, dc] of dirs) {
    let nr = r0 + dr, nc = c0 + dc;
    let first = null;
    let second = null;
    while (inBounds(nr, nc)) {
      const sq = nr * 8 + nc;
      const p = afterMoveChess.board[sq];
      if (p) {
        if (!first) {
          if (p.color !== victimColor) break;
          first = { sq, type: p.type, val: p.type === 'k' ? 100 : PIECE_VALUES[p.type] };
        } else {
          if (p.color === victimColor) {
            second = { sq, type: p.type, val: p.type === 'k' ? 100 : PIECE_VALUES[p.type] };
          }
          break;
        }
      }
      nr += dr;
      nc += dc;
    }

    if (!first || !second) continue;

    if (second.val > first.val && (second.type === 'k' || second.val >= 5) && first.val >= 3) {
      const cand = { kind: 'pin', front: first, back: second, priority: second.val + first.val };
      if (!best || cand.priority > best.priority) best = cand;
    }
    if (first.val > second.val && second.val >= 3) {
      const cand = { kind: 'skewer', front: first, back: second, priority: first.val + second.val };
      if (!best || cand.priority > best.priority) best = cand;
    }
  }
  return best;
}

function detectDiscoveredAttack(afterMoveChess, move, victimColor) {
  if (move.flags === 'k' || move.flags === 'q') return null;
  const attackerColor = oppositeColor(victimColor);
  const vacatedSquares = move.flags === 'e'
    ? [move.from, capturedSquareOf(move)]
    : [move.from];

  for (const vacatedSq of vacatedSquares) {
    const fr = vacatedSq >> 3;
    const fc = vacatedSq & 7;

    for (const [dr, dc] of QUEEN_DIRS) {
      let br = fr - dr, bc = fc - dc;
      let slider = null;
      while (inBounds(br, bc)) {
        const sq = br * 8 + bc;
        const p = afterMoveChess.board[sq];
        if (p) {
          const isDiag = dr !== 0 && dc !== 0;
          const matches =
            p.color === attackerColor &&
            (p.type === 'q' || (isDiag ? p.type === 'b' : p.type === 'r'));
          if (matches && sq !== move.to) {
            slider = { sq, type: p.type };
          }
          break;
        }
        br -= dr;
        bc -= dc;
      }
      if (!slider) continue;

      let tr = fr + dr, tc = fc + dc;
      while (inBounds(tr, tc)) {
        const sq = tr * 8 + tc;
        const p = afterMoveChess.board[sq];
        if (p) {
          if (p.color === victimColor && (p.type === 'k' || PIECE_VALUES[p.type] >= 3)) {
            if (isStrictlyBetween(slider.sq, sq, vacatedSq)) {
              return {
                slider,
                target: { sq, type: p.type },
                isCheck: p.type === 'k'
              };
            }
          }
          break;
        }
        tr += dr;
        tc += dc;
      }
    }
  }
  return null;
}

/**
 * Find the highest-value piece captured by `attackerColor` across a settled PV.
 */
function findBiggestCapturedPiece(settled, attackerColor) {
  let best = null;
  for (const s of settled) {
    if (s.move.color === attackerColor && s.move.captured) {
      const val = PIECE_VALUES[s.move.captured] || 0;
      if (!best || val > best.val) {
        best = { type: s.move.captured, sq: s.move.to, alg: s.move.toAlg, val };
      }
    }
  }
  return best;
}

/**
 * Local 0 ms 1-ply "Why Not Take It?" probe (zero Stockfish calls).
 * Triggered when an opponent PV step leaves a piece worth >= 3 (or newly captured square)
 * attacked by `playerColor`, yet `playerReply` refuses to capture on `oppMove.to`.
 * Detects pinned/illegal recaptures, immediate mate after recapture, or deflection /
 * broken-pin material refutations (e.g. 27. Rxf8! -> 27... Rxf8? 28. gxf3 winning the Queen).
 */
export function probeRefusedCapture(fenAfterOppMove, oppMove, playerReply, playerColor) {
  if (!fenAfterOppMove || !oppMove) return null;
  const oppColor = oppositeColor(playerColor);
  if (oppMove.color !== oppColor) return null;

  const landedType = oppMove.promotion || oppMove.piece;
  const landedVal = PIECE_VALUES[landedType] || 0;
  if (landedVal < 3 && !oppMove.captured) return null;
  if (playerReply && playerReply.to === oppMove.to && playerReply.captured) return null;

  const chess = new Chess(fenAfterOppMove);
  const nonKingGeom = attackersOf(chess, oppMove.to, playerColor, { respectPins: false })
    .filter((a) => a.type !== 'k');

  const legalRecaptures = chess
    .legalMoves()
    .filter((m) => m.to === oppMove.to && m.captured);

  // Case A: Non-king geometric attacker exists but cannot legally capture because it is genuinely pinned
  // (excludes king-adjacent defended pieces AND discovered/double checks from another checker)
  if (legalRecaptures.length === 0) {
    if (nonKingGeom.length === 0) return null;

    if (chess.inCheck(playerColor)) {
      const savedTarget = chess.board[oppMove.to];
      chess.board[oppMove.to] = null;
      const stillInCheck = chess.inCheck(playerColor);
      chess.board[oppMove.to] = savedTarget;
      if (stillInCheck) return null;
    }

    const pinnedAtt = nonKingGeom.filter((att) => {
      const savedFrom = chess.board[att.sq];
      const savedTo = chess.board[oppMove.to];
      chess.board[att.sq] = null;
      chess.board[oppMove.to] = savedFrom;
      const exposed = chess.inCheck(playerColor);
      chess.board[att.sq] = savedFrom;
      chess.board[oppMove.to] = savedTo;
      return exposed;
    });
    if (pinnedAtt.length === 0) return null;

    pinnedAtt.sort((a, b) => (PIECE_VALUES[a.type] || 0) - (PIECE_VALUES[b.type] || 0));
    return {
      kind: 'pinned_recapture',
      pinnedPiece: pinnedAtt[0].type,
      pinnedSq: pinnedAtt[0].sq,
      targetPiece: landedType,
      targetSq: oppMove.to,
      targetAlg: oppMove.toAlg
    };
  }

  // Case B: Simulate the lowest-value legal recapture (non-king first) and scan 1-ply replies
  legalRecaptures.sort((a, b) => {
    const va = a.piece === 'k' ? 100 : (PIECE_VALUES[a.piece] || 0);
    const vb = b.piece === 'k' ? 100 : (PIECE_VALUES[b.piece] || 0);
    return va - vb;
  });

  const naiveCand = legalRecaptures[0];
  const sim = new Chess(fenAfterOppMove);
  const naiveMoveNum = sim.fullMoves;
  const naiveMove = sim.moveUci(naiveCand.uci);
  if (!naiveMove) return null;
  const naiveLabel = formatMoveLabel(naiveMoveNum, playerColor, naiveMove.san);

  const oppReplies = sim.legalMoves();
  const replyMoveNum = sim.fullMoves;
  let bestCap = null;

  for (const cand of oppReplies) {
    const rMove = sim.moveUci(cand.uci);
    if (!rMove) continue;

    if (sim.isCheckmate()) {
      const punishLabel = formatMoveLabel(replyMoveNum, oppColor, rMove.san);
      sim.undo();
      return {
        kind: 'recapture_mate',
        naiveSan: naiveMove.san,
        naiveLabel,
        punishSan: rMove.san,
        punishLabel,
        targetPiece: landedType,
        targetSq: oppMove.to,
        targetAlg: oppMove.toAlg
      };
    }

    // Require rMove.to !== oppMove.to so routine defended pieces (e.g. Bd3 seen by Q) are never flagged
    if (rMove.captured && rMove.to !== oppMove.to) {
      const capVal = PIECE_VALUES[rMove.captured] || 0;
      const attVal = rMove.piece === 'k' ? 100 : (PIECE_VALUES[rMove.piece] || 0);
      const playerRecaps = attackersOf(sim, rMove.to, playerColor);
      const oppNet = playerRecaps.length === 0 ? capVal : (capVal - attVal);
      const netVsLanded = oppNet - landedVal;

      const isRefutation = oppNet >= 3 && ((capVal >= 5 && oppNet >= landedVal) || netVsLanded >= 2);

      if (isRefutation) {
        const score = capVal * 2 + oppNet;
        if (!bestCap || score > bestCap.score) {
          bestCap = {
            score,
            san: rMove.san,
            label: formatMoveLabel(replyMoveNum, oppColor, rMove.san),
            lostType: rMove.captured,
            lostSq: rMove.to,
            lostAlg: rMove.toAlg
          };
        }
      }
    }

    sim.undo();
  }

  if (bestCap) {
    return {
      kind: 'recapture_loses_piece',
      naiveSan: naiveMove.san,
      naiveLabel,
      punishSan: bestCap.san,
      punishLabel: bestCap.label,
      lostType: bestCap.lostType,
      lostSq: bestCap.lostSq,
      lostAlg: bestCap.lostAlg,
      targetPiece: landedType,
      targetSq: oppMove.to,
      targetAlg: oppMove.toAlg
    };
  }

  return null;
}

/**
 * Detect whether a Rook/Queen move seizes an open or half-open file aimed at
 * (or adjacent to) the player's King or bearing down on the player's camp.
 */
function detectOpenFilePressure(afterChess, move, playerColor) {
  const movedType = move.promotion || move.piece;
  if (movedType !== 'r' && movedType !== 'q') return null;
  const oppColor = oppositeColor(playerColor);
  const col = move.to & 7;

  // Must be at least half-open for oppColor (zero own pawns on this file)
  for (let r = 0; r < 8; r++) {
    const p = afterChess.board[r * 8 + col];
    if (p && p.color === oppColor && p.type === 'p') return null;
  }

  const kSq = afterChess.findKing(playerColor);
  const kCol = kSq >= 0 ? (kSq & 7) : -99;
  const nearKing = kSq >= 0 && Math.abs(col - kCol) <= 1;

  // Check ray toward player's back rank for unimpeded pressure
  const dr = oppColor === 'w' ? -1 : 1;
  let nr = (move.to >> 3) + dr;
  let clearSight = true;
  while (inBounds(nr, col)) {
    const p = afterChess.board[nr * 8 + col];
    if (p) {
      if (p.color === oppColor) clearSight = false;
      break;
    }
    nr += dr;
  }

  if (!nearKing && !clearSight) return null;
  return {
    fileChar: 'abcdefgh'[col],
    nearKing,
    kingSq: kSq >= 0 ? kSq : null
  };
}

/**
 * Detect whether an opponent move attacks a high-value player piece (Queen/Rook)
 * with tempo (lower-value attacker or undefended target, or chased on the next ply).
 */
function detectTempoAttack(afterChess, move, nextStep, playerColor) {
  const movedType = move.promotion || move.piece;
  const attackerVal = PIECE_VALUES[movedType] || 0;
  const attacked = squaresAttackedByPiece(afterChess, move.to);

  let best = null;
  for (const sq of attacked) {
    const p = afterChess.board[sq];
    if (!p || p.color !== playerColor) continue;
    if (p.type !== 'q' && p.type !== 'r') continue;
    const targetVal = PIECE_VALUES[p.type] || 0;
    const defended = attackersOf(afterChess, sq, playerColor).length > 0;
    if (targetVal > attackerVal || !defended) {
      if (!best || targetVal > best.val) {
        best = { sq, type: p.type, val: targetVal };
      }
    }
  }
  if (best) return best;

  // Also catch setups like 12. c4 that force an enemy Queen/Rook to retreat on the very next ply
  if (
    nextStep &&
    nextStep.move.color === playerColor &&
    !nextStep.isCapture &&
    (nextStep.move.piece === 'q' || nextStep.move.piece === 'r')
  ) {
    const oppColor = oppositeColor(playerColor);
    const nextFrom = nextStep.move.from;
    const nextFromRow = nextFrom >> 3;
    const nextToRow = nextStep.move.to >> 3;
    const retreatingHome = playerColor === 'b' ? nextToRow < nextFromRow : nextToRow > nextFromRow;
    const wasThreatened = attackersOf(afterChess, nextFrom, oppColor).length > 0;
    const isDeepQueen =
      nextStep.move.piece === 'q' &&
      (playerColor === 'b' ? nextFromRow >= 5 : nextFromRow <= 2) &&
      retreatingHome;
    if (wasThreatened || isDeepQueen) {
      return { sq: nextFrom, type: nextStep.move.piece, val: PIECE_VALUES[nextStep.move.piece] || 5 };
    }
  }
  return null;
}

/**
 * Detect a player damage-control retreat (moving an attacked Queen/Rook/minor
 * or pulling an exposed Queen back from deep enemy territory).
 */
function detectRetreatUnderAttack(prevChess, afterChess, move, playerColor) {
  if (!move || move.captured || move.promotion) return false;
  const oppColor = oppositeColor(playerColor);
  const movedVal = PIECE_VALUES[move.piece] || 0;
  if (movedVal < 3) return false;

  const prevAtt = attackersOf(prevChess, move.from, oppColor);
  const prevDef = attackersOf(prevChess, move.from, playerColor);
  const underRealThreat =
    prevAtt.length > 0 &&
    (movedVal >= 9 || prevDef.length === 0 || prevAtt.some((a) => (PIECE_VALUES[a.type] || 0) < movedVal));

  if (underRealThreat) {
    const newAtt = attackersOf(afterChess, move.to, oppColor);
    const stillLowerThreat = newAtt.some((a) => (PIECE_VALUES[a.type] || 0) < movedVal);
    if (!stillLowerThreat || newAtt.length < prevAtt.length) return true;
  }

  // Prophylactic Queen retreat from deep opponent territory (e.g. 11... Qxb2?? 12. c4 Qf6)
  if (move.piece === 'q') {
    const fromRow = move.from >> 3;
    const toRow = move.to >> 3;
    const deepInOpp = playerColor === 'b' ? fromRow >= 5 : fromRow <= 2;
    const retreatingHome = playerColor === 'b' ? toRow < fromRow : toRow > fromRow;
    if (deepInOpp && retreatingHome) return true;
  }

  return false;
}

/**
 * Inspect `bestUci` on `fenBefore` to classify opportunity-cost blunders
 * (missed strong capture, check, promotion, or tactical motif).
 */
function inspectBestMoveOnBefore(fenBefore, bestUci, playerColor) {
  if (!bestUci || bestUci.length < 4) return null;
  const sim = new Chess(fenBefore);
  const m = sim.moveUci(bestUci);
  if (!m) return null;
  const oppColor = oppositeColor(playerColor);
  const isCapture = Boolean(m.captured);
  const capVal = m.captured ? (PIECE_VALUES[m.captured] || 0) : 0;
  const movedVal = PIECE_VALUES[m.promotion || m.piece] || 0;
  const oppRecaps = isCapture ? attackersOf(sim, m.to, oppColor) : [];
  const isStrongCapture = isCapture && (capVal >= 3 || oppRecaps.length === 0 || capVal > movedVal);
  const isCheck = sim.inCheck();
  const isPromo = Boolean(m.promotion);
  const hasTactic = Boolean(
    detectFork(sim, m, oppColor) ||
    detectPinOrSkewer(sim, m, oppColor) ||
    detectDiscoveredAttack(sim, m, oppColor)
  );
  return {
    move: m,
    isCapture: isStrongCapture,
    capVal,
    isCheck,
    isPromo,
    hasTactic,
    isStrongOpportunity: isStrongCapture || isCheck || isPromo || hasTactic
  };
}

/**
 * Check if `move` pushes a dangerous passed pawn to the 6th/7th rank (or 3rd/2nd for Black).
 */
function isDangerousPassedPawnPush(afterChess, move, playerColor) {
  if (!move || move.piece !== 'p') return false;
  const oppColor = oppositeColor(playerColor);
  const row = move.to >> 3;
  const col = move.to & 7;
  const advanced = oppColor === 'w' ? row <= 2 : row >= 5;
  if (!advanced) return false;

  const dr = oppColor === 'w' ? -1 : 1;
  for (let r = row + dr; inBounds(r, 0); r += dr) {
    for (let dc = -1; dc <= 1; dc++) {
      const nc = col + dc;
      if (!inBounds(r, nc)) continue;
      const p = afterChess.board[r * 8 + nc];
      if (p && p.color === playerColor && p.type === 'p') return false;
    }
  }
  return true;
}

/**
 * Deterministic strategic principle classifier for any legal move on `fenBefore`.
 * Reuses board attack/defense geometry and tactical detectors to return a concise
 * `shortTag` (for `Best:` pills) and a spoiler-free `foresightHint` (for Foresight —
 * never naming coordinates, squares, or exact moves).
 */
export function classifyMovePrinciple(
  fenBefore,
  moveUci,
  { evalCp = null, evalMate = null, isStaggered = false, locale = null } = {}
) {
  if (!fenBefore || !moveUci || moveUci.length < 4) return null;
  let beforeChess;
  let afterChess;
  let move;
  try {
    beforeChess = new Chess(fenBefore);
    afterChess = new Chess(fenBefore);
    move = afterChess.moveUci(moveUci);
  } catch {
    return null;
  }
  if (!move) return null;

  const loc = resolveLoc(locale);
  const build = (key, isFallback = false) => ({
    key,
    isFallback,
    shortTag: t(`principle.${key}.tag`, null, loc),
    foresightHint: t(`principle.${key}.hint`, null, loc)
  });

  const moverColor = move.color;
  const oppColor = oppositeColor(moverColor);
  const movedType = move.promotion || move.piece;
  const moverVal = PIECE_VALUES[move.piece] || 0;
  const movedVal = PIECE_VALUES[movedType] || 0;
  const attVal = (type) => (type === 'k' ? 10 : (PIECE_VALUES[type] || 0));

  // 1. Forced checkmate on the spot
  if (afterChess.isCheckmate() || (evalMate === 1 && afterChess.inCheck())) {
    return build('deliver_mate');
  }
  // 2. Pawn promotion
  if (move.promotion) {
    return build('promote_pawn');
  }
  // 3. Castling for King safety & Rook activation
  if (move.flags === 'k' || move.flags === 'q') {
    return build('castle_safety');
  }

  const isCheck = afterChess.inCheck();
  const afterAtt = attackersOf(afterChess, move.to, oppColor);
  const afterDef = attackersOf(afterChess, move.to, moverColor);
  const minAfterAttVal = afterAtt.length ? Math.min(...afterAtt.map((a) => attVal(a.type))) : 99;
  const movedSafeOrCheck = isCheck || afterAtt.length === 0 || (afterDef.length > 0 && minAfterAttVal >= movedVal);

  const capVal = move.captured ? (PIECE_VALUES[move.captured] || 0) : 0;
  const isWinningCapture = Boolean(move.captured) && capVal >= 3 && (afterAtt.length === 0 || capVal > moverVal);
  const hasPinnedDefender = (() => {
    if (!move.captured || afterAtt.length !== 0) return false;
    const rawNonKing = attackersOf(afterChess, move.to, oppColor, { respectPins: false })
      .some((a) => a.type !== 'k');
    if (!rawNonKing) return false;
    if (isCheck) {
      const saved = afterChess.board[move.to];
      afterChess.board[move.to] = null;
      const otherChecker = afterChess.inCheck(oppColor);
      afterChess.board[move.to] = saved;
      if (otherChecker) return false;
    }
    return true;
  })();

  const disc = detectDiscoveredAttack(afterChess, move, oppColor);
  const discTargetVal = disc ? (PIECE_VALUES[disc.target.type] || 0) : 0;
  const discSliderVal = disc ? (PIECE_VALUES[disc.slider.type] || 0) : 0;
  const discTargetPinned = (() => {
    if (!disc || disc.isCheck) return false;
    const dr = Math.sign((disc.target.sq >> 3) - (disc.slider.sq >> 3));
    const dc = Math.sign((disc.target.sq & 7) - (disc.slider.sq & 7));
    let nr = (disc.target.sq >> 3) + dr;
    let nc = (disc.target.sq & 7) + dc;
    while (inBounds(nr, nc)) {
      const p = afterChess.board[nr * 8 + nc];
      if (p) return p.color === oppColor && p.type === 'k';
      nr += dr;
      nc += dc;
    }
    return false;
  })();
  const hasDiscovered = Boolean(
    disc && (
      disc.isCheck ||
      discTargetVal > discSliderVal ||
      discTargetPinned ||
      attackersOf(afterChess, disc.target.sq, oppColor).length === 0
    )
  );
  const isStrongDiscovered = Boolean(
    disc && (
      disc.isCheck ||
      discTargetVal > discSliderVal ||
      discTargetPinned ||
      (evalCp !== null && evalCp >= 180) ||
      (evalMate !== null && evalMate > 0)
    )
  );

  // 4. Tactical motifs (fork, pin/skewer, discovered attack — including sacrificial discoveries)
  if (detectFork(afterChess, move, oppColor)) {
    return build('win_fork');
  }
  if (isWinningCapture && hasDiscovered) {
    return build('capture_discovered');
  }
  if (movedSafeOrCheck) {
    const ps = detectPinOrSkewer(afterChess, move, oppColor);
    if (ps && !(isWinningCapture && capVal >= 5)) {
      return build(ps.kind === 'skewer' ? 'tactical_skewer' : 'tactical_pin');
    }
  }
  if (hasDiscovered && (movedSafeOrCheck || isStrongDiscovered)) {
    return build('discovered_attack');
  }

  // 5. Winning capture (even if it also gives check, e.g. Qxd8+)
  if (isWinningCapture) {
    if (hasPinnedDefender) {
      return build('exploit_pinned_defender');
    }
    return build('win_material');
  }

  // 6. Forcing check
  if (isCheck) {
    return build('forcing_check');
  }

  // 7. Other captures: simplifying while ahead, free pawn, or active trade
  if (move.captured) {
    const matBefore = materialBalance(beforeChess, moverColor);
    const isAhead = (evalCp !== null && evalCp !== undefined && evalCp >= 180) || matBefore >= 2;
    if (capVal >= 3 && capVal === moverVal && afterAtt.length > 0 && isAhead) {
      return build('simplify_ahead');
    }
    if (capVal === 1 && afterAtt.length === 0) {
      if (hasPinnedDefender) {
        return build('exploit_pinned_defender');
      }
      return build('win_pawn');
    }
    if (capVal >= 3) {
      return build('trade_active');
    }
  }

  // 7. Save a threatened piece or shore up defense of another loose piece
  if (moverVal >= 3) {
    const prevAtt = attackersOf(beforeChess, move.from, oppColor);
    const prevDef = attackersOf(beforeChess, move.from, moverColor);
    const minPrevAttVal = prevAtt.length ? Math.min(...prevAtt.map((a) => attVal(a.type))) : 99;
    const wasHanging = prevAtt.length > 0 && (prevDef.length === 0 || minPrevAttVal < moverVal);
    if (wasHanging && movedSafeOrCheck) {
      return build('defend_piece');
    }
  }
  for (let sq = 0; sq < 64; sq++) {
    if (sq === move.from) continue;
    const p = beforeChess.board[sq];
    if (!p || p.color !== moverColor || p.type === 'k') continue;
    const pVal = PIECE_VALUES[p.type] || 0;
    if (pVal < 3) continue;
    const bAtt = attackersOf(beforeChess, sq, oppColor);
    if (!bAtt.length) continue;
    const bDef = attackersOf(beforeChess, sq, moverColor);
    const bMinAtt = Math.min(...bAtt.map((a) => attVal(a.type)));
    if (bDef.length === 0 || bMinAtt < pVal) {
      const aAtt = attackersOf(afterChess, sq, oppColor);
      const aDef = attackersOf(afterChess, sq, moverColor);
      if (aAtt.length === 0 || (bDef.length === 0 && aDef.length > 0 && bMinAtt >= pVal)) {
        return build('defend_piece');
      }
    }
  }

  // 8. Quiet check evasion / block
  if (beforeChess.inCheck()) {
    return build('escape_check');
  }

  // 9. Advance a passed pawn
  const toRow = move.to >> 3;
  const toCol = move.to & 7;
  if (move.piece === 'p') {
    const advanced = moverColor === 'w' ? toRow <= 3 : toRow >= 4;
    if (advanced) {
      const dr = moverColor === 'w' ? -1 : 1;
      let isPassed = true;
      for (let r = toRow + dr; inBounds(r, 0) && isPassed; r += dr) {
        for (let dc = -1; dc <= 1; dc++) {
          const nc = toCol + dc;
          if (!inBounds(r, nc)) continue;
          const p = afterChess.board[r * 8 + nc];
          if (p && p.color === oppColor && p.type === 'p') {
            isPassed = false;
            break;
          }
        }
      }
      if (isPassed) return build('advance_passed');
    }
  }

  // 10. Develop an undeveloped minor piece off the back rank
  const homeRank = moverColor === 'w' ? 7 : 0;
  if ((move.piece === 'n' || move.piece === 'b') && (move.from >> 3) === homeRank && toRow !== homeRank) {
    return build('develop_minor');
  }

  // 11. Claim an open or half-open file with a Rook / Queen
  if (move.piece === 'r' || move.piece === 'q') {
    let ownPawnOnFile = false;
    for (let r = 0; r < 8; r++) {
      const p = afterChess.board[r * 8 + toCol];
      if (p && p.color === moverColor && p.type === 'p') {
        ownPawnOnFile = true;
        break;
      }
    }
    const fromCol = move.from & 7;
    const enteredSeventh = moverColor === 'w' ? toRow <= 1 : toRow >= 6;
    if (move.piece === 'r' && !ownPawnOnFile && (fromCol !== toCol || enteredSeventh)) {
      return build('claim_open_file');
    }
    if (detectOpenFilePressure(afterChess, move, oppColor)) {
      return build('claim_open_file');
    }
  }

  // 12. Direct forcing threat against an undefended or higher-value enemy piece
  if (movedSafeOrCheck && move.piece !== 'k') {
    const attacked = squaresAttackedByPiece(afterChess, move.to);
    for (const sq of attacked) {
      const target = afterChess.board[sq];
      if (!target || target.color !== oppColor) continue;
      const tVal = PIECE_VALUES[target.type] || 0;
      if (tVal < 3) continue;
      const targetDef = attackersOf(afterChess, sq, oppColor);
      if (targetDef.length === 0 || tVal > movedVal) {
        return build('create_threat');
      }
    }
  }

  // 13. Central pawn push
  if (move.piece === 'p' && (toRow === 3 || toRow === 4) && toCol >= 2 && toCol <= 5) {
    return build('control_center');
  }

  // 14. Piece centralization toward the inner 4x4 center
  if (['n', 'b', 'q', 'k'].includes(move.piece)) {
    const centerDist = (sq) => Math.abs((sq >> 3) - 3.5) + Math.abs((sq & 7) - 3.5);
    if (toRow >= 2 && toRow <= 5 && toCol >= 2 && toCol <= 5 && centerDist(move.to) < centerDist(move.from)) {
      return build('centralize_piece');
    }
  }

  // 15. Graceful fallback — never mislead with "least active piece" during tactical punishes/captures
  const isTacticalContext =
    Boolean(isStaggered) ||
    Boolean(move.captured) ||
    (evalMate !== null && evalMate !== undefined && evalMate > 0) ||
    (evalCp !== null && evalCp !== undefined && evalCp >= 220);
  if (isTacticalContext) {
    return build('tactical_strike', true);
  }
  return build('improve_piece', true);
}

const TACTICAL_STAGGER_KEYS = new Set([
  'deliver_mate',
  'promote_pawn',
  'win_fork',
  'tactical_pin',
  'tactical_skewer',
  'capture_discovered',
  'discovered_attack',
  'win_material'
]);

/**
 * True if the boss's mistake allows a concrete tactical punish (forced mate,
 * move-1 tactical motif/hanging capture, or settled PV netting >= 2 material points),
 * filtering out quiet positional/structural trades like ...Nxe3 fxe3.
 */
export function hasTacticalStaggerPayoff(fen, rawPv = [], playerColor, { evalCp = null, evalMate = null } = {}) {
  if (evalMate !== null && evalMate !== undefined && evalMate > 0) return true;
  if (!fen || !Array.isArray(rawPv) || rawPv.length === 0) return false;

  const firstUci = rawPv[0];
  const principle = classifyMovePrinciple(fen, firstUci, { evalCp, evalMate });
  if (principle && TACTICAL_STAGGER_KEYS.has(principle.key)) {
    return true;
  }
  if (principle?.key === 'exploit_pinned_defender') {
    try {
      const sim = new Chess(fen);
      const firstMove = sim.moveUci(firstUci);
      if (firstMove?.captured && (PIECE_VALUES[firstMove.captured] || 0) >= 3) {
        return true;
      }
    } catch {
      // fall through to settled PV check
    }
  }

  try {
    const settled = settleTacticalLine(fen, rawPv, playerColor, { expectMate: false });
    if (settled.length > 0) {
      const last = settled[settled.length - 1];
      if (last.isMate || (last.matGain ?? 0) >= 2) {
        return true;
      }
    }
  } catch {
    return false;
  }
  return false;
}

/**
 * Pure Riposte evaluator shared identically by Trainer and Crypt (Seeker's Lens).
 * Awards a Riposte when the player cleanly punishes a Staggered boss:
 * - Always grants Riposte if the player played Stockfish's exact #1 bestMove (immune to horizon flicker)
 * - Grants Riposte if the player maintained a forced mate
 * - Grants Riposte if winDrop < 12% and the resulting eval stays >= +1.50
 * - Grants Riposte for a pragmatic decisive punish (>= +3.00, winDrop < 18%) that genuinely
 *   converts the boss's blunder (+16%+ win probability above pre-blunder baseline)
 */
export function evaluateRiposteEarned({
  wasBossStaggered = false,
  staggerEnabled = false,
  playedUci = null,
  prevEval = null,
  currEval = null,
  verdict = null,
  preBlunderWin = null
} = {}) {
  if (!wasBossStaggered || !staggerEnabled || !currEval || !verdict) return false;
  if (verdict.isBlunder || verdict.isPositionalSlip || verdict.isMissedWin || verdict.missedWinDetected) return false;

  const playedBestMove = Boolean(
    playedUci &&
    prevEval?.bestMove &&
    String(playedUci).toLowerCase() === String(prevEval.bestMove).toLowerCase()
  );
  if (playedBestMove) return true;

  const currMate = currEval.mate;
  if (currMate !== null && currMate !== undefined && currMate > 0) return true;

  const currCp = currEval.cp ?? 0;
  const winDrop = verdict.winDrop ?? 0;
  if (winDrop < 12 && currCp >= 150) return true;

  if (
    currCp >= 300 &&
    winDrop < 18 &&
    typeof preBlunderWin === 'number' &&
    Number.isFinite(preBlunderWin) &&
    typeof verdict.currWin === 'number' &&
    Number.isFinite(verdict.currWin) &&
    verdict.currWin - preBlunderWin >= 16
  ) {
    return true;
  }

  return false;
}

/**
 * Scan every ply in `settled` (`pv[0..N]`) to attach per-step tactical motifs,
 * local 1-ply refused-capture probes, retreat detection, and highlight targets.
 */
function annotatePunishSteps(fenAfter, settled, playerColor) {
  const oppColor = oppositeColor(playerColor);

  for (let i = 0; i < settled.length; i++) {
    const s = settled[i];
    const prevFen = i === 0 ? fenAfter : settled[i - 1].fen;
    const prevStep = i > 0 ? settled[i - 1] : null;
    const nextStep = settled[i + 1] || null;
    const prevChess = new Chess(prevFen);
    const afterChess = new Chess(s.fen);

    s.motif = 'quiet';
    s.targetSquare = null;
    s.targetPiece = null;
    s.refusedProbe = null;
    s.forkTargets = null;
    s.pinSkewer = null;
    s.discovered = null;
    s.tempoTarget = null;
    s.openFilePressure = null;
    s.damageControl = null;
    s.retreatedPiece = null;
    s.passedPawnPush = false;

    if (s.move.color === oppColor) {
      if (nextStep && nextStep.move.color === playerColor) {
        s.refusedProbe = probeRefusedCapture(s.fen, s.move, nextStep.move, playerColor);
      }

      const disc = detectDiscoveredAttack(afterChess, s.move, playerColor);
      if (disc && (disc.isCheck || (PIECE_VALUES[disc.target.type] || 0) >= 3)) {
        s.discovered = disc;
      }
      s.forkTargets = detectFork(afterChess, s.move, playerColor);
      s.pinSkewer = detectPinOrSkewer(afterChess, s.move, playerColor);
      s.tempoTarget = detectTempoAttack(afterChess, s.move, nextStep, playerColor);
      s.openFilePressure = detectOpenFilePressure(afterChess, s.move, playerColor);
      s.passedPawnPush = isDangerousPassedPawnPush(afterChess, s.move, playerColor);

      if (s.isMate) {
        s.motif = 'mate';
        const kSq = afterChess.findKing(playerColor);
        s.targetSquare = kSq >= 0 ? kSq : s.move.to;
        s.targetPiece = 'k';
      } else if (s.refusedProbe) {
        s.motif = 'poisoned';
        s.targetSquare = s.refusedProbe.lostSq ?? s.refusedProbe.targetSq ?? s.move.to;
        s.targetPiece = s.refusedProbe.lostType ?? s.refusedProbe.targetPiece;
      } else if (s.discovered?.isCheck) {
        s.motif = 'discovered';
        s.targetSquare = s.discovered.target.sq;
        s.targetPiece = s.discovered.target.type;
      } else if (s.forkTargets) {
        s.motif = 'fork';
        const mainTarget = s.forkTargets.find((t) => t.type !== 'k') || s.forkTargets[0];
        s.targetSquare = mainTarget.sq;
        s.targetPiece = mainTarget.type;
      } else if (s.pinSkewer) {
        s.motif = s.pinSkewer.kind;
        s.targetSquare = s.pinSkewer.front.sq;
        s.targetPiece = s.pinSkewer.front.type;
      } else if (s.discovered) {
        s.motif = 'discovered';
        s.targetSquare = s.discovered.target.sq;
        s.targetPiece = s.discovered.target.type;
      } else if (s.isCheck) {
        s.motif = 'check';
        const kSq = afterChess.findKing(playerColor);
        s.targetSquare = kSq >= 0 ? kSq : s.move.to;
        s.targetPiece = 'k';
      } else if (s.isCapture) {
        const isRecap = Boolean(prevStep?.isCapture && s.move.to === prevStep.move.to);
        s.motif = isRecap ? 'recapture' : 'capture';
        s.targetSquare = s.move.to;
        s.targetPiece = s.move.captured;
      } else if (s.tempoTarget) {
        s.motif = 'tempo';
        s.targetSquare = s.tempoTarget.sq;
        s.targetPiece = s.tempoTarget.type;
      } else if (s.openFilePressure) {
        s.motif = 'open_file';
        s.targetSquare = s.openFilePressure.nearKing && s.openFilePressure.kingSq !== null
          ? s.openFilePressure.kingSq
          : s.move.to;
        s.targetPiece = s.openFilePressure.nearKing ? 'k' : s.move.piece;
      }
    } else {
      // Player reply ply
      if (prevStep?.refusedProbe) {
        s.motif = 'damage_control';
        s.damageControl = prevStep.refusedProbe;
        s.targetSquare = prevStep.refusedProbe.lostSq ?? s.move.to;
        s.targetPiece = prevStep.refusedProbe.lostType ?? s.move.piece;
      } else if (s.isCapture && prevStep?.isCapture && s.move.to === prevStep.move.to) {
        s.motif = 'recapture';
        s.targetSquare = s.move.to;
        s.targetPiece = s.move.captured;
      } else if (s.isCapture) {
        s.motif = 'capture';
        s.targetSquare = s.move.to;
        s.targetPiece = s.move.captured;
      } else if (s.isCheck) {
        s.motif = 'check';
      } else if (detectRetreatUnderAttack(prevChess, afterChess, s.move, playerColor)) {
        s.motif = 'retreat';
        s.retreatedPiece = s.move.piece;
        s.targetSquare = s.move.to;
        s.targetPiece = s.move.piece;
      }
    }
  }
}

/**
 * Scan settled[0..3] for concrete positional / initiative themes:
 * chased Queen/Rook with tempo, open file toward King, exposed King under check, or passed pawn.
 */
function detectPositionalInitiative(afterChess, settled, playerColor) {
  const oppColor = oppositeColor(playerColor);
  const window = settled.slice(0, 4);
  let chasedPiece = null;
  let openFile = null;
  let kingExposed = false;
  let passedPawn = false;

  for (const s of window) {
    if (s.move.color === playerColor && s.motif === 'retreat' && (s.retreatedPiece === 'q' || s.retreatedPiece === 'r')) {
      if (!chasedPiece || (PIECE_VALUES[s.retreatedPiece] > PIECE_VALUES[chasedPiece])) {
        chasedPiece = s.retreatedPiece;
      }
    }
    if (s.move.color === oppColor) {
      if (s.tempoTarget && (s.tempoTarget.type === 'q' || s.tempoTarget.type === 'r')) {
        if (!chasedPiece || (PIECE_VALUES[s.tempoTarget.type] > PIECE_VALUES[chasedPiece])) {
          chasedPiece = s.tempoTarget.type;
        }
      }
      if (s.openFilePressure && (!openFile || (s.openFilePressure.nearKing && !openFile.nearKing))) {
        openFile = s.openFilePressure;
      }
      if (s.isCheck) {
        const kSq = afterChess.findKing(playerColor);
        const kCol = kSq >= 0 ? (kSq & 7) : -1;
        const kRow = kSq >= 0 ? (kSq >> 3) : -1;
        const homeRow = playerColor === 'w' ? 7 : 0;
        const uncastledCenter = kRow === homeRow && kCol >= 3 && kCol <= 5;
        const shieldRow = playerColor === 'w' ? 6 : 1;
        let shield = 0;
        if (kSq >= 0) {
          for (let dc = -1; dc <= 1; dc++) {
            const nc = kCol + dc;
            if (!inBounds(shieldRow, nc)) continue;
            const p = afterChess.board[shieldRow * 8 + nc];
            if (p && p.color === playerColor && p.type === 'p') shield++;
          }
        }
        if (uncastledCenter || shield <= 1) kingExposed = true;
      }
      if (s.passedPawnPush) passedPawn = true;
    }
  }

  return { chasedPiece, openFile, kingExposed, passedPawn };
}

/**
 * Determine whether `settled` is a genuine multi-move tactic (not a trivial 1-move hang)
 * and compute the step index (into `buildPunishSteps` steps array, offset +2) of its payoff beat.
 */
function classifyMultiMoveTactic(settled, playerColor) {
  if (!settled || settled.length < 2) {
    return { isMultiMoveTactic: false, payoffStepIndex: settled?.length ? 2 : 1 };
  }
  const oppColor = oppositeColor(playerColor);
  const pv0 = settled[0];
  const pv1 = settled[1] || null;

  const hasPoisoned = settled.some((s) => Boolean(s.refusedProbe));
  const equalRecaptureOnPv1 = Boolean(
    pv0.isCapture &&
    pv1 &&
    pv1.isCapture &&
    pv1.move.to === pv0.move.to &&
    pv1.matGain <= 1
  );

  const baseGain = Math.max(0, pv1 ? pv1.matGain : pv0.matGain);
  const laterOppSteps = settled.slice(2).filter((s) => s.move.color === oppColor);
  const hasLaterRealMotif = laterOppSteps.some((s) =>
    s.isMate ||
    s.isPromo ||
    Boolean(s.refusedProbe) ||
    ['fork', 'pin', 'skewer', 'discovered'].includes(s.motif) ||
    (s.isCapture && s.matGain - baseGain >= 3)
  );
  const hasLaterDecisiveMotif = hasLaterRealMotif || laterOppSteps.some((s) =>
    ['open_file', 'tempo'].includes(s.motif) ||
    (s.isCheck && (s.matGain > pv0.matGain || pv0.matGain <= 0)) ||
    (s.isCapture && s.matGain > baseGain)
  );

  // Trivial 1-move uncompensated hang: pv[0] immediately wins >= 2 pts cleanly without
  // being recaptured for equality, without a poisoned-recapture trap, and without a new major tactical payoff later.
  const immediateUncompensatedHang = Boolean(
    pv0.isCapture &&
    !pv0.isMate &&
    !pv0.refusedProbe &&
    !equalRecaptureOnPv1 &&
    pv0.matGain >= 2 &&
    (!pv1 || pv1.matGain >= 2) &&
    !hasLaterRealMotif
  );

  const isMultiMoveTactic = Boolean(
    !immediateUncompensatedHang && (
      hasPoisoned ||
      hasLaterDecisiveMotif ||
      (!pv0.isCapture && settled.length >= 3) ||
      (equalRecaptureOnPv1 && settled.length >= 3) ||
      (pv0.isCheck && settled.length >= 3)
    )
  );

  // Pick the decisive payoff step index (in buildPunishSteps, settled[k] is at step index k + 2)
  let bestK = settled.length - 1;
  if (isMultiMoveTactic) {
    for (let k = settled.length - 1; k >= 0; k--) {
      const s = settled[k];
      if (s.move.color !== oppColor) continue;
      if (
        s.isMate ||
        s.isPromo ||
        s.refusedProbe ||
        ['fork', 'pin', 'skewer', 'discovered', 'capture', 'recapture', 'check', 'open_file', 'tempo'].includes(s.motif)
      ) {
        bestK = k;
        break;
      }
    }
  } else {
    bestK = 0;
  }

  return {
    isMultiMoveTactic,
    payoffStepIndex: bestK + 2
  };
}

/**
 * Build gold replay steps for a winning `missedBestPv` starting from `fenBefore`.
 * Step 0: Before move (gold arrow for best0)
 * Step 1..K: Each move in the settled winning sequence.
 */
function buildBestLineSteps({
  fenBefore,
  settledBest,
  playerColor,
  bestLabel,
  bestPrincipleTag = null,
  verdict,
  simple = false,
  locale = 'en'
}) {
  const pl = locale === 'pl';
  const oppColor = oppositeColor(playerColor);
  const steps = [];
  const best0 = settledBest[0]?.move || null;
  const totalGain = settledBest.length ? settledBest[settledBest.length - 1].matGain : 0;

  const step0Arrows = [];
  if (best0) {
    step0Arrows.push({ from: best0.fromAlg, to: best0.toAlg, kind: 'best' });
  }
  const prevEval = verdict && (verdict.prevCp !== undefined || verdict.prevMate !== undefined)
    ? { cp: verdict.prevCp ?? null, mate: verdict.prevMate ?? null }
    : null;
  const bestWithTag = bestLabel
    ? (bestPrincipleTag ? `${bestLabel} · ${bestPrincipleTag}` : bestLabel)
    : null;
  steps.push({
    index: 0,
    kind: 'before',
    chipLabel: pl ? 'Przed' : 'Before',
    caption: simple
      ? (pl
        ? (best0
          ? (bestPrincipleTag
            ? `Przed Twoim ruchem · Złota strzałka: ${bestPrincipleTag}`
            : 'Przed Twoim ruchem · Złota strzałka pokazuje wygrywający ruch')
          : 'Pozycja przed Twoim ruchem')
        : (best0
          ? (bestPrincipleTag
            ? `Before your move · Gold arrow: ${bestPrincipleTag}`
            : 'Before your move · Gold arrow shows the winning move')
          : 'Position before your move'))
      : (pl
        ? (bestWithTag ? `Przed Twoim ruchem · Najlepszy: ${bestWithTag}` : 'Pozycja przed Twoim ruchem')
        : (bestWithTag ? `Before your move · Best: ${bestWithTag}` : 'Position before your move')),
    fen: fenBefore,
    move: null,
    lastMove: null,
    arrows: step0Arrows,
    highlights: [],
    evalPlayer: prevEval
  });

  for (let i = 0; i < settledBest.length; i++) {
    const s = settledBest[i];
    const next = settledBest[i + 1] || null;
    const isLast = i === settledBest.length - 1;
    const moveText = formatMoveLabel(s.moveNumber, s.move.color, s.move.san);
    const arrows = [];
    if (next) {
      arrows.push({
        from: next.move.fromAlg,
        to: next.move.toAlg,
        kind: next.move.color === playerColor ? 'best' : 'threat'
      });
    }

    const highlights = [];
    if (s.isMate) {
      const kSq = new Chess(s.fen).findKing(oppColor);
      if (kSq >= 0) highlights.push({ sq: kSq, kind: 'target' });
    } else if (s.isCapture && s.move.color === playerColor) {
      highlights.push({ sq: s.move.to, kind: 'defender' });
    }

    let caption;
    if (simple) {
      const isPlayer = s.move.color === playerColor;
      const clause = simpleMoveClause(s.move, { isPlayer, pastTense: false, locale });
      if (pl) {
        caption = `Krok ${i + 1}/${settledBest.length} · ${clause}`;
        if (s.isMate) {
          caption = isPlayer ? 'Dajesz mata!' : 'Boss daje mata!';
        } else if (isLast && totalGain >= 2) {
          caption = `Krok ${i + 1}/${settledBest.length} · ${clause} (zdobywasz materiał)`;
        } else if (isLast && verdict?.missedMateIn) {
          caption = `Krok ${i + 1}/${settledBest.length} · Wymuszony mat nieunikniony`;
        }
      } else {
        caption = `Step ${i + 1}/${settledBest.length} · ${clause}`;
        if (s.isMate) {
          caption = isPlayer ? 'You deliver checkmate!' : 'Boss delivers checkmate!';
        } else if (isLast && totalGain >= 2) {
          caption = `Step ${i + 1}/${settledBest.length} · ${clause} (wins material)`;
        } else if (isLast && verdict?.missedMateIn) {
          caption = `Step ${i + 1}/${settledBest.length} · Forced checkmate unavoidable`;
        }
      }
    } else if (pl) {
      caption = `Wygrywająca linia ${i + 1}/${settledBest.length} · ${moveText}`;
      if (s.isMate) {
        caption = `${moveText} — Mat!`;
      } else if (isLast && totalGain >= 2) {
        caption = `${moveText} · Zdobywa +${totalGain} pkt materiału`;
      } else if (isLast && verdict?.missedMateIn) {
        caption = `${moveText} · Wymuszony mat nieunikniony`;
      }
    } else {
      caption = `Winning line ${i + 1}/${settledBest.length} · ${moveText}`;
      if (s.isMate) {
        caption = `${moveText} — Checkmate!`;
      } else if (isLast && totalGain >= 2) {
        caption = `${moveText} · Wins +${totalGain} pts of material`;
      } else if (isLast && verdict?.missedMateIn) {
        caption = `${moveText} · Forced mate unavoidable`;
      }
    }

    steps.push({
      index: i + 1,
      kind: s.move.color === playerColor ? 'best' : 'reply',
      chipLabel: simple
        ? (pl ? (i === 0 ? 'Najlepszy' : `Krok ${i + 1}`) : (i === 0 ? 'Best move' : `Step ${i + 1}`))
        : formatChipMove(s.moveNumber, s.move.color, s.move.san),
      caption,
      fen: s.fen,
      move: s.move,
      lastMove: { from: s.move.from, to: s.move.to },
      arrows,
      highlights,
      evalPlayer: prevEval
    });
  }

  return steps;
}

/**
 * Build punishment replay steps starting from `fenBefore` -> `playedMove` -> `settledPunish`.
 */
function buildPunishSteps({
  fenBefore,
  fenAfter,
  playedMove,
  settledPunish,
  playerColor,
  bestUci,
  bestLabel,
  bestPrincipleTag = null,
  defenderCue,
  totalMatSwing,
  verdict,
  isMissedWinView = false,
  isMultiMoveTactic = false,
  simple = false,
  locale = 'en'
}) {
  const pl = locale === 'pl';
  const oppColor = oppositeColor(playerColor);
  const pv0Step = settledPunish[0] || null;
  const pv0 = pv0Step?.move || null;
  const pv0Label = pv0Step ? formatMoveLabel(pv0Step.moveNumber, oppColor, pv0.san) : null;
  const pv2Step = settledPunish[2] && settledPunish[2].move.color === oppColor ? settledPunish[2] : null;
  const pv2Label = pv2Step ? formatMoveLabel(pv2Step.moveNumber, oppColor, pv2Step.move.san) : null;
  const blunderAllowsLabel = (pv0Label && pv2Label && !pv0.captured) ? `${pv0Label}, ${pv2Label}` : pv0Label;
  const steps = [];

  const step0Arrows = [];
  if (bestUci && bestUci.length >= 4 && bestUci !== playedMove.uci) {
    step0Arrows.push({ from: bestUci.slice(0, 2), to: bestUci.slice(2, 4), kind: 'best' });
  }
  const prevEval = verdict && (verdict.prevCp !== undefined || verdict.prevMate !== undefined)
    ? { cp: verdict.prevCp ?? null, mate: verdict.prevMate ?? null }
    : null;
  const currEval = verdict && (verdict.currCp !== undefined || verdict.currMate !== undefined)
    ? { cp: verdict.currCp ?? null, mate: verdict.currMate ?? null }
    : null;

  const bestWithTag = bestLabel
    ? (bestPrincipleTag ? `${bestLabel} · ${bestPrincipleTag}` : bestLabel)
    : null;
  steps.push({
    index: 0,
    kind: 'before',
    chipLabel: pl ? 'Przed' : 'Before',
    caption: simple
      ? (pl
        ? (step0Arrows.length
          ? (bestPrincipleTag
            ? `Przed Twoim ruchem · Złota strzałka: ${bestPrincipleTag}`
            : 'Przed Twoim ruchem · Złota strzałka pokazuje lepszy ruch')
          : 'Pozycja przed Twoim ruchem')
        : (step0Arrows.length
          ? (bestPrincipleTag
            ? `Before your move · Gold arrow: ${bestPrincipleTag}`
            : 'Before your move · Gold arrow shows a better move')
          : 'Position before your move'))
      : (pl
        ? (bestWithTag ? `Przed Twoim ruchem · Najlepszy: ${bestWithTag}` : 'Pozycja przed Twoim ruchem')
        : (bestWithTag ? `Before your move · Best: ${bestWithTag}` : 'Position before your move')),
    fen: fenBefore,
    move: null,
    lastMove: null,
    arrows: step0Arrows,
    highlights: [],
    evalPlayer: prevEval
  });

  const step1Arrows = [];
  const step1Highlights = [
    { sq: playedMove.from, kind: 'blunder' },
    { sq: playedMove.to, kind: 'blunder' }
  ];
  if (defenderCue) {
    step1Arrows.push({
      from: sqToAlgebraic(defenderCue.fromSq),
      to: sqToAlgebraic(defenderCue.toSq),
      kind: 'blocked'
    });
    step1Highlights.push({ sq: defenderCue.defenderSq, kind: 'defender' });
    step1Highlights.push({ sq: defenderCue.targetSq, kind: 'target' });
  }
  if (pv0) {
    step1Arrows.push({
      from: pv0.fromAlg,
      to: pv0.toAlg,
      kind: isMissedWinView ? 'threat' : 'punish'
    });
  }

  steps.push({
    index: 1,
    kind: 'blunder',
    chipLabel: simple
      ? (pl
        ? (isMissedWinView ? 'Twój ruch' : 'Błąd')
        : (isMissedWinView ? 'Your move' : 'Mistake'))
      : (isMissedWinView ? `${playedMove.san}?` : `${playedMove.san}??`),
    caption: simple
      ? (pl
        ? (isMissedWinView
          ? (pv0 ? 'Twój ruch · Boss się broni (strzałka)' : 'Twój ruch')
          : isMultiMoveTactic
            ? 'Twój błąd · Zobacz sekwencję taktyczną'
            : (pv0 ? 'Twój błąd · Czerwona strzałka pokazuje karę' : 'Twój błąd'))
        : (isMissedWinView
          ? (pv0 ? 'Your move · Boss defends (arrow)' : 'Your move')
          : isMultiMoveTactic
            ? 'Your mistake · Watch the tactical sequence'
            : (pv0 ? 'Your mistake · Red arrow shows the punish' : 'Your mistake')))
      : (pl
        ? (isMissedWinView
          ? (pv0Label ? `Twój ruch · Boss utrzymuje się przez ${pv0Label}` : 'Twój ruch')
          : (blunderAllowsLabel ? `Podstawka · Pozwala na ${blunderAllowsLabel}` : 'Podstawka'))
        : (isMissedWinView
          ? (pv0Label ? `Your move · Boss holds with ${pv0Label}` : 'Your move')
          : (blunderAllowsLabel ? `Your blunder · Allows ${blunderAllowsLabel}` : 'Your blunder'))),
    fen: fenAfter,
    move: playedMove,
    lastMove: { from: playedMove.from, to: playedMove.to },
    arrows: step1Arrows,
    highlights: step1Highlights,
    evalPlayer: currEval
  });

  const totalSteps = settledPunish.length;
  for (let i = 0; i < totalSteps; i++) {
    const s = settledPunish[i];
    const prev = i > 0 ? settledPunish[i - 1] : null;
    const next = settledPunish[i + 1] || null;
    const isLast = i === totalSteps - 1;
    const isPlayer = s.move.color === playerColor;
    const stepNum = i + 1;
    const moveText = formatMoveLabel(s.moveNumber, s.move.color, s.move.san);
    const arrows = [];
    if (next) {
      arrows.push({
        from: next.move.fromAlg,
        to: next.move.toAlg,
        kind: next.move.color === oppColor ? (isMissedWinView ? 'threat' : 'punish') : 'best'
      });
    }

    const highlights = [];
    const seenSq = new Set();
    const pushHl = (sq, kind) => {
      if (sq === null || sq === undefined || sq < 0 || seenSq.has(`${sq}:${kind}`)) return;
      seenSq.add(`${sq}:${kind}`);
      highlights.push({ sq, kind });
    };

    if (s.isMate) {
      const kSq = new Chess(s.fen).findKing(isPlayer ? oppColor : playerColor);
      pushHl(kSq, 'target');
    } else if (s.motif === 'poisoned' && s.refusedProbe) {
      pushHl(s.move.to, 'defender');
      if (s.refusedProbe.lostSq !== undefined && s.refusedProbe.lostSq !== null) {
        pushHl(s.refusedProbe.lostSq, 'target');
      } else if (s.refusedProbe.pinnedSq !== undefined && s.refusedProbe.pinnedSq !== null) {
        pushHl(s.refusedProbe.pinnedSq, 'target');
      }
    } else if ((s.motif === 'pin' || s.motif === 'skewer') && s.pinSkewer) {
      pushHl(s.pinSkewer.front.sq, 'target');
      pushHl(s.pinSkewer.back.sq, 'target');
    } else if (s.motif === 'fork' && s.forkTargets) {
      for (const ft of s.forkTargets) pushHl(ft.sq, 'target');
    } else if (s.targetSquare !== null && s.targetSquare !== undefined) {
      pushHl(s.targetSquare, 'target');
    } else if (s.isCapture && !isPlayer) {
      pushHl(s.move.to, 'target');
    }

    const clause = simpleMoveClause(s.move, { isPlayer, pastTense: false, locale });
    let caption = '';

    if (s.isMate) {
      if (simple) {
        caption = pl
          ? (isPlayer ? 'Dajesz mata!' : 'Boss daje mata!')
          : (isPlayer ? 'You deliver checkmate!' : 'Boss delivers checkmate!');
      } else {
        caption = pl ? `${moveText} — Mat!` : `${moveText} — Checkmate!`;
      }
    } else if (!isPlayer && s.motif === 'poisoned' && s.refusedProbe) {
      const p = s.refusedProbe;
      if (p.kind === 'recapture_loses_piece') {
        if (simple) {
          caption = pl
            ? `Krok ${stepNum}/${totalSteps} · ${clause} — odbicie traci ${yourPiecePl(p.lostType, 'acc')}`
            : `Step ${stepNum}/${totalSteps} · ${clause} — taking back loses your ${pieceName(p.lostType, 'en')}`;
        } else {
          caption = pl
            ? `${moveText}! — bicie (${p.naiveLabel}?) traci ${pieceForm(p.lostType, 'acc', 'pl')} po ${p.punishLabel}`
            : `${moveText}! — taking (${p.naiveLabel}?) loses your ${pieceTitle(p.lostType, 'en')} to ${p.punishLabel}`;
        }
      } else if (p.kind === 'recapture_mate') {
        if (simple) {
          caption = pl
            ? `Krok ${stepNum}/${totalSteps} · ${clause} — odbicie kończy się matem`
            : `Step ${stepNum}/${totalSteps} · ${clause} — taking back allows checkmate`;
        } else {
          caption = pl
            ? `${moveText}! — bicie (${p.naiveLabel}?) kończy się matem (${p.punishLabel})`
            : `${moveText}! — taking (${p.naiveLabel}?) allows checkmate (${p.punishLabel})`;
        }
      } else if (p.kind === 'pinned_recapture') {
        const pinnedAdjPl = pieceGenderPl(p.pinnedPiece) === 'f' ? 'związana' : 'związany';
        if (simple) {
          caption = pl
            ? `Krok ${stepNum}/${totalSteps} · ${clause} — ${yourPiecePl(p.pinnedPiece, 'nom')} jest ${pinnedAdjPl}`
            : `Step ${stepNum}/${totalSteps} · ${clause} — your ${pieceName(p.pinnedPiece, 'en')} is pinned`;
        } else {
          caption = pl
            ? `${moveText}! — ${yourPiecePl(p.pinnedPiece, 'nom')} jest ${pinnedAdjPl} i nie może bić`
            : `${moveText}! — your ${pieceName(p.pinnedPiece, 'en')} is pinned and cannot take`;
        }
      }
    } else if (isPlayer && s.motif === 'damage_control' && s.damageControl) {
      const dc = s.damageControl;
      if (dc.kind === 'recapture_loses_piece') {
        if (simple) {
          caption = pl
            ? `Krok ${stepNum}/${totalSteps} · Musisz ratować ${yourPiecePl(dc.lostType, 'acc')} zamiast odbijać`
            : `Step ${stepNum}/${totalSteps} · Forced to save your ${pieceName(dc.lostType, 'en')} instead of taking`;
        } else {
          caption = pl
            ? `${moveText} — musisz ratować ${pieceForm(dc.lostType, 'acc', 'pl')} zamiast bić ${pieceForm(dc.targetPiece, 'acc', 'pl')}`
            : `${moveText} — forced to save your ${pieceTitle(dc.lostType, 'en')} instead of taking`;
        }
      } else if (dc.kind === 'recapture_mate') {
        if (simple) {
          caption = pl
            ? `Krok ${stepNum}/${totalSteps} · Musisz bronić mata zamiast odbijać`
            : `Step ${stepNum}/${totalSteps} · Forced to stop checkmate instead of taking`;
        } else {
          caption = pl
            ? `${moveText} — musisz bronić mata zamiast bić ${pieceForm(dc.targetPiece, 'acc', 'pl')}`
            : `${moveText} — forced to defend checkmate instead of taking`;
        }
      } else if (dc.kind === 'pinned_recapture') {
        const pinnedAdjPl = pieceGenderPl(dc.pinnedPiece) === 'f' ? 'związana' : 'związany';
        if (simple) {
          caption = pl
            ? `Krok ${stepNum}/${totalSteps} · Nie możesz odbić — ${yourPiecePl(dc.pinnedPiece, 'nom')} jest ${pinnedAdjPl}`
            : `Step ${stepNum}/${totalSteps} · Can't take back because your ${pieceName(dc.pinnedPiece, 'en')} is pinned`;
        } else {
          caption = pl
            ? `${moveText} — nie możesz odbić, bo ${yourPiecePl(dc.pinnedPiece, 'nom')} jest ${pinnedAdjPl}`
            : `${moveText} — cannot recapture because your ${pieceName(dc.pinnedPiece, 'en')} is pinned`;
        }
      }
    } else if (!isPlayer && s.motif === 'fork' && s.forkTargets) {
      const [t1, t2] = s.forkTargets;
      if (simple) {
        caption = pl
          ? `Krok ${stepNum}/${totalSteps} · Boss robi widełki na ${yourPiecePl(t1.type, 'acc')} i ${pieceForm(t2.type, 'acc', 'pl')}`
          : `Step ${stepNum}/${totalSteps} · Boss forks your ${pieceName(t1.type, 'en')} and ${pieceName(t2.type, 'en')}`;
      } else {
        caption = pl
          ? `${moveText}! — widełki na ${yourPiecePl(t1.type, 'acc')} i ${pieceForm(t2.type, 'acc', 'pl')}`
          : `${moveText}! — forks your ${pieceName(t1.type, 'en')} and ${pieceName(t2.type, 'en')}`;
      }
    } else if (!isPlayer && s.motif === 'pin' && s.pinSkewer) {
      const ps = s.pinSkewer;
      if (simple) {
        caption = pl
          ? `Krok ${stepNum}/${totalSteps} · Boss wiąże ${yourPiecePl(ps.front.type, 'acc')} ${withPieceInsPl(ps.back.type)}`
          : `Step ${stepNum}/${totalSteps} · Boss pins your ${pieceName(ps.front.type, 'en')} to your ${pieceName(ps.back.type, 'en')}`;
      } else {
        caption = pl
          ? `${moveText}! — wiąże ${yourPiecePl(ps.front.type, 'acc')} (${sqToAlgebraic(ps.front.sq)}) ${withPieceInsPl(ps.back.type)}`
          : `${moveText}! — pins your ${pieceName(ps.front.type, 'en')} (${sqToAlgebraic(ps.front.sq)}) to your ${pieceName(ps.back.type, 'en')}`;
      }
    } else if (!isPlayer && s.motif === 'skewer' && s.pinSkewer) {
      const ps = s.pinSkewer;
      if (simple) {
        caption = pl
          ? `Krok ${stepNum}/${totalSteps} · Boss wbija szpilę na ${yourPiecePl(ps.front.type, 'acc')} i ${pieceForm(ps.back.type, 'acc', 'pl')}`
          : `Step ${stepNum}/${totalSteps} · Boss skewers your ${pieceName(ps.front.type, 'en')} and ${pieceName(ps.back.type, 'en')}`;
      } else {
        caption = pl
          ? `${moveText}! — szpila na ${yourPiecePl(ps.front.type, 'acc')} i ${pieceForm(ps.back.type, 'acc', 'pl')}`
          : `${moveText}! — skewers your ${pieceName(ps.front.type, 'en')} and ${pieceName(ps.back.type, 'en')}`;
      }
    } else if (!isPlayer && s.motif === 'discovered' && s.discovered) {
      const d = s.discovered;
      if (simple) {
        caption = pl
          ? (d.isCheck ? `Krok ${stepNum}/${totalSteps} · Boss odsłania szacha` : `Krok ${stepNum}/${totalSteps} · Boss odsłania atak na ${yourPiecePl(d.target.type, 'acc')}`)
          : (d.isCheck ? `Step ${stepNum}/${totalSteps} · Boss unleashes a discovered check` : `Step ${stepNum}/${totalSteps} · Boss uncovers an attack on your ${pieceName(d.target.type, 'en')}`);
      } else {
        caption = pl
          ? (d.isCheck ? `${moveText}! — szach z odsłony` : `${moveText}! — atak z odsłony na ${yourPiecePl(d.target.type, 'acc')}`)
          : (d.isCheck ? `${moveText}! — discovered check` : `${moveText}! — discovered attack on your ${pieceName(d.target.type, 'en')}`);
      }
    } else if (!isPlayer && s.motif === 'tempo' && s.tempoTarget) {
      const tt = s.tempoTarget;
      if (simple) {
        caption = pl
          ? `Krok ${stepNum}/${totalSteps} · Boss atakuje ${yourPiecePl(tt.type, 'acc')} z tempem`
          : `Step ${stepNum}/${totalSteps} · Boss chases your ${pieceName(tt.type, 'en')} with tempo`;
      } else {
        caption = pl
          ? `${moveText} — atakuje ${yourPiecePl(tt.type, 'acc')} z tempem`
          : `${moveText} — chases your ${pieceName(tt.type, 'en')} with tempo`;
      }
    } else if (!isPlayer && s.motif === 'open_file' && s.openFilePressure) {
      const ofp = s.openFilePressure;
      if (simple) {
        caption = pl
          ? (ofp.nearKing ? `Krok ${stepNum}/${totalSteps} · Boss zajmuje otwartą linię na Twojego króla` : `Krok ${stepNum}/${totalSteps} · Boss zajmuje otwartą linię ataku`)
          : (ofp.nearKing ? `Step ${stepNum}/${totalSteps} · Boss seizes an open line aimed at your king` : `Step ${stepNum}/${totalSteps} · Boss seizes an open attack line`);
      } else {
        caption = pl
          ? (ofp.nearKing ? `${moveText} — zajmuje otwartą linię ${ofp.fileChar} wprost na króla` : `${moveText} — zajmuje otwartą linię ${ofp.fileChar}`)
          : (ofp.nearKing ? `${moveText} — seizes the open ${ofp.fileChar}-file aimed at your king` : `${moveText} — seizes the open ${ofp.fileChar}-file`);
      }
    } else if (isPlayer && s.motif === 'retreat' && s.retreatedPiece) {
      const rp = s.retreatedPiece;
      const forcedPl = pieceGenderPl(rp) === 'f' ? 'zmuszona' : 'zmuszony';
      if (simple) {
        caption = pl
          ? `Krok ${stepNum}/${totalSteps} · ${yourPiecePl(rp, 'nom')} musi się wycofać`
          : `Step ${stepNum}/${totalSteps} · Your ${pieceName(rp, 'en')} is forced to retreat`;
      } else {
        caption = pl
          ? `${moveText} — ${pieceForm(rp, 'nom', 'pl')} ${forcedPl} do odwrotu`
          : `${moveText} — ${pieceTitle(rp, 'en')} forced to retreat`;
      }
    } else if (isPlayer && prev?.isCheck) {
      if (simple) {
        caption = pl
          ? `Krok ${stepNum}/${totalSteps} · Musisz uciec spod szacha`
          : `Step ${stepNum}/${totalSteps} · Forced to escape check`;
      } else {
        caption = pl
          ? `${moveText} — wymuszona ucieczka spod szacha`
          : `${moveText} — forced to escape check`;
      }
    } else if (!isPlayer && s.isCheck) {
      if (simple) {
        caption = pl
          ? `Krok ${stepNum}/${totalSteps} · ${clause} z szachem`
          : `Step ${stepNum}/${totalSteps} · ${clause} with check`;
      } else {
        caption = pl
          ? `${moveText} — szach, wymusza odpowiedź`
          : `${moveText} — check, forces a reply`;
      }
    } else if (isPlayer && s.motif === 'recapture') {
      if (simple) {
        caption = pl
          ? `Krok ${stepNum}/${totalSteps} · Odbijasz`
          : `Step ${stepNum}/${totalSteps} · You recapture`;
      } else {
        caption = pl
          ? `${moveText} — odbijasz`
          : `${moveText} — you recapture`;
      }
    } else if (!isPlayer && (s.motif === 'capture' || s.motif === 'recapture') && s.move.captured) {
      const cap = s.move.captured;
      if (simple) {
        if (isLast && totalMatSwing <= -2) {
          caption = pl
            ? `Krok ${stepNum}/${totalSteps} · ${clause} (tracisz materiał)`
            : `Step ${stepNum}/${totalSteps} · ${clause} (you lose material)`;
        } else {
          caption = pl
            ? `Krok ${stepNum}/${totalSteps} · ${clause}`
            : `Step ${stepNum}/${totalSteps} · ${clause}`;
        }
      } else if (isLast && totalMatSwing <= -2) {
        caption = pl
          ? `${moveText} — bije ${yourPiecePl(cap, 'acc')} (strata ${Math.abs(totalMatSwing)} pkt)`
          : `${moveText} — wins your ${pieceName(cap, 'en')} (down ${Math.abs(totalMatSwing)} pts)`;
      } else {
        caption = pl
          ? `${moveText} — ${s.motif === 'recapture' ? 'odbija' : 'bije'} ${yourPiecePl(cap, 'acc')}`
          : `${moveText} — ${s.motif === 'recapture' ? 'recaptures' : 'captures'} your ${pieceName(cap, 'en')}`;
      }
    }

    // Honest default fallback if no specific motif fired
    if (!caption) {
      if (simple) {
        if (pl) {
          caption = `Krok ${stepNum}/${totalSteps} · ${clause}`;
          if (isLast && totalMatSwing <= -2) {
            caption = `Krok ${stepNum}/${totalSteps} · ${clause} (tracisz materiał)`;
          } else if (isLast && verdict?.reason === 'mate' && verdict?.mateIn) {
            caption = `Krok ${stepNum}/${totalSteps} · Wymuszony mat nieunikniony`;
          }
        } else {
          caption = `Step ${stepNum}/${totalSteps} · ${clause}`;
          if (isLast && totalMatSwing <= -2) {
            caption = `Step ${stepNum}/${totalSteps} · ${clause} (you lose material)`;
          } else if (isLast && verdict?.reason === 'mate' && verdict?.mateIn) {
            caption = `Step ${stepNum}/${totalSteps} · Forced checkmate unavoidable`;
          }
        }
      } else if (pl) {
        caption = isMissedWinView
          ? `Kontynuacja ${stepNum}/${totalSteps} · ${moveText}`
          : `Kara ${stepNum}/${totalSteps} · ${moveText}`;
        if (isLast && totalMatSwing <= -2) {
          caption = `${moveText} · Strata ${Math.abs(totalMatSwing)} pkt materiału`;
        } else if (isLast && verdict?.reason === 'mate' && verdict?.mateIn) {
          caption = `${moveText} · Wymuszony mat nieunikniony`;
        }
      } else {
        caption = isMissedWinView
          ? `Continuation ${stepNum}/${totalSteps} · ${moveText}`
          : `Punishment ${stepNum}/${totalSteps} · ${moveText}`;
        if (isLast && totalMatSwing <= -2) {
          caption = `${moveText} · Down ${Math.abs(totalMatSwing)} pts of material`;
        } else if (isLast && verdict?.reason === 'mate' && verdict?.mateIn) {
          caption = `${moveText} · Forced mate unavoidable`;
        }
      }
    }

    steps.push({
      index: i + 2,
      kind: 'punish',
      motif: s.motif || 'quiet',
      targetSquare: s.targetSquare ?? null,
      targetPiece: s.targetPiece ?? null,
      chipLabel: simple
        ? (pl ? `Krok ${stepNum}` : `Step ${stepNum}`)
        : formatChipMove(s.moveNumber, s.move.color, s.move.san),
      caption,
      fen: s.fen,
      move: s.move,
      lastMove: { from: s.move.from, to: s.move.to },
      arrows,
      highlights,
      evalPlayer: currEval
    });
  }

  return steps;
}

/**
 * Analyze a Missed Win / Missed Mate deterministically by inspecting `missedBestPv`
 * from `fenBefore`, producing a gold winning-line replay + optional comparison view.
 */
export function analyzeMissedWin({
  fenBefore,
  fenAfter,
  playedMove,
  moveNumber,
  verdict,
  missedBestPv = [],
  punishPv = [],
  pgn = '',
  bossName = 'Boss',
  bossElo = 1000,
  displayMode = 'standard',
  locale = null
}) {
  const loc = resolveLoc(locale);
  const pl = loc === 'pl';
  const simple = displayMode === 'simple';
  const playerColor = playedMove.color;
  const oppColor = oppositeColor(playerColor);
  const beforeChess = new Chess(fenBefore);

  const effectiveBestPv = missedBestPv.length ? missedBestPv : (verdict?.missedBestPv || []);
  const effectivePunishPv = punishPv.length ? punishPv : (verdict?.punishPv || []);

  const expectMate = Boolean(verdict?.prevMate !== null && verdict?.prevMate > 0);
  const settledBest = settleTacticalLine(fenBefore, effectiveBestPv, playerColor, { expectMate });
  const settledPunish = settleTacticalLine(fenAfter, effectivePunishPv, oppColor, { expectMate: false });

  const bestUci = verdict?.missedBestUci || effectiveBestPv[0] || null;
  const bestSan = bestUci ? beforeChess.uciToSan(bestUci) : null;
  const moveLabel = formatMoveLabel(moveNumber, playerColor, playedMove.san);
  const bestLabel = bestSan ? formatMoveLabel(moveNumber, playerColor, bestSan) : null;
  const bestPrinciple = bestUci
    ? classifyMovePrinciple(fenBefore, bestUci, {
      evalCp: verdict?.prevCp ?? null,
      evalMate: verdict?.prevMate ?? null,
      locale: loc
    })
    : null;
  const bestPrincipleTag = bestPrinciple && !bestPrinciple.isFallback ? bestPrinciple.shortTag : null;
  const actor = movedPieceActor(playedMove, loc);

  const bestMatGain = settledBest.length ? settledBest[settledBest.length - 1].matGain : 0;
  const biggestWon = findBiggestCapturedPiece(settledBest, playerColor);
  const wonSuffix = pl
    ? (biggestWon && biggestWon.val >= 3
      ? ` (zdobywa ${pieceForm(biggestWon.type, 'acc', 'pl')})`
      : bestMatGain >= 2
        ? ` (+${bestMatGain} pkt)`
        : '')
    : (biggestWon && biggestWon.val >= 3
      ? ` (wins ${pieceName(biggestWon.type, 'en')})`
      : bestMatGain >= 2
        ? ` (+${bestMatGain} pts)`
        : '');

  let motif = 'missed_win';
  let headline = '';
  let simpleHeadline = '';

  // 1. Missed Forced Mate / Back-rank Mate
  if (expectMate || (settledBest.length > 0 && settledBest[settledBest.length - 1].isMate)) {
    motif = 'missed_mate';
    const mateIn = verdict?.missedMateIn || verdict?.prevMate || Math.ceil(settledBest.length / 2);
    const isBackRank = detectBackRankMate(settledBest, oppColor);
    if (pl) {
      const matePhrase = isBackRank ? `mata na ostatniej linii w ${mateIn}` : `wymuszonego mata w ${mateIn}`;
      headline = bestLabel
        ? `${moveLabel} — przeoczono ${matePhrase} (${bestLabel})`
        : `${moveLabel} — przeoczono ${matePhrase}`;
      const goldSuffix = settledBest[0]?.move ? ' — złota strzałka pokazuje wygrywający ruch' : '';
      simpleHeadline = `${actor.text} ${verbPl(actor, 'przeoczył', 'przeoczyła')} ${matePhrase}${goldSuffix}`;
    } else {
      const matePhrase = isBackRank ? `back-rank mate in ${mateIn}` : `forced mate in ${mateIn}`;
      headline = bestLabel
        ? `${moveLabel} missed ${matePhrase} (${bestLabel})`
        : `${moveLabel} missed ${matePhrase}`;
      const goldSuffix = settledBest[0]?.move ? ' — gold arrow shows the winning move' : '';
      simpleHeadline = isBackRank
        ? `${actor.text} missed a back-rank checkmate in ${mateIn}${goldSuffix}`
        : `${actor.text} missed a forced checkmate in ${mateIn}${goldSuffix}`;
    }
  }

  // 2. Missed Fork (check ply 0 AND ply 2 — catches setup checks like 8. Qh5+ g6 9. Qxe5+!)
  if (!headline && bestLabel) {
    for (const idx of [0, 2]) {
      const s = settledBest[idx];
      if (!s || s.move.color !== playerColor) continue;
      const forkTargets = detectFork(new Chess(s.fen), s.move, oppColor);
      if (forkTargets && (bestMatGain >= 2 || s.isCheck)) {
        motif = 'missed_fork';
        const [t1, t2] = forkTargets;
        if (pl) {
          const t1Str = t1.type === 'k' ? 'króla' : `${pieceForm(t1.type, 'acc', 'pl')} na ${sqToAlgebraic(t1.sq)}`;
          const t2Str = t2.type === 'k' ? 'króla' : `${pieceForm(t2.type, 'acc', 'pl')} na ${sqToAlgebraic(t2.sq)}`;
          headline = `${moveLabel} — przeoczono ${bestLabel}: widełki na ${t1Str} i ${t2Str}${wonSuffix}`;
          simpleHeadline = `${actor.text} ${verbPl(actor, 'przeoczył', 'przeoczyła')} widełki na ${pieceForm(t1.type, 'acc', 'pl')} i ${pieceForm(t2.type, 'acc', 'pl')} rywala — złota strzałka pokazuje ruch`;
        } else {
          const t1Str = t1.type === 'k' ? 'king' : `${pieceName(t1.type, 'en')} on ${sqToAlgebraic(t1.sq)}`;
          const t2Str = t2.type === 'k' ? 'king' : `${pieceName(t2.type, 'en')} on ${sqToAlgebraic(t2.sq)}`;
          headline = `${moveLabel} missed ${bestLabel} — forks ${t1Str} & ${t2Str}${wonSuffix}`;
          const t1Simple = t1.type === 'k' ? 'king' : pieceName(t1.type, 'en');
          const t2Simple = t2.type === 'k' ? 'king' : pieceName(t2.type, 'en');
          simpleHeadline = `${actor.text} missed a fork on their ${t1Simple} and ${t2Simple} — gold arrow shows the move`;
        }
        break;
      }
    }
  }

  // 3. Missed Pin / Skewer (check ply 0 & ply 2)
  if (!headline && bestLabel && bestMatGain >= 2) {
    for (const idx of [0, 2]) {
      const s = settledBest[idx];
      if (!s || s.move.color !== playerColor) continue;
      const ps = detectPinOrSkewer(new Chess(s.fen), s.move, oppColor);
      if (ps) {
        motif = 'missed_pin_skewer';
        if (pl) {
          headline = ps.kind === 'pin'
            ? `${moveLabel} — przeoczono ${bestLabel}: wiąże ${pieceForm(ps.front.type, 'acc', 'pl')} ${withPieceInsPl(ps.back.type)}${wonSuffix}`
            : `${moveLabel} — przeoczono ${bestLabel}: szpila na ${pieceForm(ps.front.type, 'acc', 'pl')} i ${pieceForm(ps.back.type, 'acc', 'pl')}${wonSuffix}`;
          simpleHeadline = ps.kind === 'pin'
            ? `${actor.text} ${verbPl(actor, 'przeoczył', 'przeoczyła')} związanie ${pieceForm(ps.front.type, 'gen', 'pl')} ${withPieceInsPl(ps.back.type)} rywala — złota strzałka pokazuje ruch`
            : `${actor.text} ${verbPl(actor, 'przeoczył', 'przeoczyła')} szpilę na ${pieceForm(ps.front.type, 'acc', 'pl')} i ${pieceForm(ps.back.type, 'acc', 'pl')} rywala — złota strzałka pokazuje ruch`;
        } else {
          headline = ps.kind === 'pin'
            ? `${moveLabel} missed ${bestLabel} — pins their ${pieceName(ps.front.type, 'en')} to their ${pieceName(ps.back.type, 'en')}${wonSuffix}`
            : `${moveLabel} missed ${bestLabel} — skewers their ${pieceName(ps.front.type, 'en')} & ${pieceName(ps.back.type, 'en')}${wonSuffix}`;
          simpleHeadline = ps.kind === 'pin'
            ? `${actor.text} missed a pin on their ${pieceName(ps.front.type, 'en')} and ${pieceName(ps.back.type, 'en')} — gold arrow shows the move`
            : `${actor.text} missed a skewer on their ${pieceName(ps.front.type, 'en')} and ${pieceName(ps.back.type, 'en')} — gold arrow shows the move`;
        }
        break;
      }
    }
  }

  // 4. Missed Discovered Attack / Check
  if (!headline && bestLabel && settledBest[0]) {
    const s0 = settledBest[0];
    const disc = detectDiscoveredAttack(new Chess(s0.fen), s0.move, oppColor);
    if (disc && (disc.isCheck || bestMatGain >= 2)) {
      motif = 'missed_discovered';
      if (pl) {
        headline = disc.isCheck
          ? `${moveLabel} — przeoczono ${bestLabel}: szach z odsłony${wonSuffix}`
          : `${moveLabel} — przeoczono ${bestLabel}: atak z odsłony na ${sqToAlgebraic(disc.target.sq)}${wonSuffix}`;
        simpleHeadline = disc.isCheck
          ? `${actor.text} ${verbPl(actor, 'przeoczył', 'przeoczyła')} szach z odsłony — złota strzałka pokazuje ruch`
          : `${actor.text} ${verbPl(actor, 'przeoczył', 'przeoczyła')} ukryty atak na ${pieceForm(disc.target.type, 'acc', 'pl')} rywala — złota strzałka pokazuje ruch`;
      } else {
        headline = disc.isCheck
          ? `${moveLabel} missed ${bestLabel} — discovered check${wonSuffix}`
          : `${moveLabel} missed ${bestLabel} — discovered attack on ${sqToAlgebraic(disc.target.sq)}${wonSuffix}`;
        simpleHeadline = disc.isCheck
          ? `${actor.text} missed a discovered check — gold arrow shows the move`
          : `${actor.text} missed a hidden attack on their ${pieceName(disc.target.type, 'en')} — gold arrow shows the move`;
      }
    }
  }

  // 5. Missed Promotion
  if (!headline && bestLabel) {
    const promoStep = settledBest.find((s) => s.isPromo && s.move.color === playerColor);
    if (promoStep) {
      motif = 'missed_promotion';
      const pLabel = formatMoveLabel(promoStep.moveNumber, playerColor, promoStep.move.san);
      if (pl) {
        headline = `${moveLabel} — przeoczono ${bestLabel}: wymusza promocję (${pLabel})`;
        simpleHeadline = `${actor.text} ${verbPl(actor, 'przeoczył', 'przeoczyła')} wymuszoną promocję piona — złota strzałka pokazuje ruch`;
      } else {
        headline = `${moveLabel} missed ${bestLabel} — forces promotion (${pLabel})`;
        simpleHeadline = `${actor.text} missed a forced pawn promotion — gold arrow shows the move`;
      }
    }
  }

  // 6. Missed Material Win (direct capture or tactical sequence)
  if (!headline && bestLabel && bestMatGain >= 2) {
    const best0 = settledBest[0]?.move;
    if (pl) {
      if (best0?.captured && PIECE_VALUES[best0.captured] >= 3) {
        headline = `${moveLabel} — przeoczono zdobycie ${pieceForm(best0.captured, 'gen', 'pl')} na ${best0.toAlg} (${bestLabel})`;
        simpleHeadline = `${actor.text} ${verbPl(actor, 'przeoczył', 'przeoczyła')} zdobycie ${pieceForm(best0.captured, 'gen', 'pl')} rywala — złota strzałka pokazuje bicie`;
      } else if (biggestWon && biggestWon.val >= 3) {
        headline = `${moveLabel} — przeoczono ${bestLabel}: zdobywa ${pieceForm(biggestWon.type, 'acc', 'pl')} na ${biggestWon.alg}`;
        simpleHeadline = `${actor.text} ${verbPl(actor, 'przeoczył', 'przeoczyła')} taktykę na zdobycie ${pieceForm(biggestWon.type, 'gen', 'pl')} rywala — złota strzałka pokazuje ruch`;
      } else {
        headline = `${moveLabel} — przeoczono ${bestLabel}: zdobywa +${bestMatGain} pkt materiału`;
        simpleHeadline = `${actor.text} ${verbPl(actor, 'przeoczył', 'przeoczyła')} taktykę zdobywającą materiał — złota strzałka pokazuje ruch`;
      }
    } else if (best0?.captured && PIECE_VALUES[best0.captured] >= 3) {
      headline = `${moveLabel} missed winning their ${pieceName(best0.captured, 'en')} on ${best0.toAlg} (${bestLabel})`;
      simpleHeadline = `${actor.text} missed winning their ${pieceName(best0.captured, 'en')} — gold arrow shows the capture`;
    } else if (biggestWon && biggestWon.val >= 3) {
      headline = `${moveLabel} missed ${bestLabel} — wins their ${pieceName(biggestWon.type, 'en')} on ${biggestWon.alg}`;
      simpleHeadline = `${actor.text} missed a tactic to win their ${pieceName(biggestWon.type, 'en')} — gold arrow shows the move`;
    } else {
      headline = `${moveLabel} missed ${bestLabel} — wins +${bestMatGain} pts of material`;
      simpleHeadline = `${actor.text} missed a material-winning tactic — gold arrow shows the move`;
    }
  }

  // 7. Honest fallback
  if (!headline) {
    if (pl) {
      headline = bestLabel
        ? `${moveLabel} — przeoczono wygrywającą taktykę ${bestLabel}`
        : `${moveLabel} — wypuszczono wygrywającą przewagę`;
      simpleHeadline = bestLabel
        ? `${actor.text} ${verbPl(actor, 'przeoczył', 'przeoczyła')} wygrywający ruch — złota strzałka pokazuje lepszą opcję`
        : `${actor.text} ${verbPl(actor, 'wypuścił', 'wypuściła')} wygrywającą przewagę`;
    } else {
      headline = bestLabel
        ? `${moveLabel} missed winning tactic ${bestLabel}`
        : `${moveLabel} let a winning advantage slip`;
      simpleHeadline = bestLabel
        ? `${actor.text} missed a winning move — gold arrow shows the better option`
        : `${actor.text} let a winning advantage slip`;
    }
  }

  const prevStr = formatEvalScore(verdict?.prevCp ?? null, verdict?.prevMate ?? null);
  const currStr = formatEvalScore(verdict?.currCp ?? null, verdict?.currMate ?? null);
  const evalBadge = `${prevStr} → ${currStr}`;

  const steps = buildBestLineSteps({
    fenBefore,
    settledBest,
    playerColor,
    bestLabel,
    bestPrincipleTag,
    verdict,
    simple,
    locale: loc
  });

  const altSteps = buildPunishSteps({
    fenBefore,
    fenAfter,
    playedMove,
    settledPunish,
    playerColor,
    bestUci,
    bestLabel,
    bestPrincipleTag,
    defenderCue: null,
    totalMatSwing: 0,
    verdict,
    isMissedWinView: true,
    simple,
    locale: loc
  });

  const punishLineSan = formatPvSan(fenAfter, effectivePunishPv, 6);
  const missedBestLineSan = formatPvSan(fenBefore, effectiveBestPv, 6);

  const copyText = formatBlunderAnalysisForClipboard({
    pgn,
    fenBefore,
    fenAfter,
    moveLabel,
    bestLabel,
    punishLineSan,
    missedBestLineSan,
    headline,
    verdict,
    bossName,
    bossElo,
    playerColor,
    isMissedWin: true,
    locale: loc
  });

  return {
    isMissedWin: true,
    motif,
    badge: motif === 'missed_mate' ? t('pm.badgeMissedMate', null, loc) : t('pm.badgeMissedWin', null, loc),
    headline: simple ? simpleHeadline : headline,
    bestLabel,
    bestPrincipleTag,
    evalBadge: simple ? '' : evalBadge,
    steps,
    startStepIndex: 0, // Start at Before (showing gold winning-move arrow) then autoplay winning sequence
    altSteps,
    altLabel: simple
      ? (pl ? 'Twój ruch' : 'Your move')
      : (pl ? `Porównaj: ${playedMove.san}` : `Compare: ${playedMove.san}`),
    primaryLabel: simple
      ? (pl ? 'Wygrywający ruch' : 'Winning move')
      : (pl ? 'Wygrywająca linia' : 'Winning Line'),
    punishLineSan,
    missedBestLineSan,
    copyText
  };
}

/**
 * Analyze a Blunder deterministically and construct the full Post-Mortem package:
 * - 1-line tactical explanation + missed-best hint
 * - Step-by-step punishment replay + optional alternate Best Line replay for double-whammies
 * - Plain-text analysis summary for clipboard export
 */
export function analyzeBlunder({
  fenBefore,
  fenAfter,
  playedMove,
  moveNumber,
  verdict,
  punishPv = [],
  missedBestPv = [],
  pgn = '',
  bossName = 'Boss',
  bossElo = 1000,
  displayMode = 'standard',
  locale = null
}) {
  const loc = resolveLoc(locale);
  const pl = loc === 'pl';
  const simple = displayMode === 'simple';
  const playerColor = playedMove.color;
  const oppColor = oppositeColor(playerColor);
  const beforeChess = new Chess(fenBefore);
  const afterChess = new Chess(fenAfter);

  const effectivePunishPv = punishPv.length ? punishPv : (verdict?.punishPv || []);
  const effectiveBestPv = missedBestPv.length ? missedBestPv : (verdict?.missedBestPv || []);

  const settled = settleTacticalLine(fenAfter, effectivePunishPv, oppColor, {
    expectMate: verdict?.reason === 'mate'
  });
  annotatePunishSteps(fenAfter, settled, playerColor);
  const { isMultiMoveTactic, payoffStepIndex } = classifyMultiMoveTactic(settled, playerColor);

  const pv0Step = settled[0] || null;
  const pv1Step = settled[1] || null;
  const pv2Step = settled[2] && settled[2].move.color === oppColor ? settled[2] : null;
  const pv0 = pv0Step ? pv0Step.move : null;
  const equalRecaptureOnPv1 = Boolean(
    pv0Step?.isCapture &&
    pv1Step?.isCapture &&
    pv1Step.move.to === pv0Step.move.to &&
    pv1Step.matGain <= 1
  );

  const bestUci = verdict?.missedBestUci || effectiveBestPv[0] || null;
  const bestSan = bestUci ? beforeChess.uciToSan(bestUci) : null;

  const moveLabel = formatMoveLabel(moveNumber, playerColor, playedMove.san);
  const bestLabel = bestSan ? formatMoveLabel(moveNumber, playerColor, bestSan) : null;
  const bestPrinciple = bestUci && bestSan !== playedMove.san
    ? classifyMovePrinciple(fenBefore, bestUci, {
      evalCp: verdict?.prevCp ?? null,
      evalMate: verdict?.prevMate ?? null,
      locale: loc
    })
    : null;
  const bestPrincipleTag = bestPrinciple && !bestPrinciple.isFallback ? bestPrinciple.shortTag : null;
  const pv0Label = pv0Step ? formatMoveLabel(pv0Step.moveNumber, oppColor, pv0.san) : null;
  const pv2Label = pv2Step ? formatMoveLabel(pv2Step.moveNumber, oppColor, pv2Step.move.san) : null;
  const comboLabel = (pv0Label && pv2Label && !pv0.captured) ? `${pv0Label}, ${pv2Label}` : pv0Label;
  const actor = movedPieceActor(playedMove, loc);
  const simpleCaptureTail = isMultiMoveTactic
    ? (pl ? ' — zobacz pułapkę taktyczną' : ' — watch the tactical trap')
    : (pl ? ' — czerwona strzałka pokazuje bicie' : ' — red arrow shows the capture');
  const simplePunishTail = isMultiMoveTactic
    ? (pl ? ' — zobacz sekwencję taktyczną' : ' — watch the tactical sequence')
    : (pl ? ' — czerwona strzałka pokazuje karę' : ' — red arrow shows the punish');

  const matBefore = materialBalance(beforeChess, playerColor);
  const matAfter = materialBalance(afterChess, playerColor);
  // settled tracks oppColor's matGain, so negate for player's delta
  const finalMatDelta = settled.length ? -settled[settled.length - 1].matGain : 0;
  const totalMatSwing = (matAfter - matBefore) + finalMatDelta;

  let motif = 'positional';
  let pinSkewerKind = null;
  let headline = '';
  let simpleHeadline = '';
  let defenderCue = null;

  // 1. Forced Mate Allowed
  if (verdict?.reason === 'mate' && verdict?.mateIn) {
    motif = 'mate';
    const isBackRank = detectBackRankMate(settled, playerColor);
    if (pl) {
      const matePhrase = isBackRank
        ? `mata na ostatniej linii w ${verdict.mateIn}`
        : `wymuszonego mata w ${verdict.mateIn}`;
      headline = pv0Label
        ? `${moveLabel}?? pozwala na ${matePhrase} (${pv0Label})`
        : `${moveLabel}?? pozwala na ${matePhrase}`;
      simpleHeadline = isBackRank
        ? `${actor.text} ${verbPl(actor, 'odsłonił', 'odsłoniła')} ostatnią linię — mat w ${verdict.mateIn}${pv0 ? (isMultiMoveTactic ? ' — zobacz sekwencję' : ' (czerwona strzałka pokazuje atak)') : ''}`
        : `${actor.text} ${verbPl(actor, 'pozwolił', 'pozwoliła')} na wymuszonego mata w ${verdict.mateIn}${pv0 ? simplePunishTail : ''}`;
    } else {
      const matePhrase = isBackRank
        ? `back-rank mate in ${verdict.mateIn}`
        : `forced mate in ${verdict.mateIn}`;
      headline = pv0Label
        ? `${moveLabel}?? allowed ${matePhrase} (${pv0Label})`
        : `${moveLabel}?? allowed ${matePhrase}`;
      simpleHeadline = isBackRank
        ? `${actor.text} left your back rank open — checkmate in ${verdict.mateIn}${pv0 ? (isMultiMoveTactic ? ' — watch the sequence' : ' (red arrow shows the attack)') : ''}`
        : `${actor.text} allowed a forced checkmate in ${verdict.mateIn}${pv0 ? simplePunishTail : ''}`;
    }
  }

  const oppSteps = settled.filter((s) => s.move.color === oppColor);
  // Cap delayed non-mate motifs (fork, pin/skewer, discovered attack) to the first 2 opponent replies (pv[0] / pv[2])
  // so distant move-9 PV artifacts on pieces that weren't even on those squares don't hijack the blunder motif.
  const nearOppSteps = oppSteps.slice(0, 2);
  const isLosingEval = (verdict?.currCp ?? -999) < -80 || totalMatSwing <= -2;
  const strongEvalLoss = (verdict?.currCp ?? -999) <= -120 && ((verdict?.dropCp || 0) >= 150 || (verdict?.currCp ?? 0) <= -150);

  const pv0HasHigherTactic = Boolean(
    isLosingEval &&
    pv0Step && (
      pv0Step.refusedProbe ||
      pv0Step.discovered?.isCheck ||
      ((totalMatSwing <= -1 || strongEvalLoss) && pv0Step.forkTargets) ||
      ((PIECE_VALUES[pv0?.captured] || 0) < 3 && (totalMatSwing <= -2 || strongEvalLoss) && (pv0Step.pinSkewer || pv0Step.discovered))
    )
  );

  // 2. Blocked Own Defender (e.g., Bd3 blocking Qd1 from defending d4)
  if (!headline && pv0 && pv0.captured && !pv0HasHigherTactic && totalMatSwing <= -1 && !equalRecaptureOnPv1) {
    const targetSq = capturedSquareOf(pv0);
    const targetAlg = sqToAlgebraic(targetSq);
    const beforeDefenders = attackersOf(beforeChess, targetSq, playerColor).filter(
      (d) => d.type === 'b' || d.type === 'r' || d.type === 'q'
    );
    const afterDefSqSet = new Set(attackersOf(afterChess, targetSq, playerColor).map((d) => d.sq));

    const blocked = beforeDefenders.find((d) => {
      if (d.sq === playedMove.from) return false;
      const stillThere = afterChess.board[d.sq];
      if (!stillThere || stillThere.color !== playerColor || stillThere.type !== d.type) return false;
      return !afterDefSqSet.has(d.sq) && isStrictlyBetween(d.sq, targetSq, playedMove.to);
    });

    if (blocked) {
      motif = 'blocked_defender';
      if (pl) {
        headline = `${moveLabel}?? zasłania ${yourPiecePl(blocked.type, 'acc')} na ${sqToAlgebraic(blocked.sq)} przed obroną pola ${targetAlg}`;
        simpleHeadline = `${actor.text} ${verbPl(actor, 'zasłonił', 'zasłoniła')} ${yourPiecePl(blocked.type, 'acc')} przed obroną ${yourPiecePl(pv0.captured, 'gen')}${simpleCaptureTail}`;
      } else {
        headline = `${moveLabel}?? blocked your ${pieceName(blocked.type, 'en')} on ${sqToAlgebraic(blocked.sq)} from defending ${targetAlg}`;
        simpleHeadline = `${actor.text} blocked your ${pieceName(blocked.type, 'en')} from guarding your ${pieceName(pv0.captured, 'en')}${simpleCaptureTail}`;
      }
      defenderCue = {
        fromSq: blocked.sq,
        toSq: targetSq,
        defenderSq: blocked.sq,
        targetSq
      };
    }
  }

  // 3. Abandoned Defense (moved piece used to defend captured square)
  if (!headline && pv0 && pv0.captured && !pv0HasHigherTactic && capturedSquareOf(pv0) !== playedMove.to && totalMatSwing <= -1 && !equalRecaptureOnPv1) {
    const targetSq = capturedSquareOf(pv0);
    const targetAlg = sqToAlgebraic(targetSq);
    const wasDefending = attackersOf(beforeChess, targetSq, playerColor).some(
      (d) => d.sq === playedMove.from
    );
    const stillDefending = attackersOf(afterChess, targetSq, playerColor).some(
      (d) => d.sq === playedMove.to
    );
    if (wasDefending && !stillDefending) {
      motif = 'abandoned_defender';
      if (pl) {
        headline = `${moveLabel}?? zostawia ${yourPiecePl(pv0.captured, 'acc')} na ${targetAlg} bez obrony`;
        simpleHeadline = `${actor.text} ${verbPl(actor, 'zostawił', 'zostawiła')} ${yourPiecePl(pv0.captured, 'acc')} bez obrony${simpleCaptureTail}`;
      } else {
        headline = `${moveLabel}?? left your ${pieceName(pv0.captured, 'en')} on ${targetAlg} undefended`;
        simpleHeadline = `${actor.text} left your ${pieceName(pv0.captured, 'en')} undefended${simpleCaptureTail}`;
      }
      defenderCue = {
        fromSq: playedMove.from,
        toSq: targetSq,
        defenderSq: playedMove.from,
        targetSq
      };
    }
  }

  // 4. Tactical Motif Scan: Poisoned Recapture, Discovered Check, Fork, Pin/Skewer, Discovered Attack, Promotion
  if (!headline && oppSteps.length > 0 && isLosingEval) {
    // 4a. Poisoned Recapture / Deflection (e.g. 26. Re8+ Kb7 27. Rxf8! Qg4 28. Rxg8)
    const poisonedStep = oppSteps.find((s) => Boolean(s.refusedProbe));
    if (poisonedStep) {
      motif = 'poisoned';
      const p = poisonedStep.refusedProbe;
      const pLabel = formatMoveLabel(poisonedStep.moveNumber, oppColor, poisonedStep.move.san);
      const isDelayed = poisonedStep !== pv0Step;
      if (p.kind === 'recapture_loses_piece') {
        if (pl) {
          headline = isDelayed
            ? `${moveLabel}?? pozwala na ${pv0Label} — ${pLabel}! zdobywa materiał (${p.naiveSan}? traci ${pieceForm(p.lostType, 'acc', 'pl')})`
            : `${moveLabel}?? pozwala na ${pLabel}! — bicie (${p.naiveSan}?) traci ${pieceForm(p.lostType, 'acc', 'pl')} po ${p.punishLabel}`;
          simpleHeadline = `${actor.text} ${verbPl(actor, 'wpadł', 'wpadła')} w pułapkę taktyczną — odbicie traci ${yourPiecePl(p.lostType, 'acc')}`;
        } else {
          headline = isDelayed
            ? `${moveLabel}?? allows ${pv0Label} — ${pLabel}! wins material (${p.naiveSan}? loses your ${pieceTitle(p.lostType, 'en')})`
            : `${moveLabel}?? allows ${pLabel}! — taking (${p.naiveSan}?) loses your ${pieceTitle(p.lostType, 'en')} to ${p.punishLabel}`;
          simpleHeadline = `${actor.text} walks into a tactical trap — taking back loses your ${pieceName(p.lostType, 'en')}`;
        }
      } else if (p.kind === 'recapture_mate') {
        if (pl) {
          headline = `${moveLabel}?? pozwala na ${pLabel}! — bicie (${p.naiveSan}?) kończy się matem (${p.punishSan})`;
          simpleHeadline = `${actor.text} ${verbPl(actor, 'wpadł', 'wpadła')} w pułapkę taktyczną — odbicie kończy się matem`;
        } else {
          headline = `${moveLabel}?? allows ${pLabel}! — taking (${p.naiveSan}?) runs into mate (${p.punishSan})`;
          simpleHeadline = `${actor.text} walks into a tactical trap — taking back allows checkmate`;
        }
      } else if (p.kind === 'pinned_recapture') {
        const pinnedAdjPl = pieceGenderPl(p.pinnedPiece) === 'f' ? 'związana' : 'związany';
        if (pl) {
          headline = `${moveLabel}?? pozwala na ${pLabel}! — ${yourPiecePl(p.pinnedPiece, 'nom')} jest ${pinnedAdjPl} i nie może odbić`;
          simpleHeadline = `${actor.text} ${verbPl(actor, 'wpadł', 'wpadła')} w wiązanie — ${yourPiecePl(p.pinnedPiece, 'nom')} nie może odbić`;
        } else {
          headline = `${moveLabel}?? allows ${pLabel}! — your ${pieceName(p.pinnedPiece, 'en')} is pinned and cannot recapture`;
          simpleHeadline = `${actor.text} walks into a pin — your ${pieceName(p.pinnedPiece, 'en')} cannot recapture`;
        }
      }
    }

    // 4b. Discovered Check across pv[0..N]
    if (!headline) {
      const discCheckStep = oppSteps.find((s) => s.discovered?.isCheck);
      if (discCheckStep) {
        motif = 'discovered';
        const dMove = discCheckStep.move;
        const dLabel = formatMoveLabel(discCheckStep.moveNumber, oppColor, dMove.san);
        const bigCap = dMove.captured && (PIECE_VALUES[dMove.captured] || 0) >= 3;
        if (pl) {
          const capClause = bigCap ? ` ze stratą ${yourPiecePl(dMove.captured, 'gen')}` : '';
          headline = `${moveLabel}?? wpada w szach z odsłony${capClause} (${dLabel})`;
          simpleHeadline = bigCap
            ? `${actor.text} ${verbPl(actor, 'wpadł', 'wpadła')} w szach z odsłony i tracisz ${pieceForm(dMove.captured, 'acc', 'pl')}${simplePunishTail}`
            : `${actor.text} ${verbPl(actor, 'wpadł', 'wpadła')} w szach z odsłony${simplePunishTail}`;
        } else {
          const capClause = bigCap ? ` losing your ${pieceName(dMove.captured, 'en')}` : '';
          headline = `${moveLabel}?? walked into a discovered check${capClause} (${dLabel})`;
          simpleHeadline = bigCap
            ? `${actor.text} walked into a discovered check and loses your ${pieceName(dMove.captured, 'en')}${simplePunishTail}`
            : `${actor.text} walked into a discovered check${simplePunishTail}`;
        }
      }
    }

    // 4c. Fork across pv[0] / pv[2]
    if (!headline && (totalMatSwing <= -1 || strongEvalLoss)) {
      const forkStep = nearOppSteps.find((s) => Boolean(s.forkTargets));
      if (forkStep) {
        motif = 'fork';
        const [t1, t2] = forkStep.forkTargets;
        const fMove = forkStep.move;
        const fLabel = formatMoveLabel(forkStep.moveNumber, oppColor, fMove.san);
        const forkerType = fMove.promotion || fMove.piece;
        const isDelayed = forkStep !== pv0Step;
        if (pl) {
          const t1Str = t1.type === 'k' ? 'króla' : `${pieceForm(t1.type, 'acc', 'pl')} na ${sqToAlgebraic(t1.sq)}`;
          const t2Str = t2.type === 'k' ? 'króla' : `${pieceForm(t2.type, 'acc', 'pl')} na ${sqToAlgebraic(t2.sq)}`;
          headline = isDelayed
            ? `${moveLabel}?? wpada w widełki po ${pv0Label} — ${fLabel}! atakuje ${t1Str} i ${t2Str}`
            : `${moveLabel}?? wpada w widełki ${pieceForm(forkerType, 'gen', 'pl')} na ${fMove.toAlg} (${t1Str} i ${t2Str})`;
          simpleHeadline = `${actor.text} ${verbPl(actor, 'wpadł', 'wpadła')} w widełki ${pieceForm(forkerType, 'gen', 'pl')} na ${yourPiecePl(t1.type, 'acc')} i ${pieceForm(t2.type, 'acc', 'pl')}${simplePunishTail}`;
        } else {
          const t1Str = t1.type === 'k' ? 'king' : `${pieceName(t1.type, 'en')} on ${sqToAlgebraic(t1.sq)}`;
          const t2Str = t2.type === 'k' ? 'king' : `${pieceName(t2.type, 'en')} on ${sqToAlgebraic(t2.sq)}`;
          headline = isDelayed
            ? `${moveLabel}?? walks into a fork after ${pv0Label} — ${fLabel}! forks ${t1Str} & ${t2Str}`
            : `${moveLabel}?? walked into a ${pieceName(forkerType, 'en')} fork on ${fMove.toAlg} (${t1Str} & ${t2Str})`;
          const t1Simple = t1.type === 'k' ? 'king' : pieceName(t1.type, 'en');
          const t2Simple = t2.type === 'k' ? 'king' : pieceName(t2.type, 'en');
          simpleHeadline = `${actor.text} walks into a ${pieceName(forkerType, 'en')} fork on your ${t1Simple} and ${t2Simple}${simplePunishTail}`;
        }
      }
    }

    // 4d. Pin / Skewer across pv[0] / pv[2] (catches clearance-into-pin like Nxd5 exd5 Bh4!)
    if (!headline && (totalMatSwing <= -2 || strongEvalLoss)) {
      const psStep = nearOppSteps.find((s) => Boolean(s.pinSkewer));
      if (psStep) {
        const pinSkewer = psStep.pinSkewer;
        const psLabel = formatMoveLabel(psStep.moveNumber, oppColor, psStep.move.san);
        const isDelayed = psStep !== pv0Step;
        motif = 'pin_skewer';
        pinSkewerKind = pinSkewer.kind;
        if (pl) {
          if (pinSkewer.kind === 'pin') {
            headline = isDelayed
              ? `${moveLabel}?? wpada w wiązanie po ${pv0Label} — ${psLabel}! wiąże ${yourPiecePl(pinSkewer.front.type, 'acc')} (${sqToAlgebraic(pinSkewer.front.sq)}) ${withPieceInsPl(pinSkewer.back.type)}`
              : `${moveLabel}?? pozwala na związanie ${yourPiecePl(pinSkewer.front.type, 'gen')} (${sqToAlgebraic(pinSkewer.front.sq)}) ${withPieceInsPl(pinSkewer.back.type)}`;
            simpleHeadline = `${actor.text} ${verbPl(actor, 'wpadł', 'wpadła')} w wiązanie na ${yourPiecePl(pinSkewer.front.type, 'acc')}${simplePunishTail}`;
          } else {
            headline = isDelayed
              ? `${moveLabel}?? wpada w szpilę po ${pv0Label} — ${psLabel}! trafia ${yourPiecePl(pinSkewer.front.type, 'acc')} i ${pieceForm(pinSkewer.back.type, 'acc', 'pl')}`
              : `${moveLabel}?? wpada w szpilę na ${yourPiecePl(pinSkewer.front.type, 'acc')} i ${pieceForm(pinSkewer.back.type, 'acc', 'pl')}`;
            simpleHeadline = `${actor.text} ${verbPl(actor, 'wpadł', 'wpadła')} w szpilę na ${yourPiecePl(pinSkewer.front.type, 'acc')} i ${pieceForm(pinSkewer.back.type, 'acc', 'pl')}${simplePunishTail}`;
          }
        } else if (pinSkewer.kind === 'pin') {
          headline = isDelayed
            ? `${moveLabel}?? walks into a pin after ${pv0Label} — ${psLabel}! pins your ${pieceName(pinSkewer.front.type, 'en')} (${sqToAlgebraic(pinSkewer.front.sq)}) to your ${pieceName(pinSkewer.back.type, 'en')}`
            : `${moveLabel}?? allowed a pin on your ${pieceName(pinSkewer.front.type, 'en')} (${sqToAlgebraic(pinSkewer.front.sq)}) to your ${pieceName(pinSkewer.back.type, 'en')}`;
          simpleHeadline = `${actor.text} walks into a pin on your ${pieceName(pinSkewer.front.type, 'en')}${simplePunishTail}`;
        } else {
          headline = isDelayed
            ? `${moveLabel}?? walks into a skewer after ${pv0Label} — ${psLabel}! skewers your ${pieceName(pinSkewer.front.type, 'en')} and ${pieceName(pinSkewer.back.type, 'en')}`
            : `${moveLabel}?? walked into a skewer on your ${pieceName(pinSkewer.front.type, 'en')} and ${pieceName(pinSkewer.back.type, 'en')}`;
          simpleHeadline = `${actor.text} walks into a skewer on your ${pieceName(pinSkewer.front.type, 'en')} and ${pieceName(pinSkewer.back.type, 'en')}${simplePunishTail}`;
        }
      }
    }

    // 4e. Discovered Attack across pv[0] / pv[2]
    if (!headline && (totalMatSwing <= -2 || strongEvalLoss)) {
      const discStep = nearOppSteps.find((s) => Boolean(s.discovered));
      if (discStep) {
        const disc = discStep.discovered;
        const dLabel = formatMoveLabel(discStep.moveNumber, oppColor, discStep.move.san);
        const isDelayed = discStep !== pv0Step;
        motif = 'discovered';
        if (pl) {
          headline = isDelayed
            ? `${moveLabel}?? wpada w atak z odsłony (${dLabel}) na ${yourPiecePl(disc.target.type, 'acc')} na ${sqToAlgebraic(disc.target.sq)}`
            : `${moveLabel}?? otwiera atak z odsłony na ${yourPiecePl(disc.target.type, 'acc')} na ${sqToAlgebraic(disc.target.sq)}`;
          simpleHeadline = `${actor.text} ${verbPl(actor, 'otworzył', 'otworzyła')} ukryty atak na ${yourPiecePl(disc.target.type, 'acc')}${simplePunishTail}`;
        } else {
          headline = isDelayed
            ? `${moveLabel}?? walks into a discovered attack (${dLabel}) on your ${pieceName(disc.target.type, 'en')} on ${sqToAlgebraic(disc.target.sq)}`
            : `${moveLabel}?? allowed a discovered attack on your ${pieceName(disc.target.type, 'en')} on ${sqToAlgebraic(disc.target.sq)}`;
          simpleHeadline = `${actor.text} opened a hidden attack on your ${pieceName(disc.target.type, 'en')}${simplePunishTail}`;
        }
      }
    }

    // 4f. Promotion
    if (!headline) {
      const promoStep = oppSteps.find((s) => s.isPromo);
      if (promoStep) {
        motif = 'promotion';
        const pLabel = formatMoveLabel(promoStep.moveNumber, oppColor, promoStep.move.san);
        if (pl) {
          headline = `${moveLabel}?? pozwala na promocję piona (${pLabel})`;
          simpleHeadline = `${actor.text} ${verbPl(actor, 'pozwolił', 'pozwoliła')} bossowi wypromować piona${simplePunishTail}`;
        } else {
          headline = `${moveLabel}?? allowed pawn promotion (${pLabel})`;
          simpleHeadline = `${actor.text} allowed the boss to promote a pawn${simplePunishTail}`;
        }
      }
    }
  }

  // 5. Hung Piece / Losing Trade / Quiet Piece Trap
  if (!headline && pv0 && pv0.captured && totalMatSwing <= -1) {
    const landedType = playedMove.promotion || playedMove.piece;
    const movedVal = PIECE_VALUES[landedType] || 0;
    const pv0CapSq = capturedSquareOf(pv0);
    if (pv0CapSq === playedMove.to && !equalRecaptureOnPv1) {
      const victimType = pv0.captured || landedType;
      motif = 'hung_piece';
      if (movedVal >= 3 && Math.abs(totalMatSwing) >= movedVal - 1) {
        if (pl) {
          headline = `${moveLabel}?? podstawia ${yourPiecePl(victimType, 'acc')} na ${playedMove.toAlg}`;
          simpleHeadline = `${actor.text} ${verbPl(actor, 'oddał', 'oddała')} ${yourPiecePl(victimType, 'acc')}${simpleCaptureTail}`;
        } else {
          headline = `${moveLabel}?? hung your ${pieceName(victimType, 'en')} on ${playedMove.toAlg}`;
          simpleHeadline = `${actor.text} gave away your ${pieceName(victimType, 'en')}${simpleCaptureTail}`;
        }
      } else if (playedMove.captured && totalMatSwing < 0) {
        if (pl) {
          headline = `${moveLabel}?? to niekorzystna wymiana — strata ${Math.abs(totalMatSwing)} pkt materiału`;
          simpleHeadline = `${actor.text} to niekorzystna wymiana${simplePunishTail}`;
        } else {
          headline = `${moveLabel}?? was a losing trade — drops ${Math.abs(totalMatSwing)} pts of material`;
          simpleHeadline = `${actor.text} was a losing trade${simplePunishTail}`;
        }
      } else if (pl) {
        headline = `${moveLabel}?? oddaje ${yourPiecePl(victimType, 'acc')} na ${playedMove.toAlg}`;
        simpleHeadline = `${actor.text} ${verbPl(actor, 'oddał', 'oddała')} ${pieceForm(victimType, 'acc', 'pl')}${simpleCaptureTail}`;
      } else {
        headline = `${moveLabel}?? gave up your ${pieceName(victimType, 'en')} on ${playedMove.toAlg}`;
        simpleHeadline = `${actor.text} gave away a ${pieceName(victimType, 'en')}${simpleCaptureTail}`;
      }
    } else if (attackersOf(afterChess, pv0.to, playerColor).length === 0 && !equalRecaptureOnPv1) {
      motif = 'hung_piece';
      if (pl) {
        headline = `${moveLabel}?? zostawia ${yourPiecePl(pv0.captured, 'acc')} na ${pv0.toAlg} bez obrony`;
        simpleHeadline = `${actor.text} ${verbPl(actor, 'zostawił', 'zostawiła')} ${yourPiecePl(pv0.captured, 'acc')} pod biciem${simpleCaptureTail}`;
      } else {
        headline = `${moveLabel}?? left your ${pieceName(pv0.captured, 'en')} on ${pv0.toAlg} hanging`;
        simpleHeadline = `${actor.text} left your ${pieceName(pv0.captured, 'en')} hanging${simpleCaptureTail}`;
      }
    } else if (totalMatSwing <= -2) {
      motif = 'losing_trade';
      if (pl) {
        headline = `${moveLabel}?? traci materiał na ${pv0.toAlg} (${pv0Label})`;
        simpleHeadline = `${actor.text} kosztuje Cię ${pieceForm(pv0.captured, 'acc', 'pl')}${simplePunishTail}`;
      } else {
        headline = `${moveLabel}?? loses material on ${pv0.toAlg} (${pv0Label})`;
        simpleHeadline = `${actor.text} loses your ${pieceName(pv0.captured, 'en')}${simplePunishTail}`;
      }
    }
  } else if (!headline && totalMatSwing <= -2) {
    // Quiet tactical refutation (e.g. trapped piece or delayed capture 2-3 plies later)
    const victim = findBiggestCapturedPiece(settled, oppColor);
    if (victim && victim.val >= 3) {
      const stuckInPlace =
        afterChess.board[victim.sq]?.color === playerColor &&
        afterChess.board[victim.sq]?.type === victim.type;
      motif = stuckInPlace ? 'trapped' : 'losing_trade';
      if (pl) {
        headline = stuckInPlace && pv0Label
          ? `${moveLabel}?? zamyka w pułapce ${yourPiecePl(victim.type, 'acc')} na ${victim.alg} (${pv0Label})`
          : pv0Label
            ? `${moveLabel}?? traci ${yourPiecePl(victim.type, 'acc')} na ${victim.alg} (${pv0Label})`
            : `${moveLabel}?? traci ${yourPiecePl(victim.type, 'acc')} na ${victim.alg}`;
        simpleHeadline = stuckInPlace
          ? `${actor.text} ${verbPl(actor, 'uwięził', 'uwięziła')} ${yourPiecePl(victim.type, 'acc')}${simplePunishTail}`
          : `${actor.text} kosztuje Cię ${pieceForm(victim.type, 'acc', 'pl')}${simplePunishTail}`;
      } else {
        headline = stuckInPlace && pv0Label
          ? `${moveLabel}?? trapped your ${pieceName(victim.type, 'en')} on ${victim.alg} (${pv0Label})`
          : pv0Label
            ? `${moveLabel}?? loses your ${pieceName(victim.type, 'en')} on ${victim.alg} (${pv0Label})`
            : `${moveLabel}?? loses your ${pieceName(victim.type, 'en')} on ${victim.alg}`;
        simpleHeadline = stuckInPlace
          ? `${actor.text} trapped your ${pieceName(victim.type, 'en')}${simplePunishTail}`
          : `${actor.text} loses your ${pieceName(victim.type, 'en')}${simplePunishTail}`;
      }
    } else {
      motif = 'losing_trade';
      if (pl) {
        headline = pv0Label
          ? `${moveLabel}?? traci ${Math.abs(totalMatSwing)} pkt materiału (${pv0Label})`
          : `${moveLabel}?? traci ${Math.abs(totalMatSwing)} pkt materiału`;
        simpleHeadline = `${actor.text} ${verbPl(actor, 'oddał', 'oddała')} materiał${simplePunishTail}`;
      } else {
        headline = pv0Label
          ? `${moveLabel}?? loses ${Math.abs(totalMatSwing)} pts of material (${pv0Label})`
          : `${moveLabel}?? loses ${Math.abs(totalMatSwing)} pts of material`;
        simpleHeadline = `${actor.text} gave away material${simplePunishTail}`;
      }
    }
  }

  // 6. Opportunity Cost, Positional / Initiative Collapse & Honest Fallback
  if (!headline) {
    motif = 'positional';
    if (verdict?.prevMate !== null && verdict?.prevMate !== undefined && verdict.prevMate > 0) {
      const currStr = formatEvalScore(verdict?.currCp ?? null, verdict?.currMate ?? null);
      if (pl) {
        headline = pv0Label
          ? `${moveLabel}?? wypuszcza wymuszonego mata (${currStr}) — pozwala na ${comboLabel || pv0Label}`
          : `${moveLabel}?? wypuszcza wymuszonego mata (${currStr})`;
        simpleHeadline = pv0
          ? `${actor.text} ${verbPl(actor, 'wypuścił', 'wypuściła')} wymuszonego mata${isMultiMoveTactic ? simplePunishTail : ' — czerwona strzałka pokazuje odpowiedź bossa'}`
          : `${actor.text} ${verbPl(actor, 'wypuścił', 'wypuściła')} wymuszonego mata`;
      } else {
        headline = pv0Label
          ? `${moveLabel}?? threw forced mate into ${currStr} — allows ${comboLabel || pv0Label}`
          : `${moveLabel}?? threw forced mate into ${currStr}`;
        simpleHeadline = pv0
          ? `${actor.text} let a forced checkmate slip away${isMultiMoveTactic ? simplePunishTail : " — red arrow shows the boss's reply"}`
          : `${actor.text} let a forced checkmate slip away`;
      }
    } else {
      const dropStr = ((verdict?.dropCp || 0) / 100).toFixed(1);
      const dropStrPl = dropStr.replace('.', ',');
      const prevCp = verdict?.prevCp ?? 0;
      const currCp = verdict?.currCp ?? -999;
      const threwWinToEqual = prevCp >= 250 && currCp >= -80 && bestLabel && bestSan !== playedMove.san;
      const hadAdvantage = prevCp >= 150;

      if (threwWinToEqual) {
        if (pl) {
          headline = `${moveLabel}?? wypuszcza wygraną pozycję — przeoczono ${bestLabel}`;
          simpleHeadline = `${actor.text} ${verbPl(actor, 'oddał', 'oddała')} wygraną pozycję — kliknij „Lepszy ruch”, by zobaczyć jak`;
        } else {
          headline = `${moveLabel}?? threw away a winning position — missed ${bestLabel}`;
          simpleHeadline = `${actor.text} threw away a winning position — tap "Better move" to see how`;
        }
      } else if (currCp < -80) {
        const bestInfo = bestUci && bestSan !== playedMove.san
          ? inspectBestMoveOnBefore(fenBefore, bestUci, playerColor)
          : null;
        const init = detectPositionalInitiative(afterChess, settled, playerColor);

        // 6A. Missed Strong Capture / Tactic (Opportunity Cost)
        if (bestLabel && bestInfo?.isStrongOpportunity) {
          motif = 'opportunity_cost';
          const playedWasCap = Boolean(playedMove.captured);
          const missedPieceEscaped = Boolean(
            bestInfo.isCapture &&
            bestInfo.capVal >= 3 &&
            bestInfo.move?.captured &&
            pv0 &&
            !pv0.captured &&
            pv0.from === bestInfo.move.to
          );
          if (missedPieceEscaped) {
            const capType = bestInfo.move.captured;
            const capSqAlg = sqToAlgebraic(bestInfo.move.to);
            const pv0Suffix = pv0Label ? ` (${pv0Label})` : '';
            if (pl) {
              const pron = pieceGenderPl(capType) === 'f' ? 'jej' : 'mu';
              headline = `${moveLabel}?? nie bije ${pieceForm(capType, 'gen', 'pl')} na ${capSqAlg} (${bestLabel}) — pozwala ${pron} uciec${pv0Suffix}`;
              simpleHeadline = `${actor.text} pomija bicie ${pieceForm(capType, 'gen', 'pl')} — boss ucieka figurą`;
            } else {
              headline = `${moveLabel}?? missed taking the ${pieceName(capType, 'en')} on ${capSqAlg} (${bestLabel}) — lets it escape${pv0Suffix}`;
              simpleHeadline = `${actor.text} missed capturing the ${pieceName(capType, 'en')} — the boss escapes with it`;
            }
          } else if (pl) {
            headline = comboLabel
              ? `${moveLabel}?? pomija ${bestLabel} — oddaje inicjatywę (${comboLabel})`
              : `${moveLabel}?? pomija ${bestLabel} — oddaje inicjatywę`;
            simpleHeadline = bestInfo.isCapture
              ? `${actor.text} pomija ${playedWasCap ? 'silniejsze' : 'ważne'} bicie — boss przejmuje inicjatywę`
              : `${actor.text} pomija silniejszą taktykę — boss przejmuje inicjatywę`;
          } else {
            headline = comboLabel
              ? `${moveLabel}?? missed ${bestLabel} — gives up initiative (${comboLabel})`
              : `${moveLabel}?? missed ${bestLabel} — gives up initiative`;
            simpleHeadline = bestInfo.isCapture
              ? `${actor.text} missed a ${playedWasCap ? 'stronger' : 'key'} capture — boss seizes the attack`
              : `${actor.text} missed a stronger tactic — boss seizes the attack`;
          }
        } else if (init.chasedPiece && init.openFile) {
          // 6B. Concrete Positional / Initiative Motifs
          motif = 'initiative';
          const seqSuffix = comboLabel ? ` (${comboLabel})` : '';
          if (pl) {
            headline = `${moveLabel}?? pozwala przegonić ${yourPiecePl(init.chasedPiece, 'acc')} i zająć linię ${init.openFile.fileChar}${seqSuffix}`;
            simpleHeadline = `${actor.text} pozwala bossowi przegonić ${yourPiecePl(init.chasedPiece, 'acc')} i otworzyć atak`;
          } else {
            headline = `${moveLabel}?? lets boss chase your ${pieceName(init.chasedPiece, 'en')} and seize the ${init.openFile.fileChar}-file${seqSuffix}`;
            simpleHeadline = `${actor.text} lets the boss chase your ${pieceName(init.chasedPiece, 'en')} and open an attack`;
          }
        } else if (init.chasedPiece) {
          motif = 'initiative';
          const seqSuffix = comboLabel ? ` (${comboLabel})` : '';
          if (pl) {
            headline = `${moveLabel}?? pozwala przegonić ${yourPiecePl(init.chasedPiece, 'acc')} z tempem${seqSuffix}`;
            simpleHeadline = `${actor.text} pozwala bossowi przegonić ${yourPiecePl(init.chasedPiece, 'acc')} z tempem`;
          } else {
            headline = `${moveLabel}?? lets boss chase your ${pieceName(init.chasedPiece, 'en')} with tempo${seqSuffix}`;
            simpleHeadline = `${actor.text} lets the boss chase your ${pieceName(init.chasedPiece, 'en')} with tempo`;
          }
        } else if (init.openFile) {
          motif = 'initiative';
          const seqSuffix = comboLabel ? ` (${comboLabel})` : '';
          if (pl) {
            headline = init.openFile.nearKing
              ? `${moveLabel}?? otwiera linię ${init.openFile.fileChar} wprost na Twojego króla${seqSuffix}`
              : `${moveLabel}?? oddaje otwartą linię ${init.openFile.fileChar}${seqSuffix}`;
            simpleHeadline = init.openFile.nearKing
              ? `${actor.text} otwiera linię ataku prosto na Twojego króla`
              : `${actor.text} oddaje bossowi otwartą linię ataku`;
          } else {
            headline = init.openFile.nearKing
              ? `${moveLabel}?? opens the ${init.openFile.fileChar}-file aimed at your king${seqSuffix}`
              : `${moveLabel}?? concedes the open ${init.openFile.fileChar}-file${seqSuffix}`;
            simpleHeadline = init.openFile.nearKing
              ? `${actor.text} opens a line straight toward your king`
              : `${actor.text} gives the boss an open attack lane`;
          }
        } else if (init.kingExposed) {
          motif = 'initiative';
          const seqSuffix = comboLabel ? ` (${comboLabel})` : '';
          if (pl) {
            headline = `${moveLabel}?? odsłania Twojego króla na silny atak${seqSuffix}`;
            simpleHeadline = `${actor.text} zostawia Twojego króla odsłoniętego na atak`;
          } else {
            headline = `${moveLabel}?? exposes your king to a fierce attack${seqSuffix}`;
            simpleHeadline = `${actor.text} leaves your king exposed to attack`;
          }
        } else if (init.passedPawn) {
          motif = 'initiative';
          const seqSuffix = comboLabel ? ` (${comboLabel})` : '';
          if (pl) {
            headline = `${moveLabel}?? dopuszcza groźnego wolnego piona${seqSuffix}`;
            simpleHeadline = `${actor.text} pozwala groźnemu pionowi biec do promocji`;
          } else {
            headline = `${moveLabel}?? lets a dangerous passed pawn advance${seqSuffix}`;
            simpleHeadline = `${actor.text} lets a dangerous pawn race toward promotion`;
          }
        }
      }

      if (!headline) {
        const allowText = comboLabel || pv0Label;
        if (pl) {
          headline = allowText
            ? `${moveLabel}?? traci ${dropStrPl} piona — pozwala na ${allowText}`
            : `${moveLabel}?? traci ${dropStrPl} piona`;
          simpleHeadline = pv0
            ? (hadAdvantage
              ? `${actor.text} ${verbPl(actor, 'oddał', 'oddała')} dużą przewagę${simplePunishTail}`
              : `${actor.text} ${verbPl(actor, 'osłabił', 'osłabiła')} Twoją pozycję${simplePunishTail}`)
            : `${actor.text} ${verbPl(actor, 'wpędził', 'wpędziła')} Cię w poważne kłopoty`;
        } else {
          headline = allowText
            ? `${moveLabel}?? drops ${dropStr} pawns — allows ${allowText}`
            : `${moveLabel}?? drops ${dropStr} pawns`;
          simpleHeadline = pv0
            ? (hadAdvantage
              ? `${actor.text} gave away a big advantage${simplePunishTail}`
              : `${actor.text} weakened your position${simplePunishTail}`)
            : `${actor.text} put you in serious trouble`;
        }
      }
    }
  }

  const steps = buildPunishSteps({
    fenBefore,
    fenAfter,
    playedMove,
    settledPunish: settled,
    playerColor,
    bestUci,
    bestLabel,
    bestPrincipleTag,
    defenderCue,
    totalMatSwing,
    verdict,
    isMissedWinView: false,
    isMultiMoveTactic,
    simple,
    locale: loc
  });

  // Also build an alternate gold Best Line replay so clicking `Best: ...` on double-whammies
  // (or any blunder with a multi-ply best PV) lets you watch what you should have played!
  let altSteps = [];
  if (effectiveBestPv.length >= 2 && bestUci !== playedMove.uci) {
    const settledBest = settleTacticalLine(fenBefore, effectiveBestPv, playerColor, {
      expectMate: Boolean(verdict?.prevMate !== null && verdict?.prevMate > 0)
    });
    if (settledBest.length >= 2) {
      altSteps = buildBestLineSteps({
        fenBefore,
        settledBest,
        playerColor,
        bestLabel,
        bestPrincipleTag,
        verdict,
        simple,
        locale: loc
      });
    }
  }

  let evalBadge = '';
  if (verdict?.reason === 'mate' && verdict?.mateIn) {
    evalBadge = `-M${verdict.mateIn}`;
  } else if (
    (verdict?.prevMate !== null && verdict?.prevMate !== undefined) ||
    (verdict?.currMate !== null && verdict?.currMate !== undefined)
  ) {
    const prevStr = formatEvalScore(verdict?.prevCp ?? null, verdict?.prevMate ?? null);
    const currStr = formatEvalScore(verdict?.currCp ?? null, verdict?.currMate ?? null);
    evalBadge = `${prevStr} → ${currStr}`;
  } else if (verdict?.dropCp) {
    evalBadge = `-${(verdict.dropCp / 100).toFixed(1)}`;
  }

  const punishLineSan = formatPvSan(fenAfter, effectivePunishPv, 8);
  const missedBestLineSan = formatPvSan(fenBefore, effectiveBestPv, 8);

  const copyText = formatBlunderAnalysisForClipboard({
    pgn,
    fenBefore,
    fenAfter,
    moveLabel,
    bestLabel,
    punishLineSan,
    missedBestLineSan,
    headline,
    verdict,
    bossName,
    bossElo,
    playerColor,
    isMissedWin: false,
    locale: loc
  });

  // Restrict #pmBadge motif suffix to sharp tactical patterns only (omit noisy/redundant
  // tags like hanging piece, undefended, bad trade, or positional so the header stays high-signal).
  const motifBadgeKey =
    motif === 'pin_skewer'
      ? (pinSkewerKind === 'skewer' ? 'skewer' : 'pin')
      : (
          motif === 'mate' ||
          motif === 'fork' ||
          motif === 'discovered' ||
          motif === 'trapped' ||
          motif === 'promotion' ||
          motif === 'poisoned'
        )
        ? motif
        : null;
  const blunderBaseBadge = t('pm.badgeBlunder', null, loc);
  const blunderBadge = motifBadgeKey
    ? `${blunderBaseBadge} · ${t(`pm.motif.${motifBadgeKey}`, null, loc)}`
    : blunderBaseBadge;

  return {
    isMissedWin: false,
    motif,
    isMultiMoveTactic,
    payoffStepIndex,
    badge: blunderBadge,
    headline: simple ? simpleHeadline : headline,
    bestLabel: bestLabel && bestSan !== playedMove.san ? bestLabel : null,
    bestPrincipleTag: bestLabel && bestSan !== playedMove.san ? bestPrincipleTag : null,
    evalBadge: simple ? '' : evalBadge,
    steps,
    startStepIndex: 1,
    altSteps,
    altLabel: bestLabel
      ? (simple ? (pl ? 'Lepszy ruch' : 'Better move') : (pl ? 'Najlepsza linia' : 'Best Line'))
      : null,
    primaryLabel: simple ? (pl ? 'Kara' : 'Punish') : (pl ? 'Kara' : 'Punishment'),
    punishLineSan,
    missedBestLineSan,
    copyText
  };
}

/**
 * True if `punishPv` immediately punishes the player's move tactically (wins a piece >= 3 pts
 * or delivers a material-winning discovered check). Used on double-whammies so a player who
 * hung a piece while ahead sees the Blunder punishment first instead of a quiet Missed Win.
 */
export function hasImmediateTacticalRefutation(fenAfter, playedMove, punishPv = []) {
  if (!punishPv || !punishPv.length || !playedMove) return false;
  const playerColor = playedMove.color;
  const oppColor = oppositeColor(playerColor);
  const settled = settleTacticalLine(fenAfter, punishPv, oppColor, { expectMate: false });
  if (!settled.length) return false;

  const pv0Step = settled[0];
  const pv0 = pv0Step.move;
  const matLost = settled[settled.length - 1].matGain;
  if (matLost >= 3) return true;
  if (pv0.captured && (PIECE_VALUES[pv0.captured] || 0) >= 3 && matLost >= 2) return true;

  const afterPv0 = new Chess(pv0Step.fen);
  if (afterPv0.inCheck(playerColor)) {
    const disc = detectDiscoveredAttack(afterPv0, pv0, playerColor);
    if (disc?.isCheck && matLost >= 1) return true;
  }
  return false;
}

/**
 * Compact, self-contained clipboard block for pasting into any external AI or chess board.
 */
export function formatBlunderAnalysisForClipboard({
  pgn,
  fenBefore,
  fenAfter,
  moveLabel,
  bestLabel,
  punishLineSan,
  missedBestLineSan,
  headline,
  verdict,
  bossName,
  bossElo,
  playerColor,
  isMissedWin = false,
  locale = null
}) {
  const pl = resolveLoc(locale) === 'pl';
  const side = pl
    ? (playerColor === 'w' ? 'Białe' : 'Czarne')
    : (playerColor === 'w' ? 'White' : 'Black');
  const prevStr = formatEvalScore(verdict?.prevCp ?? null, verdict?.prevMate ?? null);
  const currStr = formatEvalScore(verdict?.currCp ?? null, verdict?.currMate ?? null);

  const lines = pl
    ? [
      isMissedWin ? 'Chess Crypt — Analiza przeoczonej wygranej' : 'Chess Crypt — Analiza podstawki',
      `Kolor: ${side} vs ${bossName} (${bossElo} Elo)`,
      `${isMissedWin ? 'Zagrany ruch' : 'Podstawka'}: ${moveLabel}${isMissedWin ? '?' : '??'} (${prevStr} -> ${currStr})`,
      `Przyczyna: ${headline}`
    ]
    : [
      isMissedWin ? 'Chess Crypt — Missed Win Analysis' : 'Chess Crypt — Blunder Analysis',
      `Playing as: ${side} vs ${bossName} (${bossElo} Elo)`,
      `${isMissedWin ? 'Move played' : 'Blunder'}: ${moveLabel}${isMissedWin ? '?' : '??'} (${prevStr} -> ${currStr})`,
      `Cause: ${headline}`
    ];
  if (bestLabel) {
    lines.push(
      pl
        ? `Najlepszy ruch: ${bestLabel}${missedBestLineSan ? ` (linia: ${missedBestLineSan})` : ''}`
        : `Best move: ${bestLabel}${missedBestLineSan ? ` (line: ${missedBestLineSan})` : ''}`
    );
  }
  if (punishLineSan) {
    lines.push(
      pl
        ? `${isMissedWin ? 'Odpowiedź rywala (PV)' : 'Obalenie (PV)'}: ${punishLineSan}`
        : `${isMissedWin ? 'Opponent reply PV' : 'Refutation PV'}: ${punishLineSan}`
    );
  }
  lines.push(pl ? `FEN (przed ruchem): ${fenBefore}` : `FEN (before move): ${fenBefore}`);
  lines.push(pl ? `FEN (po ruchu): ${fenAfter}` : `FEN (after move): ${fenAfter}`);
  if (pgn) {
    lines.push('', 'PGN:', pgn.trim());
  }
  return lines.join('\n');
}

/**
 * Analyze a slow-bleed / sustained lost position (or checkmate/resign post-mortem)
 * using the current game's evaluated player moves.
 * Pinpoints "Patient Zero" — the exact move where the eval first crossed from healthy
 * into losing territory without recovering — plus up to 2 pre-collapse milestone leaks.
 */
export function analyzeBleedOut({
  moveEvalLog = [],
  currentFen,
  currentCp = null,
  currentMate = null,
  pgn = '',
  bossName = 'Boss',
  bossElo = 1000,
  playerColor = 'w',
  badge = null,
  isBleedOut = true,
  customHeadline = null,
  displayMode = 'standard',
  locale = null
}) {
  const loc = resolveLoc(locale);
  const pl = loc === 'pl';
  const simple = displayMode === 'simple';
  const resolvedBadge = badge || t('pm.badgeBledOut', null, loc);

  // 1. Walk backwards to find where the current losing spiral actually began,
  // checking both currCp (left move healthy) and prevCp (entered move healthy after boss forgave earlier blunders).
  const isHealthyEval = (cp, mate) => {
    if (mate !== null && mate !== undefined && mate < 0) return false;
    return (cp ?? 0) > -100;
  };
  let searchStartIdx = 0;
  for (let i = moveEvalLog.length - 1; i >= 0; i--) {
    const e = moveEvalLog[i];
    if (isHealthyEval(e.currCp, e.currMate)) {
      searchStartIdx = i + 1;
      break;
    }
    if (isHealthyEval(e.prevCp, e.prevMate)) {
      searchStartIdx = i;
      break;
    }
  }

  // 2. Patient Zero: first meaningful leak at/after searchStartIdx that pushed <= -1.2 (or opponent forced mate)
  let patientZero = null;
  for (let i = searchStartIdx; i < moveEvalLog.length; i++) {
    const e = moveEvalLog[i];
    const isLostAfter =
      (e.currMate !== null && e.currMate !== undefined && e.currMate < 0) ||
      (e.currCp ?? 0) <= -120;
    if (isLostAfter && ((e.dropCp || 0) >= 45 || (e.winDrop || 0) >= 4)) {
      patientZero = e;
      break;
    }
  }
  // Fallback if position drifted via tiny steps: pick first meaningful leak at/after searchStartIdx
  if (!patientZero) {
    for (let i = searchStartIdx; i < moveEvalLog.length; i++) {
      const e = moveEvalLog[i];
      if ((e.dropCp || 0) >= 50 || (e.winDrop || 0) >= 5) {
        patientZero = e;
        break;
      }
    }
  }

  // 3. Up to 2 subsequent milestone leaks (prefer pre-collapse moves before -3.5, ignoring garbage time)
  const leaks = [];
  if (patientZero) {
    leaks.push({ ...patientZero, isOrigin: true });
    const postOrigin = moveEvalLog.filter(
      (e) => e.plyIndex > patientZero.plyIndex && (e.winDrop || 0) >= 5 && (e.dropCp || 0) >= 50
    );
    const preCollapse = postOrigin.filter((e) => (e.prevCp ?? 0) > -350);
    const pool = preCollapse.length > 0 ? preCollapse : postOrigin;
    const milestones = [...pool]
      .sort((a, b) => (b.winDrop || 0) - (a.winDrop || 0))
      .slice(0, 2)
      .sort((a, b) => a.plyIndex - b.plyIndex);
    for (const m of milestones) {
      leaks.push({ ...m, isOrigin: false });
    }
  } else {
    // Ultimate fallback if never crossed cleanly
    const spiralSlice = moveEvalLog.slice(searchStartIdx);
    const sourceLog = spiralSlice.length > 0 ? spiralSlice : moveEvalLog;
    const top = [...sourceLog]
      .filter((e) => (e.winDrop || 0) >= 5 && (e.dropCp || 0) >= 50)
      .sort((a, b) => (b.winDrop || 0) - (a.winDrop || 0))
      .slice(0, 3)
      .sort((a, b) => a.plyIndex - b.plyIndex);
    top.forEach((e, idx) => leaks.push({ ...e, isOrigin: idx === 0 }));
  }

  const steps = [];
  const leakSummaries = [];

  for (let i = 0; i < leaks.length; i++) {
    const lk = leaks[i];
    const beforeChess = new Chess(lk.fenBefore);
    const bestSan = lk.missedBestUci ? beforeChess.uciToSan(lk.missedBestUci) : null;
    const moveText = formatMoveLabel(lk.moveNumber, lk.played.color, lk.played.san);
    const bestText = bestSan ? formatMoveLabel(lk.moveNumber, lk.played.color, bestSan) : null;
    const prevStr = formatEvalScore(lk.prevCp, lk.prevMate);
    const currStr = formatEvalScore(lk.currCp, lk.currMate);
    const hasMate =
      (lk.prevMate !== null && lk.prevMate !== undefined) ||
      (lk.currMate !== null && lk.currMate !== undefined);
    const dropStr = hasMate ? `${prevStr}→${currStr}` : `-${((lk.dropCp || 0) / 100).toFixed(1)}`;

    const arrows = [];
    // Show what the player played (crimson) vs best move (gold), both legal on fenBefore
    arrows.push({ from: lk.played.fromAlg, to: lk.played.toAlg, kind: 'playedMistake' });
    if (lk.missedBestUci && lk.missedBestUci.length >= 4 && lk.missedBestUci !== lk.played.uci) {
      arrows.push({
        from: lk.missedBestUci.slice(0, 2),
        to: lk.missedBestUci.slice(2, 4),
        kind: 'best'
      });
    }

    const compactPlayed = formatChipMove(lk.moveNumber, lk.played.color, lk.played.san);
    const compactBest = bestSan ? formatChipMove(lk.moveNumber, lk.played.color, bestSan) : null;
    const hasBestArrow = arrows.some((a) => a.kind === 'best');
    const lkPrinciple = hasBestArrow && lk.missedBestUci
      ? classifyMovePrinciple(lk.fenBefore, lk.missedBestUci, {
        evalCp: lk.prevCp ?? null,
        evalMate: lk.prevMate ?? null,
        locale: loc
      })
      : null;
    const lkTag = lkPrinciple && !lkPrinciple.isFallback ? lkPrinciple.shortTag : null;
    const prefixTag = pl
      ? (lk.isOrigin ? 'Punkt zwrotny · ' : 'Błąd · ')
      : (lk.isOrigin ? 'Turning point · ' : 'Mistake · ');
    const simpleTag = pl
      ? (lk.isOrigin ? 'Punkt zwrotny' : 'Błąd')
      : (lk.isOrigin ? 'Turning point' : 'Mistake');

    let caption;
    let captionTitle;
    if (simple) {
      caption = pl
        ? `${simpleTag} w ruchu ${lk.moveNumber} (${pieceForm(lk.played.piece, 'nom', 'pl')})${hasBestArrow ? (lkTag ? ` · Lepiej: ${lkTag}` : ' · Złota strzałka była lepsza') : ''}`
        : `${simpleTag} on Move ${lk.moveNumber} (${pieceName(lk.played.piece, 'en')})${hasBestArrow ? (lkTag ? ` · Better: ${lkTag}` : ' · Gold arrow was better') : ''}`;
      captionTitle = caption;
    } else if (pl) {
      caption = compactBest
        ? `Zagrano: ${compactPlayed} · Najlepszy: ${compactBest}${lkTag ? ` · ${lkTag}` : ''}`
        : `${prefixTag}${moveText} (${prevStr} → ${currStr})`;
      captionTitle = bestText
        ? `${prefixTag}${moveText} (${prevStr} → ${currStr}) · Najlepszy: ${bestText}${lkTag ? ` · ${lkTag}` : ''}`
        : `${prefixTag}${moveText} (${prevStr} → ${currStr})`;
    } else {
      caption = compactBest
        ? `Played: ${compactPlayed} · Best: ${compactBest}${lkTag ? ` · ${lkTag}` : ''}`
        : `${prefixTag}${moveText} (${prevStr} → ${currStr})`;
      captionTitle = bestText
        ? `${prefixTag}${moveText} (${prevStr} → ${currStr}) · Best: ${bestText}${lkTag ? ` · ${lkTag}` : ''}`
        : `${prefixTag}${moveText} (${prevStr} → ${currStr})`;
    }

    const baseChip = `${compactPlayed} (${dropStr})`;
    const chipLabel = simple
      ? (pl
        ? (lk.isOrigin ? `↓ Ruch ${lk.moveNumber}` : `Ruch ${lk.moveNumber}`)
        : (lk.isOrigin ? `↓ Move ${lk.moveNumber}` : `Move ${lk.moveNumber}`))
      : (lk.isOrigin ? `↓ ${baseChip}` : baseChip);
    steps.push({
      index: i,
      kind: lk.isOrigin ? 'origin' : 'blunder',
      isOrigin: Boolean(lk.isOrigin),
      isMistake: true,
      isCurrentPos: false,
      chipLabel,
      caption,
      captionTitle,
      fen: lk.fenBefore,
      move: null,
      lastMove: null,
      arrows,
      highlights: [{ sq: lk.played.from, kind: 'blunder' }],
      evalPlayer: { cp: lk.currCp ?? null, mate: lk.currMate ?? null },
      rewindToPly: lk.plyIndex - 1,
      rewindMoveNumber: lk.moveNumber,
      rewindLabel: moveText
    });

    const originTag = lk.isOrigin ? (pl ? '[Punkt zwrotny] ' : '[Turning Point] ') : '';
    leakSummaries.push(
      bestText
        ? (pl
          ? `${originTag}${moveText} (${prevStr} -> ${currStr}, najlepszy ${bestText})`
          : `${originTag}${moveText} (${prevStr} -> ${currStr}, best ${bestText})`)
        : `${originTag}${moveText} (${prevStr} -> ${currStr})`
    );
  }

  // Append current board position as the final reference chip
  if (steps.length > 0 && currentFen) {
    const currScoreStr = formatEvalScore(currentCp, currentMate);
    const nowCaption = pl
      ? (simple ? 'Bieżąca pozycja' : `Bieżąca pozycja (${currScoreStr})`)
      : (simple ? 'Current position' : `Current position (${currScoreStr})`);
    steps.push({
      index: steps.length,
      kind: 'reply',
      isOrigin: false,
      isMistake: false,
      isCurrentPos: true,
      chipLabel: pl ? 'Teraz' : 'Now',
      caption: nowCaption,
      captionTitle: nowCaption,
      fen: currentFen,
      move: null,
      lastMove: null,
      arrows: [],
      highlights: [],
      evalPlayer: { cp: currentCp ?? null, mate: currentMate ?? null },
      rewindToPly: steps[0].rewindToPly,
      rewindMoveNumber: steps[0].rewindMoveNumber,
      rewindLabel: steps[0].rewindLabel
    });
  }

  const evalBadge = formatEvalScore(currentCp, currentMate);
  const firstLeak = leaks[0] || null;
  const firstMoveText = firstLeak
    ? formatMoveLabel(firstLeak.moveNumber, firstLeak.played.color, firstLeak.played.san)
    : null;
  const firstSwing = firstLeak
    ? `${formatEvalScore(firstLeak.prevCp, firstLeak.prevMate)} → ${formatEvalScore(firstLeak.currCp, firstLeak.currMate)}`
    : '';

  let standardHeadline;
  if (customHeadline) {
    standardHeadline = customHeadline;
  } else if (pl) {
    standardHeadline = firstMoveText && leaks.length >= 2
      ? `Załamanie zaczęło się od ${firstMoveText} (${firstSwing}) — ${leaks.length} ${pluralPl(leaks.length, 'błąd', 'błędy', 'błędów')}`
      : firstMoveText
        ? `Załamanie zaczęło się od ${firstMoveText} (${firstSwing})`
        : `Pozycja osunęła się w przegraną końcówkę (${evalBadge})`;
  } else {
    standardHeadline = firstMoveText && leaks.length >= 2
      ? `Spiral started on ${firstMoveText} (${firstSwing}) across ${leaks.length} ${pluralEn(leaks.length, 'mistake', 'mistakes')}`
      : firstMoveText
        ? `Spiral started on ${firstMoveText} (${firstSwing})`
        : `Position slipped into a lost endgame (${evalBadge})`;
  }

  const firstHasBestArrow = Boolean(
    firstLeak?.missedBestUci &&
    firstLeak.missedBestUci.length >= 4 &&
    firstLeak.missedBestUci !== firstLeak.played?.uci
  );
  let simpleHeadline;
  if (customHeadline) {
    simpleHeadline = customHeadline;
  } else if (pl) {
    const arrowHint = firstHasBestArrow ? ' — czerwona to Twój ruch, złota to lepsza opcja' : '';
    simpleHeadline = firstLeak && leaks.length >= 2
      ? `Kłopoty zaczęły się w ruchu ${firstLeak.moveNumber} (${pieceForm(firstLeak.played.piece, 'nom', 'pl')}) — ${leaks.length} ${pluralPl(leaks.length, 'błąd', 'błędy', 'błędów')}${arrowHint}`
      : firstLeak
        ? `Kłopoty zaczęły się w ruchu ${firstLeak.moveNumber} (${pieceForm(firstLeak.played.piece, 'nom', 'pl')})${arrowHint}`
        : 'Twoja pozycja osunęła się w przegraną końcówkę';
  } else {
    const arrowHint = firstHasBestArrow ? ' — red shows your move, gold shows a better option' : '';
    simpleHeadline = firstLeak && leaks.length >= 2
      ? `Trouble started on move ${firstLeak.moveNumber} (your ${pieceName(firstLeak.played.piece, 'en')}) across ${leaks.length} ${pluralEn(leaks.length, 'mistake', 'mistakes')}${arrowHint}`
      : firstLeak
        ? `Trouble started on move ${firstLeak.moveNumber} (your ${pieceName(firstLeak.played.piece, 'en')})${arrowHint}`
        : 'Your position slipped into a losing endgame';
  }

  const side = pl
    ? (playerColor === 'w' ? 'Białe' : 'Czarne')
    : (playerColor === 'w' ? 'White' : 'Black');
  const copyLines = pl
    ? [
      `Chess Crypt — ${isBleedOut ? 'Wykrwawienie (Punkty zwrotne)' : 'Punkty zwrotne partii'}`,
      `Kolor: ${side} vs ${bossName} (${bossElo} Elo)`,
      `Podsumowanie: ${standardHeadline}`,
      `Bieżąca ocena: ${evalBadge}`
    ]
    : [
      `Chess Crypt — ${isBleedOut ? 'Bled Out (Turning Points)' : 'Game Turning Points'}`,
      `Playing as: ${side} vs ${bossName} (${bossElo} Elo)`,
      `Summary: ${standardHeadline}`,
      `Current eval: ${evalBadge}`
    ];
  if (leakSummaries.length) {
    copyLines.push(pl ? 'Kluczowe błędy:' : 'Key mistakes:');
    leakSummaries.forEach((s) => copyLines.push(`- ${s}`));
  }
  if (currentFen) {
    copyLines.push(pl ? `Końcowy FEN: ${currentFen}` : `Final FEN: ${currentFen}`);
  }
  if (pgn) {
    copyLines.push('', 'PGN:', pgn.trim());
  }

  const mistakePlies = leaks.map((l) => ({ plyIndex: l.plyIndex, isOrigin: Boolean(l.isOrigin) }));
  return {
    badge: resolvedBadge,
    headline: simple ? simpleHeadline : standardHeadline,
    evalBadge: simple ? '' : evalBadge,
    steps,
    mistakesCount: leaks.length,
    mistakePlies,
    leaksCount: leaks.length,
    leakPlies: mistakePlies,
    copyText: copyLines.join('\n')
  };
}

/**
 * Build full ply-by-ply game playback steps from `chess.startFen` + `chess.history`.
 * Optionally annotates player moves logged in `moveEvalLog`, attaches per-ply Vitality evals,
 * compares played vs Stockfish best move, highlights turning-point `mistakePlies`,
 * and computes safe player-turn `rewindToPly` targets.
 */
export function buildGameHistorySteps({
  chess,
  moveEvalLog = [],
  mistakePlies = [],
  leakPlies = [],
  playerColor = 'w',
  finalEval = null,
  displayMode = 'standard',
  locale = null
}) {
  if (!chess || !Array.isArray(chess.history) || chess.history.length === 0) {
    return [];
  }

  const loc = resolveLoc(locale);
  const pl = loc === 'pl';
  const simple = displayMode === 'simple';
  const history = chess.history;
  const totalPlies = history.length;
  const totalMoves = Math.max(1, Math.ceil(totalPlies / 2));

  const evalByPly = new Map();
  for (const e of moveEvalLog) {
    if (e && Number.isFinite(e.plyIndex)) {
      evalByPly.set(e.plyIndex, e);
    }
  }

  const effectiveMistakePlies = mistakePlies.length ? mistakePlies : leakPlies;
  const mistakeByPly = new Map();
  for (const mp of effectiveMistakePlies) {
    if (mp && Number.isFinite(mp.plyIndex)) {
      mistakeByPly.set(mp.plyIndex, Boolean(mp.isOrigin));
    }
  }

  // Helper: resolve a valid rewind target ply (< totalPlies) that always lands on playerColor's turn
  const resolveRewindForStart = () => {
    const startTurn = String(chess?.startFen || '').trim().split(/\s+/)[1] === 'b' ? 'b' : 'w';
    const firstMover = history[0]?.move?.color || startTurn;
    if (firstMover === playerColor) {
      return { rewindToPly: 0, rewindMoveNumber: history[0]?.fullMoves ?? 1 };
    }
    if (totalPlies >= 2) {
      return { rewindToPly: 1, rewindMoveNumber: history[1]?.fullMoves ?? 1 };
    }
    return { rewindToPly: null, rewindMoveNumber: null };
  };

  const steps = [];
  const startRewind = resolveRewindForStart();
  const neutralEval = { cp: 0, mate: null };
  const startCaption = pl
    ? (simple
      ? `Pozycja startowa · ${totalMoves} ${pluralPl(totalMoves, 'ruch', 'ruchy', 'ruchów')}`
      : `Pozycja startowa · ${totalPlies} ${pluralPl(totalPlies, 'półruch', 'półruchy', 'półruchów')}`)
    : (simple
      ? `Starting position · ${totalMoves} ${pluralEn(totalMoves, 'move', 'moves')} played`
      : `Starting position · ${totalPlies} ${pluralEn(totalPlies, 'ply', 'plies')} played`);
  steps.push({
    index: 0,
    ply: 0,
    kind: 'before',
    isOrigin: false,
    isMistake: false,
    chipLabel: 'Start',
    caption: startCaption,
    captionTitle: startCaption,
    fen: chess.startFen,
    move: null,
    lastMove: null,
    arrows: [],
    highlights: [],
    evalPlayer: neutralEval,
    rewindToPly: startRewind.rewindToPly,
    rewindMoveNumber: startRewind.rewindMoveNumber
  });

  let lastKnownEval = neutralEval;

  for (let i = 0; i < totalPlies; i++) {
    const snap = history[i];
    const ply = i + 1;
    const move = snap.move;
    const moveNumber = snap.fullMoves;
    const isPlayerMove = move.color === playerColor;
    const moveText = formatMoveLabel(moveNumber, move.color, snap.san);
    const compactMove = formatChipMove(moveNumber, move.color, snap.san);

    const evalEntry = evalByPly.get(ply) || null;
    const nextEvalEntry = evalByPly.get(ply + 1) || null;
    const isMarkedMistake = mistakeByPly.has(ply);
    const isOrigin = mistakeByPly.get(ply) === true;
    const isBlunderMove = Boolean(evalEntry?.isBlunder);
    const isMissedWinMove = Boolean(evalEntry?.isMissedWin);
    const isNegativeEval = Boolean(
      evalEntry && (
        (evalEntry.currMate !== null && evalEntry.currMate !== undefined && evalEntry.currMate < 0) ||
        (evalEntry.currCp ?? 0) < -40
      )
    );
    const isInaccuracy = Boolean(
      evalEntry &&
      !isBlunderMove &&
      !isMissedWinMove &&
      (evalEntry.winDrop || 0) >= 8 &&
      (evalEntry.dropCp || 0) >= 50 &&
      isNegativeEval
    );
    const isMistake = isOrigin || isBlunderMove || isMarkedMistake || isInaccuracy;

    // Resolve this ply's evaluated Vitality score:
    // - Evaluated player ply -> its currCp/currMate
    // - Opponent ply followed by an evaluated player ply -> next ply's prevCp/prevMate
    // - Final ply with finalEval -> finalEval
    // - Otherwise carry forward last known eval
    let stepEval = lastKnownEval;
    if (evalEntry && (evalEntry.currCp !== undefined || evalEntry.currMate !== undefined)) {
      stepEval = { cp: evalEntry.currCp ?? null, mate: evalEntry.currMate ?? null };
    } else if (!isPlayerMove && nextEvalEntry && (nextEvalEntry.prevCp !== undefined || nextEvalEntry.prevMate !== undefined)) {
      stepEval = { cp: nextEvalEntry.prevCp ?? null, mate: nextEvalEntry.prevMate ?? null };
    } else if (ply === totalPlies && finalEval) {
      stepEval = {
        cp: finalEval.cp ?? null,
        mate: finalEval.mate ?? null,
        ...(finalEval.checkmate ? { checkmate: finalEval.checkmate } : {})
      };
    }
    lastKnownEval = stepEval;

    let kind = isPlayerMove ? 'game-player' : 'reply';
    if (isOrigin) kind = 'origin';
    else if (isBlunderMove || isMarkedMistake) kind = 'blunder';
    else if (isInaccuracy) kind = 'inaccuracy';
    else if (isMissedWinMove) kind = 'best';

    let chipLabel;
    if (simple) {
      if (isPlayerMove) {
        if (pl) {
          chipLabel = isOrigin
            ? `↓ Ruch ${moveNumber}`
            : isBlunderMove
              ? 'Błąd'
              : `Ruch ${moveNumber}`;
        } else {
          chipLabel = isOrigin
            ? `↓ Move ${moveNumber}`
            : isBlunderMove
              ? 'Mistake'
              : `Move ${moveNumber}`;
        }
      } else {
        chipLabel = `Boss ${moveNumber}`;
      }
    } else {
      chipLabel = isOrigin
        ? `↓ ${compactMove}`
        : isBlunderMove
          ? `${compactMove}??`
          : compactMove;
    }

    const simpleClause = simpleMoveClause(move, { isPlayer: isPlayerMove, pastTense: true, locale: loc });
    let caption = simple
      ? (pl ? `Ruch ${moveNumber} · ${simpleClause}` : `Move ${moveNumber} · ${simpleClause}`)
      : `${ply}/${totalPlies} · ${moveText}`;
    let captionTitle = caption;
    const arrows = [];
    const highlights = [];

    if (evalEntry && isPlayerMove) {
      const prevStr = formatEvalScore(evalEntry.prevCp, evalEntry.prevMate);
      const currStr = formatEvalScore(evalEntry.currCp, evalEntry.currMate);
      const isAnnotated = isMistake || isMissedWinMove;

      const bestUci = evalEntry.missedBestUci;
      const hasDifferentBest = Boolean(
        bestUci &&
        bestUci.length >= 4 &&
        bestUci.toLowerCase() !== move.uci?.toLowerCase()
      );
      const meaningfulDiff = hasDifferentBest && (
        isAnnotated ||
        (evalEntry.dropCp || 0) >= 20 ||
        (evalEntry.winDrop || 0) >= 2
      );

      let bestSan = null;
      let bestText = null;
      let compactBest = null;
      if (meaningfulDiff) {
        try {
          bestSan = new Chess(snap.fenBefore).uciToSan(bestUci);
          if (bestSan) {
            bestText = formatMoveLabel(moveNumber, move.color, bestSan);
            compactBest = formatChipMove(moveNumber, move.color, bestSan);
          }
        } catch {
          // Ignore malformed FEN edge case
        }
      }

      if (isMistake) {
        highlights.push({ sq: move.from, kind: 'blunder' });
        highlights.push({ sq: move.to, kind: 'blunder' });
      }

      if (meaningfulDiff && compactBest) {
        arrows.push({
          from: move.fromAlg,
          to: move.toAlg,
          kind: isMistake ? 'playedMistake' : 'played'
        });
        arrows.push({
          from: bestUci.slice(0, 2),
          to: bestUci.slice(2, 4),
          kind: 'best'
        });
      } else if (isMistake && evalEntry.punishUci && evalEntry.punishUci.length >= 4) {
        arrows.push({
          from: evalEntry.punishUci.slice(0, 2),
          to: evalEntry.punishUci.slice(2, 4),
          kind: isBlunderMove ? 'punish' : 'threat'
        });
      }

      if (simple) {
        const hasBestArrow = Boolean(meaningfulDiff && compactBest);
        if (pl) {
          if (isAnnotated) {
            const simpleTag = isBlunderMove
              ? 'Błąd'
              : isMissedWinMove
                ? (evalEntry.reason === 'missed_mate' ? 'Przeoczony mat' : 'Przeoczona wygrana')
                : isOrigin
                  ? 'Punkt zwrotny'
                  : 'Błąd';
            caption = hasBestArrow
              ? `Ruch ${moveNumber} · ${simpleTag} · Złota strzałka była lepsza`
              : `Ruch ${moveNumber} · ${simpleTag} (${simpleClause})`;
          } else if (hasBestArrow) {
            caption = `Ruch ${moveNumber} · ${simpleClause} · Złota strzałka była nieco lepsza`;
          } else {
            const matchedBest = Boolean(bestUci && bestUci.toLowerCase() === move.uci?.toLowerCase());
            caption = matchedBest
              ? `Ruch ${moveNumber} · Najlepszy ruch (${simpleClause})`
              : `Ruch ${moveNumber} · ${simpleClause}`;
          }
          captionTitle = caption;
        } else {
          if (isAnnotated) {
            const simpleTag = isBlunderMove
              ? 'Mistake'
              : isMissedWinMove
                ? (evalEntry.reason === 'missed_mate' ? 'Missed checkmate' : 'Missed win')
                : isOrigin
                  ? 'Turning point'
                  : 'Mistake';
            caption = hasBestArrow
              ? `Move ${moveNumber} · ${simpleTag} · Gold arrow was better`
              : `Move ${moveNumber} · ${simpleTag} (${simpleClause})`;
          } else if (hasBestArrow) {
            caption = `Move ${moveNumber} · ${simpleClause} · Gold arrow was slightly better`;
          } else {
            const matchedBest = Boolean(bestUci && bestUci.toLowerCase() === move.uci?.toLowerCase());
            caption = matchedBest
              ? `Move ${moveNumber} · Best move (${simpleClause})`
              : `Move ${moveNumber} · ${simpleClause}`;
          }
          captionTitle = caption;
        }
      } else if (pl) {
        if (isAnnotated) {
          const tag = isBlunderMove
            ? 'Podstawka · '
            : isMissedWinMove
              ? (evalEntry.reason === 'missed_mate' ? 'Przeoczony mat · ' : 'Przeoczona wygrana · ')
              : isOrigin
                ? 'Punkt zwrotny · '
                : 'Błąd · ';
          caption = compactBest
            ? `Zagrano: ${compactMove} · Najlepszy: ${compactBest}`
            : `${tag}${moveText} (${prevStr} → ${currStr})`;
          captionTitle = bestText
            ? `${tag}${moveText} (${prevStr} → ${currStr}) · Najlepszy: ${bestText}`
            : `${tag}${moveText} (${prevStr} → ${currStr})`;
        } else if (compactBest) {
          caption = `Zagrano: ${compactMove} · Najlepszy: ${compactBest}`;
          captionTitle = `Zagrano: ${moveText} (${currStr}) · Najlepszy: ${bestText}`;
        } else {
          const matchedBest = Boolean(bestUci && bestUci.toLowerCase() === move.uci?.toLowerCase());
          caption = matchedBest
            ? `Zagrano: ${compactMove} (${currStr}) · Najlepszy`
            : `${ply}/${totalPlies} · ${moveText} (${currStr})`;
          captionTitle = caption;
        }
      } else if (isAnnotated) {
        const tag = isBlunderMove
          ? 'Blunder · '
          : isMissedWinMove
            ? (evalEntry.reason === 'missed_mate' ? 'Missed Mate · ' : 'Missed Win · ')
            : isOrigin
              ? 'Turning point · '
              : 'Mistake · ';
        caption = compactBest
          ? `Played: ${compactMove} · Best: ${compactBest}`
          : `${tag}${moveText} (${prevStr} → ${currStr})`;
        captionTitle = bestText
          ? `${tag}${moveText} (${prevStr} → ${currStr}) · Best: ${bestText}`
          : `${tag}${moveText} (${prevStr} → ${currStr})`;
      } else if (compactBest) {
        caption = `Played: ${compactMove} · Best: ${compactBest}`;
        captionTitle = `Played: ${moveText} (${currStr}) · Best: ${bestText}`;
      } else {
        const matchedBest = Boolean(bestUci && bestUci.toLowerCase() === move.uci?.toLowerCase());
        caption = matchedBest
          ? `Played: ${compactMove} (${currStr}) · Best`
          : `${ply}/${totalPlies} · ${moveText} (${currStr})`;
        captionTitle = caption;
      }
    }

    // Rewind target always lands on playerColor's turn with rewindToPly < totalPlies
    let rewindToPly = null;
    let rewindMoveNumber = null;
    if (isPlayerMove) {
      // Viewing player's own move -> rewind right before it so player can replay it
      rewindToPly = ply - 1;
      rewindMoveNumber = moveNumber;
    } else if (ply < totalPlies) {
      // Viewing enemy move before player's next move -> rewind right after this enemy move
      rewindToPly = ply;
      rewindMoveNumber = history[ply].fullMoves;
    } else if (ply >= 2) {
      // Viewing final enemy move -> rewind before player's last move
      rewindToPly = ply - 2;
      rewindMoveNumber = history[ply - 2].fullMoves;
    }

    steps.push({
      index: ply,
      ply,
      kind,
      isOrigin,
      isMistake,
      chipLabel,
      caption,
      captionTitle,
      fen: snap.fenAfter,
      move,
      lastMove: { from: move.from, to: move.to },
      arrows,
      highlights,
      evalPlayer: stepEval,
      rewindToPly,
      rewindMoveNumber
    });
  }

  return steps;
}

/**
 * Compact clipboard block for non-blunder game endings (checkmate / victory / draw / resign).
 */
export function formatGameSummaryForClipboard({ pgn, fen, summary, bossName, bossElo, playerColor, locale = null }) {
  const pl = resolveLoc(locale) === 'pl';
  const side = pl
    ? (playerColor === 'w' ? 'Białe' : 'Czarne')
    : (playerColor === 'w' ? 'White' : 'Black');
  const lines = pl
    ? [
      'Chess Crypt — Zapis partii',
      `Kolor: ${side} vs ${bossName} (${bossElo} Elo)`,
      `Wynik: ${summary}`,
      `Końcowy FEN: ${fen}`
    ]
    : [
      'Chess Crypt — Game Notation',
      `Playing as: ${side} vs ${bossName} (${bossElo} Elo)`,
      `Result: ${summary}`,
      `Final FEN: ${fen}`
    ];
  if (pgn) {
    lines.push('', 'PGN:', pgn.trim());
  }
  return lines.join('\n');
}
