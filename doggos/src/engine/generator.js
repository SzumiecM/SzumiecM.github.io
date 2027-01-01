/**
 * Doggos — On-the-Fly Bus-Fever Level Generator (Dogs + Cats, 4/8/16 Capacities, 3–5 Bowls, Single/Dual Pipes)
 */

import { createRng, deriveLevelSeed, deriveDailySeed } from './rng.js';
import {
  BREEDS,
  STANDARD_CAPACITY,
  getCampaignStageSpec,
  getDailyStageSpec,
  SOLVER_BUDGET,
} from './config.js';
import {
  DIR_VECTORS,
  buildGridMap,
  getRayBlockers,
  verifyConservation,
  verifyAcyclicity,
} from './sim.js';
import { solveLevel, evaluateBotWinRates } from './solver.js';

const ALL_DIRS = ['N', 'S', 'E', 'W'];

function rayHitsOccupied(rows, cols, cells, dir, occupied) {
  const [dr, dc] = DIR_VECTORS[dir];
  for (let i = 0; i < cells.length; i++) {
    let r = cells[i][0] + dr;
    let c = cells[i][1] + dc;
    while (r >= 0 && r < rows && c >= 0 && c < cols) {
      if (occupied[r * cols + c] !== -1) {
        let isSelf = false;
        for (let k = 0; k < cells.length; k++) {
          if (cells[k][0] === r && cells[k][1] === c) {
            isSelf = true;
            break;
          }
        }
        if (!isSelf) return true;
      }
      r += dr;
      c += dc;
    }
  }
  return false;
}

function countBlocksExisting(rows, cols, candidateCells, placedDogs) {
  let count = 0;
  for (let i = 0; i < placedDogs.length; i++) {
    const p = placedDogs[i];
    const [dr, dc] = DIR_VECTORS[p.dir];
    let blocksThis = false;

    for (let ci = 0; ci < p.cells.length && !blocksThis; ci++) {
      let r = p.cells[ci][0] + dr;
      let c = p.cells[ci][1] + dc;
      while (r >= 0 && r < rows && c >= 0 && c < cols) {
        for (let k = 0; k < candidateCells.length; k++) {
          if (candidateCells[k][0] === r && candidateCells[k][1] === c) {
            blocksThis = true;
            break;
          }
        }
        if (blocksThis) break;
        r += dr;
        c += dc;
      }
    }
    if (blocksThis) count++;
  }
  return count;
}

function rayHitsTargetCell(rows, cols, cellA, dirA, cellB) {
  const [dr, dc] = DIR_VECTORS[dirA];
  let r = cellA[0] + dr;
  let c = cellA[1] + dc;
  while (r >= 0 && r < rows && c >= 0 && c < cols) {
    if (r === cellB[0] && c === cellB[1]) return true;
    r += dr;
    c += dc;
  }
  return false;
}

/**
 * Reverse-placed acyclic kennel grid supporting 1x1 Dogs/Cats, 2-cell Bosses, and Best Buddies.
 * Strongly rewards multi-layer blocking so interior animals require strategic unblocking.
 */
