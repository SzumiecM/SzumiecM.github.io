/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Tier 1 Logic Suite: Relics, Habit Profiler (Mimic), and Ownership-Verified Cosmetics
 */

import assert from 'node:assert/strict';
import {
  createSuite,
  importChesscrypt,
  isMainModule,
  runStandalone
} from './_esm-loader.mjs';

const suite = createSuite('relics-and-mimic');

suite.test('Ironclad Seal triggers once on non-mate Crypt blunders only', async () => {
  const { canTriggerIroncladSeal } = await importChesscrypt('campaign/loadout-ui.js');

  const equipped = ['hourglass', 'ironclad_seal', null];
  const nonMateBlunder = { isBlunder: true, reason: 'blunder', currMate: null };
  const forcedMateBlunder = { isBlunder: true, reason: 'blunder', currMate: -3 };
  const mateReasonBlunder = { isBlunder: true, reason: 'mate', currMate: null };

  assert.equal(
    canTriggerIroncladSeal({ inCrypt: true, loadout: equipped, ironcladUsed: false, verdict: nonMateBlunder }),
    true
  );
  assert.equal(
    canTriggerIroncladSeal({ inCrypt: false, loadout: equipped, ironcladUsed: false, verdict: nonMateBlunder }),
    false
  );
  assert.equal(
    canTriggerIroncladSeal({ inCrypt: true, loadout: equipped, ironcladUsed: true, verdict: nonMateBlunder }),
    false
  );
  assert.equal(
    canTriggerIroncladSeal({ inCrypt: true, loadout: equipped, ironcladUsed: false, verdict: forcedMateBlunder }),
    false
  );
  assert.equal(
    canTriggerIroncladSeal({ inCrypt: true, loadout: equipped, ironcladUsed: false, verdict: mateReasonBlunder }),
    false
  );
  assert.equal(
    canTriggerIroncladSeal({ inCrypt: true, loadout: ['hourglass', null, null], ironcladUsed: false, verdict: nonMateBlunder }),
    false
  );
  assert.equal(
    canTriggerIroncladSeal({ inCrypt: true, loadout: equipped, ironcladUsed: false, verdict: nonMateBlunder, isCursed: true }),
    false
  );
});

suite.test('Three Omens candidate generator includes best move + 2 distinct distractors and degrades cleanly', async () => {
  const { generateThreeOmensCandidates } = await importChesscrypt('campaign/loadout-ui.js');

  const legalMoves = [
    { uci: 'e2e4' },
    { uci: 'd2d4' },
    { uci: 'g1f3' },
    { uci: 'c2c4' },
    { uci: 'b1c3' }
  ];
  const maiaCandidates = [
    { uci: 'd2d4', prob: 0.35 },
    { uci: 'g1f3', prob: 0.25 },
    { uci: 'c2c4', prob: 0.15 }
  ];

  // Deterministic rng picks index 0 on first swap so bestMove moves off index 0
  const calls = [0.0, 0.0, 0.0];
  let idx = 0;
  const res = generateThreeOmensCandidates({
    bestMoveUci: 'e2e4',
    legalMoves,
    maiaCandidates,
    rng: () => calls[idx++ % calls.length]
  });

  assert.equal(res.length, 3);
  const ucis = res.map((c) => c.uci);
  assert.ok(ucis.includes('e2e4'));
  assert.ok(ucis.includes('d2d4'));
  assert.ok(ucis.includes('g1f3'));
  assert.equal(new Set(res.map((c) => `${c.from}${c.to}`)).size, 3);

  // Degrades cleanly when < 3 legal moves exist
  const twoLegal = generateThreeOmensCandidates({
    bestMoveUci: 'e1g1',
    legalMoves: [{ uci: 'e1g1' }, { uci: 'e1f1' }]
  });
  assert.equal(twoLegal.length, 2);
  assert.ok(twoLegal.some((c) => c.uci === 'e1g1'));

  const oneLegal = generateThreeOmensCandidates({
    bestMoveUci: 'h1h2',
    legalMoves: [{ uci: 'h1h2' }]
  });
  assert.equal(oneLegal.length, 1);
  assert.equal(oneLegal[0].uci, 'h1h2');

  // Illegal bestMove returns []
  assert.deepEqual(
    generateThreeOmensCandidates({ bestMoveUci: 'a1h8', legalMoves }),
    []
  );
});

