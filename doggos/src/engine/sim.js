/**
 * Doggos — Pure Deterministic Simulation Engine
 * Zero DOM references. Shared identically by player UI, Web Worker, solver, and Node verifier.
 *
 * Invariants guaranteed here:
 *  1. Acyclic 2D departure grid supporting 1-cell dogs and 2-cell Boss Dogs.
 *  2. Exact bite/capacity conservation across all colors (including x2 Mega-Fish).
 *  3. Feeder Pipes into fixed ring capacity R:
 *       - 'single' (default): ONE ordered queue (leftQueue).
 *       - 'species' (modifier): Left Pipe = Bones (Dogs), Right Pipe = Fish (Cats);
 *         boarding a Bone pulls the next Bone, boarding a Fish pulls the next Fish!
 *       - 'dual' (legacy/test): alternating L/R queues.
 *  4. Boarding priority: matching treats always board the bowl CLOSEST TO FULL
 *     (tie-break: Key Dog first, then oldest docked bowl).
 *  5. Settle-before-loss: never trigger loss while treats can still refill and board.
 *  6. Special mechanics: 2-cell Boss Pets, x2 Mega-Fish, Key Pet -> Fenced Gate unlocks,
 *     and Leashed Best Buddies (paired dispatch requiring 2 open bowls).
 */

import { isCatColor } from './config.js?v=11';

export const DIR_VECTORS = {
  N: [-1, 0],
  S: [1, 0],
  E: [0, 1],
  W: [0, -1],
};

/**
 * Build a flat cell occupancy table for all dogs still waiting in the kennel grid.
 */
export function buildGridMap(rows, cols, dogs, dispatchedFlags) {
  const map = new Int16Array(rows * cols);
  map.fill(-1);
  for (let i = 0; i < dogs.length; i++) {
    if (dispatchedFlags[i]) continue;
    const cells = dogs[i].cells;
    for (let c = 0; c < cells.length; c++) {
      const r = cells[c][0];
      const col = cells[c][1];
      map[r * cols + col] = i;
    }
  }
  return map;
}

/**
 * Raycast every occupied cell of `dog` along `dog.dir` to the grid edge.
 * Returns unique IDs of any other remaining dogs intersecting the ray.
 */
export function getRayBlockers(rows, cols, dogs, dispatchedFlags, dogIndex, gridMap = null) {
  const dog = dogs[dogIndex];
  if (!dog || dispatchedFlags[dogIndex]) return [];
  const map = gridMap || buildGridMap(rows, cols, dogs, dispatchedFlags);
  const [dr, dc] = DIR_VECTORS[dog.dir];
  const blockers = [];

  for (let c = 0; c < dog.cells.length; c++) {
    let r = dog.cells[c][0] + dr;
    let col = dog.cells[c][1] + dc;
    while (r >= 0 && r < rows && col >= 0 && col < cols) {
      const occ = map[r * cols + col];
      if (occ !== -1 && occ !== dogIndex) {
        if (!blockers.includes(occ)) blockers.push(occ);
      }
      r += dr;
      col += dc;
    }
  }
  return blockers;
}

/**
 * Check whether a dog (and its optional leashed buddy) can currently be dispatched.
 */
