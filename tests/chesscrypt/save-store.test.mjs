/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Tier 1 Logic Suite: SaveStore (`adapters/save-store.js`)
 */

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  FIXTURES_DIR,
  createMemoryStorage,
  createSuite,
  importChesscrypt,
  isMainModule,
  runStandalone
} from './_esm-loader.mjs';

const suite = createSuite('save-store');

suite.test('default schema includes aura:"none", starting nodes, and v1 defaults', async () => {
  const { createDefaultCampaignState, SaveStore, CAMPAIGN_SCHEMA_VERSION } =
    await importChesscrypt('adapters/save-store.js');

  const def = createDefaultCampaignState();
  assert.equal(def.schemaVersion, CAMPAIGN_SCHEMA_VERSION);
  assert.equal(def.activeMode, 'trainer');
  assert.equal(def.lastSectorId, 'outer_nave');
  assert.deepEqual(def.unlockedNodes, ['hollow_pawn', 'crypt_knight']);
  assert.equal(def.flaskMaxCharges, 1);
  assert.equal(def.foresightMaxCharges, 1);
  assert.deepEqual(def.unlockedRelics, ['hourglass']);
  assert.deepEqual(def.equippedRelics, ['hourglass', null, null]);
  assert.equal(def.equippedCursedSeal, null);
  assert.equal(def.cursedWins, 0);
  assert.equal(def.cursedPureWins, 0);
  assert.deepEqual(def.cursedSealWins, { veil_of_shadows: 0, iron_vow: 0 });
  assert.deepEqual(def.ironVowLordsSlain, []);
  assert.deepEqual(def.unlockedCosmetics, ['pieces_classic', 'board_obsidian']);
  assert.deepEqual(def.equippedCosmetics, {
    pieces: 'pieces_classic',
    board: 'board_obsidian',
    aura: 'none',
    vfx: 'default'
  });
  assert.deepEqual(def.unlockedBadges, []);
  assert.equal(def.equippedBadgeTier, 'iron');
  assert.equal(def.activeCryptRun, null);

  const store = new SaveStore(createMemoryStorage());
  assert.deepEqual(store.loadCampaignState(), def);
});

suite.test('firstClearColor persists valid w/b and sanitizes invalid values to null', async () => {
  const { SaveStore } = await importChesscrypt('adapters/save-store.js');
  const store = new SaveStore(createMemoryStorage());

  const saved = store.saveCampaignState({
    nodeMastery: {
      hollow_pawn: { slain: true, shadow: false, pure: true, firstClearColor: 'w', attempts: 2, bestStreak: 14 },
      ashen_ambush: { slain: true, shadow: true, pure: false, firstClearColor: 'b', attempts: 4, bestStreak: 9 },
      crypt_knight: { slain: true, shadow: false, pure: false, firstClearColor: 'invalid', attempts: -3, bestStreak: 'bad' }
    }
  });

  assert.equal(saved.nodeMastery.hollow_pawn.firstClearColor, 'w');
  assert.equal(saved.nodeMastery.ashen_ambush.firstClearColor, 'b');
  assert.equal(saved.nodeMastery.crypt_knight.firstClearColor, null);
  assert.equal(saved.nodeMastery.crypt_knight.attempts, 0);
  assert.equal(saved.nodeMastery.crypt_knight.bestStreak, 0);

  const reloaded = store.loadCampaignState();
  assert.equal(reloaded.nodeMastery.hollow_pawn.firstClearColor, 'w');
  assert.equal(reloaded.nodeMastery.ashen_ambush.firstClearColor, 'b');
});

