/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Souls Chess — Maia-3 ONNX Runtime Web Engine Proxy (Dedicated Web Worker)
 *
 * Delegates all ONNX Runtime WASM loading, Cache API persistence, graph initialization,
 * and neural inference to ./maia-worker.js so the main thread stays completely
 * responsive on mobile Safari during both cold boot and Boss turns.
 */

const MAIA_WORKER_URL = new URL('./maia-worker.js?v=5', import.meta.url).href;

export const MOVE_TAG = {
  CHECK: 1 << 0,
  CAPTURE: 1 << 1,
  CASTLE: 1 << 2,
  PAWN_PUSH_KING: 1 << 3,
  DEVELOPMENT: 1 << 4,
  MAJOR_ACTIVATION: 1 << 5,
  KNIGHT_OR_SIDELINE: 1 << 6
};

/**
 * Compute lightweight move-feature bitmask flags per legal UCI move for optional
 * Boss Styles move-biasing inside maia-worker.js without mutating chess state.
 */
export function computeBossMoveTags(chess) {
  const legal = chess.legalMoves();
  if (!legal.length) return null;

  const color = chess.turn;
  const enemy = color === 'w' ? 'b' : 'w';
  const homeBackRow = color === 'w' ? 7 : 0;
  const derivedPly = Math.max(0, ((chess.fullMoves || 1) - 1) * 2 + (color === 'b' ? 1 : 0));
  const ply = Math.max(chess.history?.length ?? 0, derivedPly);
  const enemyKingSq = chess.findKing(enemy);
  const ekRow = enemyKingSq >= 0 ? enemyKingSq >> 3 : -1;
  const ekCol = enemyKingSq >= 0 ? enemyKingSq & 7 : -1;

  const ownPawnOnFile = new Uint8Array(8);
  for (let sq = 0; sq < 64; sq++) {
    const p = chess.board[sq];
    if (p && p.color === color && p.type === 'p') {
      ownPawnOnFile[sq & 7] = 1;
    }
  }

  const tags = {};
  for (const m of legal) {
    let mask = 0;
    const fromRow = m.from >> 3;
    const fromCol = m.from & 7;
    const toRow = m.to >> 3;
    const toCol = m.to & 7;

    let givesCheck = false;
    if (typeof chess._applyTemp === 'function' && typeof chess._revertTemp === 'function') {
      const saved = chess._applyTemp(m);
      givesCheck = chess.inCheck(enemy);
      chess._revertTemp(m, saved);
    } else {
      const san = chess.uciToSan(m.uci);
      givesCheck = san.endsWith('+') || san.endsWith('#');
    }
    if (givesCheck) {
      mask |= MOVE_TAG.CHECK;
    }

    if (m.captured) {
      mask |= MOVE_TAG.CAPTURE;
    }

    if (m.flags === 'k' || m.flags === 'q') {
      mask |= MOVE_TAG.CASTLE;
    }

    if (
      m.piece === 'p' &&
      enemyKingSq >= 0 &&
      Math.abs(toCol - ekCol) <= 2 &&
      Math.abs(toRow - ekRow) < Math.abs(fromRow - ekRow) &&
      (
        ((ekCol <= 2 || ekCol >= 5) && (color === 'w' ? toRow <= 4 : toRow >= 3)) ||
        (ply >= 8 && (color === 'w' ? toRow <= 3 : toRow >= 4))
      )
    ) {
      mask |= MOVE_TAG.PAWN_PUSH_KING;
    }

    if ((m.piece === 'n' || m.piece === 'b') && fromRow === homeBackRow && toRow !== homeBackRow) {
      mask |= MOVE_TAG.DEVELOPMENT;
    }

    if (m.promotion === 'q' || m.promotion === 'r') {
      mask |= MOVE_TAG.MAJOR_ACTIVATION;
    } else if (m.piece === 'r') {
      const entersEnemyHalf = color === 'w' ? toRow <= 3 : toRow >= 4;
      if (!ownPawnOnFile[toCol] || (toCol >= 2 && toCol <= 5) || entersEnemyHalf) {
        mask |= MOVE_TAG.MAJOR_ACTIVATION;
      }
    } else if (m.piece === 'q' && ply >= 6 && toRow !== homeBackRow) {
      mask |= MOVE_TAG.MAJOR_ACTIVATION;
    }

    if (m.piece === 'n' && toRow !== homeBackRow) {
      mask |= MOVE_TAG.KNIGHT_OR_SIDELINE;
    } else if (
      ply < 10 &&
      m.piece === 'p' &&
      (fromCol === 1 || fromCol === 2 || fromCol === 5 || fromCol === 6)
    ) {
      mask |= MOVE_TAG.KNIGHT_OR_SIDELINE;
    } else if (
      ply < 10 &&
      m.piece === 'b' &&
      (color === 'w' ? toRow <= 4 : toRow >= 3)
    ) {
      mask |= MOVE_TAG.KNIGHT_OR_SIDELINE;
    } else if (
      ply >= 10 &&
      m.piece === 'p' &&
      toCol >= 1 &&
      toCol <= 6 &&
      (color === 'w' ? toRow <= 3 : toRow >= 4)
    ) {
      mask |= MOVE_TAG.KNIGHT_OR_SIDELINE;
    }

    if (mask !== 0) {
      tags[m.uci] = mask;
    }
  }

  return tags;
}

