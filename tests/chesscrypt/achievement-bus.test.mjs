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

suite.test('evaluateSectorOneBadges covers all 7 Sector I achievement IDs', async () => {
  const { BADGE_ORDER } = await importChesscrypt('data/badges.js');
  const { getSector } = await importChesscrypt('data/sectors.js');
  const { evaluateSectorOneBadges } = await importChesscrypt('campaign/trophies-ui.js');

  assert.equal(BADGE_ORDER.length, 7);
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

  // 7. outer_nave_master (all 21 pips across all 7 Sector I nodes)
  const fullMastery = {};
  for (const node of getSector('outer_nave').nodes) {
    fullMastery[node.id] = { slain: true, shadow: true, pure: true, firstClearColor: 'w' };
  }
  const allEarned = evaluateSectorOneBadges({ nodeMastery: fullMastery });
  assert.deepEqual([...allEarned].sort(), [...BADGE_ORDER].sort());
});

export const run = suite.run;
if (isMainModule(import.meta.url)) {
  await runStandalone(suite);
}
