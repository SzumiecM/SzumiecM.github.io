/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Tier 1 Logic Suite: AchievementBus & Sector I Badges
 */

import assert from 'node:assert/strict';
import {
  createMemoryStorage,
  createSuite,
  importChesscrypt,
  isMainModule,
  runStandalone
} from './_esm-loader.mjs';

const suite = createSuite('achievement-bus');

suite.test('unlockBadge is idempotent and fires listeners/sinks only on first unlock', async () => {
  const { SaveStore } = await importChesscrypt('adapters/save-store.js');
  const { AchievementBus } = await importChesscrypt('adapters/achievement-bus.js');

  const store = new SaveStore(createMemoryStorage());
  const bus = new AchievementBus(store);

  const listenerEvents = [];
  const sinkCalls = [];
  bus.onUnlock((ev) => listenerEvents.push(ev));
  bus.registerExternalSink((id, ev) => sinkCalls.push({ id, total: ev.totalUnlocked }));

  const first = bus.unlockBadge('first_slay', { bossId: 'hollow_pawn' });
  assert.equal(first.unlocked, true);
  assert.equal(first.alreadyUnlocked, false);
  assert.equal(first.totalUnlocked, 1);
  assert.equal(first.tier, 'iron');
  assert.equal(first.tierUp, false);
  assert.equal(bus.hasBadge('first_slay'), true);

  const dup = bus.unlockBadge('first_slay', { bossId: 'crypt_knight' });
  assert.equal(dup.unlocked, false);
  assert.equal(dup.alreadyUnlocked, true);
  assert.equal(dup.totalUnlocked, 1);

  assert.equal(listenerEvents.length, 1);
  assert.equal(sinkCalls.length, 1);
  assert.deepEqual(bus.getUnlockedBadges(), ['first_slay']);
});

suite.test('crest tier thresholds transition cleanly at 0 / 3 / 6 / 10 badges', async () => {
  const { SaveStore } = await importChesscrypt('adapters/save-store.js');
  const { AchievementBus, computeCrestTier } = await importChesscrypt('adapters/achievement-bus.js');

  assert.equal(computeCrestTier(0), 'iron');
  assert.equal(computeCrestTier(2), 'iron');
  assert.equal(computeCrestTier(3), 'gilded');
  assert.equal(computeCrestTier(5), 'gilded');
  assert.equal(computeCrestTier(6), 'ashen');
  assert.equal(computeCrestTier(9), 'ashen');
  assert.equal(computeCrestTier(10), 'abyssal');
  assert.equal(computeCrestTier(14), 'abyssal');

  const store = new SaveStore(createMemoryStorage());
  const bus = new AchievementBus(store);

  const tierUps = [];
  for (let i = 1; i <= 10; i++) {
    const res = bus.unlockBadge(`badge_${i}`);
    if (res.tierUp) {
      tierUps.push({ count: i, prev: res.prevTier, next: res.tier });
    }
  }

  assert.deepEqual(tierUps, [
    { count: 3, prev: 'iron', next: 'gilded' },
    { count: 6, prev: 'gilded', next: 'ashen' },
    { count: 10, prev: 'ashen', next: 'abyssal' }
  ]);
  assert.equal(bus.getCrestTier(), 'abyssal');
  assert.equal(store.loadCampaignState().equippedBadgeTier, 'abyssal');
});

suite.test('external sink supports unsubscribe and isolates thrown errors', async () => {
  const { SaveStore } = await importChesscrypt('adapters/save-store.js');
  const { AchievementBus } = await importChesscrypt('adapters/achievement-bus.js');

  const bus = new AchievementBus(new SaveStore(createMemoryStorage()));
  const seen = [];

  bus.registerExternalSink(() => {
    throw new Error('Steamworks offline');
  });
  const unsub = bus.registerExternalSink((id) => seen.push(id));

  const r1 = bus.unlockBadge('first_slay');
  assert.equal(r1.unlocked, true);
  assert.deepEqual(seen, ['first_slay']);

  unsub();
  const r2 = bus.unlockBadge('first_shadow');
  assert.equal(r2.unlocked, true);
  assert.deepEqual(seen, ['first_slay']);
  assert.deepEqual(bus.getUnlockedBadges(), ['first_slay', 'first_shadow']);
});

