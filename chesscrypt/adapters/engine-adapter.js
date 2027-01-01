/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chess Crypt — Unified Engine Adapter (Maia-3 + Stockfish Judge)
 *
 * Wraps `Maia3Engine` (`../maia.js`) and `StockfishJudge` (`../judge.js`) behind
 * a clean async facade so Phase 4 (Tauri native ONNX + multithreaded Stockfish
 * UCI sidecars) can swap transports without touching frontend gameplay logic.
 *
 * Features:
 *  - Optional `openingBook` prefix matching (SAN or UCI lines, first 4-6 plies)
 *    checked before neural inference.
 *  - Optional `blunderFilterCp` hook (strict no-op when null/falsy; ready for
 *    Phase 3 1700-2000 Elo pinnacle bosses).
 *  - 100% identical move-sampling passthrough for Trainer mode when neither
 *    `openingBook` nor `blunderFilterCp` is supplied.
 */

import { START_FEN } from '../chess.js?v=2';
import { Maia3Engine, computeBossMoveTags, MOVE_TAG } from '../maia.js?v=9';
import { StockfishJudge, evalForColor } from '../judge.js?v=13';
import { normalizeSan } from '../ui-helpers.js?v=3';

const DEFAULT_BOOK_MAX_PLIES = 12;
const UCI_MOVE_RE = /^[a-h][1-8][a-h][1-8][qrbn]?$/i;
const MIMIC_MIN_BASE_PROB = 0.025;
const MIMIC_FORCED_MOVE_BYPASS_PROB = 0.75;
const BLUNDER_FILTER_MAX_CANDIDATES = 6;
const BLUNDER_FILTER_MIN_PROB = 0.02;
const BLUNDER_FILTER_CUM_MASS = 0.92;
const BLUNDER_FILTER_FAST_PATH_PROB = 0.85;
const BLUNDER_FILTER_ENDGAME_MAX_PIECES = 7;
const BLUNDER_FILTER_ENDGAME_CAP_CP = 70;

/**
 * Count total pieces (including kings & pawns) on the board from a Chess instance or FEN string.
 */
export function countBoardPieces(chessOrFen) {
  const fen = typeof chessOrFen === 'string'
    ? chessOrFen
    : (typeof chessOrFen?.fen === 'function' ? chessOrFen.fen() : '');
  const boardPart = String(fen || '').trim().split(/\s+/)[0] || '';
  let count = 0;
  for (let i = 0; i < boardPart.length; i++) {
    const ch = boardPart[i];
    if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z')) {
      count++;
    }
  }
  return count;
}

/**
 * Select up to `maxCandidates` top Maia candidates (`prob >= minProb` or covering
 * `cumulativeMass`), preserving descending probability order and attaching normalized `prob`.
 */
export function selectBlunderFilterCandidates(
  pool,
  {
    maxCandidates = BLUNDER_FILTER_MAX_CANDIDATES,
    minProb = BLUNDER_FILTER_MIN_PROB,
    cumulativeMass = BLUNDER_FILTER_CUM_MASS
  } = {}
) {
  if (!Array.isArray(pool) || pool.length === 0) return [];
  const valid = pool
    .filter((c) => c && typeof c.uci === 'string' && c.uci.trim().length >= 4)
    .map((c) => ({ ...c, uci: c.uci.trim().toLowerCase(), _rawProb: Math.max(0, Number(c.prob) || 0) }))
    .sort((a, b) => b._rawProb - a._rawProb);
  if (!valid.length) return [];

  const total = valid.reduce((acc, c) => acc + c._rawProb, 0);
  const normalized = valid.map((c) => {
    const normProb = total > 0 ? c._rawProb / total : 1 / valid.length;
    const { _rawProb, ...rest } = c;
    return { ...rest, prob: normProb };
  });

  const selected = [];
  let cumMass = 0;
  for (const cand of normalized) {
    if (selected.length >= maxCandidates) break;
    if (selected.length === 0 || cand.prob >= minProb || cumMass < cumulativeMass) {
      selected.push(cand);
      cumMass += cand.prob;
    }
  }
  return selected;
}