suite.test('round-trip exportAllSavesJson / importAllSavesJson preserves campaign and Trainer keys', async () => {
  const { SaveStore, STORAGE_KEYS, BACKUP_FORMAT } = await importChesscrypt('adapters/save-store.js');

  const trainerPrefs = { bossElo: 1200, sideMode: 'w', playerColor: 'w', flaskCap: 3, locale: 'pl' };
  const trainerStats = { bestStreak: 22, bossKills: { '1200': 4 }, bossDeaths: { '1200': 2 }, bossBestStreak: { '1200': 22 } };
  const trainerRun = { moves: ['e2e4', 'e7e5'], bossElo: 1200, playerColor: 'w', flasksSpent: 0 };

  const srcStorage = createMemoryStorage({
    [STORAGE_KEYS.prefs]: trainerPrefs,
    [STORAGE_KEYS.stats]: trainerStats,
    [STORAGE_KEYS.activeRun]: trainerRun
  });
  const srcStore = new SaveStore(srcStorage);
  srcStore.saveCampaignState({
    activeMode: 'crypt',
    unlockedNodes: ['hollow_pawn', 'crypt_knight', 'cathedral_bishop', 'ashen_ambush'],
    nodeMastery: {
      hollow_pawn: { slain: true, shadow: true, pure: true, firstClearColor: 'w', attempts: 2, bestStreak: 19 }
    },
    flaskMaxCharges: 2,
    unlockedRelics: ['hourglass', 'piece_omen'],
    equippedRelics: ['hourglass', 'piece_omen', null],
    unlockedBadges: ['first_slay', 'first_shadow', 'first_pure'],
    equippedBadgeTier: 'gilded',
    equippedCosmetics: { pieces: 'pieces_classic', board: 'board_obsidian', aura: 'gilded', vfx: 'default' }
  });

  const exported = srcStore.exportAllSavesJson();
  const parsed = JSON.parse(exported);
  assert.equal(parsed.format, BACKUP_FORMAT);

  const dstStorage = createMemoryStorage();
  const dstStore = new SaveStore(dstStorage);
  const res = dstStore.importAllSavesJson(exported);
  assert.equal(res.ok, true);
  assert.equal(dstStore.loadCampaignState().activeMode, 'crypt');
  assert.equal(dstStore.loadCampaignState().flaskMaxCharges, 2);
  assert.equal(dstStore.loadCampaignState().equippedCosmetics.aura, 'gilded');
  assert.deepEqual(JSON.parse(dstStorage.getItem(STORAGE_KEYS.prefs)), trainerPrefs);
  assert.deepEqual(JSON.parse(dstStorage.getItem(STORAGE_KEYS.stats)), trainerStats);
  assert.deepEqual(JSON.parse(dstStorage.getItem(STORAGE_KEYS.activeRun)), trainerRun);
});

suite.test('backward-compat accepts legacy equippedCosmetics.epithet and aura:"auto"', async () => {
  const { SaveStore, STORAGE_KEYS, BACKUP_FORMAT, CAMPAIGN_SCHEMA_VERSION, createDefaultCampaignState } =
    await importChesscrypt('adapters/save-store.js');

  const legacyCampaign = {
    ...createDefaultCampaignState(),
    unlockedCosmetics: ['pieces_classic', 'board_obsidian', 'board_cathedral_slate'],
    equippedCosmetics: {
      pieces: 'pieces_classic',
      board: 'board_cathedral_slate',
      aura: 'auto',
      epithet: 'epithet_nave_breaker',
      vfx: 'default'
    }
  };

  const payload = JSON.stringify({
    format: BACKUP_FORMAT,
    schemaVersion: CAMPAIGN_SCHEMA_VERSION,
    keys: {
      [STORAGE_KEYS.campaign]: legacyCampaign
    }
  });

  const store = new SaveStore(createMemoryStorage());
  const res = store.importAllSavesJson(payload);
  assert.equal(res.ok, true, `Expected legacy backup import to succeed, got: ${res.error}`);
  const loaded = store.loadCampaignState();
  assert.equal(loaded.equippedCosmetics.board, 'board_cathedral_slate');
  assert.equal(loaded.equippedCosmetics.aura, 'none');
  assert.equal('epithet' in loaded.equippedCosmetics, false);
});