export function inspectDogAction(state, dogIndex, gridMap = null) {
  const { level, dispatched, bays, unlockedKeyIds } = state;
  const dog = level.dogs[dogIndex];

  if (!dog || dispatched[dogIndex]) {
    return { canTap: false, reason: 'ALREADY_DISPATCHED', blockerIds: [], lockedBy: null, buddyId: null, neededBowls: 0 };
  }

  const buddyId = dog.buddyId !== null && dog.buddyId !== undefined ? dog.buddyId : null;
  const group = buddyId !== null && !dispatched[buddyId] ? [dogIndex, buddyId] : [dogIndex];
  const neededBowls = group.length;
  const freeBowls = level.maxBays - bays.length;

  // Check fence lock first (transparent UI feedback)
  for (let i = 0; i < group.length; i++) {
    const member = level.dogs[group[i]];
    if (member.lockedByKeyId !== null && member.lockedByKeyId !== undefined && !unlockedKeyIds.has(member.lockedByKeyId)) {
      return {
        canTap: false,
        reason: 'LOCKED_GATE',
        blockerIds: [],
        lockedBy: member.lockedByKeyId,
        buddyId,
        neededBowls,
      };
    }
  }

  // Check spatial ray blockers for all members of the dispatch group
  const map = gridMap || buildGridMap(level.rows, level.cols, level.dogs, dispatched);
  const blockerIds = [];
  let buddyBlocked = false;
  for (let i = 0; i < group.length; i++) {
    const idx = group[i];
    const hits = getRayBlockers(level.rows, level.cols, level.dogs, dispatched, idx, map);
    for (let h = 0; h < hits.length; h++) {
      // If two buddies were ever aligned along the same ray, ignore each other only if both depart together
      if (group.includes(hits[h])) continue;
      if (!blockerIds.includes(hits[h])) blockerIds.push(hits[h]);
      if (idx !== dogIndex) buddyBlocked = true;
    }
  }

  if (blockerIds.length > 0) {
    return {
      canTap: false,
      reason: buddyBlocked ? 'BUDDY_BLOCKED' : 'BLOCKED',
      blockerIds,
      lockedBy: null,
      buddyId,
      neededBowls,
    };
  }

  if (freeBowls < neededBowls) {
    return {
      canTap: false,
      reason: neededBowls === 2 ? 'NEED_TWO_BOWLS' : 'BOWLS_FULL',
      blockerIds: [],
      lockedBy: null,
      buddyId,
      neededBowls,
    };
  }

  return {
    canTap: true,
    reason: 'OK',
    blockerIds: [],
    lockedBy: null,
    buddyId,
    neededBowls,
  };
}

/**
 * Return canonical list of legal dog IDs that can be tapped right now.
 * For leashed buddy pairs, only returns the lower ID to eliminate duplicate branches.
 */
export function getLegalMoves(state) {
  if (state.status !== 'PLAYING') return [];
  const { level, dispatched } = state;
  const map = buildGridMap(level.rows, level.cols, level.dogs, dispatched);
  const moves = [];

  for (let i = 0; i < level.dogs.length; i++) {
    if (dispatched[i]) continue;
    const dog = level.dogs[i];
    if (dog.buddyId !== null && dog.buddyId !== undefined && dog.buddyId < i && !dispatched[dog.buddyId]) {
      continue; // Canonicalized to lower buddy ID
    }
    const info = inspectDogAction(state, i, map);
    if (info.canTap) moves.push(i);
  }
  return moves;
}

/**
 * Count how many treats are currently sitting on the ring.
 */
export function countRingOccupancy(ring) {
  let count = 0;
  for (let i = 0; i < ring.length; i++) {
    if (ring[i] !== null) count++;
  }
  return count;
}

/**
 * Find the best docked bowl for an orbiting treat according to the Boarding Priority Rule:
 *   1. Matches treat.color AND (capacity - filled) >= treat.value
 *   2. Closest to full: smallest (capacity - filled)
 *   3. Tie-break: Key Dog first (canonical unlock priority), then oldest docked bowl (lowest dockOrder)
 */
export function pickBoardingBayIndex(bays, treat) {
  let bestIdx = -1;
  let bestRemaining = Infinity;
  let bestIsKey = -1;
  let bestDockOrder = Infinity;

  for (let i = 0; i < bays.length; i++) {
    const bay = bays[i];
    if (bay.color !== treat.color) continue;
    const remaining = bay.capacity - bay.filled;
    if (remaining < treat.value) continue;

    const isKey = bay.isKey ? 1 : 0;
    if (
      remaining < bestRemaining ||
      (remaining === bestRemaining && isKey > bestIsKey) ||
      (remaining === bestRemaining && isKey === bestIsKey && bay.dockOrder < bestDockOrder)
    ) {
      bestIdx = i;
      bestRemaining = remaining;
      bestIsKey = isKey;
      bestDockOrder = bay.dockOrder;
    }
  }
  return bestIdx;
}