/**
 * Parse an opening line string (e.g. "1. e4 e5 2. Nf3" or "e2e4 e7e5 g1f3")
 * or array of move tokens into a clean flat token list.
 */
function parseOpeningLineTokens(line) {
  if (Array.isArray(line)) {
    return line
      .map((t) => String(t || '').trim())
      .filter((t) => t && !/^\d+\.{1,3}$/.test(t));
  }
  if (typeof line !== 'string') return [];
  return line
    .trim()
    .split(/\s+/)
    .map((t) => t.replace(/^\d+\.{1,3}/, '').trim())
    .filter(Boolean);
}

function historyMoveMatchesToken(histMove, token) {
  if (!histMove || !token) return false;
  if (UCI_MOVE_RE.test(token)) {
    return histMove.uci.toLowerCase() === token.toLowerCase();
  }
  const cleanTok = normalizeSan(token);
  const cleanSan = normalizeSan(histMove.san);
  return Boolean(cleanTok) && cleanTok === cleanSan;
}

function resolveBookMoveUci(chess, token, legalMoves) {
  if (!token || !legalMoves.length) return null;
  if (UCI_MOVE_RE.test(token)) {
    const lower = token.toLowerCase();
    const hit = legalMoves.find((m) => m.uci === lower);
    return hit ? hit.uci : null;
  }
  const cleanTok = normalizeSan(token);
  if (!cleanTok) return null;
  for (const m of legalMoves) {
    const san = normalizeSan(chess.uciToSan(m.uci));
    if (san === cleanTok) {
      return m.uci;
    }
  }
  return null;
}

/**
 * Match the current `chess` history against an optional array of SAN/UCI opening
 * book lines for the first `maxPlies` plies (default 12).
 * Returns all distinct legal continuation UCIs, or `[]` when no line matches.
 */
export function matchOpeningBookCandidates(
  chess,
  openingBook,
  maxPlies = DEFAULT_BOOK_MAX_PLIES,
  { allowCustomStartFen = false } = {}
) {
  if (!chess || !Array.isArray(openingBook) || openingBook.length === 0) return [];
  if (!allowCustomStartFen && chess.startFen && chess.startFen !== START_FEN) return [];
  const history = Array.isArray(chess.history) ? chess.history : [];
  const ply = history.length;
  const cap = Number.isFinite(Number(maxPlies)) ? Math.max(0, Math.floor(Number(maxPlies))) : DEFAULT_BOOK_MAX_PLIES;
  if (ply >= cap) return [];

  const legal = chess.legalMoves();
  if (!legal.length) return [];

  const matched = [];
  const seen = new Set();

  for (const rawLine of openingBook) {
    const tokens = parseOpeningLineTokens(rawLine);
    if (tokens.length <= ply) continue;

    let prefixMatches = true;
    for (let i = 0; i < ply; i++) {
      if (!historyMoveMatchesToken(history[i], tokens[i])) {
        prefixMatches = false;
        break;
      }
    }
    if (!prefixMatches) continue;

    const uci = resolveBookMoveUci(chess, tokens[ply], legal);
    if (uci && !seen.has(uci)) {
      seen.add(uci);
      matched.push(uci);
    }
  }

  return matched;
}

function effectiveScoreCp(ev) {
  if (!ev) return 0;
  if (ev.mate !== null && ev.mate !== undefined) {
    return ev.mate >= 0 ? 10000 - Math.min(99, ev.mate) : -10000 + Math.min(99, Math.abs(ev.mate));
  }
  return Math.max(-2000, Math.min(2000, ev.cp ?? 0));
}

function sampleWeightedMove(entries, rng = Math.random) {
  if (!entries.length) return null;
  if (entries.length === 1) return entries[0];
  const weights = entries.map((e) => Math.max(0, Number(e.prob) || 0));
  const total = weights.reduce((a, b) => a + b, 0);
  if (total <= 0) {
    return entries[Math.floor(rng() * entries.length)];
  }
  let r = rng() * total;
  for (let i = 0; i < entries.length; i++) {
    r -= weights[i];
    if (r <= 0) return entries[i];
  }
  return entries[entries.length - 1];
}

