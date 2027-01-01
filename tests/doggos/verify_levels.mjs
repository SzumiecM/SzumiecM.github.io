#!/usr/bin/env node
/**
 * Doggos — Zero-Dependency Self-Verification & Curve Telemetry Suite
 * Run from repo root (or feat/doggos worktree):
 *   node tests/doggos/verify_levels.mjs
 */

import assert from 'node:assert/strict';
import { register } from 'node:module';

// Register ESM loader so zero-package.json browser .js modules load cleanly in Node v20+
register('./_esm-hooks.mjs', import.meta.url);

const {
  createGameState,
  dispatchDog,
  settleState,
  settleSnapshot,
  verifyConservation,
  verifyAcyclicity,
  pickBoardingBayIndex,
  inspectDogAction,
} = await import('../../doggos/src/engine/sim.js');

const {
  isCatColor,
} = await import('../../doggos/src/engine/config.js');

const {
  generateCampaignLevel,
} = await import('../../doggos/src/engine/generator.js');

function percentile(sortedNums, p) {
  if (sortedNums.length === 0) return 0;
  const idx = Math.min(sortedNums.length - 1, Math.floor((p / 100) * sortedNums.length));
  return sortedNums[idx];
}

function replayAndAssertWin(level, moves, label) {
  const cons = verifyConservation(level);
  assert.equal(cons.ok, true, `${label}: conservation failed: ${JSON.stringify(cons.mismatches)}`);

  const acyc = verifyAcyclicity(level);
  assert.equal(acyc.acyclic, true, `${label}: grid has cycle (stuck=${acyc.stuckCount})`);

  assert.ok(Array.isArray(moves) && moves.length > 0, `${label}: solver returned empty move path`);

  let state = createGameState(level);
  for (let i = 0; i < moves.length; i++) {
    const move = moves[i];
    const res = dispatchDog(state, move, false);
    assert.equal(res.ok, true, `${label}: move #${i} (dog ${move}) illegal: ${JSON.stringify(res.blockedInfo)}`);
    state = res.state;
  }

  assert.equal(state.status, 'WON', `${label}: replay ended in ${state.status} instead of WON`);
  assert.equal(state.bays.length, 0, `${label}: bays not empty on WON`);
  assert.equal(state.ringOccupancy, 0, `${label}: ring not empty on WON`);
  assert.equal(state.leftIdx, level.leftQueue.length, `${label}: leftQueue not drained on WON`);
  assert.equal(state.rightIdx, level.rightQueue.length, `${label}: rightQueue not drained on WON`);
}