/**
 * Return which feeder pipe ('L' | 'R' | 'SPECIES' | null) will supply the very next snack.
 */
export function getNextFeedSide(state) {
  const hasLeft = state.leftIdx < state.level.leftQueue.length;
  const hasRight = state.rightIdx < state.level.rightQueue.length;
  if (!hasLeft && !hasRight) return null;
  if (state.level.pipeMode === 'species') return 'SPECIES';
  if (state.level.pipeMode === 'single') return hasLeft ? 'L' : null;
  if (state.nextQueueTurn === 0) return hasLeft ? 'L' : 'R';
  return hasRight ? 'R' : 'L';
}

/**
 * Find an open ring slot nearest the chute's entry point.
 */
function findEntrySlot(ring, entryIndex) {
  const R = ring.length;
  for (let offset = 0; offset < R; offset++) {
    const idx = (entryIndex + offset) % R;
    if (ring[idx] === null) return idx;
  }
  return -1;
}

/**
 * Pull ONE treat from the feeder pipe(s) into the nearest open ring slot.
 * Shared identically by batch `feedRing()` (solver/sim) and the concurrent live UI stepper.
 * Returns `{ side, slot, treat }` or `null` if ring is full or both queues are empty.
 */
export function pullOneTreatToRing(state, preferredSide = null, preferredEntrySlot = null) {
  const { level, ring } = state;
  const R = ring.length;
  if (state.ringOccupancy >= R) return null;

  const hasLeft = state.leftIdx < level.leftQueue.length;
  const hasRight = state.rightIdx < level.rightQueue.length;
  if (!hasLeft && !hasRight) return null;

  const isSpecies = level.pipeMode === 'species';
  const leftEntry = 0;
  const rightEntry = Math.floor(R / 2);

  let side;
  if (isSpecies && preferredSide) {
    side = preferredSide === 'L' ? (hasLeft ? 'L' : 'R') : (hasRight ? 'R' : 'L');
  } else if (state.nextQueueTurn === 0) {
    if (hasLeft) {
      side = 'L';
      state.nextQueueTurn = 1;
    } else {
      side = 'R';
      state.nextQueueTurn = 0;
    }
  } else {
    if (hasRight) {
      side = 'R';
      state.nextQueueTurn = 0;
    } else {
      side = 'L';
      state.nextQueueTurn = 1;
    }
  }

  const treat = side === 'L' ? level.leftQueue[state.leftIdx++] : level.rightQueue[state.rightIdx++];
  const entry = (preferredEntrySlot !== null && preferredEntrySlot >= 0 && preferredEntrySlot < R)
    ? preferredEntrySlot
    : (side === 'L' ? leftEntry : rightEntry);
  const slot = findEntrySlot(ring, entry);
  ring[slot] = { id: treat.id, color: treat.color, value: treat.value };
  state.ringOccupancy++;
  return { side, slot, treat: ring[slot] };
}

/**
 * Pull from feeder queue(s) until ring is full or both queues are empty.
 * In 'species' mode, when `preferredSides` ('L' for Bone, 'R' for Fish, or an ordered queue
 * of preferred sides from live multi-bowl boarding) is passed, freed slots refill from those
 * exact species pipes (falling back only if empty).
 */
function feedRing(state, events, preferredSides = null) {
  let fed = 0;
  let singlePref = typeof preferredSides === 'string' ? preferredSides : null;
  const queuePref = Array.isArray(preferredSides) ? preferredSides : null;

  while (true) {
    let pref = null;
    if (queuePref && queuePref.length > 0) {
      pref = queuePref.shift();
    } else if (singlePref !== null) {
      pref = singlePref;
      singlePref = null;
    }
    const pulled = pullOneTreatToRing(state, pref);
    if (!pulled) break;
    fed++;
    if (events) {
      events.push({ type: 'FEED', side: pulled.side, slot: pulled.slot, treat: pulled.treat });
    }
  }
  return fed;
}