function hasActiveStyleOverrides(styleOverrides) {
  if (!styleOverrides || typeof styleOverrides !== 'object') return false;
  return Boolean(
    styleOverrides.avoidQueenTrades ||
    styleOverrides.castleStormSide === 'k' ||
    styleOverrides.castleStormSide === 'q' ||
    styleOverrides.punishOverextension
  );
}

/**
 * Apply Mimic Boss counter-plan move weighting onto Maia-3's raw human probability
 * distribution.
 *  - Forced-move bypass: when any single move has `baseProb >= 0.75` (free queen,
 *    forced recapture, mate-in-1), returns the raw baseline distribution untouched
 *    (`0.0 pp` shift) so probabilistic sampling never refuses an obvious tactic.
 *  - Base-probability floor (`MIMIC_MIN_BASE_PROB = 0.025`) guards all upward
 *    boosts so the Mimic stays human and never hallucinates hanging blunders.
 */
export function applyMimicStyleOverridesToCandidates(chess, candidates, styleOverrides, moveTags = null) {
  if (!chess || !Array.isArray(candidates) || candidates.length <= 1 || !hasActiveStyleOverrides(styleOverrides)) {
    return candidates;
  }

  const maxBaseProb = candidates.reduce((best, c) => {
    const bp = Number.isFinite(Number(c?.baseProb)) ? Number(c.baseProb) : Number(c?.prob);
    return Math.max(best, Math.max(0, bp || 0));
  }, 0);
  if (maxBaseProb >= MIMIC_FORCED_MOVE_BYPASS_PROB) {
    // Restore raw baseline probabilities verbatim if upstream carried baseProb
    const hasBaseProb = candidates.every((c) => Number.isFinite(Number(c?.baseProb)));
    if (!hasBaseProb) return candidates;
    const rawTotal = candidates.reduce((acc, c) => acc + Math.max(0, Number(c.baseProb) || 0), 0);
    if (rawTotal <= 0) return candidates;
    return candidates
      .map((c) => ({ ...c, prob: Math.max(0, Number(c.baseProb) || 0) / rawTotal }))
      .sort((a, b) => b.prob - a.prob);
  }

  const legal = typeof chess.legalMoves === 'function' ? chess.legalMoves() : [];
  const legalByUci = new Map(legal.map((m) => [m.uci, m]));
  const tags = moveTags || computeBossMoveTags(chess) || {};
  const moverColor = chess.turn;
  const derivedPly = Math.max(0, ((chess.fullMoves || 1) - 1) * 2 + (moverColor === 'b' ? 1 : 0));
  const ply = Math.max(Array.isArray(chess.history) ? chess.history.length : 0, derivedPly);
  const bossStyle = styleOverrides.bossStyle || null;

  const adjusted = candidates.map((cand) => {
    const rawProb = Number.isFinite(Number(cand?.baseProb)) ? Number(cand.baseProb) : Number(cand?.prob);
    const baseProb = Math.max(0, rawProb || 0);
    const uci = String(cand?.uci || '').toLowerCase();
    const m = legalByUci.get(uci);
    const mask = Number(tags[uci]) || 0;
    let mult = 1.0;

    // Archetype style weights (applied here instead of maia-worker so forced-move bypass is exact)
    if (baseProb >= MIMIC_MIN_BASE_PROB) {
      if (bossStyle === 'relentless') {
        if (mask & MOVE_TAG.CHECK) mult *= 1.35;
        if (mask & MOVE_TAG.CAPTURE) mult *= 1.25;
        if (mask & MOVE_TAG.PAWN_PUSH_KING) mult *= 1.4;
      } else if (bossStyle === 'trickster') {
        if (mask & MOVE_TAG.KNIGHT_OR_SIDELINE) mult *= 1.35;
        if (mask & MOVE_TAG.CHECK) mult *= 1.18;
      } else if (bossStyle === 'steadfast') {
        if (mask & MOVE_TAG.CASTLE) mult *= 1.5;
        if (mask & MOVE_TAG.DEVELOPMENT) mult *= 1.38;
      }
    }

    if (styleOverrides.avoidQueenTrades && m) {
      if (m.piece === 'q' && m.captured === 'q' && ply < 32) {
        // Strongly discourage early/middlegame queen trades when human alternatives exist
        mult *= 0.22;
      } else if (baseProb >= MIMIC_MIN_BASE_PROB) {
        if (mask & MOVE_TAG.CHECK) mult *= 1.24;
        if (mask & MOVE_TAG.KNIGHT_OR_SIDELINE) mult *= 1.2;
        if (mask & MOVE_TAG.PAWN_PUSH_KING) mult *= 1.2;
      }
    }

    if (styleOverrides.castleStormSide === 'k' && m && baseProb >= MIMIC_MIN_BASE_PROB) {
      // Counter a kingside castler with opposite-side castling + kingside pawn storm
      if (m.flags === 'q') mult *= 1.75;
      const toCol = m.to & 7;
      if (m.piece === 'p' && toCol >= 5) {
        mult *= 1.48;
      }
      if (mask & MOVE_TAG.PAWN_PUSH_KING) mult *= 1.35;
      if (mask & MOVE_TAG.CHECK) mult *= 1.2;
    } else if (styleOverrides.castleStormSide === 'q' && m && baseProb >= MIMIC_MIN_BASE_PROB) {
      // Counter a queenside castler with kingside safety + queenside pawn storm
      if (m.flags === 'k') mult *= 1.65;
      const toCol = m.to & 7;
      if (m.piece === 'p' && toCol <= 2) {
        mult *= 1.48;
      }
      if (mask & MOVE_TAG.PAWN_PUSH_KING) mult *= 1.35;
      if (mask & MOVE_TAG.CHECK) mult *= 1.2;
    }

    if (styleOverrides.punishOverextension && m) {
      if (baseProb >= MIMIC_MIN_BASE_PROB) {
        if (mask & MOVE_TAG.CASTLE) mult *= 1.35;
        if (mask & MOVE_TAG.DEVELOPMENT) mult *= 1.28;
        if (m.captured && m.piece !== 'q') mult *= 1.2;
      }
      // Dampen reckless early queen sorties when punishing overextension
      if (ply < 14 && m.piece === 'q' && !m.captured) {
        const homeRow = moverColor === 'w' ? 7 : 0;
        if ((m.from >> 3) === homeRow) mult *= 0.72;
      }
    }

    // Clamp multiplier to protect move realism
    const clampedMult = Math.max(0.2, Math.min(2.2, mult));
    return {
      ...cand,
      prob: baseProb * clampedMult
    };
  });

  const total = adjusted.reduce((acc, item) => acc + item.prob, 0);
  if (total <= 0) return candidates;
  return adjusted
    .map((item) => ({ ...item, prob: item.prob / total }))
    .sort((a, b) => b.prob - a.prob);
}

