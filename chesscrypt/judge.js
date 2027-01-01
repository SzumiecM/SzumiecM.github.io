/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chesscrypt — Official Stockfish WASM Judge (Web Worker Wrapper)
 * Runs official nmrugg/stockfish.js (lite, single-threaded WASM) from ./vendor/.
 * Zero external requests, zero SharedArrayBuffer / COOP-COEP requirements.
 *
 * Primary role: Real-time impartial Blunder Judge (evaluates pre-move baseline
 * and post-move consequence to detect blunders + punishment PV + missed best move).
 * Secondary role: Optional fallback opponent ONLY if Maia-3 weights are not yet
 * compiled into ./vendor/ (clearly indicated in UI).
 */

import { Chess } from './chess.js?v=2';

const STOCKFISH_WORKER_URL = './stockfish-worker.js?v=4';
const STOCKFISH_WASM_URL = './vendor/stockfish-19-lite-single.wasm';

function parseUciInfo(line) {
  if (!line.startsWith('info ')) return null;
  const depthMatch = line.match(/\bdepth (\d+)/);
  const multipvMatch = line.match(/\bmultipv (\d+)/);
  const cpMatch = line.match(/\bscore cp (-?\d+)/);
  const mateMatch = line.match(/\bscore mate (-?\d+)/);
  const pvMatch = line.match(/\bpv ([a-h1-8qrbn ]+)$/);

  if (!cpMatch && !mateMatch) return null;

  return {
    depth: depthMatch ? Number(depthMatch[1]) : 0,
    multipv: multipvMatch ? Number(multipvMatch[1]) : 1,
    cp: cpMatch ? Number(cpMatch[1]) : null,
    mate: mateMatch ? Number(mateMatch[1]) : null,
    bound: /\b(?:upperbound|lowerbound)\b/.test(line),
    pv: pvMatch ? pvMatch[1].trim().split(/\s+/) : []
  };
}

/**
 * Convert an evaluation from side-to-move perspective into a specific player's perspective.
 */
export function evalForColor(ev, fenSideToMove, targetColor) {
  if (!ev) return null;
  const flip = fenSideToMove !== targetColor ? -1 : 1;
  const hasCp = ev.cp !== null && ev.cp !== undefined;
  const hasMate = ev.mate !== null && ev.mate !== undefined;
  let mate = hasMate ? ev.mate * flip : null;
  let checkmate = ev.checkmate || null;
  if (hasMate && ev.mate === 0) {
    // UCI `score mate 0` means the side to move is already checkmated (loses).
    mate = 0;
    checkmate = fenSideToMove === targetColor ? 'loss' : 'win';
  }
  return {
    cp: hasCp ? ev.cp * flip : null,
    mate,
    ...(checkmate ? { checkmate } : {}),
    bestMove: ev.bestMove || (ev.pv && ev.pv[0]) || null,
    pv: ev.pv || [],
    depth: ev.depth || 0
  };
}

/**
 * Convert eval (player perspective) into a bounded centipawn value for display & guards.
 */
export function effectiveCp(ev) {
  if (!ev) return 0;
  if (ev.mate !== null && ev.mate !== undefined) {
    if (ev.mate === 0) {
      if (ev.checkmate === 'win') return 10000;
      if (ev.checkmate === 'loss') return -10000;
      if (ev.cp !== null && ev.cp !== undefined && ev.cp !== 0) {
        return ev.cp > 0 ? 10000 : -10000;
      }
      return -10000;
    }
    return ev.mate > 0 ? 10000 : -10000;
  }
  return Math.max(-2000, Math.min(2000, ev.cp ?? 0));
}

/**
 * Standard logistic win-probability curve (0..100%) from player's perspective.
 * Clamps centipawns to +-1000 so noise in already-lost or already-crushing positions
 * doesn't trigger phantom blunders, while forced mates bypass the curve cleanly.
 */
export function evalWinProb(ev) {
  if (!ev) return 50;
  if (ev.mate !== null && ev.mate !== undefined) {
    if (ev.mate === 0) {
      if (ev.checkmate === 'win') return 100;
      if (ev.checkmate === 'loss') return 0;
      if (ev.cp !== null && ev.cp !== undefined && ev.cp !== 0) {
        return ev.cp > 0 ? 100 : 0;
      }
      return 0;
    }
    return ev.mate > 0 ? 100 : 0;
  }
  const clamped = Math.max(-1000, Math.min(1000, ev.cp ?? 0));
  return 100 / (1 + Math.exp(-clamped / 270));
}