suite.test('Pure Victory predicate & Omen Relic loadout rules', async () => {
  const { isPureCryptVictory, toggleEquipRelic, normalizeEquippedRelics } =
    await importChesscrypt('campaign/loadout-ui.js');

  assert.equal(
    isPureCryptVictory({ judgeReady: true, noHitEligible: true, flasksSpent: 0, relicsUsed: 0 }),
    true
  );
  assert.equal(
    isPureCryptVictory({ judgeReady: false, noHitEligible: true, flasksSpent: 0, relicsUsed: 0 }),
    false
  );
  assert.equal(
    isPureCryptVictory({ judgeReady: true, noHitEligible: false, flasksSpent: 0, relicsUsed: 0 }),
    false
  );
  assert.equal(
    isPureCryptVictory({ judgeReady: true, noHitEligible: true, flasksSpent: 1, relicsUsed: 0 }),
    false
  );
  assert.equal(
    isPureCryptVictory({ judgeReady: true, noHitEligible: true, flasksSpent: 0, relicsUsed: 1 }),
    false
  );

  // Auto-swap Piece Omen -> Three Omens even when all 3 slots are full
  const unlocked = ['hourglass', 'piece_omen', 'seekers_lens', 'three_omens'];
  const fullLoadout = ['hourglass', 'piece_omen', 'seekers_lens'];
  const swapped = toggleEquipRelic(fullLoadout, unlocked, 'three_omens');
  assert.equal(swapped.changed, true);
  assert.equal(swapped.reason, 'swapped');
  assert.deepEqual(swapped.equippedRelics, ['hourglass', 'three_omens', 'seekers_lens']);

  // Normalize keeps only highest-tier Omen if save has both
  assert.deepEqual(
    normalizeEquippedRelics(['piece_omen', 'three_omens', 'hourglass'], unlocked),
    ['three_omens', null, 'hourglass']
  );
});

suite.test('habit-profiler enforces 12-game eviction, < 1500 byte cap, and builds Mimic counter-plans', async () => {
  const {
    HABIT_WINDOW_SIZE,
    updateHabitProfile,
    buildMimicCounterPlan
  } = await importChesscrypt('campaign/habit-profiler.js');

  const makeGameHistory = ({ opening = ['e4', 'e5', 'Nf3', 'Nc6'], castle = 'O-O', tradeQueens = false, extraCaptures = 0 } = {}) => {
    const hist = opening.map((san, i) => ({ san, color: i % 2 === 0 ? 'w' : 'b' }));
    if (castle === 'O-O') {
      hist.push({ san: 'O-O', color: 'w', flags: 'k' }, { san: 'Nf6', color: 'b' });
    } else if (castle === 'O-O-O') {
      hist.push({ san: 'O-O-O', color: 'w', flags: 'q' }, { san: 'Nf6', color: 'b' });
    } else {
      hist.push({ san: 'd3', color: 'w' }, { san: 'Nf6', color: 'b' });
    }
    if (tradeQueens) {
      hist.push({ san: 'Qxd8', color: 'w', captured: 'q' }, { san: 'Kxd8', color: 'b', captured: 'q' });
    }
    for (let i = 0; i < extraCaptures; i++) {
      hist.push({ san: 'Bxf7', color: 'w', captured: 'p' }, { san: 'Kxf7', color: 'b', captured: 'b' });
    }
    return hist;
  };

  // < 3 games -> insufficient_data
  let profile = null;
  profile = updateHabitProfile(profile, { history: makeGameHistory(), playerColor: 'w' });
  profile = updateHabitProfile(profile, { history: makeGameHistory(), playerColor: 'w' });
  const earlyPlanEn = buildMimicCounterPlan(profile, 'w', 'en');
  const earlyPlanPl = buildMimicCounterPlan(profile, 'w', 'pl');
  assert.equal(earlyPlanEn.adapted, false);
  assert.equal(earlyPlanEn.habitKey, 'insufficient_data');
  assert.ok(earlyPlanEn.calloutText.length > 0);
  assert.ok(earlyPlanPl.calloutText.length > 0);

  // Feed 15 games (3 early queen-trade games first, then 12 kingside-castle games)
  // -> rolling 12-game window must evict the first 3 queen-trade games!
  let rolling = null;
  for (let i = 0; i < 3; i++) {
    rolling = updateHabitProfile(rolling, {
      history: makeGameHistory({ opening: ['d4', 'd5', 'c4', 'e6'], castle: 'none', tradeQueens: true }),
      playerColor: 'w'
    });
  }
  for (let i = 0; i < 12; i++) {
    rolling = updateHabitProfile(rolling, {
      history: makeGameHistory({ opening: ['e4', 'e5', 'Nf3', 'Nc6'], castle: 'O-O', tradeQueens: false }),
      playerColor: 'w'
    });
  }

  assert.equal(rolling.games, HABIT_WINDOW_SIZE);
  assert.equal(rolling.recent.length, HABIT_WINDOW_SIZE);
  assert.equal(rolling.earlyQueenTradeRate, 0, 'Oldest 3 queen-trade games must have been evicted');
  assert.equal(rolling.castleSide.k, 12);

  const bytes = Buffer.byteLength(JSON.stringify(rolling), 'utf8');
  assert.ok(bytes < 1500, `Habit profile must stay < 1500 bytes, got ${bytes}`);

  const castlePlan = buildMimicCounterPlan(rolling, 'w', 'en');
  assert.equal(castlePlan.adapted, true);
  assert.equal(castlePlan.habitKey, 'kingside_castler');
  assert.equal(castlePlan.styleOverrides.castleStormSide, 'k');
  assert.equal(castlePlan.styleOverrides.bossStyle, 'relentless');

  // Early queen-trader counter-plan (EN + PL)
  let qtProfile = null;
  for (let i = 0; i < 4; i++) {
    qtProfile = updateHabitProfile(qtProfile, {
      history: makeGameHistory({ opening: ['e4', 'd5', 'exd5', 'Qxd5'], castle: 'none', tradeQueens: true }),
      playerColor: 'b'
    });
  }
  const qtPlanEn = buildMimicCounterPlan(qtProfile, 'b', 'en');
  const qtPlanPl = buildMimicCounterPlan(qtProfile, 'b', 'pl');
  assert.equal(qtPlanEn.adapted, true);
  assert.equal(qtPlanEn.habitKey, 'early_queen_trader');
  assert.equal(qtPlanEn.styleOverrides.avoidQueenTrades, true);
  assert.equal(qtPlanEn.styleOverrides.bossStyle, 'trickster');
  assert.ok(qtPlanPl.calloutText.includes('hetman'), `Expected Polish "hetman" in callout: ${qtPlanPl.calloutText}`);
  assert.equal(/królow[aąeęo]/i.test(qtPlanPl.calloutText), false);
});

