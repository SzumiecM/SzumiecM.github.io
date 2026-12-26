/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Tier 1 Logic Suite: Sector Graph Integrity, Bilingual Copy & FIDE Book Legality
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

suite.test('all Sector nodes are reachable from startingNodes with zero broken IDs', async () => {
  const { SECTOR_ORDER, SECTORS, computeReachableNodes, isNodeUnlocked } =
    await importChesscrypt('data/sectors.js');
  const { BOSSES } = await importChesscrypt('data/bosses.js');
  const { RELICS } = await importChesscrypt('data/relics.js');
  const { BADGES } = await importChesscrypt('data/badges.js');
  const { COSMETICS } = await importChesscrypt('data/cosmetics.js');

  assert.ok(SECTOR_ORDER.length >= 1);

  for (const sectorId of SECTOR_ORDER) {
    const sector = SECTORS[sectorId];
    assert.ok(sector, `Missing sector ${sectorId}`);

    const nodeIds = new Set(sector.nodes.map((n) => n.id));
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

      const slay = boss.rewards?.slay || {};
      if (slay.relicId) {
        assert.ok(RELICS[slay.relicId], `Boss "${node.id}" references missing relic "${slay.relicId}"`);
      }
      if (slay.badgeId) {
        assert.ok(BADGES[slay.badgeId], `Boss "${node.id}" references missing badge "${slay.badgeId}"`);
      }
      if (slay.cosmeticId) {
        assert.ok(COSMETICS[slay.cosmeticId], `Boss "${node.id}" references missing cosmetic "${slay.cosmeticId}"`);
      }
    }

    for (const edge of sector.edges) {
      assert.ok(nodeIds.has(edge.from), `Edge from "${edge.from}" missing in ${sectorId}`);
      assert.ok(nodeIds.has(edge.to), `Edge to "${edge.to}" missing in ${sectorId}`);
      assert.notEqual(edge.from, edge.to, `Self-loop on "${edge.from}"`);
    }
  }

  // Verify Sector I OR-gate convergence rules
  assert.equal(isNodeUnlocked('outer_nave', 'cathedral_bishop', ['hollow_pawn', 'crypt_knight'], {}), false);
  assert.equal(
    isNodeUnlocked('outer_nave', 'cathedral_bishop', [], { hollow_pawn: { slain: true } }),
    true
  );
  assert.equal(
    isNodeUnlocked('outer_nave', 'cathedral_bishop', [], { crypt_knight: { slain: true } }),
    true
  );
  assert.equal(
    isNodeUnlocked('outer_nave', 'choir_inquisitor', [], { iron_rook: { slain: true } }),
    true
  );
  assert.equal(
    isNodeUnlocked('outer_nave', 'mirror_wraith', [], { iron_rook: { slain: true } }),
    false
  );
  assert.equal(
    isNodeUnlocked('outer_nave', 'mirror_wraith', [], { choir_inquisitor: { slain: true } }),
    true
  );
});