suite.test('malformed JSON, schema violations, and storage write failures roll back cleanly', async () => {
  const { SaveStore, STORAGE_KEYS, BACKUP_FORMAT, CAMPAIGN_SCHEMA_VERSION, MAX_IMPORT_BYTES } =
    await importChesscrypt('adapters/save-store.js');

  const existingPrefs = { bossElo: 1000, sideMode: 'b', flaskCap: 1 };
  const storage = createMemoryStorage({
    [STORAGE_KEYS.prefs]: existingPrefs
  });
  const store = new SaveStore(storage);
  store.saveCampaignState({ flaskMaxCharges: 2, activeMode: 'crypt' });
  const beforeCampaignRaw = storage.getItem(STORAGE_KEYS.campaign);
  const beforePrefsRaw = storage.getItem(STORAGE_KEYS.prefs);

  // Malformed JSON
  const r1 = store.importAllSavesJson('{broken json');
  assert.equal(r1.ok, false);
  assert.equal(r1.errorCode, 'malformedJson');

  // Wrong format
  const r2 = store.importAllSavesJson(JSON.stringify({ format: 'wrong', schemaVersion: 1, keys: {} }));
  assert.equal(r2.ok, false);
  assert.equal(r2.errorCode, 'invalidFormat');

  // Unsupported schemaVersion
  const r3 = store.importAllSavesJson(JSON.stringify({ format: BACKUP_FORMAT, schemaVersion: 99, keys: {} }));
  assert.equal(r3.ok, false);
  assert.equal(r3.errorCode, 'unsupportedVersion');

  // Unexpected storage key
  const r4 = store.importAllSavesJson(JSON.stringify({
    format: BACKUP_FORMAT,
    schemaVersion: CAMPAIGN_SCHEMA_VERSION,
    keys: { evil_key: {} }
  }));
  assert.equal(r4.ok, false);
  assert.equal(r4.errorCode, 'invalidSchema');

  // Oversized import
  const r5 = store.importAllSavesJson('x'.repeat(MAX_IMPORT_BYTES + 1));
  assert.equal(r5.ok, false);
  assert.equal(r5.errorCode, 'tooLarge');

  assert.equal(storage.getItem(STORAGE_KEYS.campaign), beforeCampaignRaw);
  assert.equal(storage.getItem(STORAGE_KEYS.prefs), beforePrefsRaw);

  // Atomic rollback when storage throws mid-import (second key write fails)
  let writes = 0;
  const flakyStorage = {
    getItem: (k) => storage.getItem(k),
    setItem: (k, v) => {
      writes++;
      if (writes === 2) throw new Error('QuotaExceededError');
      storage.setItem(k, v);
    },
    removeItem: (k) => storage.removeItem(k)
  };
  const flakyStore = new SaveStore(flakyStorage);
  const validBackup = JSON.stringify({
    format: BACKUP_FORMAT,
    schemaVersion: CAMPAIGN_SCHEMA_VERSION,
    keys: {
      [STORAGE_KEYS.campaign]: { schemaVersion: 1, activeMode: 'trainer', flaskMaxCharges: 4 },
      [STORAGE_KEYS.prefs]: { bossElo: 2000 }
    }
  });
  const r6 = flakyStore.importAllSavesJson(validBackup);
  assert.equal(r6.ok, false);
  assert.equal(r6.errorCode, 'storageWriteFailed');
  assert.equal(storage.getItem(STORAGE_KEYS.campaign), beforeCampaignRaw);
  assert.equal(storage.getItem(STORAGE_KEYS.prefs), beforePrefsRaw);
});

