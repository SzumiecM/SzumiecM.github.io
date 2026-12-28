/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Tier 1 Logic Suite: Opening Grimoire of Stances & Wards
 *
 * Verifies:
 *  - All 12 scrolls exist (4 White Stances, 4 Black Defenses, 4 Gambit Wards)
 *  - Every SAN move sequence plays legally from START_FEN to its exact `startFen`
 *    with `chess.turn === scroll.side` and `-` en-passant
 *  - Both `planArrow` and `trapArrow` are 100% legal moves for `scroll.side` on `startFen`
 *  - Every boss ID in `unlockBossIds` and `relatedBossIds` exists in `BOSSES`
 *  - Starter (3), attempt-unlock, slay-unlock, and `getScrollsForBoss()` predicates
 *  - Zero `Królowa` anywhere in `grimoire.js` / `i18n.js` new strings, and every
 *    `flavor`/`goal`/`trap`/`plan` line is <= 12 words in both `en` and `pl`
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  CHESSCRYPT_DIR,
  createSuite,
  importChesscrypt,
  isMainModule,
  runStandalone
} from './_esm-loader.mjs';

const suite = createSuite('grimoire');

function normalizeSan(tok) {
  return String(tok || '')
    .trim()
    .replace(/0-0-0/g, 'O-O-O')
    .replace(/0-0/g, 'O-O')
    .replace(/[+#!?]+$/g, '');
}

function countWords(str) {
  return String(str || '')
    .trim()
    .split(/\s+/)
    .filter((tok) => tok && !/^[-—–]+$/.test(tok))
    .length;
}

suite.test('all 12 scrolls exist in canonical 4/4/4 cookbook split across 3 tabs', async () => {
  const {
    GRIMOIRE_TABS,
    GRIMOIRE_ORDER,
    GRIMOIRE_SCROLLS,
    getGrimoireScroll
  } = await importChesscrypt('data/grimoire.js');

  assert.equal(GRIMOIRE_TABS.length, 3, 'Expected exactly 3 Grimoire category tabs');
  assert.deepEqual(
    GRIMOIRE_TABS.map((tab) => tab.id),
    ['white', 'black', 'wards']
  );

  assert.equal(GRIMOIRE_ORDER.length, 12, 'Expected exactly 12 Grimoire scrolls');
  assert.equal(new Set(GRIMOIRE_ORDER).size, 12, 'GRIMOIRE_ORDER must contain unique IDs');
  assert.deepEqual(
    Object.keys(GRIMOIRE_SCROLLS).sort(),
    [...GRIMOIRE_ORDER].sort(),
    'GRIMOIRE_SCROLLS keys must match GRIMOIRE_ORDER 1:1'
  );

  const byTab = { white: 0, black: 0, wards: 0 };
  for (const id of GRIMOIRE_ORDER) {
    const scroll = getGrimoireScroll(id);
    assert.ok(scroll, `Missing scroll ${id}`);
    assert.equal(scroll.id, id);
    assert.ok(scroll.tab in byTab, `Invalid tab "${scroll.tab}" on ${id}`);
    byTab[scroll.tab]++;
    assert.ok(scroll.side === 'w' || scroll.side === 'b', `Invalid side on ${id}`);
  }

  assert.deepEqual(byTab, { white: 4, black: 4, wards: 4 });
  assert.equal(getGrimoireScroll('nonexistent_scroll'), null);
  assert.equal(getGrimoireScroll(''), null);
});

suite.test('every SAN line reaches its exact startFen with matching turn, and both arrows are legal', async () => {
  const { Chess, START_FEN } = await importChesscrypt('chess.js');
  const { GRIMOIRE_ORDER, GRIMOIRE_SCROLLS } = await importChesscrypt('data/grimoire.js');

  for (const id of GRIMOIRE_ORDER) {
    const scroll = GRIMOIRE_SCROLLS[id];
    assert.ok(Array.isArray(scroll.moves) && scroll.moves.length >= 5 && scroll.moves.length <= 8,
      `${id}: expected 5..8 SAN plies, got ${scroll.moves?.length}`);

    const chess = new Chess(START_FEN);
    for (let i = 0; i < scroll.moves.length; i++) {
      const targetSan = normalizeSan(scroll.moves[i]);
      const legal = chess.legalMoves();
      const match = legal.find((m) => normalizeSan(chess.uciToSan(m.uci)) === targetSan);
      assert.ok(
        match,
        `${id}: illegal SAN "${scroll.moves[i]}" at ply ${i + 1} (FEN: ${chess.fen()})`
      );
      assert.ok(chess.moveUci(match.uci), `${id}: moveUci failed for ${match.uci}`);
    }

    assert.equal(
      chess.fen(),
      scroll.startFen,
      `${id}: replayed FEN mismatch`
    );
    assert.equal(
      chess.turn,
      scroll.side,
      `${id}: expected turn "${scroll.side}" on startFen, got "${chess.turn}"`
    );
    assert.equal(
      scroll.startFen.split(/\s+/)[3],
      '-',
      `${id}: startFen en-passant field must be "-"`
    );

    // Verify both planArrow (gold) and trapArrow (red) are 100% legal moves for scroll.side
    const legalUcis = new Set(chess.legalMoves().map((m) => m.uci));
    const planUci = `${scroll.planArrow.from}${scroll.planArrow.to}`;
    const trapUci = `${scroll.trapArrow.from}${scroll.trapArrow.to}`;
    assert.notEqual(planUci, trapUci, `${id}: planArrow and trapArrow must be distinct`);
    assert.ok(
      legalUcis.has(planUci),
      `${id}: planArrow ${planUci} is NOT a legal move for ${scroll.side} on ${scroll.startFen}`
    );
    assert.ok(
      legalUcis.has(trapUci),
      `${id}: trapArrow ${trapUci} is NOT a legal move for ${scroll.side} on ${scroll.startFen}`
    );
  }
});

suite.test('every boss ID in unlockBossIds and relatedBossIds exists in BOSSES', async () => {
  const { BOSSES } = await importChesscrypt('data/bosses.js');
  const { GRIMOIRE_ORDER, GRIMOIRE_SCROLLS } = await importChesscrypt('data/grimoire.js');

  for (const id of GRIMOIRE_ORDER) {
    const scroll = GRIMOIRE_SCROLLS[id];
    if (scroll.unlockBossIds !== 'starter') {
      assert.ok(
        Array.isArray(scroll.unlockBossIds) && scroll.unlockBossIds.length >= 1,
        `${id}: non-starter scroll must define non-empty unlockBossIds array`
      );
      for (const bossId of scroll.unlockBossIds) {
        assert.ok(BOSSES[bossId], `${id}: unknown unlockBossIds entry "${bossId}"`);
      }
    }
    if (Array.isArray(scroll.relatedBossIds)) {
      for (const bossId of scroll.relatedBossIds) {
        assert.ok(BOSSES[bossId], `${id}: unknown relatedBossIds entry "${bossId}"`);
      }
    }
  }
});

suite.test('even 3 -> 6 -> 12 unlock curve: every boss unlocks <= 1 scroll, Sector I = 6, Sector I+II = 12', async () => {
  const { SECTORS } = await importChesscrypt('data/sectors.js');
  const {
    GRIMOIRE_ORDER,
    GRIMOIRE_SCROLLS,
    isScrollUnlocked
  } = await importChesscrypt('data/grimoire.js');

  // Every boss unlocks at most 1 scroll
  const unlocksByBoss = new Map();
  for (const id of GRIMOIRE_ORDER) {
    const scroll = GRIMOIRE_SCROLLS[id];
    if (scroll.unlockBossIds === 'starter') continue;
    for (const bossId of scroll.unlockBossIds) {
      unlocksByBoss.set(bossId, (unlocksByBoss.get(bossId) || 0) + 1);
    }
  }
  for (const [bossId, count] of unlocksByBoss.entries()) {
    assert.ok(
      count <= 1,
      `Boss "${bossId}" unlocks ${count} scrolls (must be <= 1 for an even curve)`
    );
  }

  // Fresh save: 3 starters
  const freshCount = GRIMOIRE_ORDER.filter((id) => isScrollUnlocked(id, { nodeMastery: {} })).length;
  assert.equal(freshCount, 3, 'Fresh save must have exactly 3 starter scrolls');

  // All Sector I bosses attempted -> 6 scrolls total
  const sector1Mastery = {};
  for (const node of SECTORS.outer_nave.nodes) {
    sector1Mastery[node.id] = { attempts: 1, slain: false };
  }
  const sector1Count = GRIMOIRE_ORDER.filter((id) =>
    isScrollUnlocked(id, { nodeMastery: sector1Mastery })
  ).length;
  assert.equal(sector1Count, 6, 'Sector I must unlock exactly 3 additional scrolls (total 6/12)');

  // All Sector I + non-lord Sector II Ossuary bosses attempted -> 12/12 scrolls
  const sector12Mastery = { ...sector1Mastery };
  for (const node of SECTORS.ossuary.nodes) {
    if (node.id === SECTORS.ossuary.lordNodeId) continue;
    sector12Mastery[node.id] = { attempts: 1, slain: false };
  }
  const sector12Count = GRIMOIRE_ORDER.filter((id) =>
    isScrollUnlocked(id, { nodeMastery: sector12Mastery })
  ).length;
  assert.equal(sector12Count, 12, 'Sector I + non-lord Sector II bosses must unlock all 12/12 scrolls');
});

suite.test('starter (3), attempt-unlock, slay-unlock, and getScrollsForBoss() predicates work cleanly', async () => {
  const {
    GRIMOIRE_ORDER,
    isScrollUnlocked,
    getScrollsForBoss
  } = await importChesscrypt('data/grimoire.js');

  const freshState = { nodeMastery: {} };
  const starterUnlocked = GRIMOIRE_ORDER.filter((id) => isScrollUnlocked(id, freshState));
  assert.deepEqual(
    starterUnlocked,
    ['italian_stance', 'caro_kann', 'ward_early_queen'],
    'Exactly 3 starter scrolls (1 per tab) must be unlocked on a fresh save'
  );
  assert.equal(isScrollUnlocked('unknown_id', freshState), false);

  // Attempt-unlock: facing bone_sentry once (even without slaying) unlocks london_bastion
  assert.equal(isScrollUnlocked('london_bastion', freshState), false);
  const attemptedState = {
    nodeMastery: {
      bone_sentry: { attempts: 1, slain: false, shadow: false, pure: false }
    }
  };
  assert.equal(isScrollUnlocked('london_bastion', attemptedState), true);
  assert.equal(isScrollUnlocked('vienna_gambit', attemptedState), false);

  // Slay-unlock: slain === true unlocks even if attempts === 0
  const slainOnlyState = {
    nodeMastery: {
      grave_lancer: { attempts: 0, slain: true, shadow: false, pure: false }
    }
  };
  assert.equal(isScrollUnlocked('vienna_gambit', slainOnlyState), true);

  // Single-boss unlock: relic_keeper unlocks queens_gambit only (not queens_gambit_declined)
  const relicKeeperState = {
    nodeMastery: {
      relic_keeper: { attempts: 1, slain: false }
    }
  };
  assert.equal(isScrollUnlocked('queens_gambit', relicKeeperState), true);
  assert.equal(isScrollUnlocked('queens_gambit_declined', relicKeeperState), false);

  // getScrollsForBoss matches BOTH unlockBossIds AND relatedBossIds (rematch chips preserved)
  assert.deepEqual(
    getScrollsForBoss('hollow_pawn').map((s) => s.id),
    ['italian_stance', 'queens_gambit_declined']
  );
  assert.deepEqual(
    getScrollsForBoss('bone_sentry').map((s) => s.id),
    ['london_bastion', 'caro_kann']
  );
  assert.deepEqual(
    getScrollsForBoss('crypt_knight').map((s) => s.id),
    ['ward_early_queen']
  );
  assert.deepEqual(
    getScrollsForBoss('cathedral_bishop').map((s) => s.id),
    ['italian_stance', 'queens_gambit', 'ward_fried_liver']
  );
  assert.deepEqual(
    getScrollsForBoss('relic_keeper').map((s) => s.id),
    ['queens_gambit', 'queens_gambit_declined']
  );
  assert.deepEqual(
    getScrollsForBoss('ashen_ambush').map((s) => s.id),
    ['ward_center_gambit', 'ward_kings_gambit']
  );
  assert.deepEqual(getScrollsForBoss(''), []);
  assert.deepEqual(getScrollsForBoss('nonexistent'), []);
});

suite.test('bilingual hygiene: zero Królowa and every flavor/goal/trap/plan line <= 12 words in EN & PL', async () => {
  const { GRIMOIRE_ORDER, GRIMOIRE_SCROLLS } = await importChesscrypt('data/grimoire.js');
  const { DICTS } = await importChesscrypt('i18n.js');

  const grimoireRaw = readFileSync(resolve(CHESSCRYPT_DIR, 'data/grimoire.js'), 'utf8');
  assert.equal(
    /królow[aąeęo]/i.test(grimoireRaw),
    false,
    'data/grimoire.js must NEVER contain "Królowa" (lock Queen to Hetman)'
  );

  for (const locale of ['en', 'pl']) {
    for (const [key, val] of Object.entries(DICTS[locale] || {})) {
      if (!key.startsWith('grimoire.') && !key.startsWith('header.grimoire')) continue;
      assert.ok(typeof val === 'string' && val.trim().length > 0, `Empty i18n key ${locale}.${key}`);
      assert.equal(
        /królow[aąeęo]/i.test(val),
        false,
        `Forbidden "Królowa" in i18n key ${locale}.${key}: "${val}"`
      );
    }
  }

  for (const id of GRIMOIRE_ORDER) {
    const scroll = GRIMOIRE_SCROLLS[id];
    for (const lang of ['en', 'pl']) {
      assert.ok(
        typeof scroll.name?.[lang] === 'string' && scroll.name[lang].trim().length > 0,
        `${id}.name.${lang} must be non-empty`
      );
      for (const field of ['flavor', 'goal', 'trap', 'plan']) {
        const text = scroll[field]?.[lang];
        assert.ok(
          typeof text === 'string' && text.trim().length > 0,
          `${id}.${field}.${lang} must be non-empty`
        );
        const words = countWords(text);
        assert.ok(
          words <= 12,
          `${id}.${field}.${lang} exceeds 12-word cap (${words} words): "${text}"`
        );
      }
      for (const reasonField of ['planReason', 'trapReason']) {
        const reason = scroll[reasonField]?.[lang];
        assert.ok(
          typeof reason === 'string' && reason.trim().length > 0,
          `${id}.${reasonField}.${lang} must be non-empty`
        );
        assert.equal(
          /królow[aąeęo]/i.test(reason),
          false,
          `Forbidden "Królowa" in ${id}.${reasonField}.${lang}: "${reason}"`
        );
        const words = countWords(reason);
        assert.ok(
          words <= 4,
          `${id}.${reasonField}.${lang} exceeds 4-word cap (${words} words): "${reason}"`
        );
      }
    }
  }
});

export const run = suite.run;
if (isMainModule(import.meta.url)) {
  await runStandalone(suite);
}