/**
 * Run deterministic settling to fixed point:
 *  - Defensively depart any already-full bowls (e.g., flushed mid-flight live bowls).
 *  - Feed pipe(s) into open ring slots (species-matched in 'species' mode).
 *  - Board any matching ring treats onto closest-to-full docked bowls.
 *  - Depart full bowls immediately (and trigger key-gate unlocks).
 *  - Repeat until no feeds and no boardings are possible.
 */
export function settleState(state, events = null, initialFeedSides = null) {
  const { ring, bays, unlockedKeyIds } = state;
  const R = ring.length;

  // Defensively depart any bowls already at capacity before boarding/refilling
  for (let i = bays.length - 1; i >= 0; i--) {
    if (bays[i].filled >= bays[i].capacity) {
      const departed = bays.splice(i, 1)[0];
      state.completedDogs++;
      if (events) {
        events.push({
          type: 'DEPART',
          baySlot: departed.slotIndex,
          dogId: departed.dogId,
          color: departed.color,
          isBoss: departed.isBoss,
          isKey: departed.isKey,
        });
      }
      if (departed.isKey && !unlockedKeyIds.has(departed.dogId)) {
        unlockedKeyIds.add(departed.dogId);
        if (events) {
          events.push({
            type: 'UNLOCK',
            keyDogId: departed.dogId,
          });
        }
      }
    }
  }

  let guard = 0;
  const maxSteps = 2000;
  let pendingFeedSide = Array.isArray(initialFeedSides) && initialFeedSides.length > 0
    ? initialFeedSides.slice()
    : null;

  while (guard++ < maxSteps) {
    feedRing(state, events, pendingFeedSide);
    pendingFeedSide = null;

    let boardedAny = false;
    for (let s = 0; s < R; s++) {
      const treat = ring[s];
      if (!treat) continue;
      const bayIdx = pickBoardingBayIndex(bays, treat);
      if (bayIdx === -1) continue;

      const bay = bays[bayIdx];
      ring[s] = null;
      state.ringOccupancy--;
      bay.filled += treat.value;
      boardedAny = true;
      pendingFeedSide = isCatColor(treat.color) ? 'R' : 'L';

      if (events) {
        events.push({
          type: 'BOARD',
          slot: s,
          baySlot: bay.slotIndex,
          dogId: bay.dogId,
          treat,
          filled: bay.filled,
          capacity: bay.capacity,
        });
      }

      if (bay.filled >= bay.capacity) {
        const departed = bays.splice(bayIdx, 1)[0];
        state.completedDogs++;
        if (events) {
          events.push({
            type: 'DEPART',
            baySlot: departed.slotIndex,
            dogId: departed.dogId,
            color: departed.color,
            isBoss: departed.isBoss,
            isKey: departed.isKey,
          });
        }
        if (departed.isKey && !unlockedKeyIds.has(departed.dogId)) {
          unlockedKeyIds.add(departed.dogId);
          if (events) {
            events.push({
              type: 'UNLOCK',
              keyDogId: departed.dogId,
            });
          }
        }
      }

      // Immediately loop to top up freed ring slot before continuing so L/R refills flow seamlessly
      break;
    }

    if (!boardedAny) break;
  }

  updateGameStatus(state);
  return state;
}

/**
 * Evaluate Win / Loss ONLY on a settled state.
 */
export function updateGameStatus(state) {
  const { level, bays, completedDogs } = state;
  const totalDogs = level.dogs.length;

  if (completedDogs === totalDogs && bays.length === 0) {
    state.status = 'WON';
    return;
  }

  state.status = 'PLAYING';
  const legal = getLegalMoves(state);
  if (legal.length === 0) {
    state.status = 'LOST';
  }
}

/**
 * Find the lowest unoccupied visual bowl slot index 0..maxBays-1.
 */