suite.test('evaluateAllCampaignBadges covers all 19 Steam-ready Achievements across Sectors I–IV', async () => {
  const { BADGE_ORDER, BADGES } = await importChesscrypt('data/badges.js');
  const { SECTOR_ORDER, getSector } = await importChesscrypt('data/sectors.js');
  const { RELIC_ORDER } = await importChesscrypt('data/relics.js');
  const { evaluateSectorOneBadges, evaluateAllCampaignBadges } = await importChesscrypt('campaign/trophies-ui.js');

  assert.equal(BADGE_ORDER.length, 19);
  const steamIds = new Set(BADGE_ORDER.map((id) => BADGES[id]?.steamId));
  assert.equal(steamIds.size, 19, 'Every Achievement must have a unique Steam ACH_* ID');
  for (const sid of steamIds) {
    assert.ok(/^ACH_[A-Z0-9_]+$/.test(sid), `Invalid Steam achievement ID: ${sid}`);
  }

  assert.deepEqual(evaluateSectorOneBadges({ nodeMastery: {} }), []);

  // 1. first_slay
  assert.deepEqual(
    evaluateSectorOneBadges({
      nodeMastery: { hollow_pawn: { slain: true, shadow: false, pure: false } }
    }),
    ['first_slay']
  );

  // 2. side_crypt_cleared
  const sideEarned = evaluateSectorOneBadges({
    nodeMastery: { ashen_ambush: { slain: true, shadow: false, pure: false } }
  });
  assert.ok(sideEarned.includes('first_slay'));
  assert.ok(sideEarned.includes('side_crypt_cleared'));

  // 3. first_shadow & 4. first_pure
  const shadowPure = evaluateSectorOneBadges({
    nodeMastery: { crypt_knight: { slain: true, shadow: true, pure: true } }
  });
  assert.ok(shadowPure.includes('first_shadow'));
  assert.ok(shadowPure.includes('first_pure'));

  // 5. mimic_defeated & 6. outer_nave_cleared
  const lordEarned = evaluateSectorOneBadges({
    nodeMastery: { mirror_wraith: { slain: true, shadow: false, pure: false } }
  });
  assert.ok(lordEarned.includes('mimic_defeated'));
  assert.ok(lordEarned.includes('outer_nave_cleared'));
  assert.ok(!lordEarned.includes('outer_nave_master'));

  // 7. Full Sector I mastery earns the 7 Sector I badges
  const s1Mastery = {};
  for (const node of getSector('outer_nave').nodes) {
    s1Mastery[node.id] = { slain: true, shadow: true, pure: true, firstClearColor: 'w' };
  }
  const s1Earned = evaluateSectorOneBadges({ nodeMastery: s1Mastery });
  assert.deepEqual(
    [...s1Earned].sort(),
    [
      'first_pure',
      'first_shadow',
      'first_slay',
      'mimic_defeated',
      'outer_nave_cleared',
      'outer_nave_master',
      'side_crypt_cleared'
    ]
  );

  // Full 4-Sector mastery + all Relics + Iron Vow Lord Pure win earns ALL 19 badges!
  const fullMastery = {};
  for (const secId of SECTOR_ORDER) {
    for (const node of getSector(secId).nodes) {
      fullMastery[node.id] = { slain: true, shadow: true, pure: true, firstClearColor: 'w' };
    }
  }
  const all19Earned = evaluateAllCampaignBadges({
    nodeMastery: fullMastery,
    unlockedRelics: [...RELIC_ORDER],
    cursedWins: 1,
    cursedPureWins: 1,
    ironVowLordsSlain: ['abyssal_sovereign']
  });
  assert.deepEqual([...all19Earned].sort(), [...BADGE_ORDER].sort());
});

