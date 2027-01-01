/**
 * Doggos — Fast Canonical-State Solver, Hint Engine & Calibration Bots
 * Supports up to 60 pets (two 30-bit masks), up to 12 Dog/Cat classes,
 * 1-ply unblocking vision, pipe lookahead, and Species Split Pipes awareness.
 */

import {
  buildGridMap,
  getRayBlockers,
  createGameState,
  dispatchDog,
  getLegalMoves,
} from './sim.js?v=10';
import { createRng } from './rng.js?v=10';
import { MAX_COLORS, SOLVER_BUDGET, isCatColor } from './config.js?v=10';

const _ringCountsScratch = new Uint8Array(MAX_COLORS * 2);

/**
 * Canonical transposition-table key over settled states.
 * Sorting bay tuples collapses symmetric bowl permutations and drastically prunes search.
 */
export function canonicalStateKey(state) {
  let lo = 0;
  let hi = 0;
  const d = state.dispatched;
  for (let i = 0; i < d.length; i++) {
    if (!d[i]) {
      if (i < 30) lo |= (1 << i);
      else hi |= (1 << (i - 30));
    }
  }

  let bayPart = '';
  const bays = state.bays;
  if (bays.length > 0) {
    const tuples = new Array(bays.length);
    for (let i = 0; i < bays.length; i++) {
      const b = bays[i];
      tuples[i] = `${b.color}:${b.capacity - b.filled}:${b.capacity}:${b.isKey ? b.dogId : -1}`;
    }
    tuples.sort();
    bayPart = tuples.join(',');
  }

  let keyPart = '';
  if (state.unlockedKeyIds.size > 0) {
    keyPart = [...state.unlockedKeyIds].sort((a, b) => a - b).join('.');
  }

  const rc = _ringCountsScratch;
  rc.fill(0);
  const ring = state.ring;
  for (let i = 0; i < ring.length; i++) {
    const t = ring[i];
    if (t) {
      rc[t.color * 2 + (t.value === 2 ? 1 : 0)]++;
    }
  }
  let ringPart = '';
  for (let i = 0; i < rc.length; i++) {
    if (rc[i] > 0) ringPart += `${i}=${rc[i]};`;
  }

  return `${lo}|${hi}|${bayPart}|${keyPart}|${state.leftIdx}|${state.rightIdx}|${state.nextQueueTurn}|${ringPart}`;
}

/**
 * Precompute static reverse-blocker map: unblocks[b] = list of dog IDs whose exit ray passes through b.
 */
function buildUnblockMap(level) {
  const n = level.dogs.length;
  const unblocks = Array.from({ length: n }, () => []);
  const noneDispatched = new Uint8Array(n);
  const map = buildGridMap(level.rows, level.cols, level.dogs, noneDispatched);

  for (let i = 0; i < n; i++) {
    const blockers = getRayBlockers(level.rows, level.cols, level.dogs, noneDispatched, i, map);
    for (let j = 0; j < blockers.length; j++) {
      unblocks[blockers[j]].push(i);
    }
  }
  return unblocks;
}

/**
 * Compute ring bite availability and near-pipe lookahead per pet class.
 */
function computeColorSupply(state) {
  const ringBites = new Int16Array(MAX_COLORS);
  const nearBites = new Int16Array(MAX_COLORS);

  const ring = state.ring;
  for (let i = 0; i < ring.length; i++) {
    const t = ring[i];
    if (t) ringBites[t.color] += t.value;
  }

  const { leftQueue, rightQueue } = state.level;
  const lookahead = 10;
  for (let i = 0; i < lookahead; i++) {
    const weight = i < 4 ? 2 : 1;
    if (state.leftIdx + i < leftQueue.length) {
      const t = leftQueue[state.leftIdx + i];
      nearBites[t.color] += t.value * weight;
    }
    if (state.rightIdx + i < rightQueue.length) {
      const t = rightQueue[state.rightIdx + i];
      nearBites[t.color] += t.value * weight;
    }
  }

  return { ringBites, nearBites };
}