const TACTICAL_PIECE_VALS = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

function materialDiffFor(chess, playerColor) {
  let diff = 0;
  for (let sq = 0; sq < 64; sq++) {
    const p = chess.board[sq];
    if (!p) continue;
    const v = TACTICAL_PIECE_VALS[p.type] || 0;
    diff += p.color === playerColor ? v : -v;
  }
  return diff;
}

/**
 * Pure tactical PV verifier using `chess.js` (zero extra Stockfish/Maia calls).
 * Returns `true` if `punishPv` demonstrates a concrete tactical refutation
 * (forced checkmate, opponent pawn promotion, or >= 2 pts settled net material
 * loss vs. `fenBefore` capture-settled baseline), or if PV/FEN is missing/malformed.
 */
export function hasConcreteTacticalPunish({
  fenBefore,
  fenAfter,
  prevPv = [],
  punishPv = [],
  playerColor
} = {}) {
  if (
    !fenBefore ||
    !fenAfter ||
    (playerColor !== 'w' && playerColor !== 'b') ||
    !Array.isArray(punishPv) ||
    !punishPv.length
  ) {
    return true;
  }

  try {
    const baseChess = new Chess(fenBefore);
    let baselineMat = materialDiffFor(baseChess, playerColor);
    if (Array.isArray(prevPv) && prevPv.length) {
      const first = baseChess.moveUci(prevPv[0]);
      if (first && first.captured) {
        const maxBasePlies = Math.min(4, prevPv.length);
        for (let i = 1; i < maxBasePlies; i++) {
          const m = baseChess.moveUci(prevPv[i]);
          if (!m) break;
          if (!m.captured) {
            baseChess.undo();
            break;
          }
        }
        baselineMat = Math.max(baselineMat, materialDiffFor(baseChess, playerColor));
      }
    }

    const chess = new Chess(fenAfter);
    const maxPlies = Math.min(10, punishPv.length);
    let lastForcing = false;
    for (let i = 0; i < maxPlies; i++) {
      if (i >= 6 && !lastForcing) break;
      const m = chess.moveUci(punishPv[i]);
      if (!m) return true;
      const inCheckNow = chess.inCheck();
      if (m.color !== playerColor) {
        if (chess.isCheckmate()) return true;
        if (m.promotion) return true;
      }
      lastForcing = Boolean(m.captured || inCheckNow);
    }

    const endMat = materialDiffFor(chess, playerColor);
    return (baselineMat - endMat) >= 2;
  } catch {
    return true;
  }
}

const STRICTNESS_CONFIG = {
  standard: {
    winDropMin: 22,         // ~2.5+ pawns in an equal position
    blunderMaxCurrCp: -100, // Clearly worse (-1.0 or lower) -> Blunder
    missedWinDropMin: 22,
    missedWinMinPrevCp: 280
  },
  strict: {
    winDropMin: 17,         // ~1.8-2.0 pawns in an equal position
    blunderMaxCurrCp: -50,  // Any drop into negative territory (-0.5 or worse) -> Blunder first
    missedWinDropMin: 20,   // Require genuine missed tactic (+2.8+ & >=20% drop) so noisy pawn trades don't halt
    missedWinMinPrevCp: 280
  }
};

/**
 * Judge whether a player's move was a Souls-worthy blunder or missed win.
 * Both `prevEvalPlayer` and `currEvalPlayer` must be from the PLAYER'S perspective.
 */