function mirrorRankChar(rankCh) {
  return String(9 - Number(rankCh));
}

/**
 * Mirror a UCI move vertically (rank 1 <-> rank 8) for canonical Black-to-move perspective.
 */
export function mirrorUci(uci) {
  if (!uci || uci.length < 4) return uci;
  return (
    uci[0] +
    mirrorRankChar(uci[1]) +
    uci[2] +
    mirrorRankChar(uci[3]) +
    (uci.slice(4) || '')
  );
}

export class Maia3Engine {
  constructor() {
    this.worker = null;
    this.status = 'idle'; // idle | loading | ready | unavailable
    this.statusReason = '';
    this.progressPct = 0;
    this.progressLabel = '';
    this.timings = null;
    this.cachedWasm = false;
    this.cachedModel = false;
    this.onStatusChange = null;

    this._historySlots = 8;
    this._initPromise = null;
    this._initResolve = null;
    this._progressListeners = new Set();
    this._nextReqId = 1;
    this._pendingPredicts = new Map();
  }

  isReady() {
    return this.status === 'ready' && this.worker !== null;
  }

  isLoading() {
    return this.status === 'loading';
  }

  waitUntilReady() {
    if (this.isReady()) return Promise.resolve({ ok: true });
    if (this._initPromise) return this._initPromise;
    return Promise.resolve({ ok: false, reason: this.statusReason || 'Maia-3 not initialized' });
  }

  init(onProgress = () => {}) {
    if (this.isReady()) {
      if (typeof onProgress === 'function') {
        try { onProgress(100, 'Maia-3 ready'); } catch { /* ignore */ }
      }
      return Promise.resolve({
        ok: true,
        reason: this.statusReason,
        timings: this.timings,
        cachedWasm: this.cachedWasm,
        cachedModel: this.cachedModel
      });
    }

    if (typeof onProgress === 'function') {
      this._progressListeners.add(onProgress);
      if (this.progressPct > 0 || this.progressLabel) {
        try { onProgress(this.progressPct, this.progressLabel); } catch { /* ignore */ }
      }
    }

    if (this._initPromise) return this._initPromise;

    this.status = 'loading';
    this.progressPct = 2;
    this.progressLabel = 'Starting Maia-3 worker…';
    this._emitProgress(this.progressPct, this.progressLabel);

    this._initPromise = new Promise((resolve) => {
      this._initResolve = resolve;

      try {
        const worker = new Worker(MAIA_WORKER_URL);
        this.worker = worker;

        worker.onmessage = (e) => this._handleWorkerMessage(e.data);
        worker.onerror = (e) => {
          this._handleWorkerFailure(e?.message || 'Maia-3 Web Worker failed to start');
        };
        worker.onmessageerror = () => {
          this._handleWorkerFailure('Maia-3 Web Worker message serialization failed');
        };

        worker.postMessage({ type: 'init' });
      } catch (err) {
        this._handleWorkerFailure(err?.message || 'Web Workers are unavailable in this browser');
      }
    });

    return this._initPromise;
  }

  _emitProgress(pct, label) {
    this.progressPct = pct;
    this.progressLabel = label;
    for (const listener of this._progressListeners) {
      try {
        listener(pct, label);
      } catch {
        // Ignore progress listener errors
      }
    }
  }

  _handleWorkerMessage(msg) {
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'progress') {
      this._emitProgress(Number(msg.pct) || 0, String(msg.label || ''));
      return;
    }