function runUnitTests() {
  // 1. Settle-Before-Loss invariant:
  //    Filling all K=4 bays when the 4th bay matches a treat ALREADY on the ring OR queued to refill
  //    must auto-feed, board, depart, and keep status === 'PLAYING' (never premature 'LOST').
  {
    const level = {
      levelNumber: 999,
      seed: 1,
      rows: 2,
      cols: 3,
      colors: 4,
      maxBays: 4,
      ringCapacity: 2, // Tiny ring so matching treats sit in the feeder queues!
      dogs: [
        { id: 0, row: 0, col: 0, cells: [[0, 0]], dir: 'N', color: 0, capacity: 1, isBoss: false, isKey: false, lockedByKeyId: null, buddyId: null },
        { id: 1, row: 0, col: 1, cells: [[0, 1]], dir: 'N', color: 1, capacity: 1, isBoss: false, isKey: false, lockedByKeyId: null, buddyId: null },
        { id: 2, row: 0, col: 2, cells: [[0, 2]], dir: 'N', color: 2, capacity: 1, isBoss: false, isKey: false, lockedByKeyId: null, buddyId: null },
        { id: 3, row: 1, col: 0, cells: [[1, 0]], dir: 'S', color: 3, capacity: 2, isBoss: false, isKey: false, lockedByKeyId: null, buddyId: null },
        { id: 4, row: 1, col: 1, cells: [[1, 1]], dir: 'S', color: 3, capacity: 1, isBoss: false, isKey: false, lockedByKeyId: null, buddyId: null },
      ],
      // Initial ring fills with color 3 (2 items).
      // Dogs 0,1,2 occupy 3 bays with NO matches on ring.
      // Dog 3 (color 3, cap 2) fills the 4th bay -> MUST eat both color 3 items, depart immediately,
      // triggering refills of colors 0,1,2 from L/R which clear bays 0,1,2 -> status stays PLAYING (not LOST)!
      leftQueue: [
        { id: 0, color: 3, value: 1 },
        { id: 2, color: 0, value: 1 },
        { id: 4, color: 2, value: 1 },
      ],
      rightQueue: [
        { id: 1, color: 3, value: 1 },
        { id: 3, color: 1, value: 1 },
        { id: 5, color: 3, value: 1 },
      ],
      initialRing: [],
    };
    assert.equal(verifyConservation(level).ok, true);
    let st = createGameState(level);
    st = dispatchDog(st, 0).state;
    st = dispatchDog(st, 1).state;
    st = dispatchDog(st, 2).state;
    assert.equal(st.bays.length, 3);
    assert.equal(st.status, 'PLAYING');

    // Now fill the 4th bay! Must settle (board + depart + refill + board) and NOT trigger LOST!
    const res = dispatchDog(st, 3);
    assert.equal(res.ok, true);
    st = res.state;
    assert.equal(st.status, 'PLAYING', 'Settle-before-loss failed: premature LOST triggered!');
    assert.equal(st.bays.length, 0, 'Expected chain refill to clear all 4 bays');
    assert.equal(st.completedDogs, 4);

    // Finish the 5th dog to confirm clean win
    st = dispatchDog(st, 4).state;
    assert.equal(st.status, 'WON');
  }

  // 2. True Loss when settled with all K=4 bays occupied and zero ring matches
  {
    const level = {
      levelNumber: 998,
      seed: 2,
      rows: 2,
      cols: 3,
      colors: 4,
      maxBays: 4,
      ringCapacity: 2,
      dogs: [
        { id: 0, row: 0, col: 0, cells: [[0, 0]], dir: 'N', color: 0, capacity: 1, isBoss: false, isKey: false, lockedByKeyId: null, buddyId: null },
        { id: 1, row: 0, col: 1, cells: [[0, 1]], dir: 'N', color: 0, capacity: 1, isBoss: false, isKey: false, lockedByKeyId: null, buddyId: null },
        { id: 2, row: 0, col: 2, cells: [[0, 2]], dir: 'N', color: 0, capacity: 1, isBoss: false, isKey: false, lockedByKeyId: null, buddyId: null },
        { id: 3, row: 1, col: 0, cells: [[1, 0]], dir: 'S', color: 0, capacity: 1, isBoss: false, isKey: false, lockedByKeyId: null, buddyId: null },
        { id: 4, row: 1, col: 1, cells: [[1, 1]], dir: 'S', color: 1, capacity: 2, isBoss: false, isKey: false, lockedByKeyId: null, buddyId: null },
      ],
      leftQueue: [
        { id: 0, color: 1, value: 1 },
        { id: 2, color: 0, value: 1 },
        { id: 4, color: 0, value: 1 },
      ],
      rightQueue: [
        { id: 1, color: 1, value: 1 },
        { id: 3, color: 0, value: 1 },
        { id: 5, color: 0, value: 1 },
      ],
      initialRing: [],
    };
    let st = createGameState(level);
    st = dispatchDog(st, 0).state;
    st = dispatchDog(st, 1).state;
    st = dispatchDog(st, 2).state;
    assert.equal(st.status, 'PLAYING');
    st = dispatchDog(st, 3).state;
    assert.equal(st.status, 'LOST', 'Expected LOST when all 4 bays have color 0 and ring only has color 1');
  }

  // 3. Closest-to-Full Boarding Priority Rule (+ oldest-docked tie-break, never round-robin)
  {
    const bays = [
      { dogId: 10, color: 0, capacity: 4, filled: 1, dockOrder: 0, isKey: false }, // remaining 3
      { dogId: 11, color: 0, capacity: 4, filled: 3, dockOrder: 1, isKey: false }, // remaining 1 (closest to full!)
      { dogId: 12, color: 0, capacity: 6, filled: 3, dockOrder: 2, isKey: false }, // remaining 3
    ];
    assert.equal(pickBoardingBayIndex(bays, { color: 0, value: 1 }), 1, 'Must pick bay closest to full (remaining=1)');

    // Tie-break on equal remaining: oldest docked bay (lowest dockOrder)
    const tiedBays = [
      { dogId: 20, color: 2, capacity: 4, filled: 2, dockOrder: 5, isKey: false }, // remaining 2, newer
      { dogId: 21, color: 2, capacity: 4, filled: 2, dockOrder: 2, isKey: false }, // remaining 2, older!
    ];
    assert.equal(pickBoardingBayIndex(tiedBays, { color: 2, value: 1 }), 1, 'Must tie-break equal remaining by oldest docked bay');

    // End-to-end check: 2 same-color dogs in bowls, 4 treats arrive -> must fill first dog completely (depart!)
    // rather than splitting 2 & 2 across both bowls.
    const level = {
      levelNumber: 997,
      seed: 3,
      rows: 1,
      cols: 3,
      colors: 2,
      maxBays: 4,
      ringCapacity: 4,
      dogs: [
        { id: 0, row: 0, col: 0, cells: [[0, 0]], dir: 'N', color: 0, capacity: 4, isBoss: false, isKey: false, lockedByKeyId: null, buddyId: null },
        { id: 1, row: 0, col: 1, cells: [[0, 1]], dir: 'N', color: 0, capacity: 4, isBoss: false, isKey: false, lockedByKeyId: null, buddyId: null },
        { id: 2, row: 0, col: 2, cells: [[0, 2]], dir: 'N', color: 1, capacity: 4, isBoss: false, isKey: false, lockedByKeyId: null, buddyId: null },
      ],
      // Ring starts with 4 color-1 treats; behind them sit 4 color-0 treats, then 4 more color-0 treats.
      leftQueue: [
        { id: 0, color: 1, value: 1 },
        { id: 2, color: 1, value: 1 },
        { id: 4, color: 0, value: 1 },
        { id: 6, color: 0, value: 1 },
        { id: 8, color: 0, value: 1 },
        { id: 10, color: 0, value: 1 },
      ],
      rightQueue: [
        { id: 1, color: 1, value: 1 },
        { id: 3, color: 1, value: 1 },
        { id: 5, color: 0, value: 1 },
        { id: 7, color: 0, value: 1 },
        { id: 9, color: 0, value: 1 },
        { id: 11, color: 0, value: 1 },
      ],
      initialRing: [],
    };
    let st = createGameState(level);
    // Dock both color-0 dogs while ring only has color 1
    st = dispatchDog(st, 0).state;
    st = dispatchDog(st, 1).state;
    assert.equal(st.bays.length, 2);
    // Now dispatch color-1 dog -> clears ring, refills 4 color-0 treats -> MUST fill dog 0 completely and depart it!
    const res = dispatchDog(st, 2, true);
    const boardEvents = res.events.filter((e) => e.type === 'BOARD' && e.treat.color === 0);
    // First 4 color-0 treats must ALL go to dogId 0 (not split 0,1,0,1)
    assert.deepEqual(
      boardEvents.slice(0, 4).map((e) => e.dogId),
      [0, 0, 0, 0],
      'Closest-to-full violated: color-0 treats were split across two bays!'
    );
    assert.equal(res.state.status, 'WON');
  }

  // 4. Special Mechanics: Key Dog unlocks Fenced Gate ONLY on departure; Best Buddies need 2 bowls; x2 Mega-Fish
  {
    const level = {
      levelNumber: 996,
      seed: 4,
      rows: 2,
      cols: 3,
      colors: 2,
      maxBays: 4,
      ringCapacity: 4,
      dogs: [
        { id: 0, row: 0, col: 0, cells: [[0, 0]], dir: 'N', color: 0, capacity: 4, isBoss: false, isKey: true, lockedByKeyId: null, buddyId: null },
        { id: 1, row: 0, col: 1, cells: [[0, 1]], dir: 'N', color: 1, capacity: 2, isBoss: false, isKey: false, lockedByKeyId: 0, buddyId: null },
        { id: 2, row: 1, col: 0, cells: [[1, 0]], dir: 'S', color: 0, capacity: 2, isBoss: false, isKey: false, lockedByKeyId: null, buddyId: 3 },
        { id: 3, row: 1, col: 1, cells: [[1, 1]], dir: 'S', color: 1, capacity: 2, isBoss: false, isKey: false, lockedByKeyId: null, buddyId: 2 },
      ],
      // Color 0 uses x2 Mega-Fish! Total color-0 capacity = 4+2 = 6 -> three x2 treats.
      leftQueue: [
        { id: 0, color: 0, value: 2 },
        { id: 2, color: 1, value: 1 },
        { id: 4, color: 0, value: 2 },
        { id: 6, color: 1, value: 1 },
      ],
      rightQueue: [
        { id: 1, color: 0, value: 2 },
        { id: 3, color: 1, value: 1 },
        { id: 5, color: 1, value: 1 },
      ],
      initialRing: [],
    };
    assert.equal(verifyConservation(level).ok, true);
    let st = createGameState(level);
    // Dog 1 is locked until Key Dog 0 departs
    assert.equal(inspectDogAction(st, 1).reason, 'LOCKED_GATE');
    // Dispatch Key Dog 0 -> eats two x2 Mega-Fish (4 bites) -> departs & unlocks Dog 1!
    const res0 = dispatchDog(st, 0, true);
    assert.equal(res0.ok, true);
    st = res0.state;
    assert.equal(st.unlockedKeyIds.has(0), true);
    assert.equal(inspectDogAction(st, 1).canTap, true);

    // Dispatch Buddy pair via ID 2 -> dispatches both 2 & 3 together
    const resB = dispatchDog(st, 2, true);
    assert.equal(resB.ok, true);
    st = resB.state;
    assert.equal(st.dispatched[2], 1);
    assert.equal(st.dispatched[3], 1);

    // Finish Dog 1
    st = dispatchDog(st, 1).state;
    assert.equal(st.status, 'WON');
  }

  // 5. Same-Color Dog vs. Cat Non-Crossover (Gold Corgi [0] eats Gold Bones ONLY; Gold Cat [6] eats Gold Fish ONLY!)
  {
    const level = {
      levelNumber: 995,
      seed: 5,
      pipeMode: 'single',
      rows: 1,
      cols: 2,
      colors: 7,
      maxBays: 4,
      ringCapacity: 4,
      dogs: [
        { id: 0, row: 0, col: 0, cells: [[0, 0]], dir: 'N', color: 0, capacity: 4, isBoss: false, isKey: false, lockedByKeyId: null, buddyId: null }, // Gold Corgi (Dog)
        { id: 1, row: 0, col: 1, cells: [[0, 1]], dir: 'N', color: 6, capacity: 4, isBoss: false, isKey: false, lockedByKeyId: null, buddyId: null }, // Gold Cat (Cat)
      ],
      // First 4 snacks on belt are Gold Fish (6), followed by 4 Gold Bones (0)
      leftQueue: [
        { id: 0, color: 6, value: 1 },
        { id: 1, color: 6, value: 1 },
        { id: 2, color: 6, value: 1 },
        { id: 3, color: 6, value: 1 },
        { id: 4, color: 0, value: 1 },
        { id: 5, color: 0, value: 1 },
        { id: 6, color: 0, value: 1 },
        { id: 7, color: 0, value: 1 },
      ],
      rightQueue: [],
      initialRing: [],
    };
    assert.equal(verifyConservation(level).ok, true);
    let st = createGameState(level);
    // Dispatch Gold Corgi (0) while belt only has Gold Fish (6) -> MUST eat ZERO Gold Fish!
    st = dispatchDog(st, 0).state;
    assert.equal(st.bays.length, 1);
    assert.equal(st.bays[0].filled, 0, 'Same-color crossover bug: Gold Corgi ate Gold Fish!');
    // Now dispatch Gold Cat (6) -> eats all 4 Gold Fish, departs, refills 4 Gold Bones -> feeds Gold Corgi -> WON!
    st = dispatchDog(st, 1).state;
    assert.equal(st.status, 'WON');
  }

  // 6. Species Split Pipes invariant (Left = Bones ONLY, Right = Fish ONLY; Bone boards -> pulls Left, Fish boards -> pulls Right!)
  {
    const level = {
      levelNumber: 994,
      seed: 6,
      pipeMode: 'species',
      rows: 1,
      cols: 2,
      colors: 7,
      maxBays: 4,
      ringCapacity: 4,
      dogs: [
        { id: 0, row: 0, col: 0, cells: [[0, 0]], dir: 'N', color: 0, capacity: 4, isBoss: false, isKey: false, lockedByKeyId: null, buddyId: null }, // Dog
        { id: 1, row: 0, col: 1, cells: [[0, 1]], dir: 'N', color: 4, capacity: 4, isBoss: false, isKey: false, lockedByKeyId: null, buddyId: null }, // Cat
      ],
      leftQueue: [
        { id: 0, color: 0, value: 1 },
        { id: 1, color: 0, value: 1 },
        { id: 2, color: 0, value: 1 },
        { id: 3, color: 0, value: 1 },
      ],
      rightQueue: [
        { id: 4, color: 4, value: 1 },
        { id: 5, color: 4, value: 1 },
        { id: 6, color: 4, value: 1 },
        { id: 7, color: 4, value: 1 },
      ],
      initialRing: [],
    };
    assert.equal(verifyConservation(level).ok, true);
    let st = createGameState(level);
    // Initial 4-slot belt draws 2 Bones (L) and 2 Fish (R)
    assert.equal(st.leftIdx, 2);
    assert.equal(st.rightIdx, 2);
    // Dispatch Dog -> boards 2 Bones, MUST pull remaining 2 Bones ONLY from Left Pipe (rightIdx stays 2!)
    const resDog = dispatchDog(st, 0, true);
    assert.equal(resDog.ok, true);
    const dogFeeds = resDog.events.filter((e) => e.type === 'FEED');
    assert.ok(dogFeeds.length >= 2);
    assert.equal(dogFeeds.slice(0, 2).every((e) => e.side === 'L'), true, 'Species Split bug: Dog eating Bone did not pull from Bone Pipe!');
    assert.equal(resDog.state.leftIdx, 4);
    assert.equal(resDog.state.rightIdx, 4, 'After Left Pipe runs dry, remaining 2 freed slots must refill from Right Pipe');
    // Dispatch Cat -> eats all 4 Fish -> WON!
    const resCat = dispatchDog(resDog.state, 1, true);
    assert.equal(resCat.state.status, 'WON');
  }

  // 7. Defensive pre-filled bay settlement & pendingFeedSides snapshot parity (mid-flight flush / reload safety)
  {
    const level = {
      levelNumber: 993,
      seed: 7,
      pipeMode: 'species',
      rows: 1,
      cols: 2,
      colors: 7,
      maxBays: 4,
      ringCapacity: 2,
      dogs: [
        { id: 0, row: 0, col: 0, cells: [[0, 0]], dir: 'N', color: 0, capacity: 2, isBoss: false, isKey: true, lockedByKeyId: null, buddyId: null },
        { id: 1, row: 0, col: 1, cells: [[0, 1]], dir: 'N', color: 4, capacity: 2, isBoss: false, isKey: false, lockedByKeyId: 0, buddyId: null },
      ],
      leftQueue: [
        { id: 0, color: 0, value: 1 },
        { id: 1, color: 0, value: 1 },
      ],
      rightQueue: [
        { id: 2, color: 4, value: 1 },
        { id: 3, color: 4, value: 1 },
      ],
      initialRing: [],
    };
    const live = createGameState(level);
    // Simulate mid-flight state: Key Dog 0 already reached filled === capacity while last treat was in flight,
    // one ring slot was freed by a Bone (pendingFeedSides: ['L']), and bay hasn't departed yet!
    live.dispatched[0] = 1;
    live.ring[0] = null;
    live.ringOccupancy = 1;
    live.bays.push({
      dogId: 0,
      color: 0,
      capacity: 2,
      filled: 2,
      dockOrder: 0,
      slotIndex: 0,
      isBoss: false,
      isKey: true,
    });

    const snap = settleSnapshot(live, ['L']);
    assert.equal(snap.bays.length, 0, 'Pre-filled bay was not departed during settleSnapshot!');
    assert.equal(snap.completedDogs, 1);
    assert.equal(snap.unlockedKeyIds.has(0), true, 'Key gate failed to unlock when departing pre-filled bay!');
    assert.equal(snap.leftIdx, 2, 'pendingFeedSides ["L"] did not pull next Bone from Left Pipe!');
    assert.equal(snap.rightIdx, 1, 'Right Pipe should remain untouched when Bone slot refilled from Left Pipe!');

    // Also verify direct settleState() departs a pre-filled bay cleanly (Battery Saver toggle safety)
    settleState(live, null, ['L']);
    assert.equal(live.bays.length, 0, 'settleState() left a zombie full bay!');
    assert.equal(live.unlockedKeyIds.has(0), true);
  }

  console.log('✓ All simulation unit tests passed (settle-before-loss, closest-to-full, key-gate, buddies, x2 mega-fish, same-color species isolation, species split pipes, mid-flight flush)');
}