export function detectBlunder(prevEvalPlayer, currEvalPlayer, opts = {}) {
  if (!prevEvalPlayer || !currEvalPlayer) {
    return { isBlunder: false, isMissedWin: false, outcome: 'clean' };
  }

  // Support explicit { strictness, missedWinMode } while remaining backward-compatible with legacy tier strings
  let strictness = 'standard';
  let missedWinMode = 'hint';
  if (typeof opts === 'string') {
    strictness = (opts === 'strict' || opts === 'ruthless') ? 'strict' : 'standard';
    missedWinMode = opts === 'ruthless' ? 'pause' : 'hint';
  } else if (opts && typeof opts === 'object') {
    if (opts.strictness === 'standard' || opts.strictness === 'strict') {
      strictness = opts.strictness;
    } else if (opts.tier === 'ruthless') {
      strictness = 'strict';
    } else if (opts.tier === 'souls') {
      strictness = 'standard';
    }
    if (opts.missedWinMode === 'pause' || opts.missedWinMode === 'hint' || opts.missedWinMode === 'off') {
      missedWinMode = opts.missedWinMode;
    } else if (opts.tier === 'ruthless') {
      missedWinMode = 'pause';
    } else if (opts.tier === 'souls') {
      missedWinMode = 'hint';
    }
  }
  const cfg = STRICTNESS_CONFIG[strictness] || STRICTNESS_CONFIG.standard;
  const playedUci = typeof opts === 'object' && opts?.playedUci
    ? String(opts.playedUci).toLowerCase()
    : null;
  const fenBefore = typeof opts === 'object' && opts?.fenBefore ? opts.fenBefore : null;
  const fenAfter = typeof opts === 'object' && opts?.fenAfter ? opts.fenAfter : null;
  const playerColor = typeof opts === 'object' && (opts?.playerColor === 'w' || opts?.playerColor === 'b')
    ? opts.playerColor
    : null;

  const prevCp = effectiveCp(prevEvalPlayer);
  const currCp = effectiveCp(currEvalPlayer);
  const prevWin = evalWinProb(prevEvalPlayer);
  const currWin = evalWinProb(currEvalPlayer);
  const winDrop = Math.max(0, prevWin - currWin);
  const dropCp = Math.max(0, prevCp - currCp);

  const punishPv = Array.isArray(currEvalPlayer.pv) ? [...currEvalPlayer.pv] : [];
  const missedBestPv = Array.isArray(prevEvalPlayer.pv) ? [...prevEvalPlayer.pv] : [];
  if (!punishPv.length && currEvalPlayer.bestMove) punishPv.push(currEvalPlayer.bestMove);
  if (!missedBestPv.length && prevEvalPlayer.bestMove) missedBestPv.push(prevEvalPlayer.bestMove);

  const base = {
    dropCp,
    prevCp,
    currCp,
    prevWin,
    currWin,
    winDrop,
    prevMate: prevEvalPlayer.mate,
    currMate: currEvalPlayer.mate,
    mateIn: null,
    punishUci: currEvalPlayer.bestMove,
    missedBestUci: prevEvalPlayer.bestMove,
    punishPv,
    missedBestPv
  };

  // Guard against shallow depth-11 horizon flicker when player actually played Stockfish's #1 move
  if (playedUci && prevEvalPlayer.bestMove && playedUci === prevEvalPlayer.bestMove.toLowerCase()) {
    return { ...base, isBlunder: false, isMissedWin: false, isLethal: false, shouldPause: false, outcome: 'clean' };
  }

  // 1. Forced mate allowed: always lethal regardless of prior eval or tier
  const wasAlreadyMated = prevEvalPlayer.mate !== null && prevEvalPlayer.mate < 0;
  const allowsForcedMate = currEvalPlayer.mate !== null && currEvalPlayer.mate < 0;
  if (!wasAlreadyMated && allowsForcedMate) {
    return {
      ...base,
      isBlunder: true,
      isMissedWin: false,
      isLethal: true,
      shouldPause: false,
      outcome: 'blunder',
      reason: 'mate',
      mateIn: Math.abs(currEvalPlayer.mate),
      isDoubleWhammy: prevCp >= 220 || (prevEvalPlayer.mate !== null && prevEvalPlayer.mate > 0)
    };
  }

  // 2. Win-probability drop check (naturally ignores already-lost noise & safe winning simplifications)
  const hadWinningPos = prevCp >= cfg.missedWinMinPrevCp || (prevEvalPlayer.mate !== null && prevEvalPlayer.mate > 0);
  if (winDrop >= cfg.winDropMin) {
    // 2a. Always classify as Blunder first whenever the move lands in worse/losing territory
    // (Also catches massive >=28% collapses into <= -0.5 on Standard so +2.7 -> -0.9 doesn't slip through)
    if (currCp <= cfg.blunderMaxCurrCp || (currCp <= -50 && winDrop >= 28)) {
      const isQuietStandardSlip =
        strictness === 'standard' &&
        fenBefore &&
        fenAfter &&
        playerColor &&
        currCp > -350 &&
        dropCp < 350 &&
        !(prevEvalPlayer.mate != null && prevEvalPlayer.mate > 0) &&
        !hasConcreteTacticalPunish({
          fenBefore,
          fenAfter,
          prevPv: missedBestPv,
          punishPv,
          playerColor
        });
      if (isQuietStandardSlip) {
        if (!hadWinningPos || missedWinMode === 'off') {
          return {
            ...base,
            isBlunder: false,
            isPositionalSlip: true,
            isMissedWin: false,
            isLethal: false,
            shouldPause: false,
            outcome: 'positional_slip',
            reason: 'positional_slip'
          };
        }
      } else {
        return {
          ...base,
          isBlunder: true,
          isMissedWin: false,
          isLethal: true,
          shouldPause: false,
          outcome: 'blunder',
          reason: 'cp',
          isDoubleWhammy: hadWinningPos
        };
      }
    }

    // 2b. Reserved strictly for equal/better resulting positions where a clear winning tactic/mate was missed
    // Non-lethal: behaves according to missedWinMode ('pause' opens gold review card, 'hint' shows quiet pill, 'off' suppresses).
    // Also closes the dead zone where a clearly better (+2.0+) position collapses into equal/worse (<= 0.0).
    const clearSwingToEqual = prevCp >= 200 && currCp <= 0 && winDrop >= cfg.winDropMin + 3;
    if ((hadWinningPos && winDrop >= cfg.missedWinDropMin && currCp < 220) || clearSwingToEqual) {
      const missedMate = prevEvalPlayer.mate !== null && prevEvalPlayer.mate > 0;
      if (missedWinMode === 'off') {
        return {
          ...base,
          isBlunder: false,
          isMissedWin: false,
          missedWinDetected: true,
          isLethal: false,
          shouldPause: false,
          outcome: 'clean'
        };
      }
      return {
        ...base,
        isBlunder: false,
        isMissedWin: true,
        missedWinDetected: true,
        isLethal: false,
        shouldPause: missedWinMode === 'pause',
        outcome: 'missed_win',
        reason: missedMate ? 'missed_mate' : 'missed_win',
        missedMateIn: missedMate ? Math.abs(prevEvalPlayer.mate) : null
      };
    }
  }

  return {
    ...base,
    isBlunder: false,
    isMissedWin: false,
    isLethal: false,
    shouldPause: false,
    outcome: 'clean'
  };
}

