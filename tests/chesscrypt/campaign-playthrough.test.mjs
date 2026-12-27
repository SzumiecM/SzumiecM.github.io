/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Tier 1 Logic Suite: Deterministic 0-to-100% Full-Campaign Playthrough Simulator
 *
 * Walks the entire 4-Sector Chess Crypt campaign strictly from a fresh
 * `createDefaultCampaignState()` save using real production progression,
 * gating, encounter config, badge, cosmetic, Cursed Seal, and SaveStore APIs.
 *
 * Proves:
 *  - All 27 bosses across Sectors I–IV are reachable with zero soft-locks
 *  - `flaskMaxCharges` scales 1 -> 2 -> 3 -> 4 and `foresightMaxCharges` scales 1 -> 2 -> 3
 *  - All 7 Relics + 2 Cursed Seals unlock (`grand_archivist`)
 *  - All 10 Fashion Souls cosmetics unlock and equip cleanly
 *  - `abyssal` Board Backlight unlocks naturally once >= 10 badges are earned
 *  - 81 / 81 completion pips and 19 / 19 achievements are 100% reachable
 *  - Cursed Seal backtracking (`veil_of_shadows` + `iron_vow`) triggers all cursed
 *    counters and achievements while preserving Pure Victory
 *  - Mid-campaign JSON backup export/import round-trips lose zero fields
 */

import assert from 'node:assert/strict';
import {
  createMemoryStorage,
  createSuite,
  importChesscrypt,
  isMainModule,
  runStandalone
} from './_esm-loader.mjs';

const suite = createSuite('campaign-playthrough');

function makeDeterministicRng(seed = 1337) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