/**
 * Score a legal move for guided DFS move ordering (higher = explore first).
 * Incorporates belt supply, pipe lookahead, 1-ply unblocking vision, and species-pipe pumping.
 */
function scoreMove(state, dogId, ringBites, nearBites, unblocks, hungryDogBay, hungryCatBay) {
  const dogs = state.level.dogs;
  const dog = dogs[dogId];
  const group = dog.buddyId !== null && dog.buddyId !== undefined && !state.dispatched[dog.buddyId]
    ? [dog, dogs[dog.buddyId]]
    : [dog];

  const isSpecies = state.level.pipeMode === 'species';
  let score = 0;

  for (let i = 0; i < group.length; i++) {
    const m = group[i];
    const avail = ringBites[m.color];
    const near = nearBites[m.color];

    if (avail >= m.capacity) {
      score += 140 + m.capacity * 3;
    } else if (avail > 0) {
      score += 24 * avail + (avail / m.capacity) * 30;
    } else {
      score -= 52;
    }

    // Avoid blindly stacking a second bowl of a starving color
    if (avail === 0) {
      for (let b = 0; b < state.bays.length; b++) {
        if (state.bays[b].color === m.color) {
          score -= 35;
          break;
        }
      }
    }

    if (m.isKey) {
      score += avail > 0 ? 34 : 8;
    }
    if (m.isBoss && avail >= 4) {
      score += 20;
    }
    score += near * 2.5;

    // 1-ply unblocking vision: reward moving a blocker whose departure uncovers a hot-color pet!
    if (unblocks) {
      const behind = unblocks[m.id];
      for (let u = 0; u < behind.length; u++) {
        const uid = behind[u];
        if (state.dispatched[uid]) continue;
        const udog = dogs[uid];
        const uAvail = ringBites[udog.color];
        if (uAvail >= udog.capacity) score += 38;
        else if (uAvail >= 2) score += 16;
      }
    }

    // Species Split Pipes awareness: feeding a Dog pumps Bones; feeding a Cat pumps Fish!
    if (isSpecies && avail > 0) {
      const cat = isCatColor(m.color);
      if (cat && hungryCatBay) score += 16;
      else if (!cat && hungryDogBay) score += 16;
    }
  }

  if (group.length === 2) {
    score -= 4;
  }
  return score;
}

/**
 * Guided memoized DFS solver starting from any settled GameState.
 */
export function solveFromState(initialState, options = {}) {
  const maxNodes = options.maxNodes ?? SOLVER_BUDGET.candidateMaxNodes;
  const maxTimeMs = options.maxTimeMs ?? SOLVER_BUDGET.candidateMaxMs;
  const startMs = Date.now();

  if (initialState.status === 'WON') {
    return {
      solvable: true,
      moves: [],
      peakBayUsage: initialState.peakBayUsage,
      nodesVisited: 1,
      elapsedMs: 0,
      timedOut: false,
    };
  }
  if (initialState.status === 'LOST') {
    return {
      solvable: false,
      moves: null,
      peakBayUsage: initialState.peakBayUsage,
      nodesVisited: 1,
      elapsedMs: 0,
      timedOut: false,
    };
  }

  const unblocks = buildUnblockMap(initialState.level);
  const visited = new Set();
  const path = [];
  let nodesVisited = 0;
  let timedOut = false;
  let solvedPeak = 0;

  function dfs(state) {
    nodesVisited++;
    if (nodesVisited > maxNodes) {
      timedOut = true;
      return false;
    }
    if ((nodesVisited & 255) === 0 && (Date.now() - startMs) > maxTimeMs) {
      timedOut = true;
      return false;
    }

    const key = canonicalStateKey(state);
    if (visited.has(key)) return false;
    visited.add(key);

    const legal = getLegalMoves(state);
    if (legal.length === 0) return false;

    const { ringBites, nearBites } = computeColorSupply(state);
    let hungryDogBay = false;
    let hungryCatBay = false;
    for (let b = 0; b < state.bays.length; b++) {
      if (isCatColor(state.bays[b].color)) hungryCatBay = true;
      else hungryDogBay = true;
    }

    const scored = new Array(legal.length);
    for (let i = 0; i < legal.length; i++) {
      const m = legal[i];
      scored[i] = {
        move: m,
        score: scoreMove(state, m, ringBites, nearBites, unblocks, hungryDogBay, hungryCatBay),
      };
    }
    scored.sort((a, b) => b.score - a.score);

    for (let i = 0; i < scored.length; i++) {
      const move = scored[i].move;
      const res = dispatchDog(state, move, false);
      if (!res.ok) continue;

      path.push(move);
      if (res.state.status === 'WON') {
        solvedPeak = res.state.peakBayUsage;
        return true;
      }
      if (res.state.status === 'PLAYING') {
        if (dfs(res.state)) return true;
      }
      path.pop();
      if (timedOut) return false;
    }

    return false;
  }

  const solvable = dfs(initialState);
  return {
    solvable,
    moves: solvable ? path.slice() : null,
    peakBayUsage: solvable ? solvedPeak : initialState.peakBayUsage,
    nodesVisited,
    elapsedMs: Date.now() - startMs,
    timedOut,
  };
}