export function findFreeVisualBaySlot(bays, maxBays) {
  for (let s = 0; s < maxBays; s++) {
    let used = false;
    for (let i = 0; i < bays.length; i++) {
      if (bays[i].slotIndex === s) {
        used = true;
        break;
      }
    }
    if (!used) return s;
  }
  return bays.length;
}

/**
 * Create a fresh playable state from a level object and perform initial ring population.
 */
export function createGameState(level) {
  const ring = new Array(level.ringCapacity).fill(null);
  let ringOccupancy = 0;
  if (level.initialRing && level.initialRing.length > 0) {
    for (let i = 0; i < Math.min(level.initialRing.length, level.ringCapacity); i++) {
      const t = level.initialRing[i];
      if (t) {
        ring[i] = { id: t.id, color: t.color, value: t.value };
        ringOccupancy++;
      }
    }
  }

  const state = {
    level,
    dispatched: new Uint8Array(level.dogs.length),
    bays: [],
    ring,
    ringOccupancy,
    leftIdx: 0,
    rightIdx: 0,
    nextQueueTurn: 0,
    nextDockOrder: 0,
    unlockedKeyIds: new Set(),
    completedDogs: 0,
    movesMade: 0,
    peakBayUsage: 0,
    status: 'PLAYING',
  };

  settleState(state, null);
  return state;
}

/**
 * Fast clone for undo history, solver branching, and bot playouts.
 */
export function cloneState(state) {
  const ring = new Array(state.ring.length);
  for (let i = 0; i < state.ring.length; i++) {
    const t = state.ring[i];
    ring[i] = t ? { id: t.id, color: t.color, value: t.value } : null;
  }
  const bays = new Array(state.bays.length);
  for (let i = 0; i < state.bays.length; i++) {
    const b = state.bays[i];
    bays[i] = {
      dogId: b.dogId,
      color: b.color,
      capacity: b.capacity,
      filled: b.filled,
      dockOrder: b.dockOrder,
      slotIndex: b.slotIndex,
      isBoss: b.isBoss,
      isKey: b.isKey,
    };
  }
  return {
    level: state.level,
    dispatched: new Uint8Array(state.dispatched),
    bays,
    ring,
    ringOccupancy: state.ringOccupancy,
    leftIdx: state.leftIdx,
    rightIdx: state.rightIdx,
    nextQueueTurn: state.nextQueueTurn,
    nextDockOrder: state.nextDockOrder,
    unlockedKeyIds: new Set(state.unlockedKeyIds),
    completedDogs: state.completedDogs,
    movesMade: state.movesMade,
    peakBayUsage: state.peakBayUsage,
    status: state.status,
  };
}

/**
 * Produce a clean, fully settled clone from a live mid-animation state
 * (completes any logically-full bays still waiting for their final treat flight to land, then settles).
 * Used for localStorage persistence and Solver Hints without disturbing live animations!
 */
export function settleSnapshot(liveState, pendingFeedSides = null) {
  const snap = cloneState(liveState);
  settleState(snap, null, pendingFeedSides);
  return snap;
}

/**
 * Dispatch an unblocked dog (and its buddy if leashed) into free bowl(s), then settle.
 * Pure: does not mutate `prevState`; returns `{ ok, state, events, blockedInfo }`.
 */