function buildAcyclicGrid(spec, rng) {
  const { rows, cols } = spec;
  const maxPossibleDogs = rows * cols - (spec.hasBoss ? 1 : 0);
  const targetDogs = Math.min(spec.dogCount, maxPossibleDogs);
  const occupied = new Int16Array(rows * cols);
  occupied.fill(-1);
  const placed = [];

  const markOccupied = (cells, id) => {
    for (let i = 0; i < cells.length; i++) {
      occupied[cells[i][0] * cols + cells[i][1]] = id;
    }
  };

  // 1. Place 2-cell Boss Pet early near center so smaller pets guard it
  if (spec.hasBoss && targetDogs >= 2) {
    const bossCandidates = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (c + 1 < cols) {
          const cells = [[r, c], [r, c + 1]];
          const centerDist = Math.abs(r - (rows - 1) / 2) + Math.abs(c + 0.5 - (cols - 1) / 2);
          for (const dir of ALL_DIRS) {
            if (!rayHitsOccupied(rows, cols, cells, dir, occupied)) {
              bossCandidates.push({ cells, dir, orient: 'H', score: 10 - centerDist + rng.next() * 2 });
            }
          }
        }
        if (r + 1 < rows) {
          const cells = [[r, c], [r + 1, c]];
          const centerDist = Math.abs(r + 0.5 - (rows - 1) / 2) + Math.abs(c - (cols - 1) / 2);
          for (const dir of ALL_DIRS) {
            if (!rayHitsOccupied(rows, cols, cells, dir, occupied)) {
              bossCandidates.push({ cells, dir, orient: 'V', score: 10 - centerDist + rng.next() * 2 });
            }
          }
        }
      }
    }
    if (bossCandidates.length > 0) {
      bossCandidates.sort((a, b) => b.score - a.score);
      const chosen = bossCandidates[rng.int(0, Math.min(5, bossCandidates.length - 1))];
      const id = placed.length;
      placed.push({
        tempId: id,
        row: chosen.cells[0][0],
        col: chosen.cells[0][1],
        cells: chosen.cells,
        dir: chosen.dir,
        orient: chosen.orient,
        isBoss: true,
        isKey: false,
        lockedByKeyId: null,
        buddyTempId: null,
      });
      markOccupied(chosen.cells, id);
    }
  }

  let buddiesRemaining = spec.buddyPairs || 0;
  const buddyInsertAt = Math.max(2, Math.floor(targetDogs * 0.45));

  while (placed.length < targetDogs) {
    if (buddiesRemaining > 0 && placed.length >= buddyInsertAt && placed.length + 2 <= targetDogs) {
      const pairCandidates = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (occupied[r * cols + c] !== -1) continue;
          const neighbors = [];
          if (c + 1 < cols && occupied[r * cols + (c + 1)] === -1) neighbors.push([r, c + 1]);
          if (r + 1 < rows && occupied[(r + 1) * cols + c] === -1) neighbors.push([r + 1, c]);

          for (const nb of neighbors) {
            const cellA = [r, c];
            const cellB = nb;
            const dirsA = ALL_DIRS.filter(
              (d) => !rayHitsOccupied(rows, cols, [cellA], d, occupied) && !rayHitsTargetCell(rows, cols, cellA, d, cellB)
            );
            const dirsB = ALL_DIRS.filter(
              (d) => !rayHitsOccupied(rows, cols, [cellB], d, occupied) && !rayHitsTargetCell(rows, cols, cellB, d, cellA)
            );
            if (dirsA.length > 0 && dirsB.length > 0) {
              const blocks = countBlocksExisting(rows, cols, [cellA, cellB], placed);
              pairCandidates.push({
                cellA,
                cellB,
                dirA: rng.pick(dirsA),
                dirB: rng.pick(dirsB),
                score: blocks * 3.5 + rng.next() * 2,
              });
            }
          }
        }
      }

      if (pairCandidates.length > 0) {
        pairCandidates.sort((a, b) => b.score - a.score);
        const pick = pairCandidates[rng.int(0, Math.min(4, pairCandidates.length - 1))];
        const idA = placed.length;
        const idB = placed.length + 1;
        placed.push({
          tempId: idA,
          row: pick.cellA[0],
          col: pick.cellA[1],
          cells: [pick.cellA],
          dir: pick.dirA,
          orient: '1x1',
          isBoss: false,
          isKey: false,
          lockedByKeyId: null,
          buddyTempId: idB,
        });
        placed.push({
          tempId: idB,
          row: pick.cellB[0],
          col: pick.cellB[1],
          cells: [pick.cellB],
          dir: pick.dirB,
          orient: '1x1',
          isBoss: false,
          isKey: false,
          lockedByKeyId: null,
          buddyTempId: idA,
        });
        markOccupied([pick.cellA], idA);
        markOccupied([pick.cellB], idB);
        buddiesRemaining--;
        continue;
      } else {
        buddiesRemaining = 0;
      }
    }

    const candidates = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (occupied[r * cols + c] !== -1) continue;
        const cell = [[r, c]];
        const validDirs = [];
        for (let di = 0; di < ALL_DIRS.length; di++) {
          const d = ALL_DIRS[di];
          if (!rayHitsOccupied(rows, cols, cell, d, occupied)) {
            validDirs.push(d);
          }
        }
        if (validDirs.length === 0) continue;

        const blocks = countBlocksExisting(rows, cols, cell, placed);
        const centerBias = placed.length < targetDogs * 0.45
          ? 2.8 - (Math.abs(r - (rows - 1) / 2) + Math.abs(c - (cols - 1) / 2)) * 0.5
          : 0;
        const chosenDir = rng.pick(validDirs);
        candidates.push({
          r,
          c,
          dir: chosenDir,
          score: (blocks > 0 ? 5.5 + Math.min(4, blocks) * 1.8 : 0.6) + centerBias + rng.next() * 2.4,
        });
      }
    }

    if (candidates.length === 0) break;

    candidates.sort((a, b) => b.score - a.score);
    const topK = Math.min(6, candidates.length);
    const chosen = candidates[rng.int(0, topK - 1)];
    const id = placed.length;
    placed.push({
      tempId: id,
      row: chosen.r,
      col: chosen.c,
      cells: [[chosen.r, chosen.c]],
      dir: chosen.dir,
      orient: '1x1',
      isBoss: false,
      isKey: false,
      lockedByKeyId: null,
      buddyTempId: null,
    });
    markOccupied([[chosen.r, chosen.c]], id);
  }

  placed.sort((a, b) => (a.row - b.row) || (a.col - b.col));
  const tempToFinal = new Map();
  for (let i = 0; i < placed.length; i++) {
    tempToFinal.set(placed[i].tempId, i);
  }

  return placed.map((p, idx) => ({
    id: idx,
    row: p.row,
    col: p.col,
    cells: p.cells,
    dir: p.dir,
    orient: p.orient,
    color: 0,
    capacity: STANDARD_CAPACITY,
    isBoss: p.isBoss,
    isKey: false,
    lockedByKeyId: null,
    buddyId: p.buddyTempId !== null ? tempToFinal.get(p.buddyTempId) : null,
  }));
}