function runSuite() {
  runUnitTests();

  const bandStats = new Map();
  const recordStat = (bandId, genMs, peakBay, bots, usedFallback) => {
    if (!bandStats.has(bandId)) {
      bandStats.set(bandId, {
        times: [],
        peaks: [],
        randomRates: [],
        greedyRates: [],
        fallbacks: 0,
      });
    }
    const s = bandStats.get(bandId);
    s.times.push(genMs);
    s.peaks.push(peakBay);
    if (bots) {
      s.randomRates.push(bots.randomWinRate);
      s.greedyRates.push(bots.greedyWinRate);
    }
    if (usedFallback) s.fallbacks++;
  };

  // 1. Levels 1..60 deterministically
  let bossCount = 0;
  let megaBossCount = 0;
  let catStages = 0;
  let twinColorStages = 0;
  let bowls3 = 0;
  let bowls5 = 0;
  let singlePipes = 0;
  let speciesPipes = 0;
  let keyGateCount = 0;
  let buddyCount = 0;
  let maxPetsSeen = 0;

  for (let lvl = 1; lvl <= 60; lvl++) {
    const t0 = Date.now();
    const { level, meta } = generateCampaignLevel(lvl, null, { computeBots: true, botPlayouts: 16 });
    const genMs = Date.now() - t0;

    // Verify idiot-proof capacities (strictly 4, 8, or 16!)
    for (const d of level.dogs) {
      assert.ok([4, 8, 16].includes(d.capacity), `L${lvl}: unexpected capacity ${d.capacity}`);
    }
    // Verify Species Split Pipes strictly separate Bones (leftQueue) and Fish (rightQueue)!
    if (level.pipeMode === 'species') {
      assert.equal(level.leftQueue.every((t) => !isCatColor(t.color)), true, `L${lvl}: Fish leaked into Left Bone Pipe!`);
      assert.equal(level.rightQueue.every((t) => isCatColor(t.color)), true, `L${lvl}: Bone leaked into Right Fish Pipe!`);
    } else {
      assert.equal(level.pipeMode, 'single', `L${lvl}: unexpected pipeMode ${level.pipeMode}`);
      assert.equal(level.rightQueue.length, 0, `L${lvl}: single pipe should have empty rightQueue`);
    }

    replayAndAssertWin(level, meta.hintPath, `Campaign L${lvl}`);
    recordStat(level.bandId, genMs, meta.peakBayUsage, meta.bots, meta.usedFallback);

    if (level.hasBoss) bossCount++;
    if (level.dogs.some((d) => d.capacity === 16)) megaBossCount++;
    if (level.hasCats) catStages++;
    if (level.hasTwinColorSpecies) twinColorStages++;
    if (level.maxBays === 3) bowls3++;
    if (level.maxBays === 5) bowls5++;
    if (level.pipeMode === 'single') singlePipes++;
    if (level.pipeMode === 'species') speciesPipes++;
    if (level.hasKeyGate) keyGateCount++;
    if (level.hasBuddies) buddyCount++;
    if (level.dogs.length > maxPetsSeen) maxPetsSeen = level.dogs.length;
  }

  // 2. Sample unlimited endless levels well beyond Level 1000!
  const extraSamples = [
    { lvl: 75, seed: 'ALPHA1' },
    { lvl: 100, seed: null },
    { lvl: 250, seed: 'CORGI7' },
    { lvl: 500, seed: null },
    { lvl: 1000, seed: null },
    { lvl: 2500, seed: null },
  ];
  for (const s of extraSamples) {
    const t0 = Date.now();
    const { level, meta } = generateCampaignLevel(s.lvl, s.seed, { computeBots: true, botPlayouts: 16 });
    const genMs = Date.now() - t0;
    replayAndAssertWin(level, meta.hintPath, `Endless L${s.lvl} seed=${s.seed}`);
    recordStat('endless-sample', genMs, meta.peakBayUsage, meta.bots, meta.usedFallback);
  }

  console.log('\n✓ Verified 60 campaign levels + 6 unlimited endless seeds (L75..L2500) (100% solvable, conserved, acyclic, strict 4/8/16 caps)\n');
  console.log(`Coverage in L1..60: Bosses=${bossCount} (Mega-16=${megaBossCount}), Cats=${catStages}, TwinColor=${twinColorStages}, 3-Bowl=${bowls3}, 5-Bowl=${bowls5}, 1-Pipe=${singlePipes}, SpeciesPipes=${speciesPipes}, KeyGates=${keyGateCount}, Buddies=${buddyCount}, MaxPets=${maxPetsSeen}\n`);

  const header = 'Band            | Count | Med ms | p95 ms | Avg Peak | Rand Win% | Greedy Win% | Fallbacks';
  console.log(header);
  console.log('-'.repeat(header.length));

  const avg = (arr) => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;

  for (const [bandId, s] of bandStats.entries()) {
    const sorted = [...s.times].sort((a, b) => a - b);
    const med = percentile(sorted, 50).toFixed(0);
    const p95 = percentile(sorted, 95).toFixed(0);
    const avgPeak = avg(s.peaks).toFixed(2);
    const randPct = (avg(s.randomRates) * 100).toFixed(1) + '%';
    const greedyPct = (avg(s.greedyRates) * 100).toFixed(1) + '%';

    console.log(
      `${bandId.padEnd(15)} | ${String(s.times.length).padStart(5)} | ${med.padStart(6)} | ${p95.padStart(6)} | ${avgPeak.padStart(8)} | ${randPct.padStart(9)} | ${greedyPct.padStart(11)} | ${String(s.fallbacks).padStart(9)}`
    );
  }
}

runSuite();