suite.test('fresh player completes 0-to-100% campaign (27 bosses, 81/81 pips, 19/19 badges, zero soft-locks, backup round-trips)', async () => {
  const {
    SaveStore,
    STORAGE_KEYS,
    createDefaultCampaignState,
    sanitizeCampaignState
  } = await importChesscrypt('adapters/save-store.js');
  const {
    AchievementBus,
    computeCrestTier,
    evaluateCampaignBadges
  } = await importChesscrypt('adapters/achievement-bus.js');
  const {
    SECTOR_ORDER,
    SECTORS,
    isSectorUnlocked,
    isNodeUnlocked,
    resolveActiveSectorId
  } = await importChesscrypt('data/sectors.js');
  const { BOSS_ORDER, BOSSES, getBoss } = await importChesscrypt('data/bosses.js');
  const { RELIC_ORDER, RELICS } = await importChesscrypt('data/relics.js');
  const { BADGE_ORDER, BADGES } = await importChesscrypt('data/badges.js');
  const { COSMETIC_ORDER } = await importChesscrypt('data/cosmetics.js');
  const {
    buildCryptEncounterConfig,
    applyCryptVictoryProgression,
    computeCampaignPipsTotal
  } = await importChesscrypt('campaign/map-view.js');
  const { toggleEquipCursedSeal } = await importChesscrypt('campaign/loadout-ui.js');
  const { updateHabitProfile } = await importChesscrypt('campaign/habit-profiler.js');
  const {
    equipCosmeticInState,
    resolveEquippedCosmetics
  } = await importChesscrypt('campaign/trophies-ui.js');

  // Start timer AFTER dynamic ESM imports so cold CI module loading never causes spurious failures
  const startMs = performance.now();
  const rng = makeDeterministicRng(20260319);

  // Seed realistic pre-existing Trainer keys to verify zero cross-mode clobbering on backup round-trips
  const trainerPrefs = { bossElo: 1500, sideMode: 'w', playerColor: 'w', flaskCap: 3, locale: 'en' };
  const trainerStats = { bestStreak: 17, bossKills: { '1500': 2 }, bossDeaths: { '1500': 1 }, bossBestStreak: { '1500': 17 } };
  const storage = createMemoryStorage({
    [STORAGE_KEYS.prefs]: trainerPrefs,
    [STORAGE_KEYS.stats]: trainerStats
  });

  // Strictly start from `createDefaultCampaignState()` — zero save-hacking
  const freshDefault = createDefaultCampaignState();
  const store = new SaveStore(storage);
  assert.deepEqual(store.loadCampaignState(), freshDefault);

  const bus = new AchievementBus(store);
  let state = store.saveCampaignState({ activeMode: 'crypt' });

  // Verify initial gating: only Sector I is unlocked, only starting nodes open
  assert.equal(isSectorUnlocked('outer_nave', state), true);
  assert.equal(isSectorUnlocked('ossuary', state), false);
  assert.equal(isSectorUnlocked('sunken_vault', state), false);
  assert.equal(isSectorUnlocked('abyssal_sanctum', state), false);
  assert.equal(resolveActiveSectorId(state), 'outer_nave');
  assert.equal(state.flaskMaxCharges, 1);
  assert.equal(state.foresightMaxCharges, 1);
  assert.equal(equipCosmeticInState(state, 'aura', 'abyssal').reason, 'locked');

  const syncBadges = (curState, summaryBadgeIds) => {
    const expected = evaluateCampaignBadges(curState, {
      sectors: SECTORS,
      bosses: BOSSES,
      relics: RELICS,
      badges: BADGES
    });
    // Consume `summary.earnedBadgeIds` directly (matching production app.js handoff)
    // and assert parity with standalone `evaluateCampaignBadges(...)`.
    assert.deepEqual(
      [...summaryBadgeIds].sort(),
      [...expected].sort(),
      'applyCryptVictoryProgression summary.earnedBadgeIds drifted from evaluateCampaignBadges'
    );
    for (const id of summaryBadgeIds) {
      bus.unlockBadge(id);
    }
    return store.loadCampaignState();
  };

  // Sample kingside-castler history recorded naturally on non-startFen games so both
  // Mimic bosses (`mirror_wraith` & `drowned_doppelganger`) exercise adapted counter-plans.
  const sampleKingsideHistory = [
    { san: 'e4', color: 'w' },
    { san: 'e5', color: 'b' },
    { san: 'Nf3', color: 'w' },
    { san: 'Nc6', color: 'b' },
    { san: 'O-O', color: 'w', flags: 'k' },
    { san: 'O-O', color: 'b', flags: 'k' }
  ];

  const assertBackupRoundTrip = (label) => {
    const beforeState = store.loadCampaignState();
    const exportedJson = store.exportAllSavesJson();
    const freshStorage = createMemoryStorage();
    const freshStore = new SaveStore(freshStorage);
    const res = freshStore.importAllSavesJson(exportedJson);
    assert.equal(res.ok, true, `${label}: importAllSavesJson failed (${res.error})`);
    assert.deepEqual(
      freshStore.loadCampaignState(),
      beforeState,
      `${label}: campaign state drifted across export/import round-trip`
    );
    assert.deepEqual(
      JSON.parse(freshStorage.getItem(STORAGE_KEYS.prefs)),
      trainerPrefs,
      `${label}: Trainer prefs lost across export/import round-trip`
    );
    assert.deepEqual(
      JSON.parse(freshStorage.getItem(STORAGE_KEYS.stats)),
      trainerStats,
      `${label}: Trainer stats lost across export/import round-trip`
    );
  };

  const visitedBossIds = [];
  const flaskCapHistory = [state.flaskMaxCharges];
  const foresightCapHistory = [state.foresightMaxCharges];
  let sawAbyssalLockedBefore10 = false;
  let sawAbyssalUnlockedAt10Plus = false;
  let didSector1RoundTrip = false;
  let didMidSector3StartFenRoundTrip = false;

  // Walk all 4 Sectors in canonical order, driven strictly by production unlock gates
  for (let sIdx = 0; sIdx < SECTOR_ORDER.length; sIdx++) {
    const sectorId = SECTOR_ORDER[sIdx];
    const sector = SECTORS[sectorId];

    assert.equal(
      isSectorUnlocked(sectorId, state),
      true,
      `Sector "${sectorId}" should be unlocked after previous Sector Lord was slain`
    );

    // Move map cursor into the newly unlocked sector
    state = store.saveCampaignState({ lastSectorId: sectorId });
    assert.equal(resolveActiveSectorId(state), sectorId);

    const remaining = new Set(sector.nodes.map((n) => n.id));
    let safetyIters = 0;

    while (remaining.size > 0) {
      safetyIters++;
      assert.ok(safetyIters <= 32, `Soft-lock guard tripped in sector "${sectorId}"`);

      // Prefer non-lord unlocked nodes first so optional Side Crypts/Wardens are cleared cleanly,
      // then finish the Sector Lord (every remaining node MUST become unlocked without stalling).
      const unlockedReady = [...remaining].filter((nodeId) =>
        isNodeUnlocked(sectorId, nodeId, state.unlockedNodes, state.nodeMastery)
      );
      assert.ok(
        unlockedReady.length > 0,
        `Soft-lock detected in sector "${sectorId}": remaining [${[...remaining].join(', ')}] have no unlocked node`
      );
      unlockedReady.sort((a, b) => {
        if (a === sector.lordNodeId) return 1;
        if (b === sector.lordNodeId) return -1;
        return 0;
      });

      const nodeId = unlockedReady[0];
      const boss = getBoss(nodeId);
      assert.ok(boss, `Missing boss definition for "${nodeId}"`);

      // Verify initial-clear config via production `buildCryptEncounterConfig`
      const initCfg = buildCryptEncounterConfig(boss, state, { locale: 'en' }, rng);
      assert.ok(initCfg, `buildCryptEncounterConfig returned null for "${nodeId}"`);
      assert.equal(initCfg.sectorId, sectorId);
      assert.equal(initCfg.nodeId, nodeId);
      assert.equal(initCfg.isShadowRematch, false);
      if (boss.colorBias === 'w' || boss.colorBias === 'b') {
        assert.equal(
          initCfg.playerColor,
          boss.colorBias,
          `${nodeId}: initial clear must honor colorBias="${boss.colorBias}"`
        );
      }
      if (boss.startFen) {
        assert.equal(initCfg.startFen, boss.startFen, `${nodeId}: startFen must propagate verbatim`);
        assert.equal(initCfg.openingBook, null, `${nodeId}: startFen encounter must disable openingBook`);
      }
      if (boss.isMimic || boss.aiMode === 'mimic') {
        assert.equal(initCfg.mimicPlan?.adapted, true, `${nodeId}: Mimic must adapt once habitProfile >= 3 games`);
        assert.equal(initCfg.mimicPlan?.habitKey, 'kingside_castler');
        assert.equal(initCfg.styleOverrides?.bossStyle, 'relentless');
      }

      // Mid-Sector III JSON backup round-trip WITH an active `startFen` run (`drowned_endgame`)
      if (nodeId === 'drowned_endgame') {
        const activeStartFenRun = {
          nodeId: 'drowned_endgame',
          sectorId: 'sunken_vault',
          startFen: boss.startFen,
          moves: ['f1e2', 'c8c2'],
          playerColor: initCfg.playerColor,
          isShadowRematch: false,
          cursedSeal: null,
          bossElo: boss.elo,
          bossStyle: boss.styleProfile,
          cleanMoves: 1,
          noHitEligible: true,
          flasksLeft: initCfg.flaskCap,
          flasksSpent: 0,
          runFlaskCap: initCfg.flaskCap,
          foresightSpent: 0,
          foresightLeft: initCfg.foresightCap,
          runForesightCap: initCfg.foresightCap,
          loadout: [...initCfg.loadout],
          outcomeRecorded: false,
          pausedOnMap: true
        };
        state = store.saveCampaignState({
          lastSectorId: 'outer_nave',
          activeCryptRun: activeStartFenRun
        });
        // Even if lastSectorId pointed elsewhere, activeCryptRun auto-selects Sunken Vault!
        assert.equal(resolveActiveSectorId(state), 'sunken_vault');
        assertBackupRoundTrip('Mid-Sector III active startFen run');
        didMidSector3StartFenRoundTrip = true;
        state = store.saveCampaignState({ lastSectorId: sectorId, activeCryptRun: null });
      }

      // Clear #1: Slay + Pure Victory (zero blunders, zero Hourglasses, zero Relic activations)
      const clear1 = applyCryptVictoryProgression(state, {
        sectorId,
        nodeId,
        playerColor: initCfg.playerColor,
        noHitEligible: true,
        flasksSpent: 0,
        relicsUsed: 0,
        cleanMoves: 22,
        judgeReady: true,
        isShadowRematch: false,
        cursedSeal: null
      });
      assert.ok(clear1.summary, `${nodeId}: clear #1 produced null summary`);
      assert.equal(clear1.nextState.nodeMastery[nodeId].slain, true);
      assert.equal(clear1.nextState.nodeMastery[nodeId].pure, true);
      assert.equal(clear1.nextState.nodeMastery[nodeId].firstClearColor, initCfg.playerColor);

      // Record natural game habit telemetry (skipping custom startFen games just like app.js)
      const nextHabitProfile = updateHabitProfile(clear1.nextState.habitProfile, {
        history: sampleKingsideHistory,
        playerColor: initCfg.playerColor,
        startFen: initCfg.startFen
      });
      const persistedClear1 = { ...clear1.nextState, habitProfile: nextHabitProfile };

      // Persist & verify `sanitizeCampaignState` is lossless
      assert.deepEqual(sanitizeCampaignState(persistedClear1), persistedClear1);
      state = store.saveCampaignState(persistedClear1);
      state = syncBadges(state, clear1.summary.earnedBadgeIds);

      if (state.flaskMaxCharges !== flaskCapHistory[flaskCapHistory.length - 1]) {
        flaskCapHistory.push(state.flaskMaxCharges);
      }
      if (state.foresightMaxCharges !== foresightCapHistory[foresightCapHistory.length - 1]) {
        foresightCapHistory.push(state.foresightMaxCharges);
      }

      // Track natural unlock threshold of `abyssal` Board Backlight (<10 locked, >=10 unlocked)
      if (state.unlockedBadges.length < 10) {
        assert.equal(equipCosmeticInState(state, 'aura', 'abyssal').reason, 'locked');
        sawAbyssalLockedBefore10 = true;
      } else if (!sawAbyssalUnlockedAt10Plus) {
        assert.equal(computeCrestTier(state.unlockedBadges.length), 'abyssal');
        const auraRes = equipCosmeticInState(state, 'aura', 'abyssal');
        assert.equal(auraRes.changed, true, 'abyssal backlight must unlock naturally at >= 10 badges');
        state = store.saveCampaignState({ equippedCosmetics: auraRes.equippedCosmetics });
        assert.equal(resolveEquippedCosmetics(state).crestTier, 'abyssal');
        sawAbyssalUnlockedAt10Plus = true;
      }

      // Clear #2: Shadow Rematch with opposite color
      const shadowCfg = buildCryptEncounterConfig(boss, state, { shadowRematch: true, locale: 'en' }, rng);
      assert.equal(shadowCfg.isShadowRematch, true, `${nodeId}: Shadow Rematch config must set isShadowRematch`);
      assert.notEqual(
        shadowCfg.playerColor,
        state.nodeMastery[nodeId].firstClearColor,
        `${nodeId}: Shadow Rematch must flip playerColor`
      );

      const clear2 = applyCryptVictoryProgression(state, {
        sectorId,
        nodeId,
        playerColor: shadowCfg.playerColor,
        noHitEligible: true,
        flasksSpent: 0,
        relicsUsed: 0,
        cleanMoves: 24,
        judgeReady: true,
        isShadowRematch: true,
        cursedSeal: null
      });
      assert.equal(clear2.nextState.nodeMastery[nodeId].slain, true);
      assert.equal(clear2.nextState.nodeMastery[nodeId].shadow, true);
      assert.equal(clear2.nextState.nodeMastery[nodeId].pure, true);

      state = store.saveCampaignState(clear2.nextState);
      state = syncBadges(state, clear2.summary.earnedBadgeIds);

      visitedBossIds.push(nodeId);
      remaining.delete(nodeId);
    }

    // Verify next Sector unlocked immediately after clearing this Sector's Lord
    if (sIdx + 1 < SECTOR_ORDER.length) {
      const nextSectorId = SECTOR_ORDER[sIdx + 1];
      assert.equal(
        isSectorUnlocked(nextSectorId, state),
        true,
        `Sector "${nextSectorId}" must unlock once "${sector.lordNodeId}" is slain`
      );
    }

    // Checkpoint JSON backup round-trip at end of Sector I
    if (sectorId === 'outer_nave') {
      assert.equal(state.flaskMaxCharges, 2, 'Sector I completion should scale flaskMaxCharges to 2');
      assert.equal(state.foresightMaxCharges, 1, 'Sector I completion should keep foresightMaxCharges at 1');
      assertBackupRoundTrip('End of Sector I');
      didSector1RoundTrip = true;
    }
  }

  // Verify every single one of the 27 nodes was reached & cleared with 81 / 81 pips
  assert.equal(visitedBossIds.length, 27);
  assert.deepEqual([...visitedBossIds].sort(), [...BOSS_ORDER].sort());
  assert.deepEqual(computeCampaignPipsTotal(state), {
    earned: 81,
    total: 81,
    lordsSlain: 4,
    allLordsSlain: true
  });

  // Verify exact Shard scaling ladders
  assert.deepEqual(flaskCapHistory, [1, 2, 3, 4], 'flaskMaxCharges must scale 1 -> 2 -> 3 -> 4');
  assert.deepEqual(foresightCapHistory, [1, 2, 3], 'foresightMaxCharges must scale 1 -> 2 -> 3');

  // Verify all 7 Relics + 2 Cursed Seals unlocked (`grand_archivist`) and all 10 Cosmetics unlocked
  assert.equal(RELIC_ORDER.length, 9);
  assert.deepEqual([...state.unlockedRelics].sort(), [...RELIC_ORDER].sort());
  assert.ok(state.unlockedBadges.includes('grand_archivist'), 'grand_archivist must unlock naturally');

  assert.equal(COSMETIC_ORDER.length, 10);
  assert.deepEqual([...state.unlockedCosmetics].sort(), [...COSMETIC_ORDER].sort());
  for (const cosId of COSMETIC_ORDER) {
    const slot = cosId.startsWith('board_') ? 'board' : 'pieces';
    const eq = equipCosmeticInState(state, slot, cosId);
    assert.equal(eq.changed || state.equippedCosmetics[slot] === cosId, true, `Cosmetic "${cosId}" must be equippable`);
    state = store.saveCampaignState({ equippedCosmetics: eq.equippedCosmetics });
    assert.equal(resolveEquippedCosmetics(state)[slot], cosId);
  }

  assert.equal(sawAbyssalLockedBefore10, true);
  assert.equal(sawAbyssalUnlockedAt10Plus, true);
  assert.equal(didSector1RoundTrip, true);
  assert.equal(didMidSector3StartFenRoundTrip, true);

  // Before Cursed Seal backtracking, cursed badges should NOT yet be earned
  assert.equal(state.unlockedBadges.includes('cursed_victor'), false);
  assert.equal(state.unlockedBadges.includes('cursed_pure'), false);
  assert.equal(state.unlockedBadges.includes('iron_lord'), false);

  // -------------------------------------------------------------------------
  // Cursed Seal Backtracking across Sector I–IV Lords (`veil_of_shadows` + `iron_vow`)
  // -------------------------------------------------------------------------
  // 1. Bind `veil_of_shadows` and backtrack to Sector I & II Lords + `drowned_endgame` startFen
  const bindVeil = toggleEquipCursedSeal(state.equippedCursedSeal, state.unlockedRelics, 'veil_of_shadows');
  assert.equal(bindVeil.changed, true);
  assert.equal(bindVeil.equippedCursedSeal, 'veil_of_shadows');
  state = store.saveCampaignState({ equippedCursedSeal: bindVeil.equippedCursedSeal });

  const veilEndgameCfg = buildCryptEncounterConfig(getBoss('drowned_endgame'), state, {}, rng);
  assert.equal(veilEndgameCfg.playerColor, 'b', 'veil_of_shadows must force Black on White-to-move startFen');
  assert.equal(veilEndgameCfg.hideVitalityBar, true);
  assert.equal(veilEndgameCfg.foresightCap, 0);
  assert.equal(veilEndgameCfg.startFen, getBoss('drowned_endgame').startFen);

  for (const [secId, lordId] of [['outer_nave', 'mirror_wraith'], ['ossuary', 'echo_of_bone']]) {
    const cfg = buildCryptEncounterConfig(getBoss(lordId), state, { playerColor: 'w' }, rng);
    assert.equal(cfg.cursedSeal, 'veil_of_shadows');
    assert.equal(cfg.playerColor, 'b');
    assert.equal(cfg.foresightCap, 0);
    assert.equal(cfg.hideVitalityBar, true);
    assert.equal(cfg.flaskCap, 4);

    const win = applyCryptVictoryProgression(state, {
      sectorId: secId,
      nodeId: lordId,
      playerColor: cfg.playerColor,
      noHitEligible: true,
      flasksSpent: 0,
      relicsUsed: 0,
      cleanMoves: 28,
      judgeReady: true,
      cursedSeal: cfg.cursedSeal
    });
    assert.equal(win.nextState.nodeMastery[lordId].cursed, true);
    assert.equal(win.nextState.nodeMastery[lordId].pure, true);
    state = store.saveCampaignState(win.nextState);
    state = syncBadges(state, win.summary.earnedBadgeIds);
  }

  assert.equal(state.cursedWins, 2);
  assert.equal(state.cursedPureWins, 2);
  assert.deepEqual(state.cursedSealWins, { veil_of_shadows: 2, iron_vow: 0 });
  assert.ok(state.unlockedBadges.includes('cursed_victor'));
  assert.ok(state.unlockedBadges.includes('cursed_pure'));
  assert.equal(state.unlockedBadges.includes('iron_lord'), false);

  // 2. Bind `iron_vow` and backtrack across all 4 Sector Lords (Sectors I–IV)
  const bindIron = toggleEquipCursedSeal(state.equippedCursedSeal, state.unlockedRelics, 'iron_vow');
  assert.equal(bindIron.changed, true);
  assert.equal(bindIron.equippedCursedSeal, 'iron_vow');
  state = store.saveCampaignState({ equippedCursedSeal: bindIron.equippedCursedSeal });

  const allLords = [
    ['outer_nave', 'mirror_wraith'],
    ['ossuary', 'echo_of_bone'],
    ['sunken_vault', 'drowned_regent'],
    ['abyssal_sanctum', 'abyssal_sovereign']
  ];
  for (const [secId, lordId] of allLords) {
    const cfg = buildCryptEncounterConfig(getBoss(lordId), state, { playerColor: 'w' }, rng);
    assert.equal(cfg.cursedSeal, 'iron_vow');
    assert.equal(cfg.flaskCap, 0);
    assert.equal(cfg.foresightCap, 0);
    assert.equal(cfg.disableIronclad, true);
    assert.equal(cfg.hideVitalityBar, false);

    const win = applyCryptVictoryProgression(state, {
      sectorId: secId,
      nodeId: lordId,
      playerColor: cfg.playerColor,
      noHitEligible: true,
      flasksSpent: 0,
      relicsUsed: 0,
      cleanMoves: 31,
      judgeReady: true,
      cursedSeal: cfg.cursedSeal
    });
    assert.equal(win.nextState.nodeMastery[lordId].cursed, true);
    assert.equal(win.nextState.nodeMastery[lordId].pure, true);
    state = store.saveCampaignState(win.nextState);
    state = syncBadges(state, win.summary.earnedBadgeIds);
  }

  assert.equal(state.cursedWins, 6);
  assert.equal(state.cursedPureWins, 6);
  assert.deepEqual(state.cursedSealWins, { veil_of_shadows: 2, iron_vow: 4 });
  assert.deepEqual(state.ironVowLordsSlain, [
    'mirror_wraith',
    'echo_of_bone',
    'drowned_regent',
    'abyssal_sovereign'
  ]);
  assert.ok(state.unlockedBadges.includes('iron_lord'));

  // Final 100% completion assertion: 81 / 81 pips & 19 / 19 achievements!
  assert.equal(BADGE_ORDER.length, 19);
  assert.deepEqual([...state.unlockedBadges].sort(), [...BADGE_ORDER].sort());
  assert.equal(state.equippedBadgeTier, 'abyssal');
  assert.deepEqual(computeCampaignPipsTotal(state), {
    earned: 81,
    total: 81,
    lordsSlain: 4,
    allLordsSlain: true
  });

  // Final 100% JSON backup export -> import round-trip verifying zero field loss (incl. habitProfile)
  assert.ok(state.habitProfile.games >= 6, 'Expected populated habitProfile at campaign completion');
  assertBackupRoundTrip('100% Campaign Completion');

  const elapsedMs = performance.now() - startMs;
  assert.ok(elapsedMs < 2000, `Playthrough simulator unexpectedly slow: ${elapsedMs.toFixed(1)}ms`);
});

export const run = suite.run;
if (isMainModule(import.meta.url)) {
  await runStandalone(suite);
}