function sampleTopologicalExitOrder(rows, cols, dogs, rng) {
  const n = dogs.length;
  const dispatched = new Uint8Array(n);
  const order = [];
  let drained = 0;

  while (drained < n) {
    const map = buildGridMap(rows, cols, dogs, dispatched);
    const readyGroups = [];

    for (let i = 0; i < n; i++) {
      if (dispatched[i]) continue;
      const dog = dogs[i];
      if (dog.buddyId !== null && dog.buddyId < i && !dispatched[dog.buddyId]) continue;

      const group = dog.buddyId !== null && !dispatched[dog.buddyId] ? [i, dog.buddyId] : [i];
      let ok = true;
      for (const idx of group) {
        const m = dogs[idx];
        if (m.lockedByKeyId !== null && !dispatched[m.lockedByKeyId]) {
          ok = false;
          break;
        }
        const hits = getRayBlockers(rows, cols, dogs, dispatched, idx, map);
        for (const h of hits) {
          if (!group.includes(h)) {
            ok = false;
            break;
          }
        }
        if (!ok) break;
      }
      if (ok) readyGroups.push(group);
    }

    if (readyGroups.length === 0) return null;

    const chosenGroup = rng.pick(readyGroups);
    for (const idx of chosenGroup) {
      dispatched[idx] = 1;
      order.push(idx);
      drained++;
    }
  }

  return order;
}

/**
 * Assign 8-color Dog/Cat breeds, idiot-proof capacities (4 / 8 / 16), and Key Dog -> Fenced Gate.
 */