suite.test('all { en, pl } copy fields are non-empty and contain zero "Królowa"', async () => {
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
  assert.ok(pairs.length >= 40, `Expected >= 40 bilingual fields, found ${pairs.length}`);

  const forbiddenQueenRe = /królow[aąeęo]/i;
  for (const entry of pairs) {
    assert.equal(typeof entry.en, 'string', `${entry.path}.en must be a string`);
    assert.equal(typeof entry.pl, 'string', `${entry.path}.pl must be a string`);
    assert.ok(entry.en.trim().length > 0, `${entry.path}.en must be non-empty`);
    assert.ok(entry.pl.trim().length > 0, `${entry.path}.pl must be non-empty`);
    assert.equal(forbiddenQueenRe.test(entry.pl), false, `${entry.path}.pl contains forbidden "Królowa"`);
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

suite.test('every openingBook line in data/bosses.js and campaign/habit-profiler.js is 100% legal FIDE chess', async () => {
  const { Chess } = await importChesscrypt('chess.js');
  const { BOSSES } = await importChesscrypt('data/bosses.js');
  const { buildMimicCounterPlan } = await importChesscrypt('campaign/habit-profiler.js');

  let checkedCount = 0;

  // 1. Every boss openingBook in data/bosses.js
  for (const [bossId, boss] of Object.entries(BOSSES)) {
    assert.ok(Array.isArray(boss.openingBook) && boss.openingBook.length > 0, `${bossId} missing openingBook`);
    for (const line of boss.openingBook) {
      assertLegalOpeningLine(Chess, line, `BOSSES.${bossId}`);
      checkedCount++;
    }
  }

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
  //    in campaign/habit-profiler.js (supports both ' and " quotes; never skips malformed tokens).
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
    if (m[1].includes('...')) continue; // spread of already-checked *_BOOK constant
    checkStringLiteralsInArray(m[1], 'habit-profiler.js:buildOpeningCounterLines');
  }

  assert.ok(staticBookLines >= 50, `Expected >= 50 static book lines in habit-profiler.js, checked ${staticBookLines}`);
  assert.ok(checkedCount >= 80, `Expected >= 80 legal book checks, ran ${checkedCount}`);
});

suite.test('multi-sector unlockRequirement gating, active-run sector auto-selection & boss loot hygiene', async () => {
  const { isSectorUnlocked, isNodeUnlocked, resolveActiveSectorId } = await importChesscrypt('data/sectors.js');
  const { BOSSES } = await importChesscrypt('data/bosses.js');

  const mockSectors = {
    outer_nave: {
      id: 'outer_nave',
      unlockRequirement: null,
      startingNodes: ['hollow_pawn'],
      nodes: [{ id: 'hollow_pawn' }],
      edges: []
    },
    ossuary: {
      id: 'ossuary',
      unlockRequirement: { lordSlain: 'mirror_wraith' },
      startingNodes: ['bone_sentry'],
      nodes: [{ id: 'bone_sentry' }, { id: 'echo_of_bone' }],
      edges: [{ from: 'bone_sentry', to: 'echo_of_bone' }]
    },
    sunken_vault: {
      id: 'sunken_vault',
      unlockRequirement: { lordSlain: 'echo_of_bone' },
      startingNodes: ['vault_guard'],
      nodes: [{ id: 'vault_guard' }],
      edges: []
    }
  };
  const order = ['outer_nave', 'ossuary', 'sunken_vault'];

  // Locked before lord slain
  assert.equal(isSectorUnlocked('outer_nave', {}, mockSectors), true);
  assert.equal(isSectorUnlocked('ossuary', { nodeMastery: {} }, mockSectors), false);
  assert.equal(
    isSectorUnlocked('ossuary', { nodeMastery: { mirror_wraith: { slain: true } } }, mockSectors),
    true
  );

  // isNodeUnlocked MUST enforce isSectorUnlocked even for startingNodes / unlockedNodes
  assert.equal(
    isNodeUnlocked('ossuary', 'bone_sentry', ['bone_sentry'], {}, mockSectors),
    false,
    'Starting node in a locked sector must NOT be considered unlocked'
  );
  assert.equal(
    isNodeUnlocked('ossuary', 'bone_sentry', [], { mirror_wraith: { slain: true } }, mockSectors),
    true,
    'Starting node unlocks once sector unlockRequirement is satisfied'
  );
  assert.equal(
    isNodeUnlocked('unknown_sector', 'hollow_pawn', ['hollow_pawn'], {}, mockSectors),
    false,
    'Unknown sectorId must return false instead of falling back to outer_nave'
  );

  // resolveActiveSectorId refuses locked lastSectorId, auto-selects activeCryptRun.sectorId when
  // requestedSectorId is null, and preserves explicit requestedSectorId on in-place map re-renders
  assert.equal(
    resolveActiveSectorId(
      { lastSectorId: 'ossuary', nodeMastery: {} },
      { sectorsMap: mockSectors, sectorOrder: order }
    ),
    'outer_nave'
  );
  assert.equal(
    resolveActiveSectorId(
      {
        lastSectorId: 'outer_nave',
        activeCryptRun: { sectorId: 'ossuary', nodeId: 'bone_sentry' },
        nodeMastery: { mirror_wraith: { slain: true } }
      },
      { sectorsMap: mockSectors, sectorOrder: order }
    ),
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
      { requestedSectorId: 'outer_nave', sectorsMap: mockSectors, sectorOrder: order }
    ),
    'outer_nave',
    'Explicit requestedSectorId must keep the currently viewed sector on in-place map re-renders'
  );

  // Boss loot card hygiene: mirror_wraith must NOT carry badgeId in rewards.slay
  assert.equal(BOSSES.mirror_wraith.rewards?.slay?.badgeId, undefined);
});

export const run = suite.run;
if (isMainModule(import.meta.url)) {
  await runStandalone(suite);
}
