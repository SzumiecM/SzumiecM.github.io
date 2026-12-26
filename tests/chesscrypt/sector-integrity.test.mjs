/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Tier 1 Logic Suite: Full 4-Sector Graph Integrity, Bilingual Copy, Lore Budget & FIDE Legality
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  CHESSCRYPT_DIR,
  createSuite,
  importChesscrypt,
  isMainModule,
  runStandalone
} from './_esm-loader.mjs';

const suite = createSuite('sector-integrity');

function normalizeSan(tok) {
  return String(tok || '')
    .trim()
    .replace(/0-0-0/g, 'O-O-O')
    .replace(/0-0/g, 'O-O')
    .replace(/[+#!?]+$/g, '');
}

function countLoreWords(str) {
  return String(str || '')
    .trim()
    .split(/\s+/)
    .filter((tok) => tok && !/^[-—–]+$/.test(tok))
    .length;
}

function assertLegalOpeningLine(Chess, line, label) {
  const tokens = String(line || '')
    .trim()
    .split(/\s+/)
    .map((t) => t.replace(/^\d+\.{1,3}/, '').trim())
    .filter(Boolean);
  assert.ok(tokens.length >= 2, `${label}: opening line must have >= 2 plies ("${line}")`);

  const chess = new Chess();
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const legal = chess.legalMoves();
    let matchedUci = null;
    if (/^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(tok)) {
      const hit = legal.find((m) => m.uci === tok.toLowerCase());
      if (hit) matchedUci = hit.uci;
    } else {
      const clean = normalizeSan(tok);
      for (const m of legal) {
        if (normalizeSan(chess.uciToSan(m.uci)) === clean) {
          matchedUci = m.uci;
          break;
        }
      }
    }
    assert.ok(
      matchedUci,
      `${label}: illegal move "${tok}" at ply ${i + 1} in line "${line}" (FEN: ${chess.fen()})`
    );
    assert.ok(chess.moveUci(matchedUci));
  }
}

function assertLegalStartFen(Chess, startFen, label) {
  const chess = new Chess(startFen);
  assert.equal(chess.fen(), startFen, `${label}: startFen round-trip mismatch`);
  const legal = chess.legalMoves();
  assert.ok(legal.length > 0, `${label}: startFen has zero legal moves`);

  // Verify both kings are present on the board (one 'K', one 'k')
  const placement = startFen.split(' ')[0];
  assert.equal((placement.match(/K/g) || []).length, 1, `${label}: startFen must contain exactly 1 White king`);
  assert.equal((placement.match(/k/g) || []).length, 1, `${label}: startFen must contain exactly 1 Black king`);
}

function collectBilingualFields(obj, path = 'root', out = []) {
  if (!obj || typeof obj !== 'object') return out;
  if (Array.isArray(obj)) {
    obj.forEach((item, idx) => collectBilingualFields(item, `${path}[${idx}]`, out));
    return out;
  }
  const keys = Object.keys(obj);
  if (keys.includes('en') || keys.includes('pl')) {
    out.push({ path, en: obj.en, pl: obj.pl });
    return out;
  }
  for (const [k, v] of Object.entries(obj)) {
    collectBilingualFields(v, `${path}.${k}`, out);
  }
  return out;
}

function assertAcyclicDag(sector) {
  const adj = new Map(sector.nodes.map((n) => [n.id, []]));
  for (const e of sector.edges) {
    adj.get(e.from).push(e.to);
  }
  const state = new Map(); // 0=unvisited, 1=visiting, 2=done
  const dfs = (u) => {
    state.set(u, 1);
    for (const v of adj.get(u) || []) {
      assert.notEqual(state.get(v), 1, `Cycle detected in sector "${sector.id}" on edge ${u} -> ${v}`);
      if (!state.get(v)) dfs(v);
    }
    state.set(u, 2);
  };
  for (const n of sector.nodes) {
    if (!state.get(n.id)) dfs(n.id);
  }
}

suite.test('all 4 Sectors (27 bosses, 81 pips) form reachable DAGs with OR-gates and zero unobtainable drops', async () => {
  const { SECTOR_ORDER, SECTORS, computeReachableNodes, isNodeUnlocked, isSectorUnlocked } =
    await importChesscrypt('data/sectors.js');
  const { BOSS_ORDER, BOSSES } = await importChesscrypt('data/bosses.js');
  const { RELIC_ORDER, RELICS } = await importChesscrypt('data/relics.js');
  const { BADGES } = await importChesscrypt('data/badges.js');
  const { COSMETIC_ORDER, COSMETICS } = await importChesscrypt('data/cosmetics.js');
  const { computeCampaignPipsTotal } = await importChesscrypt('campaign/map-view.js');

  assert.deepEqual(SECTOR_ORDER, ['outer_nave', 'ossuary', 'sunken_vault', 'abyssal_sanctum']);
  assert.equal(BOSS_ORDER.length, 27, 'Expected 27 bosses across Sectors I–IV');
  assert.equal(Object.keys(BOSSES).length, 27);

  // Verify unlock chain: mirror_wraith -> echo_of_bone -> drowned_regent
  assert.equal(SECTORS.outer_nave.unlockRequirement, null);
  assert.deepEqual(SECTORS.ossuary.unlockRequirement, { lordSlain: 'mirror_wraith' });
  assert.deepEqual(SECTORS.sunken_vault.unlockRequirement, { lordSlain: 'echo_of_bone' });
  assert.deepEqual(SECTORS.abyssal_sanctum.unlockRequirement, { lordSlain: 'drowned_regent' });
  assert.equal(SECTORS.abyssal_sanctum.nextSectorTeaser, null);

  let totalNodes = 0;
  let flaskShardsDropped = 0;
  let foresightShardsDropped = 0;
  const droppedRelics = new Set(['hourglass']); // starter default
  const droppedCosmetics = new Set(['pieces_classic', 'board_obsidian']); // starter defaults
  const seenBossIds = new Set();
  const mimicBossIds = [];

  for (const sectorId of SECTOR_ORDER) {
    const sector = SECTORS[sectorId];
    assert.ok(sector, `Missing sector ${sectorId}`);
    assert.equal(sector.backdropImg, null, `Sector ${sectorId} backdropImg must remain null (art-swappable)`);
    assertAcyclicDag(sector);

    const nodeIds = new Set(sector.nodes.map((n) => n.id));
    totalNodes += sector.nodes.length;
    assert.ok(nodeIds.has(sector.lordNodeId), `Sector ${sectorId} lordNodeId not in nodes`);

    for (const startId of sector.startingNodes) {
      assert.ok(nodeIds.has(startId), `Starting node ${startId} not in sector ${sectorId}`);
    }

    const reachable = computeReachableNodes(sectorId);
    for (const node of sector.nodes) {
      assert.ok(reachable.has(node.id), `Unreachable node "${node.id}" in sector "${sectorId}"`);
      const boss = BOSSES[node.id];
      assert.ok(boss, `Node "${node.id}" has no entry in data/bosses.js`);
      assert.equal(boss.sectorId, sectorId);
      assert.equal(seenBossIds.has(node.id), false, `Duplicate boss node "${node.id}" across sectors`);
      seenBossIds.add(node.id);

      if (boss.isMimic || boss.aiMode === 'mimic') {
        mimicBossIds.push(boss.id);
      }

      // High-Elo blunderFilterCp calibration rules: null for <= 1600, positive for >= 1650
      if (boss.elo >= 1650) {
        assert.ok(
          Number.isFinite(boss.blunderFilterCp) && boss.blunderFilterCp >= 100 && boss.blunderFilterCp <= 200,
          `Pinnacle boss "${boss.id}" (${boss.elo} Elo) must define blunderFilterCp in [100, 200]`
        );
      } else {
        assert.equal(
          boss.blunderFilterCp,
          null,
          `Boss "${boss.id}" (${boss.elo} Elo <= 1600) must keep blunderFilterCp: null`
        );
      }

      // Boss Loot Card Hygiene: zero badgeId on any boss across Sectors I–IV
      const slay = boss.rewards?.slay || {};
      assert.equal(slay.badgeId, undefined, `Boss "${node.id}" must not attach badgeId to rewards.slay`);

      if (slay.relicId) {
        assert.ok(RELICS[slay.relicId], `Boss "${node.id}" references missing relic "${slay.relicId}"`);
        droppedRelics.add(slay.relicId);
      }
      if (slay.cosmeticId) {
        assert.ok(COSMETICS[slay.cosmeticId], `Boss "${node.id}" references missing cosmetic "${slay.cosmeticId}"`);
        droppedCosmetics.add(slay.cosmeticId);
      }
      if (slay.flaskShard) flaskShardsDropped += slay.flaskShard;
      if (slay.foresightShard) foresightShardsDropped += slay.foresightShard;
    }

    for (const edge of sector.edges) {
      assert.ok(nodeIds.has(edge.from), `Edge from "${edge.from}" missing in ${sectorId}`);
      assert.ok(nodeIds.has(edge.to), `Edge to "${edge.to}" missing in ${sectorId}`);
      assert.notEqual(edge.from, edge.to, `Self-loop on "${edge.from}"`);
    }
  }

  assert.equal(totalNodes, 27, 'Total nodes across all 4 sectors must equal 27');
  assert.equal(totalNodes * 3, 81, 'Total completion pips must equal 81');
  assert.equal(seenBossIds.size, 27);

  // Zero unobtainable relics or cosmetics across the 4-Sector campaign!
  assert.deepEqual([...droppedRelics].sort(), [...RELIC_ORDER].sort(), 'Every Relic & Cursed Seal must be obtainable');
  assert.deepEqual([...droppedCosmetics].sort(), [...COSMETIC_ORDER].sort(), 'Every Fashion Souls cosmetic must be obtainable');

  // Locked Shard progression caps: Hourglass 1 + 3 = 4, Foresight 1 + 2 = 3
  assert.equal(1 + flaskShardsDropped, 4, 'Hourglass shards must sum to cap 4 (1 base + 3 drops)');
  assert.equal(1 + foresightShardsDropped, 3, 'Foresight shards must sum to cap 3 (1 base + 2 drops)');

  // Locked Mimic & Curated Lord rules
  assert.deepEqual([...mimicBossIds].sort(), ['drowned_doppelganger', 'mirror_wraith']);
  assert.equal(BOSSES.echo_of_bone.isMimic, false, 'Sector II Lord must be pure curated');
  assert.equal(BOSSES.drowned_regent.isMimic, false, 'Sector III Lord must be pure curated');
  assert.equal(BOSSES.abyssal_sovereign.isMimic, false, 'Sector IV Lord must be pure curated');
  assert.equal(BOSSES.obsidian_matriarch.rewards.slay.relicId, 'iron_vow', 'iron_vow must sit on main-spine obsidian_matriarch');

  // Verify OR-gate convergence across Sectors I–IV
  assert.equal(isNodeUnlocked('outer_nave', 'cathedral_bishop', ['hollow_pawn', 'crypt_knight'], {}), false);
  assert.equal(isNodeUnlocked('outer_nave', 'cathedral_bishop', [], { hollow_pawn: { slain: true } }), true);
  assert.equal(isNodeUnlocked('outer_nave', 'cathedral_bishop', [], { crypt_knight: { slain: true } }), true);
  assert.equal(isNodeUnlocked('outer_nave', 'choir_inquisitor', [], { iron_rook: { slain: true } }), true);
  assert.equal(isNodeUnlocked('outer_nave', 'mirror_wraith', [], { choir_inquisitor: { slain: true } }), true);

  // Sector II OR-gate (single base gate bone_sentry -> grave_lancer / relic_keeper -> ossuary_executioner -> echo_of_bone)
  const s2Unlocked = { mirror_wraith: { slain: true } };
  assert.equal(isSectorUnlocked('ossuary', { nodeMastery: {} }), false);
  assert.equal(isSectorUnlocked('ossuary', { nodeMastery: s2Unlocked }), true);
  assert.equal(isNodeUnlocked('ossuary', 'bone_sentry', [], s2Unlocked), true);
  assert.equal(isNodeUnlocked('ossuary', 'ossuary_executioner', [], s2Unlocked), false);
  assert.equal(isNodeUnlocked('ossuary', 'ossuary_executioner', [], { ...s2Unlocked, grave_lancer: { slain: true } }), true);
  assert.equal(isNodeUnlocked('ossuary', 'ossuary_executioner', [], { ...s2Unlocked, relic_keeper: { slain: true } }), true);
  assert.equal(isNodeUnlocked('ossuary', 'echo_of_bone', [], { ...s2Unlocked, pale_tactician: { slain: true } }), true);

  // Sector III OR-gate
  const s3Unlocked = { ...s2Unlocked, echo_of_bone: { slain: true } };
  assert.equal(isSectorUnlocked('sunken_vault', { nodeMastery: s2Unlocked }), false);
  assert.equal(isSectorUnlocked('sunken_vault', { nodeMastery: s3Unlocked }), true);
  assert.equal(isNodeUnlocked('sunken_vault', 'vault_arbiter', [], { ...s3Unlocked, tide_warden: { slain: true } }), true);
  assert.equal(isNodeUnlocked('sunken_vault', 'vault_arbiter', [], { ...s3Unlocked, gilded_corsair: { slain: true } }), true);
  assert.equal(isNodeUnlocked('sunken_vault', 'drowned_regent', [], { ...s3Unlocked, drowned_doppelganger: { slain: true } }), true);

  // Sector IV OR-gate
  const s4Unlocked = { ...s3Unlocked, drowned_regent: { slain: true } };
  assert.equal(isSectorUnlocked('abyssal_sanctum', { nodeMastery: s3Unlocked }), false);
  assert.equal(isSectorUnlocked('abyssal_sanctum', { nodeMastery: s4Unlocked }), true);
  assert.equal(isNodeUnlocked('abyssal_sanctum', 'obsidian_matriarch', [], { ...s4Unlocked, ashen_paladin: { slain: true } }), true);
  assert.equal(isNodeUnlocked('abyssal_sanctum', 'obsidian_matriarch', [], { ...s4Unlocked, eclipse_knight: { slain: true } }), true);
  assert.equal(isNodeUnlocked('abyssal_sanctum', 'abyssal_sovereign', [], { ...s4Unlocked, obsidian_matriarch: { slain: true } }), false);
  assert.equal(isNodeUnlocked('abyssal_sanctum', 'abyssal_sovereign', [], { ...s4Unlocked, crimson_archon: { slain: true } }), true);

  // Campaign Mastery pip counter across all 4 Sectors (81 max)
  const fullMastery = {};
  for (const id of BOSS_ORDER) {
    fullMastery[id] = { slain: true, shadow: true, pure: true, firstClearColor: 'w' };
  }
  assert.deepEqual(computeCampaignPipsTotal({ nodeMastery: fullMastery }), {
    earned: 81,
    total: 81,
    lordsSlain: 4,
    allLordsSlain: true
  });
  assert.deepEqual(computeCampaignPipsTotal({ nodeMastery: {} }), {
    earned: 0,
    total: 81,
    lordsSlain: 0,
    allLordsSlain: false
  });
});

suite.test('all { en, pl } copy fields are non-empty, contain zero "Królowa", and obey <= 12-word lore budget', async () => {
  const { SECTORS } = await importChesscrypt('data/sectors.js');
  const { BOSSES } = await importChesscrypt('data/bosses.js');
  const { RELICS } = await importChesscrypt('data/relics.js');
  const { BADGES } = await importChesscrypt('data/badges.js');
  const { COSMETICS, BOARD_AURAS } = await importChesscrypt('data/cosmetics.js');

  const pairs = [
    ...collectBilingualFields(SECTORS, 'SECTORS'),
    ...collectBilingualFields(BOSSES, 'BOSSES'),
    ...collectBilingualFields(RELICS, 'RELICS'),
    ...collectBilingualFields(BADGES, 'BADGES'),
    ...collectBilingualFields(COSMETICS, 'COSMETICS'),
    ...collectBilingualFields(BOARD_AURAS, 'BOARD_AURAS')
  ];
  assert.ok(pairs.length >= 160, `Expected >= 160 bilingual fields across 4 Sectors, found ${pairs.length}`);

  const forbiddenQueenRe = /królow[aąeęo]/i;
  for (const entry of pairs) {
    assert.equal(typeof entry.en, 'string', `${entry.path}.en must be a string`);
    assert.equal(typeof entry.pl, 'string', `${entry.path}.pl must be a string`);
    assert.ok(entry.en.trim().length > 0, `${entry.path}.en must be non-empty`);
    assert.ok(entry.pl.trim().length > 0, `${entry.path}.pl must be non-empty`);
    assert.equal(forbiddenQueenRe.test(entry.pl), false, `${entry.path}.pl contains forbidden "Królowa"`);
  }

  // <= 12-word lore budget sanity check on boss introLines, Relic shortDescs, and Badge descs
  for (const [bossId, boss] of Object.entries(BOSSES)) {
    assert.ok(
      countLoreWords(boss.introLine.en) <= 12,
      `BOSSES.${bossId}.introLine.en exceeds 12 words (${countLoreWords(boss.introLine.en)}): "${boss.introLine.en}"`
    );
    assert.ok(
      countLoreWords(boss.introLine.pl) <= 12,
      `BOSSES.${bossId}.introLine.pl exceeds 12 words (${countLoreWords(boss.introLine.pl)}): "${boss.introLine.pl}"`
    );
  }
  for (const [relicId, relic] of Object.entries(RELICS)) {
    assert.ok(
      countLoreWords(relic.shortDesc.en) <= 12,
      `RELICS.${relicId}.shortDesc.en exceeds 12 words`
    );
    assert.ok(
      countLoreWords(relic.shortDesc.pl) <= 12,
      `RELICS.${relicId}.shortDesc.pl exceeds 12 words`
    );
  }
  for (const [badgeId, badge] of Object.entries(BADGES)) {
    assert.ok(
      countLoreWords(badge.desc.en) <= 12,
      `BADGES.${badgeId}.desc.en exceeds 12 words (${countLoreWords(badge.desc.en)}): "${badge.desc.en}"`
    );
    assert.ok(
      countLoreWords(badge.desc.pl) <= 12,
      `BADGES.${badgeId}.desc.pl exceeds 12 words (${countLoreWords(badge.desc.pl)}): "${badge.desc.pl}"`
    );
  }

  // Also scan raw Polish strings in i18n.js, data/*.js, and campaign/*.js
  const filesToScan = [
    'i18n.js',
    'data/sectors.js',
    'data/bosses.js',
    'data/relics.js',
    'data/badges.js',
    'data/cosmetics.js',
    'campaign/habit-profiler.js',
    'campaign/map-view.js',
    'campaign/loadout-ui.js',
    'campaign/trophies-ui.js'
  ];
  for (const rel of filesToScan) {
    const src = readFileSync(join(CHESSCRYPT_DIR, rel), 'utf8');
    assert.equal(forbiddenQueenRe.test(src), false, `Forbidden "Królowa" found in ${rel}`);
  }
});

suite.test('every openingBook line & startFen in data/bosses.js and habit-profiler.js is 100% legal FIDE chess', async () => {
  const { Chess } = await importChesscrypt('chess.js');
  const { BOSSES } = await importChesscrypt('data/bosses.js');
  const { buildMimicCounterPlan } = await importChesscrypt('campaign/habit-profiler.js');

  let checkedBookLines = 0;
  let checkedStartFens = 0;

  // 1. Every boss openingBook (or curated legal startFen with openingBook: []) in data/bosses.js
  for (const [bossId, boss] of Object.entries(BOSSES)) {
    assert.ok(Array.isArray(boss.openingBook), `${bossId} openingBook must be an array`);
    if (typeof boss.startFen === 'string' && boss.startFen.trim().length > 0) {
      assertLegalStartFen(Chess, boss.startFen.trim(), `BOSSES.${bossId}`);
      checkedStartFens++;
      for (const line of boss.openingBook) {
        assertLegalOpeningLine(Chess, line, `BOSSES.${bossId}`);
        checkedBookLines++;
      }
    } else {
      assert.ok(boss.openingBook.length >= 4, `${bossId} without startFen must provide >= 4 openingBook lines`);
      for (const line of boss.openingBook) {
        assertLegalOpeningLine(Chess, line, `BOSSES.${bossId}`);
        checkedBookLines++;
      }
    }
  }

  assert.equal(checkedStartFens, 2, 'Expected exactly 2 curated startFen Side Crypts (drowned_endgame & void_gambit)');
  assert.ok(checkedBookLines >= 100, `Expected >= 100 boss opening lines across 25 book bosses, checked ${checkedBookLines}`);

  let checkedCount = checkedBookLines;

  // 2. Every Mimic counter-plan emitted by buildMimicCounterPlan (all habits & favorite openings)
  const testProfiles = [
    { label: 'insufficient', profile: { games: 1 } },
    { label: 'kingside_castler', profile: { games: 6, castleSide: { k: 5, q: 0, none: 1 }, avgCastleMove: 6 } },
    { label: 'queenside_castler', profile: { games: 6, castleSide: { k: 0, q: 4, none: 2 }, avgCastleMove: 9 } },
    { label: 'early_queen_trader', profile: { games: 6, earlyQueenTradeRate: 0.7, castleSide: { k: 1, q: 0, none: 5 } } },
    { label: 'capture_aggressor', profile: { games: 6, captureAggressionRate: 0.45, castleSide: { k: 1, q: 0, none: 5 } } },
    { label: 'balanced', profile: { games: 6, castleSide: { k: 1, q: 1, none: 4 }, earlyQueenTradeRate: 0, captureAggressionRate: 0.1 } }
  ];

  for (const opening of ['e4 e5 Nf3 Nc6', 'd4 d5 c4 e6', 'Nf3 d5 g3 Nf6', 'c4 e5 Nc3 Nf6', 'e4 c5 Nf3 d6', 'e4 e6 d4 d5', 'e4 c6 d4 d5', 'd4 Nf6 c4 g6', 'e4 d5 exd5 Qxd5']) {
    testProfiles.push({
      label: `fav(${opening})`,
      profile: {
        games: 4,
        openingsW: { [opening]: 4 },
        openingsB: { [opening]: 4 },
        castleSide: { k: 0, q: 0, none: 4 }
      }
    });
  }

  for (const { label, profile } of testProfiles) {
    for (const color of ['w', 'b']) {
      const plan = buildMimicCounterPlan(profile, color, 'en');
      assert.ok(Array.isArray(plan.openingCounterBook) && plan.openingCounterBook.length > 0);
      for (const line of plan.openingCounterBook) {
        assertLegalOpeningLine(Chess, line, `habit-profiler:${label}:${color}`);
        checkedCount++;
      }
    }
  }

  // 3. Strict static sweep of every *_BOOK* array & buildOpeningCounterLines return array
  const profilerSrc = readFileSync(join(CHESSCRYPT_DIR, 'campaign/habit-profiler.js'), 'utf8');
  let staticBookLines = 0;

  const checkStringLiteralsInArray = (arrayBody, label) => {
    for (const qm of arrayBody.matchAll(/(['"])([^'"\n]+)\1/g)) {
      assertLegalOpeningLine(Chess, qm[2], label);
      staticBookLines++;
      checkedCount++;
    }
  };

  for (const m of profilerSrc.matchAll(/const\s+([A-Z0-9_]*BOOK[A-Z0-9_]*)\s*=\s*Object\.freeze\(\s*\[([\s\S]*?)\]\s*\)/g)) {
    checkStringLiteralsInArray(m[2], `habit-profiler.js:${m[1]}`);
  }

  const counterFnMatch = profilerSrc.match(/function\s+buildOpeningCounterLines\b[\s\S]*?\n\}/);
  assert.ok(counterFnMatch, 'Expected buildOpeningCounterLines() in campaign/habit-profiler.js');
  for (const m of counterFnMatch[0].matchAll(/return\s*\[([\s\S]*?)\]/g)) {
    if (m[1].includes('...')) continue;
    checkStringLiteralsInArray(m[1], 'habit-profiler.js:buildOpeningCounterLines');
  }

  assert.ok(staticBookLines >= 50, `Expected >= 50 static book lines in habit-profiler.js, checked ${staticBookLines}`);
  assert.ok(checkedCount >= 180, `Expected >= 180 legal book checks, ran ${checkedCount}`);
});

suite.test('multi-sector unlockRequirement gating & active-run sector auto-selection', async () => {
  const { isSectorUnlocked, isNodeUnlocked, resolveActiveSectorId } = await importChesscrypt('data/sectors.js');

  // Locked before lord slain (using real 4-sector registry!)
  assert.equal(isSectorUnlocked('outer_nave', {}), true);
  assert.equal(isSectorUnlocked('ossuary', { nodeMastery: {} }), false);
  assert.equal(
    isSectorUnlocked('ossuary', { nodeMastery: { mirror_wraith: { slain: true } } }),
    true
  );

  // isNodeUnlocked MUST enforce isSectorUnlocked even for startingNodes / unlockedNodes
  assert.equal(
    isNodeUnlocked('ossuary', 'bone_sentry', ['bone_sentry'], {}),
    false,
    'Starting node in a locked sector must NOT be considered unlocked'
  );
  assert.equal(
    isNodeUnlocked('ossuary', 'bone_sentry', [], { mirror_wraith: { slain: true } }),
    true,
    'Starting node unlocks once sector unlockRequirement is satisfied'
  );
  assert.equal(
    isNodeUnlocked('unknown_sector', 'hollow_pawn', ['hollow_pawn'], {}),
    false,
    'Unknown sectorId must return false instead of falling back to outer_nave'
  );

  // resolveActiveSectorId refuses locked lastSectorId, auto-selects activeCryptRun.sectorId when
  // requestedSectorId is null, and preserves explicit requestedSectorId on in-place map re-renders
  assert.equal(
    resolveActiveSectorId({ lastSectorId: 'ossuary', nodeMastery: {} }),
    'outer_nave'
  );
  assert.equal(
    resolveActiveSectorId({
      lastSectorId: 'outer_nave',
      activeCryptRun: { sectorId: 'ossuary', nodeId: 'bone_sentry' },
      nodeMastery: { mirror_wraith: { slain: true } }
    }),
    'ossuary',
    'Active run sector must be auto-selected when returning to map'
  );
  assert.equal(
    resolveActiveSectorId(
      {
        lastSectorId: 'outer_nave',
        activeCryptRun: { sectorId: 'ossuary', nodeId: 'bone_sentry' },
        nodeMastery: { mirror_wraith: { slain: true } }
      },
      { requestedSectorId: 'outer_nave' }
    ),
    'outer_nave',
    'Explicit requestedSectorId must keep the currently viewed sector on in-place map re-renders'
  );
});

export const run = suite.run;
if (isMainModule(import.meta.url)) {
  await runStandalone(suite);
}