function decorateDogs(spec, dogs, rng) {
  const n = dogs.length;
  const colorPool = [];
  for (let i = 0; i < n; i++) {
    colorPool.push(i % spec.colors);
  }
  rng.shuffle(colorPool);

  for (let i = 0; i < n; i++) {
    dogs[i].color = colorPool[i];
    dogs[i].capacity = dogs[i].isBoss ? spec.bossCapacity : STANDARD_CAPACITY;
  }

  // If stage calls for a Cat Boss (or Dog Boss), make sure the Boss has a matching breed color!
  if (spec.hasBoss && spec.bossSpecies) {
    const boss = dogs.find((d) => d.isBoss);
    if (boss) {
      const matchingColors = [];
      for (let c = 0; c < spec.colors; c++) {
        if (BREEDS[c] && BREEDS[c].species === spec.bossSpecies) {
          matchingColors.push(c);
        }
      }
      if (matchingColors.length > 0 && !matchingColors.includes(boss.color)) {
        boss.color = rng.pick(matchingColors);
      }
    }
  }

  // Ensure leashed buddies get distinct colors
  for (let i = 0; i < n; i++) {
    const bId = dogs[i].buddyId;
    if (bId !== null && bId > i && dogs[i].color === dogs[bId].color && spec.colors > 1) {
      dogs[bId].color = (dogs[i].color + 1) % spec.colors;
    }
  }

  // Assign Key Pet -> Fenced Gate(s) strictly along a valid topological exit order
  let keyDogId = null;
  const fencedIds = [];
  if (spec.keyGates > 0 && n >= 8) {
    const topo = sampleTopologicalExitOrder(spec.rows, spec.cols, dogs, rng);
    if (topo) {
      const earlyStart = Math.max(1, Math.floor(n * 0.1));
      const earlyEnd = Math.max(earlyStart + 1, Math.floor(n * 0.42));
      const keyCandidates = [];
      for (let pos = earlyStart; pos <= earlyEnd && pos < n; pos++) {
        const d = dogs[topo[pos]];
        if (!d.isBoss && d.buddyId === null) {
          keyCandidates.push({ id: d.id, pos });
        }
      }

      if (keyCandidates.length > 0) {
        const chosenKey = rng.pick(keyCandidates);
        const gateStart = Math.max(chosenKey.pos + 2, Math.floor(n * 0.55));
        const gateCandidates = [];
        for (let pos = gateStart; pos < n; pos++) {
          const d = dogs[topo[pos]];
          if (!d.isBoss && d.buddyId === null && d.id !== chosenKey.id) {
            gateCandidates.push(d.id);
          }
        }
        rng.shuffle(gateCandidates);
        const take = Math.min(spec.keyGates, gateCandidates.length);
        if (take > 0) {
          keyDogId = chosenKey.id;
          dogs[keyDogId].isKey = true;
          for (let g = 0; g < take; g++) {
            const gid = gateCandidates[g];
            dogs[gid].lockedByKeyId = keyDogId;
            fencedIds.push(gid);
          }
        }
      }
    }
  }

  return { keyDogId, fencedIds };
}

/**
 * Split pet appetite (4, 8, or 16) into clean wave chunks (size 2 or 4).
 * Splitting 4 -> [2, 2] on Hard/Extra Hard forces genuine multi-bowl juggling!
 */
function splitAppetiteChunks(capacity, splitPairs) {
  if (capacity === 16) return [4, 4, 4, 4];
  if (capacity === 8) return splitPairs ? [3, 3, 2] : [4, 4];
  return splitPairs ? [2, 2] : [4];
}

/**
 * Synthesize feeder queues:
 *  - 'single': ONE crystal-clear ordered queue (leftQueue holds all snacks, rightQueue empty).
 *  - 'dual': TWO genuinely distinct, NON-MIRRORED waves (whole color chunks dealt to Left vs Right!).
 */