    if (msg.type === 'init-done') {
      const ok = Boolean(msg.ok);
      if (ok) {
        this.status = 'ready';
        this.statusReason = msg.reason || 'Maia-3 5M (Local ONNX · Worker)';
        this._historySlots = Number(msg.historySlots) || 8;
        this.timings = msg.timings || null;
        this.cachedWasm = Boolean(msg.cachedWasm);
        this.cachedModel = Boolean(msg.cachedModel);
      } else {
        this.status = 'unavailable';
        this.statusReason = msg.reason || 'Maia-3 vendor files not installed yet';
        this._terminateWorker();
      }

      const resolveInit = this._initResolve;
      this._initResolve = null;
      this._progressListeners.clear();
      if (!ok) {
        this._initPromise = null;
      }
      if (resolveInit) {
        resolveInit({
          ok,
          reason: this.statusReason,
          timings: this.timings,
          cachedWasm: this.cachedWasm,
          cachedModel: this.cachedModel
        });
      }
      return;
    }

    if (msg.type === 'predict-done') {
      const pending = this._pendingPredicts.get(msg.id);
      if (!pending) return;
      this._pendingPredicts.delete(msg.id);
      if (msg.ok) {
        pending.resolve(msg.result?.cancelled ? null : msg.result);
      } else {
        pending.reject(new Error(msg.error || 'Maia-3 inference failed'));
      }
    }
  }

  _handleWorkerFailure(reason) {
    this.status = 'unavailable';
    this.statusReason = reason;
    this._terminateWorker();

    for (const [, pending] of this._pendingPredicts) {
      pending.reject(new Error(reason));
    }
    this._pendingPredicts.clear();

    const resolveInit = this._initResolve;
    this._initResolve = null;
    this._initPromise = null;
    this._progressListeners.clear();
    if (resolveInit) {
      resolveInit({ ok: false, reason });
    } else if (typeof this.onStatusChange === 'function') {
      try { this.onStatusChange(this.status, reason); } catch { /* ignore */ }
    }
  }

  _terminateWorker() {
    if (this.worker) {
      try { this.worker.terminate(); } catch { /* ignore */ }
      this.worker = null;
    }
  }

  /**
   * Cancel any in-flight predictions cleanly (e.g. on Restart, Undo, or Side switch)
   * without tearing down the loaded ONNX Runtime session in the worker.
   */
  cancelPendingPredictions() {
    const nextMinId = this._nextReqId;
    if (this._pendingPredicts.size > 0) {
      for (const [, pending] of this._pendingPredicts) {
        pending.resolve(null);
      }
      this._pendingPredicts.clear();
    }
    if (this.worker) {
      try {
        this.worker.postMessage({ type: 'cancel', minId: nextMinId });
      } catch {
        // Ignore if worker already terminated
      }
    }
  }

  /**
   * Predict the next human-like move for the current side to move.
   * @param {Chess} chess - current game state
   * @param {Object} opts - { selfElo, oppoElo, temperature, ply, style, moveTags, returnDistribution }
   */
  async predictMove(
    chess,
    {
      selfElo = 1000,
      oppoElo = 1000,
      temperature = 1.0,
      ply = Math.max(
        chess?.history?.length ?? 0,
        Math.max(0, ((chess?.fullMoves || 1) - 1) * 2 + (chess?.turn === 'b' ? 1 : 0))
      ),
      style = null,
      moveTags = null,
      returnDistribution = false
    } = {}
  ) {
    if (!this.isReady()) throw new Error('Maia-3 engine not initialized');

    const legal = chess.legalMoves();
    if (legal.length === 0) return null;
    if (legal.length === 1 && !returnDistribution) {
      return { uci: legal[0].uci, prob: 1, wdl: null, topMoves: [{ uci: legal[0].uci, prob: 1 }] };
    }

    const id = this._nextReqId++;
    const recentFens = chess.fenHistory(Math.max(8, this._historySlots));
    const legalUcis = legal.map((m) => m.uci);
    const turn = chess.turn;

    const payload = {
      type: 'predict',
      id,
      turn,
      recentFens,
      legalUcis,
      selfElo,
      oppoElo,
      temperature,
      ply
    };
    if (style) payload.style = style;
    if (moveTags) payload.moveTags = moveTags;
    if (returnDistribution) payload.returnDistribution = true;

    return new Promise((resolve, reject) => {
      this._pendingPredicts.set(id, { resolve, reject });
      try {
        this.worker.postMessage(payload);
      } catch (err) {
        this._pendingPredicts.delete(id);
        reject(err);
      }
    });
  }

  destroy() {
    this.cancelPendingPredictions();
    this._terminateWorker();
    const resolveInit = this._initResolve;
    this._initResolve = null;
    this._initPromise = null;
    this._progressListeners.clear();
    this.status = 'idle';
    this.statusReason = '';
    if (resolveInit) {
      resolveInit({ ok: false, reason: 'Maia-3 engine destroyed' });
    }
  }
}