suite.test('multi-sector achievement predicates evaluate sectorCleared, sectorMaster, cursed, ironLord, cryptConqueror & grandArchivist', async () => {
  const {
    sectorCleared,
    sectorMaster,
    cursedVictor,
    cursedPure,
    ironLord,
    cryptConqueror,
    grandArchivist,
    evaluateCampaignBadges
  } = await importChesscrypt('adapters/achievement-bus.js');
  const { RELICS, RELIC_ORDER } = await importChesscrypt('data/relics.js');

  const mockSectors = {
    outer_nave: { id: 'outer_nave', lordNodeId: 'mirror_wraith', nodes: [{ id: 'hollow_pawn' }, { id: 'mirror_wraith' }] },
    ossuary: { id: 'ossuary', lordNodeId: 'echo_of_bone', nodes: [{ id: 'bone_sentry' }, { id: 'crypt_gambit' }, { id: 'echo_of_bone' }] },
    sunken_vault: { id: 'sunken_vault', lordNodeId: 'drowned_regent', nodes: [{ id: 'drowned_endgame' }, { id: 'drowned_regent' }] },
    abyssal_sanctum: { id: 'abyssal_sanctum', lordNodeId: 'abyssal_sovereign', nodes: [{ id: 'abyssal_sovereign' }] }
  };

  const mockState = {
    nodeMastery: {
      hollow_pawn: { slain: true, shadow: true, pure: true },
      mirror_wraith: { slain: true, shadow: true, pure: true },
      bone_sentry: { slain: true, shadow: true, pure: true },
      crypt_gambit: { slain: true, shadow: true, pure: true },
      echo_of_bone: { slain: true, shadow: true, pure: true },
      drowned_endgame: { slain: true, shadow: false, pure: false },
      drowned_regent: { slain: true, shadow: false, pure: false },
      abyssal_sovereign: { slain: true, shadow: false, pure: false }
    },
    unlockedRelics: [...RELIC_ORDER],
    cursedWins: 2,
    cursedPureWins: 1,
    ironVowLordsSlain: ['mirror_wraith']
  };

  assert.equal(sectorCleared(mockState, mockSectors.ossuary), true);
  assert.equal(sectorMaster(mockState, mockSectors.ossuary), true);
  assert.equal(sectorMaster(mockState, mockSectors.sunken_vault), false);
  assert.equal(cursedVictor(mockState), true);
  assert.equal(cursedPure(mockState), true);
  assert.equal(ironLord(mockState, mockSectors), true);
  assert.equal(cryptConqueror(mockState, mockSectors), true);
  assert.equal(grandArchivist(mockState, RELICS), true);

  // ironLord false when only a non-lord was listed
  assert.equal(ironLord({ ironVowLordsSlain: ['hollow_pawn'] }, mockSectors), false);
  // grandArchivist false when missing 1 relic
  assert.equal(grandArchivist({ unlockedRelics: RELIC_ORDER.slice(0, -1) }, RELICS), false);
  // cryptConqueror false when a prior sector lord wasn't slain
  assert.equal(
    cryptConqueror({ nodeMastery: { abyssal_sovereign: { slain: true } } }, mockSectors),
    false
  );

  // evaluateCampaignBadges without badge filter returns all earned multi-sector IDs
  const earned = evaluateCampaignBadges(mockState, {
    sectors: mockSectors,
    bosses: { mirror_wraith: { isMimic: true } },
    relics: RELICS
  });
  for (const expectedId of [
    'first_slay',
    'first_shadow',
    'first_pure',
    'mimic_defeated',
    'outer_nave_cleared',
    'outer_nave_master',
    'ossuary_side_crypt',
    'ossuary_cleared',
    'ossuary_master',
    'sunken_side_crypt',
    'sunken_vault_cleared',
    'crypt_conqueror',
    'grand_archivist',
    'cursed_victor',
    'cursed_pure',
    'iron_lord'
  ]) {
    assert.ok(earned.includes(expectedId), `Expected multi-sector badge "${expectedId}" to be earned`);
  }
  assert.ok(!earned.includes('sunken_vault_master'));
});

suite.test('AchievementBus.unlockBadges batches multiple unlocks into 1 write with isLastInBatch (F13)', async () => {
  const { SaveStore } = await importChesscrypt('adapters/save-store.js');
  const { AchievementBus } = await importChesscrypt('adapters/achievement-bus.js');

  let writes = 0;
  const mem = new Map();
  const countingStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => { writes++; mem.set(k, String(v)); },
    removeItem: (k) => mem.delete(k)
  };
  const store = new SaveStore(countingStorage);
  const bus = new AchievementBus(store);

  const seenEvents = [];
  bus.onUnlock((ev) => seenEvents.push(ev));

  const res = bus.unlockBadges(['first_slay', 'first_shadow', 'first_slay', 'first_pure'], { source: 'victory' });
  assert.equal(res.length, 3);
  assert.equal(writes, 1, 'unlockBadges must persist all new badges in a single SaveStore write');
  assert.deepEqual(bus.getUnlockedBadges(), ['first_slay', 'first_shadow', 'first_pure']);
  assert.equal(seenEvents.length, 3);
  assert.equal(seenEvents[0].isLastInBatch, false);
  assert.equal(seenEvents[1].isLastInBatch, false);
  assert.equal(seenEvents[2].isLastInBatch, true);
  assert.equal(seenEvents[2].tier, 'gilded');
  assert.equal(seenEvents[2].tierUp, true);

  // Re-unlocking already earned badges performs zero writes and emits zero events
  const resAgain = bus.unlockBadges(['first_slay', 'first_pure']);
  assert.equal(resAgain.length, 0);
  assert.equal(writes, 1);
  assert.equal(seenEvents.length, 3);
});

export const run = suite.run;
if (isMainModule(import.meta.url)) {
  await runStandalone(suite);
}