export class StockfishJudge {
  constructor() {
    this.worker = null;
    this.status = 'idle'; // idle | loading | ready | unavailable
    this.statusReason = '';
    this.onStatusChange = null;
    this._currentTask = null;
    this._queue = Promise.resolve();
    this._generation = 0;
    this._postMortemHashDirty = false;
    this._evalCache = new Map(); // FEN -> deterministic fixed-node judge eval (LRU capped at 64)
  }

  isReady() {
    return this.status === 'ready' && this.worker !== null;
  }

  async init() {
    if (this.isReady()) return { ok: true };
    this.status = 'loading';

    try {
      const wasmHref = new URL(STOCKFISH_WASM_URL, import.meta.url).href;
      const workerHref = new URL(STOCKFISH_WORKER_URL, import.meta.url).href;
      const workerUrl = `${workerHref}#${encodeURIComponent(wasmHref)}`;

      await new Promise((resolve, reject) => {
        const worker = new Worker(workerUrl);
        let settled = false;
        const timer = setTimeout(() => {
          if (!settled) {
            settled = true;
            worker.terminate();
            reject(new Error('Stockfish worker timed out during UCI handshake'));
          }
        }, 15000);

        worker.onerror = (e) => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            worker.terminate();
            reject(new Error(e?.message || 'Failed to start Stockfish WASM worker'));
          }
        };

        worker.onmessage = (e) => {
          const line = String(e.data || '').trim();
          if (!settled && line === 'uciok') {
            worker.postMessage('setoption name Hash value 8');
            worker.postMessage('setoption name Threads value 1');
            worker.postMessage('isready');
          } else if (!settled && line === 'readyok') {
            settled = true;
            clearTimeout(timer);
            this.worker = worker;
            this._wireRuntimeHandler();
            resolve();
          }
        };

        worker.postMessage('uci');
      });