suite.test('trophies-ui enforces ownership-verified resolveEquippedCosmetics & equipCosmeticInState', async () => {
  const { resolveEquippedCosmetics, equipCosmeticInState } =
    await importChesscrypt('campaign/trophies-ui.js');

  // Locked cosmetics/aura in a tampered save fall back cleanly to defaults
  const tampered = {
    unlockedCosmetics: ['pieces_classic', 'board_obsidian'],
    unlockedBadges: ['first_slay'], // only 1 badge (< 3 needed for gilded)
    equippedCosmetics: {
      board: 'board_cathedral_slate',
      pieces: 'pieces_ashen_iron',
      aura: 'gilded',
      vfx: 'default'
    }
  };
  assert.deepEqual(resolveEquippedCosmetics(tampered), {
    board: 'board_obsidian',
    pieces: 'pieces_classic',
    aura: 'none',
    crestTier: 'iron'
  });

  // Attempting to equip locked items fails cleanly
  assert.equal(equipCosmeticInState(tampered, 'board', 'board_cathedral_slate').reason, 'locked');
  assert.equal(equipCosmeticInState(tampered, 'pieces', 'pieces_ashen_iron').reason, 'locked');
  assert.equal(equipCosmeticInState(tampered, 'aura', 'gilded').reason, 'locked');

  // Unlocked items equip cleanly for board, pieces, and aura
  const unlockedState = {
    unlockedCosmetics: ['pieces_classic', 'board_obsidian', 'pieces_ashen_iron', 'board_cathedral_slate'],
    unlockedBadges: ['first_slay', 'side_crypt_cleared', 'first_shadow', 'first_pure', 'mimic_defeated', 'outer_nave_cleared'],
    equippedCosmetics: { board: 'board_obsidian', pieces: 'pieces_classic', aura: 'none', vfx: 'default' }
  };

  const bRes = equipCosmeticInState(unlockedState, 'board', 'board_cathedral_slate');
  assert.equal(bRes.changed, true);
  assert.equal(bRes.equippedCosmetics.board, 'board_cathedral_slate');

  const pRes = equipCosmeticInState({ ...unlockedState, equippedCosmetics: bRes.equippedCosmetics }, 'pieces', 'pieces_ashen_iron');
  assert.equal(pRes.changed, true);
  assert.equal(pRes.equippedCosmetics.pieces, 'pieces_ashen_iron');

  const aRes = equipCosmeticInState({ ...unlockedState, equippedCosmetics: pRes.equippedCosmetics }, 'aura', 'gilded');
  assert.equal(aRes.changed, true);
  assert.equal(aRes.equippedCosmetics.aura, 'gilded');

  const resolved = resolveEquippedCosmetics({ ...unlockedState, equippedCosmetics: aRes.equippedCosmetics });
  assert.deepEqual(resolved, {
    board: 'board_cathedral_slate',
    pieces: 'pieces_ashen_iron',
    aura: 'gilded',
    crestTier: 'gilded'
  });

  // 6 badges also unlocks 'ashen' backlight
  const ashenRes = equipCosmeticInState({ ...unlockedState, equippedCosmetics: aRes.equippedCosmetics }, 'aura', 'ashen');
  assert.equal(ashenRes.changed, true);
  assert.equal(resolveEquippedCosmetics({ ...unlockedState, equippedCosmetics: ashenRes.equippedCosmetics }).crestTier, 'ashen');
});

export const run = suite.run;
if (isMainModule(import.meta.url)) {
  await runStandalone(suite);
}