function synthesizeQueues(spec, dogs, windowRadius, clumpChance, rng) {
  const exitOrder = sampleTopologicalExitOrder(spec.rows, spec.cols, dogs, rng);
  if (!exitOrder) return null;

  const chunks = [];
  for (let i = 0; i < exitOrder.length; i++) {
    const dog = dogs[exitOrder[i]];
    const splitPairs = windowRadius >= 2 && rng.chance(windowRadius >= 4 ? 0.72 : 0.45);
    const parts = splitAppetiteChunks(dog.capacity, splitPairs);
    for (let p = 0; p < parts.length; p++) {
      chunks.push({ color: dog.color, count: parts[p] });
    }
  }

  let orderedChunks = chunks;
  if (windowRadius > 0) {
    const spreadChunks = Math.min(Math.max(2.5, windowRadius * 1.65), 14);
    const keyed = chunks.map((ch, idx) => ({
      ch,
      key: idx + (rng.next() * 2 - 1) * spreadChunks,
    }));
    keyed.sort((a, b) => a.key - b.key);
    orderedChunks = keyed.map((item) => item.ch);
  }

  const leftQueue = [];
  const rightQueue = [];
  let nextTreatId = 0;

  if (spec.pipeMode === 'single') {
    for (let i = 0; i < orderedChunks.length; i++) {
      const ch = orderedChunks[i];
      for (let k = 0; k < ch.count; k++) {
        leftQueue.push({ id: nextTreatId++, color: ch.color, value: 1 });
      }
    }
  } else {
    // Deal WHOLE chunks to Left vs Right so the two pipes carry genuinely distinct, non-mirrored color waves!
    let side = 0;
    for (let i = 0; i < orderedChunks.length; i++) {
      const ch = orderedChunks[i];
      if (leftQueue.length - rightQueue.length >= 4) side = 1;
      else if (rightQueue.length - leftQueue.length >= 4) side = 0;

      // Avoid putting the exact same color at the front of both pipes when possible
      const targetQ = side === 0 ? leftQueue : rightQueue;
      const otherQ = side === 0 ? rightQueue : leftQueue;
      if (
        targetQ.length > 0 &&
        otherQ.length > 0 &&
        targetQ.length === otherQ.length &&
        otherQ[otherQ.length - 1].color === ch.color
      ) {
        side = 1 - side;
      }

      const dest = side === 0 ? leftQueue : rightQueue;
      for (let k = 0; k < ch.count; k++) {
        dest.push({ id: nextTreatId++, color: ch.color, value: 1 });
      }
      side = 1 - side;
    }
  }

  return { leftQueue, rightQueue };
}

function buildCandidate(spec, seed, windowOverride, clumpOverride, attemptIndex) {
  const rng = createRng(`${seed}:cand:${attemptIndex}`);
  const dogs = buildAcyclicGrid(spec, rng);
  const { keyDogId, fencedIds } = decorateDogs(spec, dogs, rng);
  const queues = synthesizeQueues(spec, dogs, windowOverride, clumpOverride, rng);
  if (!queues) return null;

  const hasCats = dogs.some((d) => BREEDS[d.color] && BREEDS[d.color].species === 'cat');

  const level = {
    levelNumber: spec.levelNumber,
    isDaily: Boolean(spec.isDaily),
    dailyDate: spec.dailyDate || null,
    seed,
    bandId: spec.bandId,
    role: spec.role,
    subtitle: spec.subtitle,
    bossTitle: spec.bossTitle || null,
    pipeMode: spec.pipeMode,
    hasCats,
    hasBoss: dogs.some((d) => d.isBoss),
    hasKeyGate: keyDogId !== null && fencedIds.length > 0,
    hasBuddies: dogs.some((d) => d.buddyId !== null),
    rows: spec.rows,
    cols: spec.cols,
    colors: spec.colors,
    maxBays: spec.maxBays,
    ringCapacity: spec.ringCapacity,
    windowUsed: windowOverride,
    dogs,
    leftQueue: queues.leftQueue,
    rightQueue: queues.rightQueue,
    initialRing: [],
  };

  if (!verifyConservation(level).ok) return null;
  if (!verifyAcyclicity(level).acyclic) return null;

  return level;
}

function scoreCandidateFit(spec, solveRes, bots) {
  let penalty = 0;
  const peakMin = spec.targetPeakMin ?? 1;

  if (solveRes.peakBayUsage < peakMin) {
    penalty += (peakMin - solveRes.peakBayUsage) * 28;
  }
  if (bots) {
    if (bots.greedyWinRate < spec.targetGreedyMin) {
      penalty += (spec.targetGreedyMin - bots.greedyWinRate) * 40;
    }
    if (bots.randomWinRate > spec.targetRandomMax) {
      penalty += (bots.randomWinRate - spec.targetRandomMax) * 65;
    }
  }
  return penalty;
}

