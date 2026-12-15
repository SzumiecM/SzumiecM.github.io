/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chesscrypt — Deterministic Tactical Blunder & Missed-Win Explainer
 * Pure vanilla JS, zero external calls, zero hallucinations.
 * Diffs pre/post-move attack-defense geometry and settles Stockfish's refutation
 * or missed winning PV into a concise 1-line diagnosis + step-by-step board replay
 * + AI-ready clipboard export.
 */

import { Chess, sqToAlgebraic, oppositeColor } from './chess.js';
import {
  getLocale,
  normalizeLocale,
  t,
  pluralPl,
  pluralEn,
  pieceForm,
  yourPiecePl,
  withPieceInsPl
} from './i18n.js?v=16';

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

  // Verify legality against self-check / pin
  return found.filter((att) => {
    const savedFrom = chess.board[att.sq];
    const savedTo = chess.board[sq];
    chess.board[att.sq] = null;
    chess.board[sq] = savedFrom;
    const exposed = chess.inCheck(color);
    chess.board[att.sq] = savedFrom;
    chess.board[sq] = savedTo;
    return !exposed;
  });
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

/**
 * Symmetric PV settler: walks a Stockfish PV from `startFen` watching
 * `benefactorColor`'s tactical gain (mate, promotion, or net material gain >= 2),
 * never cutting off mid-recapture.
 * Used identically for opponent punishment PVs AND player missed-win PVs.
 */