export class EngineAdapter {
  constructor({ maia = null, judge = null } = {}) {
    this.maia = maia || new Maia3Engine();
    this.judge = judge || new StockfishJudge();
    this._cancelToken = 0;
  }

  isMaiaReady() {
    return Boolean(this.maia?.isReady?.());
  }

  isMaiaBusy() {
    return Boolean((this.maia?._pendingPredicts?.size ?? 0) > 0);
  }

  isJudgeReady() {
    return Boolean(this.judge?.isReady?.());
  }

  /**
   * Non-blocking human candidate move distribution lookup (e.g. Three Omens distractors).
   * Always resolves safely to an array of `{ uci, prob }` (empty if Maia is unavailable,
   * busy, rejects, or exceeds `timeoutMs`) with zero unhandled promise rejections.
   */
  async predictHumanCandidates(
    chess,
    { selfElo = 1000, oppoElo = selfElo, temperature = 1.0, timeoutMs = 400 } = {}
  ) {
    if (!this.isMaiaReady() || this.isMaiaBusy()) return [];
    let timer = null;
    try {
      const maiaPromise = Promise.resolve()
        .then(() => this.maia.predictMove(chess, {
          selfElo,
          oppoElo,
          temperature,
          returnDistribution: true
        }))
        .catch(() => null);

      const timeoutPromise = new Promise((resolve) => {
        timer = setTimeout(() => resolve(null), timeoutMs);
      });

      const pred = await Promise.race([maiaPromise, timeoutPromise]);
      if (!pred) return [];
      if (Array.isArray(pred.distribution) && pred.distribution.length > 0) {
        return pred.distribution;
      }
      return Array.isArray(pred.topMoves) ? pred.topMoves : [];
    } catch {
      return [];
    } finally {
      if (timer !== null) clearTimeout(timer);
    }
  }