suite.test('Trainer keys are preserved across campaign saves, resets, and campaign-only imports', async () => {
  const { SaveStore, STORAGE_KEYS, BACKUP_FORMAT, CAMPAIGN_SCHEMA_VERSION } =
    await importChesscrypt('adapters/save-store.js');

  const prefs = { bossElo: 1500, sideMode: 'random', deathMode: 'blunder', flaskCap: 3 };
  const stats = { bestStreak: 11, bossKills: { '1500': 1 } };
  const activeRun = { moves: ['d2d4'], bossElo: 1500, playerColor: 'w' };

  const storage = createMemoryStorage({
    [STORAGE_KEYS.prefs]: prefs,
    [STORAGE_KEYS.stats]: stats,
    [STORAGE_KEYS.activeRun]: activeRun
  });
  const store = new SaveStore(storage);

  store.saveCampaignState({ activeMode: 'crypt', flaskMaxCharges: 2 });
  store.resetCampaignState();

  const campaignOnlyBackup = JSON.stringify({
    format: BACKUP_FORMAT,
    schemaVersion: CAMPAIGN_SCHEMA_VERSION,
    keys: {
      [STORAGE_KEYS.campaign]: { schemaVersion: 1, activeMode: 'crypt', flaskMaxCharges: 2 },
      [STORAGE_KEYS.prefs]: null,
      [STORAGE_KEYS.stats]: null,
      [STORAGE_KEYS.activeRun]: null
    }
  });
  const res = store.importAllSavesJson(campaignOnlyBackup);
  assert.equal(res.ok, true);

  assert.deepEqual(JSON.parse(storage.getItem(STORAGE_KEYS.prefs)), prefs);
  assert.deepEqual(JSON.parse(storage.getItem(STORAGE_KEYS.stats)), stats);
  assert.deepEqual(JSON.parse(storage.getItem(STORAGE_KEYS.activeRun)), activeRun);
});

suite.test('all committed playtest save fixtures import cleanly', async () => {
  const { SaveStore } = await importChesscrypt('adapters/save-store.js');
  const files = readdirSync(FIXTURES_DIR).filter((f) => f.endsWith('.json')).sort();
  assert.ok(files.length >= 2, 'Expected at least 2 playtest save fixtures');

  for (const file of files) {
    const raw = readFileSync(join(FIXTURES_DIR, file), 'utf8');
    const store = new SaveStore(createMemoryStorage());
    const res = store.importAllSavesJson(raw);
    assert.equal(res.ok, true, `Fixture ${file} failed import: ${res.error}`);
  }
});

suite.test('Phase 3A fields persist cleanly: lastSectorId, foresightMaxCharges (1..3), equippedCursedSeal & cursed stats', async () => {
  const { SaveStore } = await importChesscrypt('adapters/save-store.js');
  const store = new SaveStore(createMemoryStorage());

  // Attempting to equip a locked Cursed Seal or placing a Cursed Seal inside regular equippedRelics is stripped
  const lockedAttempt = store.saveCampaignState({
    lastSectorId: 'ossuary',
    foresightMaxCharges: 2,
    unlockedRelics: ['hourglass', 'dread_bell'],
    equippedRelics: ['hourglass', 'iron_vow', 'dread_bell'],
    equippedCursedSeal: 'iron_vow'
  });
  assert.equal(lockedAttempt.lastSectorId, 'ossuary');
  assert.equal(lockedAttempt.foresightMaxCharges, 2);
  assert.deepEqual(lockedAttempt.equippedRelics, ['hourglass', null, 'dread_bell']);
  assert.equal(lockedAttempt.equippedCursedSeal, null, 'Locked Cursed Seal must sanitize to null');

  // Unlocking Cursed Seals enables equippedCursedSeal & round-trips cursed tracking + nodeMastery.cursed
  const unlocked = store.saveCampaignState({
    foresightMaxCharges: 3,
    unlockedRelics: ['hourglass', 'veil_of_shadows', 'iron_vow'],
    equippedCursedSeal: 'iron_vow',
    cursedWins: 4,
    cursedPureWins: 2,
    cursedSealWins: { veil_of_shadows: 1, iron_vow: 3 },
    ironVowLordsSlain: ['mirror_wraith', 'mirror_wraith'],
    nodeMastery: {
      mirror_wraith: { slain: true, shadow: false, pure: true, cursed: true, firstClearColor: 'w', attempts: 2, bestStreak: 15 }
    }
  });
  assert.equal(unlocked.foresightMaxCharges, 3);
  assert.equal(unlocked.equippedCursedSeal, 'iron_vow');
  assert.equal(unlocked.cursedWins, 4);
  assert.equal(unlocked.cursedPureWins, 2);
  assert.deepEqual(unlocked.cursedSealWins, { veil_of_shadows: 1, iron_vow: 3 });
  assert.deepEqual(unlocked.ironVowLordsSlain, ['mirror_wraith']);
  assert.equal(unlocked.nodeMastery.mirror_wraith.cursed, true);

  // Export/import round-trip preserves all Phase 3A fields
  const backup = store.exportAllSavesJson();
  const dstStore = new SaveStore(createMemoryStorage());
  const imported = dstStore.importAllSavesJson(backup);
  assert.equal(imported.ok, true);
  assert.equal(imported.campaign.lastSectorId, 'ossuary');
  assert.equal(imported.campaign.foresightMaxCharges, 3);
  assert.equal(imported.campaign.equippedCursedSeal, 'iron_vow');
  assert.equal(imported.campaign.cursedWins, 4);
  assert.equal(imported.campaign.cursedPureWins, 2);
  assert.deepEqual(imported.campaign.ironVowLordsSlain, ['mirror_wraith']);

  // Invalid foresightMaxCharges (> 3) is rejected by strict import validator
  const badParsed = JSON.parse(backup);
  badParsed.keys.chesscrypt_campaign_v1.foresightMaxCharges = 5;
  const badRes = dstStore.importAllSavesJson(JSON.stringify(badParsed));
  assert.equal(badRes.ok, false);
  assert.equal(badRes.errorCode, 'invalidSchema');
});

