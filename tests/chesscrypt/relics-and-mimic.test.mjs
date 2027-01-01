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
  const { isPureCryptVictory, toggleEquipRelic, unequipRelicSlot, normalizeEquippedRelics } =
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
  const unlocked = ['hourglass', 'piece_omen', 'seekers_lens', 'three_omens', 'ironclad_seal'];
  const fullLoadout = ['hourglass', 'piece_omen', 'seekers_lens'];
  const swapped = toggleEquipRelic(fullLoadout, unlocked, 'three_omens');
  assert.equal(swapped.changed, true);
  assert.equal(swapped.reason, 'swapped');
  assert.deepEqual(swapped.equippedRelics, ['hourglass', 'three_omens', 'seekers_lens']);

  // Unequipping slot 0 left-compacts remaining equipped Relics ([A, B, C] -> [B, C, null])
  const afterUnequip = unequipRelicSlot(fullLoadout, 0);
  assert.equal(afterUnequip.changed, true);
  assert.deepEqual(afterUnequip.equippedRelics, ['piece_omen', 'seekers_lens', null]);

  // Equipping a new Relic always fills the leftmost free slot
  const refilled = toggleEquipRelic(afterUnequip.equippedRelics, unlocked, 'ironclad_seal');
  assert.equal(refilled.changed, true);
  assert.equal(refilled.reason, 'equipped');
  assert.deepEqual(refilled.equippedRelics, ['piece_omen', 'seekers_lens', 'ironclad_seal']);

  // Normalize keeps only highest-tier Omen and compacts left
  assert.deepEqual(
    normalizeEquippedRelics(['piece_omen', 'three_omens', 'hourglass'], unlocked),
    ['three_omens', 'hourglass', null]
  );
});