  /**
   * Initialize Stockfish Judge and Maia-3 engines concurrently.
   * Returns `{ judgePromise, maiaPromise, allPromise }` so callers can progressively
   * unlock gameplay as soon as each worker finishes booting.
   */
  init({
    onMaiaProgress = () => {},
    onMaiaStatusChange = null,
    onJudgeStatusChange = null
  } = {}) {
    if (typeof onMaiaStatusChange === 'function') {
      this.maia.onStatusChange = onMaiaStatusChange;
    }
    if (typeof onJudgeStatusChange === 'function') {
      this.judge.onStatusChange = onJudgeStatusChange;
    }

    const judgePromise = Promise.resolve(this.judge.init());
    const maiaPromise = Promise.resolve(this.maia.init(onMaiaProgress));
    const allPromise = Promise.all([maiaPromise, judgePromise]).then(([maia, judge]) => ({
      maia,
      judge
    }));

    return { judgePromise, maiaPromise, allPromise };
  }

  /**
   * Pick the boss's next move.
   *
   * Execution order:
   *  1. Optional `openingBook` prefix check (first 4-6 plies).
   *  2. `Maia3Engine.predictMove(...)` — exact Trainer passthrough when
   *     `blunderFilterCp` is null/falsy; optional Stockfish candidate blunder
   *     filtering when `blunderFilterCp > 0`.
   *  3. `StockfishJudge.pickFallbackMove(...)` if Maia-3 is unavailable.
   *  4. `{ uci: null, source: 'none' }` if neither engine is ready.
   */
  async pickBossMove(chess, opts = {}) {
    const {
      selfElo = 1000,
      oppoElo = selfElo,
      temperature = 1.0,
      style = null,
      styleOverrides = null,
      moveTags = undefined,
      openingBook = null,
      openingBookMaxPlies = DEFAULT_BOOK_MAX_PLIES,
      blunderFilterCp = null,
      filterEvalNodes = 18000,
      exhaustive = false,
      rng = Math.random
    } = opts;

    const myCancel = this._cancelToken;

    // 1. Optional curated opening book (checked before Maia for opening plies)
    if (Array.isArray(openingBook) && openingBook.length > 0) {
      const bookCandidates = matchOpeningBookCandidates(chess, openingBook, openingBookMaxPlies);
      if (bookCandidates.length > 0) {
        const chosenUci = bookCandidates[Math.floor(rng() * bookCandidates.length)];
        const uniformProb = 1 / bookCandidates.length;
        return {
          uci: chosenUci,
          source: 'book',
          prob: uniformProb,
          wdl: null,
          topMoves: bookCandidates.map((uci) => ({ uci, prob: uniformProb }))
        };
      }
    }

    // 2. Neural Maia-3 move selection
    if (this.isMaiaReady()) {
      const useMimicOverrides = hasActiveStyleOverrides(styleOverrides);
      const effectiveStyle = useMimicOverrides ? null : (styleOverrides?.bossStyle || style);
      const effectiveTemp = useMimicOverrides
        ? 0.95
        : (Number.isFinite(Number(styleOverrides?.temperature)) ? Number(styleOverrides.temperature) : temperature);
      const resolvedMoveTags =
        moveTags !== undefined
          ? moveTags
          : (effectiveStyle || useMimicOverrides) ? computeBossMoveTags(chess) : null;
      const useBlunderFilter =
        blunderFilterCp !== null &&
        blunderFilterCp !== undefined &&
        Number.isFinite(Number(blunderFilterCp)) &&
        Number(blunderFilterCp) > 0 &&
        this.isJudgeReady();

      const predictOpts = {
        selfElo,
        oppoElo,
        temperature: effectiveTemp,
        style: effectiveStyle,
        moveTags: useMimicOverrides ? null : resolvedMoveTags
      };
      if (useBlunderFilter || useMimicOverrides) {
        predictOpts.returnDistribution = true;
      }

      const pred = await this.maia.predictMove(chess, predictOpts);
      if (!pred || myCancel !== this._cancelToken) return null;

      // Exact Trainer passthrough when neither blunderFilterCp nor Mimic styleOverrides are active
      if (!useBlunderFilter && !useMimicOverrides) {
        return {
          uci: pred.uci || null,
          source: 'maia',
          prob: pred.prob ?? null,
          wdl: pred.wdl ?? null,
          topMoves: pred.topMoves ?? null
        };
      }

      const rawPool = Array.isArray(pred.distribution) && pred.distribution.length > 0
        ? pred.distribution
        : pred.topMoves;
      const weightedPool = useMimicOverrides && Array.isArray(rawPool) && rawPool.length > 1
        ? applyMimicStyleOverridesToCandidates(chess, rawPool, styleOverrides, resolvedMoveTags)
        : rawPool;

      if (!useBlunderFilter) {
        const pool = Array.isArray(weightedPool) && weightedPool.length > 0 ? weightedPool.slice(0, 8) : [];
        const picked = pool.length > 0 ? sampleWeightedMove(pool, rng) : null;
        return {
          uci: picked?.uci || pred.uci || null,
          source: 'maia_mimic',
          prob: picked?.prob ?? pred.prob ?? null,
          wdl: pred.wdl ?? null,
          topMoves: pool.length > 0 ? pool.slice(0, 3) : (pred.topMoves ?? null)
        };
      }

      // Phase 3 High-Elo Blunder-Filter Hybrid (Section 5 spec):
      // Anchors Maia's top human candidates against Stockfish's true refBestMove/refBestCp,
      // tightens threshold to <= 70 cp in pure endgames (<= 7 pieces, no fast-path skip),
      // and injects refBestMove directly when all human candidates miss an only-move / forced mate.
      const pieceCount = countBoardPieces(chess);
      const isPureEndgame = pieceCount <= BLUNDER_FILTER_ENDGAME_MAX_PIECES;
      const rawFilterCp = Number(blunderFilterCp);
      const effectiveFilterCp = isPureEndgame
        ? Math.min(rawFilterCp, BLUNDER_FILTER_ENDGAME_CAP_CP)
        : rawFilterCp;

      const candidates = selectBlunderFilterCandidates(weightedPool, {
        maxCandidates: BLUNDER_FILTER_MAX_CANDIDATES,
        minProb: BLUNDER_FILTER_MIN_PROB,
        cumulativeMass: BLUNDER_FILTER_CUM_MASS
      });
      if (candidates.length === 0 || typeof chess.clone !== 'function') {
        return {
          uci: pred.uci || null,
          source: 'maia',
          prob: pred.prob ?? null,
          wdl: pred.wdl ?? null,
          topMoves: pred.topMoves ?? null
        };
      }

      // Single legal move on the board -> play immediately with zero extra search
      const legalMoves = typeof chess.legalMoves === 'function' ? chess.legalMoves() : null;
      if (Array.isArray(legalMoves) && legalMoves.length === 1) {
        const onlyUci = legalMoves[0].uci;
        return {
          uci: onlyUci,
          source: 'maia_sf_filter',
          fastPath: true,
          injectedBest: false,
          effectiveFilterCp,
          isPureEndgame,
          prob: 1,
          wdl: pred.wdl ?? null,
          topMoves: [{ uci: onlyUci, prob: 1 }]
        };
      }

      // Forced-move fast path (middlegame/opening ONLY; never skip in pure endgames <= 7 pieces)
      if (!isPureEndgame && candidates[0].prob >= BLUNDER_FILTER_FAST_PATH_PROB) {
        return {
          uci: candidates[0].uci,
          source: 'maia_sf_filter',
          fastPath: true,
          injectedBest: false,
          effectiveFilterCp,
          isPureEndgame,
          prob: candidates[0].prob,
          wdl: pred.wdl ?? null,
          topMoves: candidates
        };
      }

      const fallbackRawMaia = () => ({
        uci: pred.uci || null,
        source: 'maia',
        prob: pred.prob ?? null,
        wdl: pred.wdl ?? null,
        topMoves: pred.topMoves ?? null
      });
      const safeFilterEval = async (fen) => {
        try {
          return await this.evaluatePosition(fen, { nodes: filterEvalNodes });
        } catch {
          return null;
        }
      };

      // Anchor evaluation against Stockfish's true refBestMove / refBestCp on the current FEN
      const moverColor = chess.turn;
      const refRaw = await safeFilterEval(chess.fen());
      if (myCancel !== this._cancelToken) return null;
      if (!refRaw) return fallbackRawMaia();

      const refEval = evalForColor(refRaw, moverColor, moverColor);
      const refBestRaw = refEval?.bestMove || refEval?.pv?.[0] || null;
      const refBestMove = typeof refBestRaw === 'string' && refBestRaw.length >= 4
        ? refBestRaw.trim().toLowerCase()
        : null;
      const refBestCp = effectiveScoreCp(refEval);
      const refHasForcedMate = refEval?.mate !== null && refEval?.mate !== undefined && refEval.mate > 0;
      const refIsAlreadyMated = refEval?.mate !== null && refEval?.mate !== undefined && refEval.mate < 0;

      const isSurviving = (s) => {
        const candHasWinMate = s.mate !== null && s.mate !== undefined && s.mate > 0;
        const candAllowsMate = s.mate !== null && s.mate !== undefined && s.mate < 0;
        if (refHasForcedMate) {
          return candHasWinMate && (refBestCp - s.cp <= effectiveFilterCp);
        }
        if (!refIsAlreadyMated && candAllowsMate) {
          return false;
        }
        return (refBestCp - s.cp) <= effectiveFilterCp;
      };

      const scoreCandidate = async (cand) => {
        if (myCancel !== this._cancelToken) return { cancelled: true };
        const sim = chess.clone();
        const candUci = cand.uci;
        if (!sim.moveUci(candUci)) return { illegal: true };
        // Short-circuit terminal positions so immediate checkmates are never scored as mate 0 / blunders
        if (typeof sim.isCheckmate === 'function' && sim.isCheckmate()) {
          return { entry: { ...cand, uci: candUci, cp: 10000, mate: 1 } };
        }
        if (typeof sim.isDraw === 'function' && sim.isDraw()) {
          return { entry: { ...cand, uci: candUci, cp: 0, mate: null } };
        }
        // Candidate matches Stockfish's true refBestMove -> reuse root anchor (zero redundant search/flicker)
        if (refBestMove && candUci === refBestMove) {
          return { entry: { ...cand, uci: candUci, cp: refBestCp, mate: refEval?.mate ?? null } };
        }
        const rawEval = await safeFilterEval(sim.fen());
        if (myCancel !== this._cancelToken) return { cancelled: true };
        if (!rawEval) return { evalFailed: true };
        const moverEval = evalForColor(rawEval, sim.turn, moverColor);
        return {
          entry: {
            ...cand,
            uci: candUci,
            cp: effectiveScoreCp(moverEval),
            mate: moverEval?.mate ?? null
          }
        };
      };

      const scored = [];
      if (!exhaustive) {
        // Exact Rejection Sampling without replacement: mathematically identical marginal
        // distribution over surviving moves, stopping on the first surviving draw
        // (0 Stockfish candidate searches when drawing refBestMove, 1 on a safe draw).
        const remaining = [...candidates];
        while (remaining.length > 0) {
          if (myCancel !== this._cancelToken) return null;
          let totalW = 0;
          for (const c of remaining) totalW += Math.max(0, Number(c.prob) || 0);
          let pickIdx = remaining.length - 1;
          if (totalW > 0) {
            let r = rng() * totalW;
            for (let i = 0; i < remaining.length; i++) {
              r -= Math.max(0, Number(remaining[i].prob) || 0);
              if (r <= 0) {
                pickIdx = i;
                break;
              }
            }
          } else {
            pickIdx = Math.min(remaining.length - 1, Math.floor(rng() * remaining.length));
          }
          const [cand] = remaining.splice(pickIdx, 1);
          const res = await scoreCandidate(cand);
          if (res.cancelled) return null;
          if (res.evalFailed) return fallbackRawMaia();
          if (res.illegal || !res.entry) continue;
          scored.push(res.entry);
          if (isSurviving(res.entry)) {
            return {
              uci: res.entry.uci,
              source: 'maia_sf_filter',
              fastPath: false,
              injectedBest: false,
              effectiveFilterCp,
              isPureEndgame,
              prob: res.entry.prob ?? pred.prob ?? null,
              wdl: pred.wdl ?? null,
              topMoves: [res.entry]
            };
          }
        }
      } else {
        for (const cand of candidates) {
          const res = await scoreCandidate(cand);
          if (res.cancelled) return null;
          if (res.evalFailed) return fallbackRawMaia();
          if (res.illegal || !res.entry) continue;
          scored.push(res.entry);
        }
      }

      if (myCancel !== this._cancelToken) return null;

      const surviving = exhaustive ? scored.filter(isSurviving) : [];

      // True-Best Injection Fallback: inject Stockfish's refBestMove directly when all human
      // candidates drop > effectiveFilterCp below refBestCp or miss a forced mate.
      if (surviving.length === 0) {
        if (refBestMove) {
          const simRef = chess.clone();
          if (simRef.moveUci(refBestMove)) {
            return {
              uci: refBestMove,
              source: 'maia_sf_filter',
              fastPath: false,
              injectedBest: true,
              effectiveFilterCp,
              isPureEndgame,
              prob: 1,
              wdl: pred.wdl ?? null,
              topMoves: [{ uci: refBestMove, prob: 1, cp: refBestCp, mate: refEval?.mate ?? null, injected: true }]
            };
          }
        }
        if (scored.length > 0) {
          const bestScored = scored.reduce((a, b) => (b.cp > a.cp ? b : a));
          return {
            uci: bestScored.uci,
            source: 'maia_sf_filter',
            fastPath: false,
            injectedBest: false,
            effectiveFilterCp,
            isPureEndgame,
            prob: 1,
            wdl: pred.wdl ?? null,
            topMoves: [{ ...bestScored, prob: 1 }]
          };
        }
        return {
          uci: pred.uci || null,
          source: 'maia',
          prob: pred.prob ?? null,
          wdl: pred.wdl ?? null,
          topMoves: pred.topMoves ?? null
        };
      }

      const totalSurv = surviving.reduce((acc, s) => acc + Math.max(0, Number(s.prob) || 0), 0);
      const normalizedSurviving = surviving.map((s) => ({
        ...s,
        prob: totalSurv > 0 ? Math.max(0, Number(s.prob) || 0) / totalSurv : 1 / surviving.length
      }));
      const picked = sampleWeightedMove(normalizedSurviving, rng);
      return {
        uci: picked?.uci || pred.uci || null,
        source: 'maia_sf_filter',
        fastPath: false,
        injectedBest: false,
        effectiveFilterCp,
        isPureEndgame,
        prob: picked?.prob ?? pred.prob ?? null,
        wdl: pred.wdl ?? null,
        topMoves: normalizedSurviving
      };
    }

    // 3. Stockfish fallback when Maia-3 is unavailable
    if (this.isJudgeReady()) {
      const uci = await this.judge.pickFallbackMove(chess.fen(), selfElo);
      if (myCancel !== this._cancelToken) return null;
      return {
        uci: uci || null,
        source: 'stockfish_fallback',
        prob: null,
        wdl: null,
        topMoves: null
      };
    }

    return {
      uci: null,
      source: 'none',
      prob: null,
      wdl: null,
      topMoves: null
    };
  }

  async evaluatePosition(fen, opts = {}) {
    if (!this.isJudgeReady()) return null;
    return this.judge.evaluate(fen, opts);
  }

  async refinePunishmentPv(fen, initialPv = [], opts = {}) {
    if (!this.isJudgeReady()) return null;
    return this.judge.refinePunishmentPv(fen, initialPv, opts);
  }

  cancelAll() {
    this._cancelToken++;
    this.judge?.cancelAll?.();
    this.maia?.cancelPendingPredictions?.();
  }

  destroy() {
    this.cancelAll();
    this.judge?.destroy?.();
    this.maia?.destroy?.();
  }
}

export function createEngineAdapter(deps) {
  return new EngineAdapter(deps);
}