export function dispatchDog(prevState, dogIndex, recordEvents = true) {
  if (prevState.status !== 'PLAYING') {
    return { ok: false, state: prevState, events: [], blockedInfo: { canTap: false, reason: 'GAME_OVER', blockerIds: [] } };
  }

  const info = inspectDogAction(prevState, dogIndex);
  if (!info.canTap) {
    return { ok: false, state: prevState, events: [], blockedInfo: info };
  }

  const next = cloneState(prevState);
  const events = recordEvents ? [] : null;
  const dog = next.level.dogs[dogIndex];
  const group = info.buddyId !== null && !next.dispatched[info.buddyId] ? [dogIndex, info.buddyId] : [dogIndex];

  for (let i = 0; i < group.length; i++) {
    const id = group[i];
    const d = next.level.dogs[id];
    next.dispatched[id] = 1;
    const slotIndex = findFreeVisualBaySlot(next.bays, next.level.maxBays);
    const bay = {
      dogId: id,
      color: d.color,
      capacity: d.capacity,
      filled: 0,
      dockOrder: next.nextDockOrder++,
      slotIndex,
      isBoss: Boolean(d.isBoss),
      isKey: Boolean(d.isKey),
    };
    next.bays.push(bay);
    if (events) {
      events.push({ type: 'DISPATCH', dogId: id, baySlot: slotIndex, color: d.color, capacity: d.capacity, isBoss: bay.isBoss, isKey: bay.isKey });
    }
  }

  next.movesMade++;
  if (next.bays.length > next.peakBayUsage) {
    next.peakBayUsage = next.bays.length;
  }

  settleState(next, events);
  return { ok: true, state: next, events: events || [], blockedInfo: info };
}

/**
 * Exact Conservation Law check:
 * Sum of dog capacities per color MUST equal sum of treat values across left, right, and initialRing.
 */
export function verifyConservation(level) {
  const dogTotals = new Map();
  const treatTotals = new Map();

  for (const dog of level.dogs) {
    dogTotals.set(dog.color, (dogTotals.get(dog.color) || 0) + dog.capacity);
  }

  const allTreats = [
    ...(level.leftQueue || []),
    ...(level.rightQueue || []),
    ...(level.initialRing || []).filter(Boolean),
  ];

  for (const t of allTreats) {
    treatTotals.set(t.color, (treatTotals.get(t.color) || 0) + t.value);
  }

  const colors = new Set([...dogTotals.keys(), ...treatTotals.keys()]);
  const mismatches = [];
  for (const c of colors) {
    const d = dogTotals.get(c) || 0;
    const t = treatTotals.get(c) || 0;
    if (d !== t) {
      mismatches.push({ color: c, dogCapacity: d, treatValue: t });
    }
  }

  return {
    ok: mismatches.length === 0,
    mismatches,
    totalBites: [...dogTotals.values()].reduce((a, b) => a + b, 0),
    totalTreats: allTreats.length,
  };
}

/**
 * Verify topological acyclicity of the kennel grid (spatial ray blockers + Key->Gate locks + Buddy coupling)
 * using Kahn's algorithm.
 */
export function verifyAcyclicity(level) {
  const n = level.dogs.length;
  const dispatched = new Uint8Array(n);
  const order = [];
  let drained = 0;

  while (drained < n) {
    const map = buildGridMap(level.rows, level.cols, level.dogs, dispatched);
    let progressed = false;

    for (let i = 0; i < n; i++) {
      if (dispatched[i]) continue;
      const dog = level.dogs[i];
      if (dog.buddyId !== null && dog.buddyId !== undefined && dog.buddyId < i && !dispatched[dog.buddyId]) {
        continue;
      }

      const group = dog.buddyId !== null && dog.buddyId !== undefined && !dispatched[dog.buddyId]
        ? [i, dog.buddyId]
        : [i];

      let ready = true;
      for (const idx of group) {
        const member = level.dogs[idx];
        if (member.lockedByKeyId !== null && member.lockedByKeyId !== undefined && !dispatched[member.lockedByKeyId]) {
          ready = false;
          break;
        }
        const hits = getRayBlockers(level.rows, level.cols, level.dogs, dispatched, idx, map);
        for (const h of hits) {
          if (!group.includes(h)) {
            ready = false;
            break;
          }
        }
        if (!ready) break;
      }

      if (ready) {
        for (const idx of group) {
          dispatched[idx] = 1;
          order.push(idx);
          drained++;
        }
        progressed = true;
      }
    }

    if (!progressed) {
      return { acyclic: false, order, stuckCount: n - drained };
    }
  }

  return { acyclic: true, order, stuckCount: 0 };
}