suite.test('SaveStore raw-keyed cache tracks direct storage mutations, clamps castleSide, and survives QuotaExceededError (F06/F17/F23)', async () => {
  const { SaveStore, STORAGE_KEYS } = await importChesscrypt('adapters/save-store.js');

  const storage = createMemoryStorage();
  const store = new SaveStore(storage);

  // Write and read repeatedly -> returns fresh clones without mutating cached copy
  store.saveCampaignState({
    flaskMaxCharges: 3,
    habitProfile: { games: 3, castleSide: { k: 12, q: 5, none: 9 }, avgCastleMove: 6, earlyQueenTradeRate: 0.2 }
  });
  const first = store.loadCampaignState();
  assert.equal(first.flaskMaxCharges, 3);
  assert.equal(first.habitProfile.castleSide.k, 3, 'castleSide.k must clamp to games');
  assert.equal(first.habitProfile.castleSide.q, 3, 'castleSide.q must clamp to games');
  assert.equal(first.habitProfile.castleSide.none, 3, 'castleSide.none must clamp to games');
  first.unlockedNodes.push('tampered_node');

  const second = store.loadCampaignState();
  assert.ok(!second.unlockedNodes.includes('tampered_node'), 'Cache must return isolated clones');

  // External direct mutation of storage must invalidate raw-string cache immediately
  const raw = JSON.parse(storage.getItem(STORAGE_KEYS.campaign));
  raw.flaskMaxCharges = 4;
  storage.setItem(STORAGE_KEYS.campaign, JSON.stringify(raw));
  assert.equal(store.loadCampaignState().flaskMaxCharges, 4);

  // QuotaExceededError must not throw
  const quotaErr = new Error('Quota exceeded');
  quotaErr.name = 'QuotaExceededError';
  const throwingStorage = {
    getItem: () => null,
    setItem: () => { throw quotaErr; },
    removeItem: () => {}
  };
  const quotaStore = new SaveStore(throwingStorage);
  const prevWarn = console.warn;
  console.warn = () => {};
  try {
    const res = quotaStore.saveCampaignState({ flaskMaxCharges: 2 });
    assert.equal(res.flaskMaxCharges, 2);
  } finally {
    console.warn = prevWarn;
  }
});

export const run = suite.run;
if (isMainModule(import.meta.url)) {
  await runStandalone(suite);
}