export function solveLevel(level, options = {}) {
  const initialState = createGameState(level);
  return solveFromState(initialState, options);
}

/**
 * Fast bot calibration playouts on sim.js:
 *  - randomBot: uniformly picks any legal move.
 *  - greedyBot: myopic player who only picks the legal pet with the most matching snacks currently on the belt.
 */
export function evaluateBotWinRates(level, playouts = SOLVER_BUDGET.botPlayouts, seed = 1337, options = null) {
  const rng = createRng(seed);
  let randomWins = 0;
  let greedyWins = 0;

  // Run greedy playouts first — if caller supplies a greedy ceiling and this candidate is already way too easy,
  // skip the random playouts to save ~40-50% CPU during cold mobile level generation!
  for (let p = 0; p < playouts; p++) {
    let st = createGameState(level);
    let guard = 0;
    while (st.status === 'PLAYING' && guard++ < 120) {
      const moves = getLegalMoves(st);
      if (moves.length === 0) break;
      const { ringBites } = computeColorSupply(st);

      let bestScore = -Infinity;
      let bestMoves = [];
      for (let i = 0; i < moves.length; i++) {
        const id = moves[i];
        const dog = level.dogs[id];
        let val = ringBites[dog.color];
        if (dog.buddyId !== null && dog.buddyId !== undefined && !st.dispatched[dog.buddyId]) {
          val += ringBites[level.dogs[dog.buddyId].color] - 1;
        }
        if (val > bestScore) {
          bestScore = val;
          bestMoves = [id];
        } else if (val === bestScore) {
          bestMoves.push(id);
        }
      }
      const pick = bestMoves[Math.floor(rng.next() * bestMoves.length)];
      st = dispatchDog(st, pick, false).state;
    }
    if (st.status === 'WON') greedyWins++;
  }

  const greedyWinRate = playouts > 0 ? greedyWins / playouts : 0;

  if (options && options.skipRandomIfGreedyAbove !== undefined && greedyWinRate > options.skipRandomIfGreedyAbove) {
    return {
      playouts,
      randomWinRate: Math.min(1, greedyWinRate * 0.5),
      greedyWinRate,
    };
  }

  for (let p = 0; p < playouts; p++) {
    let st = createGameState(level);
    let guard = 0;
    while (st.status === 'PLAYING' && guard++ < 120) {
      const moves = getLegalMoves(st);
      if (moves.length === 0) break;
      const pick = moves[Math.floor(rng.next() * moves.length)];
      st = dispatchDog(st, pick, false).state;
    }
    if (st.status === 'WON') randomWins++;
  }

  return {
    playouts,
    randomWinRate: playouts > 0 ? randomWins / playouts : 0,
    greedyWinRate,
  };
}