function settleTacticalLine(startFen, rawPv, benefactorColor, { expectMate = false } = {}) {
  const victimColor = oppositeColor(benefactorColor);
  const sim = new Chess(startFen);
  const startMat = materialBalance(sim, benefactorColor);
  const maxLimit = 8;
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

  let stop = Math.min(played.length, 3);

  // If the tactical payoff hasn't landed yet by ply 3 (e.g. 5-ply fork Qh5+ g6 Qxe5+ Qe7 Qxh8), extend to it
  if (played[stop - 1].matGain < 2) {
    for (let i = stop; i < played.length; i++) {
      stop = i + 1;
      if (played[i].matGain >= 2 || played[i].isPromo || played[i].isMate) {
        break;
      }
    }
  }

  // Never stop mid-exchange while recaptures, counter-captures, or checks are still firing
  while (stop < played.length) {
    const last = played[stop - 1];
    const next = played[stop];
    const sameSquareRecapture = next.isCapture && next.move.to === last.move.to;
    const counterCapture = last.isCapture && (next.isCapture || next.isCheck);
    const activeTactic = next.isPromo || next.isMate || sameSquareRecapture || counterCapture;
    const unsettledAfterVictimCapture = last.move.color === victimColor && next.isCapture;
    if (activeTactic || unsettledAfterVictimCapture) {
      stop++;
    } else {
      break;
    }
  }

  // Trim trailing quiet plies past ply 3 once material has already settled
  while (stop > 3) {
    const tail = played[stop - 1];
    const prev = played[stop - 2];
    if (!tail.isCapture && !tail.isCheck && !tail.isPromo && tail.matGain === prev.matGain) {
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
    const defended = attackersOf(afterMoveChess, sq, victimColor).length > 0;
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
  const fr = move.from >> 3;
  const fc = move.from & 7;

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
          if (isStrictlyBetween(slider.sq, sq, move.from)) {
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
 * Build gold replay steps for a winning `missedBestPv` starting from `fenBefore`.
 * Step 0: Before move (gold arrow for best0)
 * Step 1..K: Each move in the settled winning sequence.
 */
function buildBestLineSteps({ fenBefore, settledBest, playerColor, bestLabel, verdict, simple = false, locale = 'en' }) {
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
  steps.push({
    index: 0,
    kind: 'before',
    chipLabel: pl ? 'Przed' : 'Before',
    caption: simple
      ? (pl
        ? (best0 ? 'Przed Twoim ruchem · Złota strzałka pokazuje wygrywający ruch' : 'Pozycja przed Twoim ruchem')
        : (best0 ? 'Before your move · Gold arrow shows the winning move' : 'Position before your move'))
      : (pl
        ? (bestLabel ? `Przed Twoim ruchem · Wygrywający ruch: ${bestLabel}` : 'Pozycja przed Twoim ruchem')
        : (bestLabel ? `Before your move · Winning move was ${bestLabel}` : 'Position before your move')),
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
  defenderCue,
  totalMatSwing,
  verdict,
  isMissedWinView = false,
  simple = false,
  locale = 'en'
}) {
  const pl = locale === 'pl';
  const oppColor = oppositeColor(playerColor);
  const pv0Step = settledPunish[0] || null;
  const pv0 = pv0Step?.move || null;
  const pv0Label = pv0Step ? formatMoveLabel(pv0Step.moveNumber, oppColor, pv0.san) : null;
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

  steps.push({
    index: 0,
    kind: 'before',
    chipLabel: pl ? 'Przed' : 'Before',
    caption: simple
      ? (pl
        ? (step0Arrows.length ? 'Przed Twoim ruchem · Złota strzałka pokazuje lepszy ruch' : 'Pozycja przed Twoim ruchem')
        : (step0Arrows.length ? 'Before your move · Gold arrow shows a better move' : 'Position before your move'))
      : (pl
        ? (bestLabel ? `Przed Twoim ruchem · Najlepszy: ${bestLabel}` : 'Pozycja przed Twoim ruchem')
        : (bestLabel ? `Before your move · Best was ${bestLabel}` : 'Position before your move')),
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
          : (pv0 ? 'Twój błąd · Czerwona strzałka pokazuje karę' : 'Twój błąd'))
        : (isMissedWinView
          ? (pv0 ? 'Your move · Boss defends (arrow)' : 'Your move')
          : (pv0 ? 'Your mistake · Red arrow shows the punish' : 'Your mistake')))
      : (pl
        ? (isMissedWinView
          ? (pv0Label ? `Twój ruch · Boss utrzymuje się przez ${pv0Label}` : 'Twój ruch')
          : (pv0Label ? `Podstawka · Pozwala na ${pv0Label}` : 'Podstawka'))
        : (isMissedWinView
          ? (pv0Label ? `Your move · Boss holds with ${pv0Label}` : 'Your move')
          : (pv0Label ? `Your blunder · Allows ${pv0Label}` : 'Your blunder'))),
    fen: fenAfter,
    move: playedMove,
    lastMove: { from: playedMove.from, to: playedMove.to },
    arrows: step1Arrows,
    highlights: step1Highlights,
    evalPlayer: currEval
  });

  for (let i = 0; i < settledPunish.length; i++) {
    const s = settledPunish[i];
    const next = settledPunish[i + 1] || null;
    const isLast = i === settledPunish.length - 1;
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
    if (s.isMate) {
      const kSq = new Chess(s.fen).findKing(playerColor);
      if (kSq >= 0) highlights.push({ sq: kSq, kind: 'target' });
    } else if (s.isCapture && s.move.color === oppColor) {
      highlights.push({ sq: s.move.to, kind: 'target' });
    }

    let caption;
    if (simple) {
      const isPlayer = s.move.color === playerColor;
      const clause = simpleMoveClause(s.move, { isPlayer, pastTense: false, locale });
      if (pl) {
        caption = `Krok ${i + 1}/${settledPunish.length} · ${clause}`;
        if (s.isMate) {
          caption = isPlayer ? 'Dajesz mata!' : 'Boss daje mata!';
        } else if (isLast && totalMatSwing <= -2) {
          caption = `Krok ${i + 1}/${settledPunish.length} · ${clause} (tracisz materiał)`;
        } else if (isLast && verdict?.reason === 'mate' && verdict?.mateIn) {
          caption = `Krok ${i + 1}/${settledPunish.length} · Wymuszony mat nieunikniony`;
        }
      } else {
        caption = `Step ${i + 1}/${settledPunish.length} · ${clause}`;
        if (s.isMate) {
          caption = isPlayer ? 'You deliver checkmate!' : 'Boss delivers checkmate!';
        } else if (isLast && totalMatSwing <= -2) {
          caption = `Step ${i + 1}/${settledPunish.length} · ${clause} (you lose material)`;
        } else if (isLast && verdict?.reason === 'mate' && verdict?.mateIn) {
          caption = `Step ${i + 1}/${settledPunish.length} · Forced checkmate unavoidable`;
        }
      }
    } else if (pl) {
      caption = isMissedWinView
        ? `Kontynuacja ${i + 1}/${settledPunish.length} · ${moveText}`
        : `Kara ${i + 1}/${settledPunish.length} · ${moveText}`;
      if (s.isMate) {
        caption = `${moveText} — Mat!`;
      } else if (isLast && totalMatSwing <= -2) {
        caption = `${moveText} · Strata ${Math.abs(totalMatSwing)} pkt materiału`;
      } else if (isLast && verdict?.reason === 'mate' && verdict?.mateIn) {
        caption = `${moveText} · Wymuszony mat nieunikniony`;
      }
    } else {
      caption = isMissedWinView
        ? `Continuation ${i + 1}/${settledPunish.length} · ${moveText}`
        : `Punishment ${i + 1}/${settledPunish.length} · ${moveText}`;
      if (s.isMate) {
        caption = `${moveText} — Checkmate!`;
      } else if (isLast && totalMatSwing <= -2) {
        caption = `${moveText} · Down ${Math.abs(totalMatSwing)} pts of material`;
      } else if (isLast && verdict?.reason === 'mate' && verdict?.mateIn) {
        caption = `${moveText} · Forced mate unavoidable`;
      }
    }

    steps.push({
      index: i + 2,
      kind: 'punish',
      chipLabel: simple
        ? (pl ? `Krok ${i + 1}` : `Step ${i + 1}`)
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
  const pv0Step = settled[0] || null;
  const pv0 = pv0Step ? pv0Step.move : null;
  const afterPv0Chess = pv0Step ? new Chess(pv0Step.fen) : null;

  const bestUci = verdict?.missedBestUci || effectiveBestPv[0] || null;
  const bestSan = bestUci ? beforeChess.uciToSan(bestUci) : null;

  const moveLabel = formatMoveLabel(moveNumber, playerColor, playedMove.san);
  const bestLabel = bestSan ? formatMoveLabel(moveNumber, playerColor, bestSan) : null;
  const pv0Label = pv0Step ? formatMoveLabel(pv0Step.moveNumber, oppColor, pv0.san) : null;
  const actor = movedPieceActor(playedMove, loc);

  const matBefore = materialBalance(beforeChess, playerColor);
  const matAfter = materialBalance(afterChess, playerColor);
  // settled tracks oppColor's matGain, so negate for player's delta
  const finalMatDelta = settled.length ? -settled[settled.length - 1].matGain : 0;
  const totalMatSwing = (matAfter - matBefore) + finalMatDelta;

  let motif = 'positional';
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
        ? `${actor.text} ${verbPl(actor, 'odsłonił', 'odsłoniła')} ostatnią linię — mat w ${verdict.mateIn}${pv0 ? ' (czerwona strzałka pokazuje atak)' : ''}`
        : `${actor.text} ${verbPl(actor, 'pozwolił', 'pozwoliła')} na wymuszonego mata w ${verdict.mateIn}${pv0 ? ' — czerwona strzałka pokazuje karę' : ''}`;
    } else {
      const matePhrase = isBackRank
        ? `back-rank mate in ${verdict.mateIn}`
        : `forced mate in ${verdict.mateIn}`;
      headline = pv0Label
        ? `${moveLabel}?? allowed ${matePhrase} (${pv0Label})`
        : `${moveLabel}?? allowed ${matePhrase}`;
      simpleHeadline = isBackRank
        ? `${actor.text} left your back rank open — checkmate in ${verdict.mateIn}${pv0 ? ' (red arrow shows the attack)' : ''}`
        : `${actor.text} allowed a forced checkmate in ${verdict.mateIn}${pv0 ? ' — red arrow shows the punish' : ''}`;
    }
  }

  // 2. Blocked Own Defender (e.g., Bd3 blocking Qd1 from defending d4)
  if (!headline && pv0 && pv0.captured && totalMatSwing <= -1) {
    const targetSq = pv0.to;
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
        headline = `${moveLabel}?? zasłania ${yourPiecePl(blocked.type, 'acc')} na ${sqToAlgebraic(blocked.sq)} przed obroną pola ${pv0.toAlg}`;
        simpleHeadline = `${actor.text} ${verbPl(actor, 'zasłonił', 'zasłoniła')} ${yourPiecePl(blocked.type, 'acc')} przed obroną ${yourPiecePl(pv0.captured, 'gen')} — czerwona strzałka pokazuje bicie`;
      } else {
        headline = `${moveLabel}?? blocked your ${pieceName(blocked.type, 'en')} on ${sqToAlgebraic(blocked.sq)} from defending ${pv0.toAlg}`;
        simpleHeadline = `${actor.text} blocked your ${pieceName(blocked.type, 'en')} from guarding your ${pieceName(pv0.captured, 'en')} — red arrow shows the capture`;
      }
      defenderCue = {
        fromSq: blocked.sq,
        toSq: targetSq,
        defenderSq: blocked.sq,
        targetSq
      };
    }
  }

  // 3. Abandoned Defense (moved piece used to defend pv0.to)
  if (!headline && pv0 && pv0.captured && pv0.to !== playedMove.to && totalMatSwing <= -1) {
    const targetSq = pv0.to;
    const wasDefending = attackersOf(beforeChess, targetSq, playerColor).some(
      (d) => d.sq === playedMove.from
    );
    const stillDefending = attackersOf(afterChess, targetSq, playerColor).some(
      (d) => d.sq === playedMove.to
    );
    if (wasDefending && !stillDefending) {
      motif = 'abandoned_defender';
      if (pl) {
        headline = `${moveLabel}?? zostawia ${yourPiecePl(pv0.captured, 'acc')} na ${pv0.toAlg} bez obrony`;
        simpleHeadline = `${actor.text} ${verbPl(actor, 'zostawił', 'zostawiła')} ${yourPiecePl(pv0.captured, 'acc')} bez obrony — czerwona strzałka pokazuje bicie`;
      } else {
        headline = `${moveLabel}?? left your ${pieceName(pv0.captured, 'en')} on ${pv0.toAlg} undefended`;
        simpleHeadline = `${actor.text} left your ${pieceName(pv0.captured, 'en')} undefended — red arrow shows the capture`;
      }
      defenderCue = {
        fromSq: playedMove.from,
        toSq: targetSq,
        defenderSq: playedMove.from,
        targetSq
      };
    }
  }

  // 4. Tactical Motif on pv[0]: Discovered Check, Fork, Pin/Skewer, Discovered Attack, Promotion
  if (!headline && pv0 && afterPv0Chess) {
    // Check discovered check first — e.g. Bxb4+ winning a piece via discovered check on the king
    if (afterPv0Chess.inCheck(playerColor)) {
      const discCheck = detectDiscoveredAttack(afterPv0Chess, pv0, playerColor);
      if (discCheck?.isCheck) {
        motif = 'discovered';
        const bigCap = pv0.captured && (PIECE_VALUES[pv0.captured] || 0) >= 3;
        if (pl) {
          const capClause = bigCap ? ` ze stratą ${yourPiecePl(pv0.captured, 'gen')}` : '';
          headline = `${moveLabel}?? wpada w szach z odsłony${capClause} (${pv0Label})`;
          simpleHeadline = bigCap
            ? `${actor.text} ${verbPl(actor, 'wpadł', 'wpadła')} w szach z odsłony i tracisz ${pieceForm(pv0.captured, 'acc', 'pl')} — czerwona strzałka pokazuje karę`
            : `${actor.text} ${verbPl(actor, 'wpadł', 'wpadła')} w szach z odsłony — czerwona strzałka pokazuje karę`;
        } else {
          const capClause = bigCap ? ` losing your ${pieceName(pv0.captured, 'en')}` : '';
          headline = `${moveLabel}?? walked into a discovered check${capClause} (${pv0Label})`;
          simpleHeadline = bigCap
            ? `${actor.text} walked into a discovered check and loses your ${pieceName(pv0.captured, 'en')} — red arrow shows the punish`
            : `${actor.text} walked into a discovered check — red arrow shows the punish`;
        }
      }
    }

    if (!headline) {
      const forkTargets = totalMatSwing <= -1 ? detectFork(afterPv0Chess, pv0, playerColor) : null;
      if (forkTargets) {
        motif = 'fork';
        const [t1, t2] = forkTargets;
        const forkerType = pv0.promotion || pv0.piece;
        if (pl) {
          const t1Str = t1.type === 'k' ? 'króla' : `${pieceForm(t1.type, 'acc', 'pl')} na ${sqToAlgebraic(t1.sq)}`;
          const t2Str = t2.type === 'k' ? 'króla' : `${pieceForm(t2.type, 'acc', 'pl')} na ${sqToAlgebraic(t2.sq)}`;
          headline = `${moveLabel}?? wpada w widełki ${pieceForm(forkerType, 'gen', 'pl')} na ${pv0.toAlg} (${t1Str} i ${t2Str})`;
          simpleHeadline = `${actor.text} ${verbPl(actor, 'wpadł', 'wpadła')} w widełki ${pieceForm(forkerType, 'gen', 'pl')} na ${yourPiecePl(t1.type, 'acc')} i ${pieceForm(t2.type, 'acc', 'pl')} — czerwona strzałka pokazuje karę`;
        } else {
          const t1Str = t1.type === 'k' ? 'king' : `${pieceName(t1.type, 'en')} on ${sqToAlgebraic(t1.sq)}`;
          const t2Str = t2.type === 'k' ? 'king' : `${pieceName(t2.type, 'en')} on ${sqToAlgebraic(t2.sq)}`;
          headline = `${moveLabel}?? walked into a ${pieceName(forkerType, 'en')} fork on ${pv0.toAlg} (${t1Str} & ${t2Str})`;
          const t1Simple = t1.type === 'k' ? 'king' : pieceName(t1.type, 'en');
          const t2Simple = t2.type === 'k' ? 'king' : pieceName(t2.type, 'en');
          simpleHeadline = `${actor.text} walked into a ${pieceName(forkerType, 'en')} fork on your ${t1Simple} and ${t2Simple} — red arrow shows the punish`;
        }
      }
    }

    if (!headline && totalMatSwing <= -2) {
      const pinSkewer = detectPinOrSkewer(afterPv0Chess, pv0, playerColor);
      if (pinSkewer) {
        motif = 'pin_skewer';
        if (pl) {
          if (pinSkewer.kind === 'pin') {
            headline = `${moveLabel}?? pozwala na związanie ${yourPiecePl(pinSkewer.front.type, 'gen')} (${sqToAlgebraic(pinSkewer.front.sq)}) ${withPieceInsPl(pinSkewer.back.type)}`;
            simpleHeadline = `${actor.text} ${verbPl(actor, 'pozwolił', 'pozwoliła')} związać ${yourPiecePl(pinSkewer.front.type, 'acc')} ${withPieceInsPl(pinSkewer.back.type)} — czerwona strzałka pokazuje karę`;
          } else {
            headline = `${moveLabel}?? wpada w szpilę na ${yourPiecePl(pinSkewer.front.type, 'acc')} i ${pieceForm(pinSkewer.back.type, 'acc', 'pl')}`;
            simpleHeadline = `${actor.text} ${verbPl(actor, 'wpadł', 'wpadła')} w szpilę na ${yourPiecePl(pinSkewer.front.type, 'acc')} i ${pieceForm(pinSkewer.back.type, 'acc', 'pl')} — czerwona strzałka pokazuje karę`;
          }
        } else if (pinSkewer.kind === 'pin') {
          headline = `${moveLabel}?? allowed a pin on your ${pieceName(pinSkewer.front.type, 'en')} (${sqToAlgebraic(pinSkewer.front.sq)}) to your ${pieceName(pinSkewer.back.type, 'en')}`;
          simpleHeadline = `${actor.text} let the boss pin your ${pieceName(pinSkewer.front.type, 'en')} to your ${pieceName(pinSkewer.back.type, 'en')} — red arrow shows the punish`;
        } else {
          headline = `${moveLabel}?? walked into a skewer on your ${pieceName(pinSkewer.front.type, 'en')} and ${pieceName(pinSkewer.back.type, 'en')}`;
          simpleHeadline = `${actor.text} walked into a skewer on your ${pieceName(pinSkewer.front.type, 'en')} and ${pieceName(pinSkewer.back.type, 'en')} — red arrow shows the punish`;
        }
      }
    }

    if (!headline && totalMatSwing <= -2) {
      const disc = detectDiscoveredAttack(afterPv0Chess, pv0, playerColor);
      if (disc) {
        motif = 'discovered';
        if (pl) {
          headline = `${moveLabel}?? otwiera atak z odsłony na ${yourPiecePl(disc.target.type, 'acc')} na ${sqToAlgebraic(disc.target.sq)}`;
          simpleHeadline = `${actor.text} ${verbPl(actor, 'otworzył', 'otworzyła')} ukryty atak na ${yourPiecePl(disc.target.type, 'acc')} — czerwona strzałka pokazuje karę`;
        } else {
          headline = `${moveLabel}?? allowed a discovered attack on your ${pieceName(disc.target.type, 'en')} on ${sqToAlgebraic(disc.target.sq)}`;
          simpleHeadline = `${actor.text} opened a hidden attack on your ${pieceName(disc.target.type, 'en')} — red arrow shows the punish`;
        }
      }
    }

    if (!headline) {
      const promoStep = settled.find((s) => s.isPromo && s.move.color === oppColor);
      if (promoStep) {
        motif = 'promotion';
        const pLabel = formatMoveLabel(promoStep.moveNumber, oppColor, promoStep.move.san);
        if (pl) {
          headline = `${moveLabel}?? pozwala na promocję piona (${pLabel})`;
          simpleHeadline = `${actor.text} ${verbPl(actor, 'pozwolił', 'pozwoliła')} bossowi wypromować piona — czerwona strzałka pokazuje karę`;
        } else {
          headline = `${moveLabel}?? allowed pawn promotion (${pLabel})`;
          simpleHeadline = `${actor.text} allowed the boss to promote a pawn — red arrow shows the punish`;
        }
      }
    }
  }

  // 5. Hung Piece / Losing Trade / Quiet Piece Trap
  if (!headline && pv0 && pv0.captured && totalMatSwing <= -1) {
    const landedType = playedMove.promotion || playedMove.piece;
    const movedVal = PIECE_VALUES[landedType] || 0;
    if (pv0.to === playedMove.to) {
      const victimType = pv0.captured || landedType;
      motif = 'hung_piece';
      if (movedVal >= 3 && Math.abs(totalMatSwing) >= movedVal - 1) {
        if (pl) {
          headline = `${moveLabel}?? podstawia ${yourPiecePl(victimType, 'acc')} na ${playedMove.toAlg}`;
          simpleHeadline = `${actor.text} ${verbPl(actor, 'oddał', 'oddała')} ${yourPiecePl(victimType, 'acc')} — czerwona strzałka pokazuje bicie`;
        } else {
          headline = `${moveLabel}?? hung your ${pieceName(victimType, 'en')} on ${playedMove.toAlg}`;
          simpleHeadline = `${actor.text} gave away your ${pieceName(victimType, 'en')} — red arrow shows the capture`;
        }
      } else if (playedMove.captured && totalMatSwing < 0) {
        if (pl) {
          headline = `${moveLabel}?? to niekorzystna wymiana — strata ${Math.abs(totalMatSwing)} pkt materiału`;
          simpleHeadline = `${actor.text} to niekorzystna wymiana — czerwona strzałka pokazuje karę`;
        } else {
          headline = `${moveLabel}?? was a losing trade — drops ${Math.abs(totalMatSwing)} pts of material`;
          simpleHeadline = `${actor.text} was a losing trade — red arrow shows the punish`;
        }
      } else if (pl) {
        headline = `${moveLabel}?? oddaje ${yourPiecePl(victimType, 'acc')} na ${playedMove.toAlg}`;
        simpleHeadline = `${actor.text} ${verbPl(actor, 'oddał', 'oddała')} ${pieceForm(victimType, 'acc', 'pl')} — czerwona strzałka pokazuje bicie`;
      } else {
        headline = `${moveLabel}?? gave up your ${pieceName(victimType, 'en')} on ${playedMove.toAlg}`;
        simpleHeadline = `${actor.text} gave away a ${pieceName(victimType, 'en')} — red arrow shows the capture`;
      }
    } else if (attackersOf(afterChess, pv0.to, playerColor).length === 0) {
      motif = 'hung_piece';
      if (pl) {
        headline = `${moveLabel}?? zostawia ${yourPiecePl(pv0.captured, 'acc')} na ${pv0.toAlg} bez obrony`;
        simpleHeadline = `${actor.text} ${verbPl(actor, 'zostawił', 'zostawiła')} ${yourPiecePl(pv0.captured, 'acc')} pod biciem — czerwona strzałka pokazuje bicie`;
      } else {
        headline = `${moveLabel}?? left your ${pieceName(pv0.captured, 'en')} on ${pv0.toAlg} hanging`;
        simpleHeadline = `${actor.text} left your ${pieceName(pv0.captured, 'en')} hanging — red arrow shows the capture`;
      }
    } else if (totalMatSwing <= -2) {
      motif = 'losing_trade';
      if (pl) {
        headline = `${moveLabel}?? traci materiał na ${pv0.toAlg} (${pv0Label})`;
        simpleHeadline = `${actor.text} kosztuje Cię ${pieceForm(pv0.captured, 'acc', 'pl')} — czerwona strzałka pokazuje karę`;
      } else {
        headline = `${moveLabel}?? loses material on ${pv0.toAlg} (${pv0Label})`;
        simpleHeadline = `${actor.text} loses your ${pieceName(pv0.captured, 'en')} — red arrow shows the punish`;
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
          ? `${actor.text} ${verbPl(actor, 'uwięził', 'uwięziła')} ${yourPiecePl(victim.type, 'acc')} — czerwona strzałka pokazuje karę`
          : `${actor.text} kosztuje Cię ${pieceForm(victim.type, 'acc', 'pl')} — czerwona strzałka pokazuje karę`;
      } else {
        headline = stuckInPlace && pv0Label
          ? `${moveLabel}?? trapped your ${pieceName(victim.type, 'en')} on ${victim.alg} (${pv0Label})`
          : pv0Label
            ? `${moveLabel}?? loses your ${pieceName(victim.type, 'en')} on ${victim.alg} (${pv0Label})`
            : `${moveLabel}?? loses your ${pieceName(victim.type, 'en')} on ${victim.alg}`;
        simpleHeadline = stuckInPlace
          ? `${actor.text} trapped your ${pieceName(victim.type, 'en')} — red arrow shows the punish`
          : `${actor.text} loses your ${pieceName(victim.type, 'en')} — red arrow shows the punish`;
      }
    } else {
      motif = 'losing_trade';
      if (pl) {
        headline = pv0Label
          ? `${moveLabel}?? traci ${Math.abs(totalMatSwing)} pkt materiału (${pv0Label})`
          : `${moveLabel}?? traci ${Math.abs(totalMatSwing)} pkt materiału`;
        simpleHeadline = `${actor.text} ${verbPl(actor, 'oddał', 'oddała')} materiał — czerwona strzałka pokazuje karę`;
      } else {
        headline = pv0Label
          ? `${moveLabel}?? loses ${Math.abs(totalMatSwing)} pts of material (${pv0Label})`
          : `${moveLabel}?? loses ${Math.abs(totalMatSwing)} pts of material`;
        simpleHeadline = `${actor.text} gave away material — red arrow shows the punish`;
      }
    }
  }

  // 6. Honest Fallback (positional collapse / deeper tactic)
  if (!headline) {
    motif = 'positional';
    if (verdict?.prevMate !== null && verdict?.prevMate !== undefined && verdict.prevMate > 0) {
      const currStr = formatEvalScore(verdict?.currCp ?? null, verdict?.currMate ?? null);
      if (pl) {
        headline = pv0Label
          ? `${moveLabel}?? wypuszcza wymuszonego mata (${currStr}) — pozwala na ${pv0Label}`
          : `${moveLabel}?? wypuszcza wymuszonego mata (${currStr})`;
        simpleHeadline = pv0
          ? `${actor.text} ${verbPl(actor, 'wypuścił', 'wypuściła')} wymuszonego mata — czerwona strzałka pokazuje odpowiedź bossa`
          : `${actor.text} ${verbPl(actor, 'wypuścił', 'wypuściła')} wymuszonego mata`;
      } else {
        headline = pv0Label
          ? `${moveLabel}?? threw forced mate into ${currStr} — allows ${pv0Label}`
          : `${moveLabel}?? threw forced mate into ${currStr}`;
        simpleHeadline = pv0
          ? `${actor.text} let a forced checkmate slip away — red arrow shows the boss's reply`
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
      } else if (pl) {
        headline = pv0Label
          ? `${moveLabel}?? traci ${dropStrPl} piona — pozwala na ${pv0Label}`
          : `${moveLabel}?? traci ${dropStrPl} piona`;
        simpleHeadline = pv0
          ? (hadAdvantage
            ? `${actor.text} ${verbPl(actor, 'oddał', 'oddała')} dużą przewagę — czerwona strzałka pokazuje karę`
            : `${actor.text} ${verbPl(actor, 'osłabił', 'osłabiła')} Twoją pozycję — czerwona strzałka pokazuje karę`)
          : `${actor.text} ${verbPl(actor, 'wpędził', 'wpędziła')} Cię w poważne kłopoty`;
      } else {
        headline = pv0Label
          ? `${moveLabel}?? drops ${dropStr} pawns — allows ${pv0Label}`
          : `${moveLabel}?? drops ${dropStr} pawns`;
        simpleHeadline = pv0
          ? (hadAdvantage
            ? `${actor.text} gave away a big advantage — red arrow shows the punish`
            : `${actor.text} weakened your position — red arrow shows the punish`)
          : `${actor.text} put you in serious trouble`;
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
    defenderCue,
    totalMatSwing,
    verdict,
    isMissedWinView: false,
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
    isMissedWin: false,
    locale: loc
  });

  return {
    isMissedWin: false,
    motif,
    badge: t('pm.badgeBlunder', null, loc),
    headline: simple ? simpleHeadline : headline,
    bestLabel: bestLabel && bestSan !== playedMove.san ? bestLabel : null,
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
    const dropStr = hasMate ? `${prevStr}→${currStr}` : `-${(lk.dropCp / 100).toFixed(1)}`;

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
        ? `${simpleTag} w ruchu ${lk.moveNumber} (${pieceForm(lk.played.piece, 'nom', 'pl')})${hasBestArrow ? ' · Złota strzałka była lepsza' : ''}`
        : `${simpleTag} on Move ${lk.moveNumber} (${pieceName(lk.played.piece, 'en')})${hasBestArrow ? ' · Gold arrow was better' : ''}`;
      captionTitle = caption;
    } else if (pl) {
      caption = compactBest
        ? `Zagrano: ${compactPlayed} · Najlepszy: ${compactBest}`
        : `${prefixTag}${moveText} (${prevStr} → ${currStr})`;
      captionTitle = bestText
        ? `${prefixTag}${moveText} (${prevStr} → ${currStr}) · Najlepszy: ${bestText}`
        : `${prefixTag}${moveText} (${prevStr} → ${currStr})`;
    } else {
      caption = compactBest
        ? `Played: ${compactPlayed} · Best: ${compactBest}`
        : `${prefixTag}${moveText} (${prevStr} → ${currStr})`;
      captionTitle = bestText
        ? `${prefixTag}${moveText} (${prevStr} → ${currStr}) · Best: ${bestText}`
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
    if (playerColor === 'w') {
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