suite.test('habit-profiler enforces 12-game eviction, < 1500 byte cap, and builds Mimic counter-plans', async () => {
  const {
    HABIT_WINDOW_SIZE,
    extractGameHabitSummary,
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

  // Curated non-START_FEN Side Crypts (e.g. drowned_endgame / void_gambit) must NOT pollute habitProfile
  const customFen = '2r3k1/1p3pp1/p2p3p/8/P2P4/1P2P3/5PPP/2R3K1 w - - 0 24';
  const sideCryptHistory = [
    { san: 'Rxc8+', color: 'w', captured: 'r' },
    { san: 'Kh7', color: 'b' },
    { san: 'Rc7', color: 'w' },
    { san: 'Kg6', color: 'b' }
  ];
  assert.equal(
    extractGameHabitSummary({ history: sideCryptHistory, playerColor: 'w', startFen: customFen }),
    null
  );
  const unchanged = updateHabitProfile(rolling, {
    history: sideCryptHistory,
    playerColor: 'w',
    startFen: customFen
  });
  assert.equal(unchanged.games, rolling.games);
  assert.deepEqual(unchanged.openingsW, rolling.openingsW);
  assert.equal(unchanged.castleSide.none, rolling.castleSide.none);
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

  // 10+ badges seamlessly unlocks 'abyssal' backlight (promoted out of futureSectorOnly in Phase 3A)
  const { BOARD_AURA_ORDER, BOARD_AURAS } = await importChesscrypt('data/cosmetics.js');
  assert.ok(BOARD_AURA_ORDER.includes('abyssal'));
  assert.equal(Boolean(BOARD_AURAS.abyssal.futureSectorOnly), false);
  const tenBadges = Array.from({ length: 10 }, (_, i) => `b_${i}`);
  const abyssalRes = equipCosmeticInState(
    { ...unlockedState, unlockedBadges: tenBadges, equippedCosmetics: ashenRes.equippedCosmetics },
    'aura',
    'abyssal'
  );
  assert.equal(abyssalRes.changed, true);
  assert.equal(
    resolveEquippedCosmetics({ ...unlockedState, unlockedBadges: tenBadges, equippedCosmetics: abyssalRes.equippedCosmetics }).crestTier,
    'abyssal'
  );

  // All 6 Phase 3B Fashion Souls cosmetics resolve & equip cleanly when unlocked (and fail when locked)
  const phase3Boards = ['board_ossuary_ash', 'board_sunken_verdigris', 'board_abyssal_amethyst'];
  const phase3Pieces = ['pieces_ivory_reliquary', 'pieces_verdigris_bronze', 'pieces_sovereign_gilt'];
  const fullCosmetics = [
    'pieces_classic',
    'board_obsidian',
    'pieces_ashen_iron',
    'board_cathedral_slate',
    ...phase3Boards,
    ...phase3Pieces
  ];
  for (const bId of phase3Boards) {
    assert.equal(equipCosmeticInState(tampered, 'board', bId).reason, 'locked');
    const r = equipCosmeticInState(
      { unlockedCosmetics: fullCosmetics, unlockedBadges: tenBadges, equippedCosmetics: { board: 'board_obsidian', pieces: 'pieces_classic', aura: 'abyssal' } },
      'board',
      bId
    );
    assert.equal(r.changed, true);
    assert.equal(r.equippedCosmetics.board, bId);
  }
  for (const pId of phase3Pieces) {
    assert.equal(equipCosmeticInState(tampered, 'pieces', pId).reason, 'locked');
    const r = equipCosmeticInState(
      { unlockedCosmetics: fullCosmetics, unlockedBadges: tenBadges, equippedCosmetics: { board: 'board_obsidian', pieces: 'pieces_classic', aura: 'abyssal' } },
      'pieces',
      pId
    );
    assert.equal(r.changed, true);
    assert.equal(r.equippedCosmetics.pieces, pId);
  }
});

suite.test('Phase 3 Relics & Cursed Seals: registry, 3-slot filtering, seal rules, PGN tag & Trophy Ledger counter', async () => {
  const { RELICS, RELIC_ORDER, isCursedSeal } = await importChesscrypt('data/relics.js');
  const {
    normalizeEquippedRelics,
    toggleEquipRelic,
    normalizeEquippedCursedSeal,
    toggleEquipCursedSeal,
    isRelicSuppressedByCursedSeal,
    buildCryptPgnEventHeader,
    canTriggerIroncladSeal
  } = await importChesscrypt('campaign/loadout-ui.js');
  const {
    buildCryptEncounterConfig,
    applyCryptVictoryProgression,
    resolveBossRewardsList
  } = await importChesscrypt('campaign/map-view.js');
  const { getCursedVictoriesSummary } = await importChesscrypt('campaign/trophies-ui.js');
  const { getBoss } = await importChesscrypt('data/bosses.js');

  // All 4 Phase 3 Relics & Cursed Seals registered
  for (const id of ['dread_bell', 'focus_censor', 'veil_of_shadows', 'iron_vow']) {
    assert.ok(RELIC_ORDER.includes(id), `Expected ${id} in RELIC_ORDER`);
    assert.ok(RELICS[id], `Expected ${id} in RELICS`);
  }
  assert.equal(RELICS.dread_bell.category, 'intel');
  assert.equal(RELICS.focus_censor.category, 'lifeline', 'focus_censor must be non-omen so it stacks with Three Omens');
  assert.equal(RELICS.veil_of_shadows.category, 'cursed');
  assert.equal(RELICS.veil_of_shadows.breaksPureWhenUsed, false);
  assert.equal(RELICS.iron_vow.category, 'cursed');
  assert.equal(RELICS.iron_vow.breaksPureWhenUsed, false);
  assert.equal(isCursedSeal('iron_vow'), true);
  assert.equal(isCursedSeal('dread_bell'), false);

  // category === 'cursed' filtered out of 3-slot regular Relic tray and compacted left
  const allUnlocked = [...RELIC_ORDER];
  assert.deepEqual(
    normalizeEquippedRelics(['hourglass', 'veil_of_shadows', 'focus_censor'], allUnlocked),
    ['hourglass', 'focus_censor', null]
  );
  assert.equal(
    toggleEquipRelic(['hourglass', null, null], allUnlocked, 'iron_vow').reason,
    'cursed_slot_only'
  );
  // focus_censor stacks cleanly alongside three_omens in the 3 regular slots
  const stacked = toggleEquipRelic(['hourglass', 'three_omens', null], allUnlocked, 'focus_censor');
  assert.equal(stacked.changed, true);
  assert.deepEqual(stacked.equippedRelics, ['hourglass', 'three_omens', 'focus_censor']);

  // Dedicated 1-slot Cursed Seal toggle
  assert.equal(normalizeEquippedCursedSeal('veil_of_shadows', ['hourglass']), null);
  const bound = toggleEquipCursedSeal(null, allUnlocked, 'veil_of_shadows');
  assert.equal(bound.changed, true);
  assert.equal(bound.equippedCursedSeal, 'veil_of_shadows');
  assert.equal(toggleEquipCursedSeal('veil_of_shadows', allUnlocked, 'veil_of_shadows').equippedCursedSeal, null);

  // Incompatibility dimming rules
  assert.equal(isRelicSuppressedByCursedSeal('three_omens', 'veil_of_shadows'), true);
  assert.equal(isRelicSuppressedByCursedSeal('focus_censor', 'veil_of_shadows'), true);
  assert.equal(isRelicSuppressedByCursedSeal('hourglass', 'veil_of_shadows'), false);
  assert.equal(isRelicSuppressedByCursedSeal('hourglass', 'iron_vow'), true);
  assert.equal(isRelicSuppressedByCursedSeal('ironclad_seal', 'iron_vow'), true);
  assert.equal(isRelicSuppressedByCursedSeal('dread_bell', 'iron_vow'), false);

  // Veil of Shadows encounter config: forced Black, 0 Foresight, Vitality bar hidden
  const boss = getBoss('mirror_wraith');
  const veilCfg = buildCryptEncounterConfig(boss, {
    flaskMaxCharges: 3,
    foresightMaxCharges: 3,
    unlockedRelics: allUnlocked,
    equippedRelics: ['hourglass', 'dread_bell', null],
    equippedCursedSeal: 'veil_of_shadows'
  }, { playerColor: 'w' });
  assert.equal(veilCfg.playerColor, 'b');
  assert.equal(veilCfg.foresightCap, 0);
  assert.equal(veilCfg.flaskCap, 3);
  assert.equal(veilCfg.hideVitalityBar, true);
  assert.equal(veilCfg.disableIronclad, false);

  // Iron Vow encounter config: 0 Hourglasses, 0 Foresight, Ironclad Seal disabled
  const ironCfg = buildCryptEncounterConfig(boss, {
    flaskMaxCharges: 4,
    foresightMaxCharges: 3,
    unlockedRelics: allUnlocked,
    equippedRelics: ['hourglass', 'ironclad_seal', null],
    equippedCursedSeal: 'iron_vow'
  });
  assert.equal(ironCfg.flaskCap, 0);
  assert.equal(ironCfg.foresightCap, 0);
  assert.equal(ironCfg.disableIronclad, true);
  assert.equal(
    canTriggerIroncladSeal({
      inCrypt: true,
      loadout: ironCfg.loadout,
      ironcladUsed: false,
      verdict: { isBlunder: true, reason: 'blunder', currMate: null },
      isCursed: ironCfg.disableIronclad
    }),
    false
  );

  // Winning under Iron Vow against Sector Lord preserves Pure Victory & records ironVowLordsSlain + cursedWins
  const baseState = {
    unlockedNodes: ['hollow_pawn', 'mirror_wraith'],
    nodeMastery: {},
    flaskMaxCharges: 2,
    foresightMaxCharges: 1,
    unlockedRelics: allUnlocked,
    unlockedCosmetics: ['pieces_classic', 'board_obsidian'],
    cursedWins: 0,
    cursedPureWins: 0,
    ironVowLordsSlain: []
  };
  const winRes = applyCryptVictoryProgression(baseState, {
    sectorId: 'outer_nave',
    nodeId: 'mirror_wraith',
    playerColor: 'w',
    noHitEligible: true,
    flasksSpent: 0,
    relicsUsed: 0,
    cleanMoves: 20,
    judgeReady: true,
    cursedSeal: 'iron_vow'
  });
  assert.equal(winRes.nextState.nodeMastery.mirror_wraith.pure, true, 'Cursed Seal must preserve Pure Victory');
  assert.equal(winRes.nextState.nodeMastery.mirror_wraith.cursed, true);
  assert.equal(winRes.nextState.cursedWins, 1);
  assert.equal(winRes.nextState.cursedPureWins, 1);
  assert.deepEqual(winRes.nextState.ironVowLordsSlain, ['mirror_wraith']);

  // Trophy Ledger Cursed Victories visibility (hidden when no seal/wins; shown once unlocked/won)
  assert.deepEqual(getCursedVictoriesSummary({ unlockedRelics: ['hourglass'], cursedWins: 0 }), {
    visible: false,
    cursedWins: 0
  });
  assert.deepEqual(getCursedVictoriesSummary(winRes.nextState), {
    visible: true,
    cursedWins: 1
  });

  // PGN [Event] Cursed tag
  assert.equal(buildCryptPgnEventHeader(null), 'Chess Crypt');
  assert.equal(buildCryptPgnEventHeader('iron_vow'), 'Chess Crypt (Iron Vow)');
  assert.equal(buildCryptPgnEventHeader('veil_of_shadows'), 'Chess Crypt (Veil of Shadows)');

  // Foresight Shard scaling (1 -> 2 -> 3 max) & Boss Loot Card Hygiene (no badgeId on mirror_wraith, empty {} returns [])
  const fakeForesightBoss = {
    id: 'ossuary_executioner',
    sectorId: 'outer_nave',
    tier: 'warden',
    elo: 1350,
    styleProfile: 'relentless',
    rewards: { slay: { foresightShard: 1 } }
  };
  const f1 = applyCryptVictoryProgression(baseState, {
    sectorId: 'outer_nave',
    nodeId: 'ossuary_executioner',
    bossOverride: fakeForesightBoss,
    playerColor: 'w'
  });
  assert.equal(f1.nextState.foresightMaxCharges, 2);
  assert.equal(f1.summary.foresightShardGained, 1);
  // Cap at 3
  const fCap = applyCryptVictoryProgression({ ...baseState, foresightMaxCharges: 3 }, {
    sectorId: 'outer_nave',
    nodeId: 'ossuary_executioner',
    bossOverride: fakeForesightBoss,
    playerColor: 'w'
  });
  assert.equal(fCap.nextState.foresightMaxCharges, 3);
  assert.equal(fCap.summary.foresightShardGained, 0);

  // Loot card hygiene
  const mwRewards = resolveBossRewardsList(getBoss('mirror_wraith'), baseState, 'en');
  assert.equal(mwRewards.some((r) => r.kind === 'badge'), false, 'Boss loot preview must never render achievement badges');
  assert.equal(mwRewards.length, 1);
  assert.equal(mwRewards[0].id, 'board_cathedral_slate');
  assert.deepEqual(resolveBossRewardsList({ id: 'opener', rewards: { slay: {} } }, baseState, 'en'), []);

  // Veil of Shadows briefing/config Shadow Rematch honesty:
  // - firstClearColor === 'b' (e.g., ashen_ambush): Shadow needs White, impossible under Veil -> hide toggle & isShadow=false
  // - firstClearColor === 'w': Shadow needs Black, guaranteed under Veil -> hide toggle & isShadow=true
  const { resolveBriefingShadowUiState } = await importChesscrypt('campaign/map-view.js');
  const blackFirstMastery = { slain: true, shadow: false, firstClearColor: 'b' };
  const whiteFirstMastery = { slain: true, shadow: false, firstClearColor: 'w' };

  assert.deepEqual(resolveBriefingShadowUiState(blackFirstMastery, 'veil_of_shadows', 'shadow'), {
    needsShadow: true,
    showModeToggle: false,
    isShadow: false
  });
  assert.deepEqual(resolveBriefingShadowUiState(whiteFirstMastery, 'veil_of_shadows', 'challenge'), {
    needsShadow: true,
    showModeToggle: false,
    isShadow: true
  });
  assert.deepEqual(resolveBriefingShadowUiState(blackFirstMastery, null, 'shadow'), {
    needsShadow: true,
    showModeToggle: true,
    isShadow: true
  });

  const ambushVeilCfg = buildCryptEncounterConfig(
    getBoss('ashen_ambush'),
    {
      unlockedRelics: ['hourglass', 'veil_of_shadows'],
      equippedRelics: ['hourglass', null, null],
      equippedCursedSeal: 'veil_of_shadows',
      nodeMastery: { ashen_ambush: blackFirstMastery }
    },
    { shadowRematch: true }
  );
  assert.equal(ambushVeilCfg.playerColor, 'b');
  assert.equal(ambushVeilCfg.isShadowRematch, false, 'Veil of Shadows must not mark Black-first node as Shadow Rematch');

  const whiteVeilCfg = buildCryptEncounterConfig(
    getBoss('hollow_pawn'),
    {
      unlockedRelics: ['hourglass', 'veil_of_shadows'],
      equippedRelics: ['hourglass', null, null],
      equippedCursedSeal: 'veil_of_shadows',
      nodeMastery: { hollow_pawn: whiteFirstMastery }
    },
    { shadowRematch: false }
  );
  assert.equal(whiteVeilCfg.playerColor, 'b');
  assert.equal(whiteVeilCfg.isShadowRematch, true, 'Veil of Shadows forcing Black on White-first node legitimately counts as Shadow');
});

suite.test('Curated startFen Side Crypts: unified turn check, Shadow flip, veil_of_shadows, rewind guard & PGN SetUp/FEN', async () => {
  const { Chess } = await importChesscrypt('chess.js');
  const { buildCryptEncounterConfig } = await importChesscrypt('campaign/map-view.js');
  const { getMinPlayerDecisionPly, buildCryptPgnEventHeader } = await importChesscrypt('campaign/loadout-ui.js');

  const drownedStartFen = '2r2k2/p4p1p/1p2b1p1/8/8/P4NP1/1P3P1P/3R1K2 w - - 0 24';
  const sideBoss = {
    id: 'drowned_endgame',
    sectorId: 'sunken_vault',
    tier: 'side_crypt',
    elo: 1550,
    aiMode: 'maia',
    styleProfile: 'steadfast',
    colorBias: 'w',
    startFen: drownedStartFen,
    openingBook: []
  };

  const stateWithVeil = {
    unlockedRelics: ['hourglass', 'veil_of_shadows'],
    equippedRelics: ['hourglass', null, null],
    equippedCursedSeal: null,
    foresightMaxCharges: 2,
    nodeMastery: {
      drowned_endgame: { slain: true, shadow: false, pure: false, firstClearColor: 'w' }
    }
  };

  // 1. Normal initial clear (White to move, player is White -> player moves first, minDecisionPly = 0)
  const normalCfg = buildCryptEncounterConfig(sideBoss, { ...stateWithVeil, nodeMastery: {} });
  const c1 = new Chess(normalCfg.startFen);
  assert.equal(normalCfg.startFen, drownedStartFen);
  assert.equal(normalCfg.playerColor, 'w');
  assert.equal(c1.turn !== normalCfg.playerColor, false, 'Player moves first on normal White startFen');
  assert.equal(getMinPlayerDecisionPly(normalCfg.startFen, normalCfg.playerColor), 0);

  // 2. Shadow Rematch flip (White to move, player is Black -> boss moves first, minDecisionPly = 1)
  const shadowCfg = buildCryptEncounterConfig(sideBoss, stateWithVeil, { shadowRematch: true });
  const c2 = new Chess(shadowCfg.startFen);
  assert.equal(shadowCfg.playerColor, 'b');
  assert.equal(c2.turn !== shadowCfg.playerColor, true, 'Unified turn check triggers boss first move on Shadow flip');
  assert.equal(getMinPlayerDecisionPly(shadowCfg.startFen, shadowCfg.playerColor), 1);

  // 3. Veil of Shadows forcing Black on White-to-move startFen -> boss moves first, minDecisionPly = 1
  const veilCfg = buildCryptEncounterConfig(sideBoss, {
    ...stateWithVeil,
    nodeMastery: {},
    equippedCursedSeal: 'veil_of_shadows'
  });
  const c3 = new Chess(veilCfg.startFen);
  assert.equal(veilCfg.playerColor, 'b');
  assert.equal(c3.turn !== veilCfg.playerColor, true, 'Unified turn check triggers boss first move under veil_of_shadows');
  assert.equal(getMinPlayerDecisionPly(veilCfg.startFen, veilCfg.playerColor), 1);

  // 4. PGN export emits [SetUp "1"], [FEN "..."], and Cursed Seal [Event]
  assert.ok(c3.moveUci('f1e2'));
  const pgn = c3.pgn({ Event: buildCryptPgnEventHeader('veil_of_shadows') });
  assert.ok(pgn.includes('[Event "Chess Crypt (Veil of Shadows)"]'));
  assert.ok(pgn.includes('[SetUp "1"]'));
  assert.ok(pgn.includes(`[FEN "${drownedStartFen}"]`));
});

suite.test('Dread Bell null-move mate-threat probe & Censer of Focus 6-clean-move Foresight restore', async () => {
  const {
    buildNullMoveFen,
    shouldTollDreadBell,
    evaluateFocusCensorStep
  } = await importChesscrypt('campaign/loadout-ui.js');

  // 1. buildNullMoveFen flips side-to-move and clears en-passant square to '-'
  const withEp = 'rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3';
  assert.equal(
    buildNullMoveFen(withEp),
    'rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 3'
  );

  // 2. Dread Bell: tolls on !inCheck() null-move mate threat <= 3
  const bellLoadout = ['hourglass', 'dread_bell', null];
  const threat = shouldTollDreadBell({
    inCrypt: true,
    loadout: bellLoadout,
    inCheck: false,
    evalPlayer: { cp: 0, mate: null },
    nullMoveBossEval: { cp: null, mate: 2 }
  });
  assert.equal(threat.toll, true);
  assert.equal(threat.kind, 'threat');
  assert.equal(threat.mateIn, 2);

  // Does NOT use null-move threat when already inCheck() (illegal null-move) unless unavoidable mate looms
  const inCheckSafe = shouldTollDreadBell({
    inCrypt: true,
    loadout: bellLoadout,
    inCheck: true,
    evalPlayer: { cp: -50, mate: null },
    nullMoveBossEval: { cp: null, mate: 1 }
  });
  assert.equal(inCheckSafe.toll, false);

  // Tolls on unavoidable mate <= 3 even when inCheck()
  const unavoidable = shouldTollDreadBell({
    inCrypt: true,
    loadout: bellLoadout,
    inCheck: true,
    evalPlayer: { cp: null, mate: -3 },
    nullMoveBossEval: null
  });
  assert.equal(unavoidable.toll, true);
  assert.equal(unavoidable.kind, 'unavoidable');
  assert.equal(unavoidable.mateIn, 3);

  // Does NOT toll on mate-in-4 (> 3) or when unequipped
  assert.equal(
    shouldTollDreadBell({
      inCrypt: true,
      loadout: bellLoadout,
      inCheck: false,
      evalPlayer: { cp: 0, mate: null },
      nullMoveBossEval: { cp: null, mate: 4 }
    }).toll,
    false
  );
  assert.equal(
    shouldTollDreadBell({
      inCrypt: true,
      loadout: ['hourglass', null, null],
      inCheck: false,
      evalPlayer: { cp: null, mate: -1 }
    }).toll,
    false
  );

  // 3. Censer of Focus: ignores clean moves before spending Foresight, triggers at 6th clean move once per fight
  const fcLoadout = ['hourglass', 'three_omens', 'focus_censor'];
  const beforeSpend = evaluateFocusCensorStep({
    inCrypt: true,
    loadout: fcLoadout,
    focusCensorUsed: false,
    focusCensorStreak: 0,
    foresightSpent: 0,
    foresightLeft: 2,
    foresightCap: 2
  });
  assert.equal(beforeSpend.triggered, false);
  assert.equal(beforeSpend.nextStreak, 0);

  let streak = 0;
  let used = false;
  for (let i = 1; i <= 5; i++) {
    const step = evaluateFocusCensorStep({
      inCrypt: true,
      loadout: fcLoadout,
      focusCensorUsed: used,
      focusCensorStreak: streak,
      foresightSpent: 1,
      foresightLeft: 1,
      foresightCap: 2
    });
    assert.equal(step.triggered, false);
    assert.equal(step.nextStreak, i);
    streak = step.nextStreak;
    used = step.nextUsed;
  }

  // 6th consecutive clean move triggers +1 restore!
  const sixth = evaluateFocusCensorStep({
    inCrypt: true,
    loadout: fcLoadout,
    focusCensorUsed: used,
    focusCensorStreak: streak,
    foresightSpent: 1,
    foresightLeft: 1,
    foresightCap: 2
  });
  assert.equal(sixth.triggered, true);
  assert.equal(sixth.restored, 1);
  assert.equal(sixth.nextUsed, true);
  assert.equal(sixth.nextStreak, 0);

  // Max once per fight — never triggers a second time
  const afterUsed = evaluateFocusCensorStep({
    inCrypt: true,
    loadout: fcLoadout,
    focusCensorUsed: true,
    focusCensorStreak: 5,
    foresightSpent: 2,
    foresightLeft: 0,
    foresightCap: 2
  });
  assert.equal(afterUsed.triggered, false);
  assert.equal(afterUsed.restored, 0);
});

suite.test('habit-profiler preserves legacy saves on null summary and clamps non-finite/oversized counts (F17)', async () => {
  const { recordCompletedGame, buildMimicCounterPlan } =
    await importChesscrypt('campaign/habit-profiler.js');

  let writes = 0;
  const legacyProfile = {
    games: 5,
    openingsW: { 'e4 e5 Nf3 Nc6': 4 },
    openingsB: {},
    castleSide: { k: 4, q: 0, none: 1 },
    avgCastleMove: 6,
    earlyQueenTradeRate: 0.2
  };
  const fakeStore = {
    loadCampaignState: () => ({ habitProfile: legacyProfile }),
    saveCampaignState: () => { writes++; }
  };

  // Non-standard FEN (e.g. Side Crypt / Grimoire) -> summary is null -> zero writes & legacy profile preserved
  const res1 = recordCompletedGame(fakeStore, {
    history: [{ san: 'e5', move: { color: 'b' } }],
    playerColor: 'b',
    startFen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'
  });
  assert.equal(writes, 0, 'recordCompletedGame must not write when summary is null');
  assert.deepEqual(res1, legacyProfile);

  // Empty history -> zero writes & legacy profile preserved
  const res2 = recordCompletedGame(fakeStore, { history: [], playerColor: 'w' });
  assert.equal(writes, 0);
  assert.deepEqual(res2, legacyProfile);

  // Non-finite numbers and castleSide > games must be clamped safely without NaN
  const weirdPlan = buildMimicCounterPlan({
    games: 4,
    castleSide: { k: 99, q: Number.NaN, none: Number.POSITIVE_INFINITY },
    avgCastleMove: Number.NaN,
    earlyQueenTradeRate: Number.NaN,
    captureAggressionRate: Number.POSITIVE_INFINITY,
    openingsW: { 'e4 e5': Number.NaN }
  }, 'w', 'en');
  assert.equal(weirdPlan.adapted, true);
  assert.equal(weirdPlan.habitKey, 'kingside_castler');
  assert.ok(!weirdPlan.calloutText.includes('NaN'));
});

export const run = suite.run;
if (isMainModule(import.meta.url)) {
  await runStandalone(suite);
}