      this.status = 'ready';
      this.statusReason = 'Stockfish WASM (Local)';
      return { ok: true };
    } catch (err) {
      this.status = 'unavailable';
      this.statusReason = err?.message || 'Stockfish WASM not installed in ./vendor/';
      return { ok: false, reason: this.statusReason };
    }
  }

  _wireRuntimeHandler() {
    this.worker.onerror = (e) => {
      const reason = e?.message || 'Stockfish WASM worker crashed';
      this.status = 'unavailable';
      this.statusReason = reason;
      if (this.worker) {
        try { this.worker.terminate(); } catch { /* ignore */ }
        this.worker = null;
      }
      const task = this._currentTask;
      if (task) {
        task.finishCaller(null);
        task.finishWorker();
      }
      if (typeof this.onStatusChange === 'function') {
        try { this.onStatusChange(this.status, reason); } catch { /* ignore */ }
      }
    };

    this.worker.onmessage = (e) => {
      const line = String(e.data || '').trim();
      const task = this._currentTask;
      if (!task) return;

      const info = parseUciInfo(line);
      if (info) {
        if (!task.cancelled && (!info.bound || !task.lines.has(info.multipv))) {
          task.lines.set(info.multipv, info);
        }
        return;
      }

      if (line.startsWith('bestmove ')) {
        if (task.cancelled || task.generation !== this._generation) {
          task.finishCaller(null);
          task.finishWorker();
          return;
        }

        const parts = line.split(/\s+/);
        const bestMove = parts[1] && parts[1] !== '(none)' ? parts[1] : null;
        const primary = task.lines.get(1) || { cp: 0, mate: null, pv: [], depth: 0 };
        const allLines = [...task.lines.entries()]
          .sort((a, b) => a[0] - b[0])
          .map(([, val]) => val);

        task.finishCaller({
          cp: primary.cp,
          mate: primary.mate,
          depth: primary.depth,
          pv: primary.pv,
          bestMove: bestMove || primary.pv[0] || null,
          lines: allLines
        });
        task.finishWorker();
      }
    };
  }

  /**
   * Cancel any in-flight search (used on Restart / Undo).
   * Resolves the caller immediately while keeping the internal worker queue
   * synchronized until the worker emits its matching `bestmove` (or times out).
   */
  cancelAll() {
    this._generation++;
    const task = this._currentTask;
    if (task) {
      task.cancelled = true;
      task.finishCaller(null);
      if (this.worker && !task.stopSent) {
        task.stopSent = true;
        try {
          this.worker.postMessage('stop');
        } catch {
          task.finishWorker();
          return;
        }
        task.armCancelHardTimeout();
      }
    }
  }

  _runSearch(fen, {
    depth = 0,
    movetime = 0,
    nodes = 0,
    multiPv = 1,
    clearHashAfter = false,
    markHashDirty = false,
    preserveDirtyHash = false
  } = {}) {
    if (!this.isReady()) return Promise.resolve(null);
    const myGen = this._generation;
    let resolveCaller;
    const callerPromise = new Promise((resolve) => {
      resolveCaller = resolve;
    });

    const job = () => {
      if (myGen !== this._generation || !this.isReady()) {
        resolveCaller(null);
        return Promise.resolve();
      }

      return new Promise((resolveWorker) => {
        const softMs = movetime
          ? Math.max(2500, movetime * 12)
          : nodes
            ? Math.max(4500, Math.round(nodes / 15))
            : 4500;
        const hardMs = softMs + 2000;

        const task = {
          generation: myGen,
          lines: new Map(),
          cancelled: false,
          stopSent: false,
          callerDone: false,
          workerDone: false,
          softTimer: null,
          hardTimer: null,
          finishCaller: (result) => {
            if (task.callerDone) return;
            task.callerDone = true;
            resolveCaller(myGen === this._generation ? result : null);
          },
          finishWorker: () => {
            if (task.workerDone) return;
            task.workerDone = true;
            clearTimeout(task.softTimer);
            clearTimeout(task.hardTimer);
            if (this._currentTask === task) {
              this._currentTask = null;
            }
            const shouldClearNow = clearHashAfter || (markHashDirty && (task.cancelled || myGen !== this._generation));
            if (shouldClearNow && this.worker) {
              try { this.worker.postMessage('setoption name Clear Hash'); } catch { /* ignore */ }
              this._postMortemHashDirty = false;
            }
            resolveWorker();
          },
          armCancelHardTimeout: () => {
            clearTimeout(task.hardTimer);
            task.hardTimer = setTimeout(() => {
              if (!task.workerDone) {
                this._failUnresponsiveWorker('Stockfish worker unresponsive after stop');
              }
            }, 1800);
          }
        };

        task.softTimer = setTimeout(() => {
          if (this._currentTask === task && !task.stopSent && this.worker) {
            task.stopSent = true;
            try {
              this.worker.postMessage('stop');
            } catch {
              this._failUnresponsiveWorker('Stockfish worker postMessage failed');
            }
          }
        }, softMs);

        task.hardTimer = setTimeout(() => {
          if (this._currentTask === task && !task.workerDone) {
            this._failUnresponsiveWorker('Stockfish worker timed out waiting for bestmove');
          }
        }, hardMs);

        this._currentTask = task;

        try {
          if (this._postMortemHashDirty && !preserveDirtyHash) {
            this.worker.postMessage('setoption name Clear Hash');
            this._postMortemHashDirty = false;
          }
          if (markHashDirty) {
            this._postMortemHashDirty = true;
          }
          this.worker.postMessage(`setoption name MultiPV value ${multiPv}`);
          this.worker.postMessage(`position fen ${fen}`);
          const goParts = ['go'];
          if (depth) goParts.push('depth', depth);
          if (movetime) goParts.push('movetime', movetime);
          if (nodes) goParts.push('nodes', nodes);
          if (goParts.length === 1) goParts.push('movetime', 180);
          this.worker.postMessage(goParts.join(' '));
        } catch {
          this._failUnresponsiveWorker('Stockfish worker failed to accept search command');
        }
      });
    };

    this._queue = this._queue.then(job, job).catch(() => {});
    return callerPromise;
  }

  _failUnresponsiveWorker(reason) {
    this.status = 'unavailable';
    this.statusReason = reason;
    if (this.worker) {
      try { this.worker.terminate(); } catch { /* ignore */ }
      this.worker = null;
    }
    const task = this._currentTask;
    if (task) {
      task.finishCaller(null);
      task.finishWorker();
    }
    if (typeof this.onStatusChange === 'function') {
      try { this.onStatusChange(this.status, reason); } catch { /* ignore */ }
    }
  }

  _cacheEval(key, entry) {
    if (!entry || !entry.res) return;
    const existing = this._evalCache.get(key);
    if (existing && existing.nodes > entry.nodes) {
      // Preserve higher-budget evaluation while refreshing LRU recency
      this._evalCache.delete(key);
      this._evalCache.set(key, existing);
      return;
    }
    if (this._evalCache.has(key)) this._evalCache.delete(key);
    this._evalCache.set(key, entry);
    if (this._evalCache.size > 64) {
      const oldest = this._evalCache.keys().next().value;
      this._evalCache.delete(oldest);
    }
  }

  /**
   * Evaluate a FEN deterministically using a fixed node budget (default 35,000 nodes).
   * Cached by FEN (storing `{ nodes, res }`) so higher-node evaluations satisfy lower-node
   * requests (e.g. a 35k judge eval serves an 18k blunderFilterCp lookup with zero search)
   * and Rollback/Undo replays return instantaneously with the identical verdict.
   * Also supports explicit `opts.cacheKey` (e.g. `dread|nullFen`, `threat|nullFen`).
   * Returns eval from side-to-move perspective.
   */
  async evaluate(fen, opts = {}) {
    const useFixedNodes = opts.nodes !== undefined || (opts.depth === undefined && opts.movetime === undefined);
    const nodes = useFixedNodes ? (opts.nodes ?? 35000) : 0;
    const customCacheKey = typeof opts.cacheKey === 'string' && opts.cacheKey.length > 0 ? opts.cacheKey : null;
    const isPlainNodeSearch = !customCacheKey && nodes > 0 && !opts.depth && !opts.movetime;
    const useCache = opts.useCache !== false && (Boolean(customCacheKey) || isPlainNodeSearch);
    const cacheKey = useCache ? (customCacheKey || fen) : null;

    if (cacheKey && this._evalCache.has(cacheKey)) {
      const hit = this._evalCache.get(cacheKey);
      if (hit && hit.res && (nodes === 0 || hit.nodes >= nodes)) {
        // Refresh LRU recency
        this._evalCache.delete(cacheKey);
        this._evalCache.set(cacheKey, hit);
        return hit.res;
      }
    }

    const res = await this._runSearch(fen, {
      nodes,
      depth: opts.depth ?? 0,
      movetime: opts.movetime ?? 0,
      multiPv: 1
    });

    if (cacheKey && res) {
      this._cacheEval(cacheKey, { nodes, res });
    }
    return res;
  }

  /**
   * Refine and extend a punishment or missed-win PV after a halt is triggered (runs while
   * the splash reveals). Caps primary search with depth + node + movetime bounds, limits
   * PV extension to at most 1 short hop while keeping TT warm, and ensures hash is cleared
   * before any subsequent live-game evaluation (even if cancelled mid-refinement).
   */
  async refinePunishmentPv(fen, initialPv = [], opts = {}) {
    if (!this.isReady()) return null;
    const minPlies = opts.minPlies ?? 4;
    const maxPlies = opts.maxPlies ?? 6;
    const myGen = this._generation;

    const deeper = await this._runSearch(fen, {
      depth: opts.depth ?? 13,
      nodes: opts.nodes ?? 45000,
      movetime: opts.movetime ?? 260,
      multiPv: 1,
      clearHashAfter: false,
      markHashDirty: true
    });
    if (myGen !== this._generation) return null;

    let pv = [];
    if (deeper && Array.isArray(deeper.pv) && deeper.pv.length > 0) {
      pv = [...deeper.pv];
    } else if (deeper?.bestMove) {
      pv = [deeper.bestMove];
    } else if (Array.isArray(initialPv) && initialPv.length > 0) {
      pv = [...initialPv];
    }

    // Validate & collect legal moves from fen
    const sim = new Chess(fen);
    const cleanPv = [];
    for (const uci of pv) {
      if (cleanPv.length >= maxPlies || sim.isGameOver()) break;
      const m = sim.moveUci(uci);
      if (!m) break;
      cleanPv.push(m.uci);
    }

    // If TT cutoff truncated the PV before minPlies, extend at most 1 short hop (12k nodes)
    // while keeping the hash table warm from the primary search, then clear hash immediately.
    if (cleanPv.length < minPlies && !sim.isGameOver()) {
      const ext = await this._runSearch(sim.fen(), {
        nodes: opts.extNodes ?? 12000,
        multiPv: 1,
        clearHashAfter: true,
        markHashDirty: true,
        preserveDirtyHash: true
      });
      if (myGen !== this._generation) return null;
      if (ext) {
        const extPv = Array.isArray(ext.pv) && ext.pv.length > 0
          ? ext.pv
          : ext.bestMove
            ? [ext.bestMove]
            : [];
        for (const uci of extPv) {
          if (cleanPv.length >= maxPlies || sim.isGameOver()) break;
          const m = sim.moveUci(uci);
          if (!m) break;
          cleanPv.push(m.uci);
        }
      }
    }

    if (myGen !== this._generation) return null;
    return {
      pv: cleanPv,
      bestMove: cleanPv[0] || deeper?.bestMove || initialPv[0] || null,
      cp: deeper ? deeper.cp : null,
      mate: deeper ? deeper.mate : null,
      depth: deeper ? deeper.depth : 0
    };
  }

  /**
   * Fallback opponent ONLY when Maia-3 ONNX weights haven't been compiled yet.
   * Uses MultiPV softmax over depth-6 lines scaled by Elo so the board is playable
   * immediately while waiting for local Maia-3 export.
   */
  async pickFallbackMove(fen, elo = 1000) {
    const res = await this._runSearch(fen, {
      depth: elo >= 1400 ? 9 : 6,
      movetime: 180,
      multiPv: 6
    });
    if (!res || !res.lines.length) return res?.bestMove || null;

    const valid = res.lines.filter((l) => l.pv && l.pv[0]);
    if (!valid.length) return res.bestMove;

    // Higher Elo => sharper temperature around best line
    const tempCp = Math.max(25, (2000 - Math.min(1900, elo)) * 0.22);
    const scores = valid.map((l) => (l.mate !== null ? (l.mate > 0 ? 1500 : -1500) : (l.cp ?? 0)));
    const maxS = Math.max(...scores);
    const weights = scores.map((s) => Math.exp((s - maxS) / tempCp));
    const total = weights.reduce((a, b) => a + b, 0);

    let r = Math.random() * total;
    for (let i = 0; i < valid.length; i++) {
      r -= weights[i];
      if (r <= 0) return valid[i].pv[0];
    }
    return valid[0].pv[0];
  }

  destroy() {
    this._generation++;
    const task = this._currentTask;
    if (task) {
      task.cancelled = true;
      task.finishCaller(null);
      task.finishWorker();
    }
    if (this.worker) {
      try { this.worker.terminate(); } catch { /* ignore */ }
      this.worker = null;
    }
    this._evalCache.clear();
    this.status = 'idle';
  }
}