export function generateLevelFromSpec(spec, seed, options = {}) {
  const startMs = Date.now();
  const computeBots = options.computeBots ?? false;
  const maxCandidates = options.maxCandidates ?? SOLVER_BUDGET.maxCandidates;

  let best = null;
  let bestPenalty = Infinity;

  for (let attempt = 0; attempt < maxCandidates; attempt++) {
    let w = spec.window;
    let clump = spec.clumpChance;
    if (attempt >= 5) {
      w = Math.max(0, spec.window - 1);
      clump = spec.clumpChance * 0.75;
    }
    if (attempt >= 8) {
      w = Math.max(0, spec.window - 2);
      clump = spec.clumpChance * 0.5;
    }

    const candidate = buildCandidate(spec, seed, w, clump, attempt);
    if (!candidate) continue;

    const solveRes = solveLevel(candidate, {
      maxNodes: SOLVER_BUDGET.candidateMaxNodes,
      maxTimeMs: SOLVER_BUDGET.candidateMaxMs,
    });

    if (!solveRes.solvable) continue;

    const runPlayouts = computeBots
      ? (options.botPlayouts ?? SOLVER_BUDGET.botPlayouts)
      : (spec.levelNumber >= 3 || spec.isDaily ? SOLVER_BUDGET.filterBotPlayouts : 0);

    const bots = runPlayouts > 0
      ? evaluateBotWinRates(candidate, runPlayouts, seed + attempt * 97)
      : null;

    const penalty = scoreCandidateFit(spec, solveRes, bots);

    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      best = {
        level: candidate,
        meta: {
          solvable: true,
          hintPath: solveRes.moves,
          peakBayUsage: solveRes.peakBayUsage,
          nodesVisited: solveRes.nodesVisited,
          attempts: attempt + 1,
          usedFallback: false,
          generationMs: Date.now() - startMs,
          bots,
        },
      };
    }

    if (penalty <= 6) {
      best.meta.generationMs = Date.now() - startMs;
      return best;
    }

    if (best && (Date.now() - startMs) > 190) {
      best.meta.generationMs = Date.now() - startMs;
      return best;
    }
  }

  if (best) {
    best.meta.generationMs = Date.now() - startMs;
    return best;
  }

  // Safe deterministic low-W fallback so transitions NEVER hang
  for (let fb = 0; fb < 8; fb++) {
    const fallbackSpec = fb < 4 ? spec : { ...spec, buddyPairs: 0, keyGates: 0 };
    const candidate = buildCandidate(fallbackSpec, seed, fb < 2 ? 1 : 0, 0, 100 + fb);
    if (!candidate) continue;

    const solveRes = solveLevel(candidate, {
      maxNodes: SOLVER_BUDGET.fallbackMaxNodes,
      maxTimeMs: SOLVER_BUDGET.fallbackMaxMs,
    });

    if (solveRes.solvable) {
      const bots = computeBots
        ? evaluateBotWinRates(candidate, options.botPlayouts ?? SOLVER_BUDGET.botPlayouts, seed + 999 + fb)
        : null;
      return {
        level: candidate,
        meta: {
          solvable: true,
          hintPath: solveRes.moves,
          peakBayUsage: solveRes.peakBayUsage,
          nodesVisited: solveRes.nodesVisited,
          attempts: maxCandidates + fb + 1,
          usedFallback: true,
          generationMs: Date.now() - startMs,
          bots,
        },
      };
    }
  }

  throw new Error(`Failed to generate solvable level for L${spec.levelNumber} seed=${seed}`);
}

export function generateCampaignLevel(levelNumber, customSeed = null, options = {}) {
  const spec = getCampaignStageSpec(levelNumber);
  const seed = deriveLevelSeed(spec.levelNumber, customSeed);
  return generateLevelFromSpec(spec, seed, options);
}

export function generateDailyLevel(dateStr, options = {}) {
  const spec = getDailyStageSpec(dateStr);
  const seed = deriveDailySeed(dateStr);
  return generateLevelFromSpec(spec, seed, options);
}
