/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Tier 1 Logic Suite: Interactive First-Time Onboarding Tutorial (v3.2)
 *
 * Verifies:
 *  - Pure data registry `data/tutorial.js` has 4 locked steps with zero DOM/engine refs
 *  - Step 1 (`beforeFen`): legal FIDE position, `d1d5` (Qd5) is legal, leaves `d5`
 *    undefended by White, `f6d5` (Nxd5) legally wins White's Queen, and `a1c1` (Rc1) is legal
 *  - Step 2 (`staggerFen`): legal FIDE position, `f3e5` (Nxe5) is legal and the ONLY
 *    winning capture, `e5` is undefended by Black, and `c5` is NOT attacked by White
 *  - Bilingual hygiene: non-empty EN/PL copy across every field in `tutorial.js` and
 *    every `tutorial.*` / `help.openTutorial` key in `i18n.js`, with zero `Królowa`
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

const suite = createSuite('tutorial');
const FORBIDDEN_PL_QUEEN_RE = /królow[aąeęo]/i;

function assertValidFidePosition(chess, label) {
  let wKings = 0;
  let bKings = 0;
  for (let sq = 0; sq < 64; sq++) {
    const p = chess.get(sq);
    if (!p) continue;
    if (p.type === 'k') {
      if (p.color === 'w') wKings++;
      else bKings++;
    }
    if (p.type === 'p') {
      const rank = 8 - (sq >> 3);
      assert.ok(rank >= 2 && rank <= 7, `${label}: pawn on illegal rank ${rank}`);
    }
  }
  assert.equal(wKings, 1, `${label}: expected exactly 1 White king, found ${wKings}`);
  assert.equal(bKings, 1, `${label}: expected exactly 1 Black king, found ${bKings}`);
  const oppColor = chess.turn === 'w' ? 'b' : 'w';
  const oppKingSq = chess.findKing(oppColor);
  assert.equal(
    chess.isSquareAttacked(oppKingSq, chess.turn),
    false,
    `${label}: opponent king must not already be in check`
  );
}

function collectBilingualLeafErrors(node, path = 'TUTORIAL_STEPS', errors = []) {
  if (!node || typeof node !== 'object') return errors;
  if (Array.isArray(node)) {
    node.forEach((item, idx) => collectBilingualLeafErrors(item, `${path}[${idx}]`, errors));
    return errors;
  }
  const keys = Object.keys(node);
  if (keys.includes('en') || keys.includes('pl')) {
    for (const lang of ['en', 'pl']) {
      const val = node[lang];
      if (typeof val !== 'string' || val.trim().length === 0) {
        errors.push(`Missing/empty ${path}.${lang}`);
      } else if (FORBIDDEN_PL_QUEEN_RE.test(val)) {
        errors.push(`Forbidden "Królowa" in ${path}.${lang}: "${val}"`);
      }
    }
    return errors;
  }
  for (const [k, v] of Object.entries(node)) {
    collectBilingualLeafErrors(v, `${path}.${k}`, errors);
  }
  return errors;
}

suite.test('data/tutorial.js exports 4 deliberate steps with zero DOM/engine imports', async () => {
  const {
    TUTORIAL_STEP_ORDER,
    TUTORIAL_STEP_1_PUZZLE,
    TUTORIAL_STEP_2_PUZZLE,
    TUTORIAL_STEPS,
    getTutorialStep
  } = await importChesscrypt('data/tutorial.js');

  assert.equal(TUTORIAL_STEP_ORDER.length, 4);
  assert.equal(TUTORIAL_STEPS.length, 4);
  assert.deepEqual(
    TUTORIAL_STEPS.map((s) => s.id),
    [...TUTORIAL_STEP_ORDER]
  );

  assert.equal(getTutorialStep(0)?.id, 'welcome');
  assert.equal(getTutorialStep(1)?.id, 'blunder_hourglass');
  assert.equal(getTutorialStep('stagger_foresight')?.index, 2);
  assert.equal(getTutorialStep('choose_path')?.index, 3);
  assert.equal(getTutorialStep(99), null);
  assert.equal(getTutorialStep('nonexistent'), null);

  assert.equal(TUTORIAL_STEP_1_PUZZLE.blunderUci, 'd1d5');
  assert.equal(TUTORIAL_STEP_1_PUZZLE.punishUci, 'f6d5');
  assert.equal(TUTORIAL_STEP_1_PUZZLE.safeUci, 'a1c1');
  assert.equal(TUTORIAL_STEP_2_PUZZLE.bossBlunderFrom, 'c6');
  assert.equal(TUTORIAL_STEP_2_PUZZLE.bossBlunderTo, 'e5');
  assert.equal(TUTORIAL_STEP_2_PUZZLE.riposteUci, 'f3e5');

  const raw = readFileSync(resolve(CHESSCRYPT_DIR, 'data/tutorial.js'), 'utf8');
  assert.equal(/^\s*import\b/m.test(raw), false,
    'data/tutorial.js must remain a pure data registry with zero ES imports');
  assert.equal(/\b(?:document|window|localStorage)\b/.test(raw), false,
    'data/tutorial.js must not reference DOM or storage globals');
  assert.equal(/(?:maia-worker|stockfish-worker|judge\.js|maia\.js|board\.js)/i.test(raw), false,
    'data/tutorial.js must not reference engine or board modules');
});

suite.test('Step 1 puzzle: legal FIDE beforeFen, d1d5 hangs undefended Queen to f6d5, a1c1 is legal Rc1', async () => {
  const { Chess, algebraicToSq } = await importChesscrypt('chess.js');
  const { TUTORIAL_STEP_1_PUZZLE } = await importChesscrypt('data/tutorial.js');
  const { beforeFen, blunderUci, punishUci, safeUci } = TUTORIAL_STEP_1_PUZZLE;

  const base = new Chess(beforeFen);
  assertValidFidePosition(base, 'Step 1 beforeFen');
  assert.equal(base.turn, 'w', 'Step 1 beforeFen must be White to move');
  assert.equal(base.inCheck(), false, 'White must not start in check on Step 1 beforeFen');
  assert.equal(beforeFen.split(/\s+/)[3], '-', 'Step 1 beforeFen en-passant must be "-"');

  // Verify safe move Rc1 (a1c1) is legal on beforeFen
  const baseLegalUcis = new Set(base.legalMoves().map((m) => m.uci));
  assert.ok(baseLegalUcis.has(safeUci), `Safe move ${safeUci} must be legal on beforeFen`);
  assert.equal(base.uciToSan(safeUci), 'Rc1', `Safe move ${safeUci} must resolve to SAN Rc1`);

  // Verify blunder Qd5 (d1d5) is legal on beforeFen
  assert.ok(baseLegalUcis.has(blunderUci), `Blunder move ${blunderUci} must be legal on beforeFen`);
  assert.equal(base.uciToSan(blunderUci), 'Qd5', `Blunder move ${blunderUci} must resolve to SAN Qd5`);

  const afterBlunder = base.clone();
  const blunderMove = afterBlunder.moveUci(blunderUci);
  assert.ok(blunderMove, 'Playing d1d5 must succeed');
  assertValidFidePosition(afterBlunder, 'Step 1 after Qd5');
  assert.equal(afterBlunder.turn, 'b');

  // d5 must be completely undefended by White
  const d5Sq = algebraicToSq('d5');
  assert.equal(
    afterBlunder.isSquareAttacked(d5Sq, 'w'),
    false,
    'd5 must be undefended by White after Qd5??'
  );

  // Black punishment Nxd5 (f6d5) must be legal and capture White's Queen
  const blackLegal = afterBlunder.legalMoves();
  const punishMoveObj = blackLegal.find((m) => m.uci === punishUci);
  assert.ok(punishMoveObj, `Punishment ${punishUci} must be legal after Qd5??`);
  assert.equal(punishMoveObj.captured, 'q', 'f6d5 must capture White Queen');
  assert.equal(afterBlunder.uciToSan(punishUci), 'Nxd5');
});

suite.test('Step 2 puzzle: legal FIDE beforeStaggerFen -> c6e5 -> staggerFen, f3e5 (Nxe5) is sole legal capture, e5 undefended, c5 unattacked', async () => {
  const { Chess, algebraicToSq } = await importChesscrypt('chess.js');
  const { TUTORIAL_STEP_2_PUZZLE } = await importChesscrypt('data/tutorial.js');
  const { beforeStaggerFen, bossBlunderUci, staggerFen, bossBlunderFrom, bossBlunderTo, riposteUci } = TUTORIAL_STEP_2_PUZZLE;

  // Verify pre-blunder intro FEN legally plays c6e5 into the exact staggerFen
  const preChess = new Chess(beforeStaggerFen);
  assertValidFidePosition(preChess, 'Step 2 beforeStaggerFen');
  assert.equal(preChess.turn, 'b', 'Step 2 beforeStaggerFen must be Black to move');
  const bossBlunderMove = preChess.moveUci(bossBlunderUci);
  assert.ok(bossBlunderMove, `Boss blunder ${bossBlunderUci} must be legal from beforeStaggerFen`);
  assert.equal(
    preChess.fen().split(/\s+/).slice(0, 4).join(' '),
    staggerFen.split(/\s+/).slice(0, 4).join(' '),
    'Playing bossBlunderUci on beforeStaggerFen must match staggerFen placement, turn, castling, and ep'
  );

  const chess = new Chess(staggerFen);
  assertValidFidePosition(chess, 'Step 2 staggerFen');
  assert.equal(chess.turn, 'w', 'Step 2 staggerFen must be White to move');
  assert.equal(chess.inCheck(), false, 'White must not start in check on Step 2 staggerFen');
  assert.equal(staggerFen.split(/\s+/)[3], '-', 'Step 2 staggerFen en-passant must be "-"');

  // Verify boss blunder metadata matches board state (c6 empty, e5 has Black Knight)
  assert.equal(chess.get(algebraicToSq(bossBlunderFrom)), null, 'c6 must be empty after boss Ne5??');
  const e5Piece = chess.get(algebraicToSq(bossBlunderTo));
  assert.deepEqual(e5Piece, { color: 'b', type: 'n' }, 'e5 must hold Black Knight');

  // Verify e5 is undefended by Black
  assert.equal(
    chess.isSquareAttacked(algebraicToSq('e5'), 'b'),
    false,
    'e5 must be undefended by Black on staggerFen'
  );

  // Verify c5 is NOT attacked by White (so no competing capture exists on c5)
  assert.equal(
    chess.isSquareAttacked(algebraicToSq('c5'), 'w'),
    false,
    'c5 must NOT be attacked by White on staggerFen'
  );

  // Verify f3e5 is legal, resolves to Nxe5, and is the ONLY legal capture for White
  const legal = chess.legalMoves();
  const captures = legal.filter((m) => Boolean(m.captured));
  assert.deepEqual(
    captures.map((m) => m.uci),
    [riposteUci],
    'f3e5 must be the ONLY legal capture for White on staggerFen'
  );
  assert.equal(captures[0].captured, 'n', 'f3e5 must capture Black Knight');
  assert.equal(chess.uciToSan(riposteUci), 'Nxe5');
});

suite.test('bilingual hygiene: non-empty EN/PL copy and zero Królowa in tutorial.js & i18n.js tutorial keys', async () => {
  const { TUTORIAL_STEPS } = await importChesscrypt('data/tutorial.js');
  const { DICTS } = await importChesscrypt('i18n.js');

  const rawTutorial = readFileSync(resolve(CHESSCRYPT_DIR, 'data/tutorial.js'), 'utf8');
  assert.equal(
    FORBIDDEN_PL_QUEEN_RE.test(rawTutorial),
    false,
    'data/tutorial.js must NEVER contain "Królowa" (lock Queen to Hetman)'
  );

  const leafErrors = collectBilingualLeafErrors(TUTORIAL_STEPS);
  assert.deepEqual(leafErrors, [], `Bilingual issues in TUTORIAL_STEPS:\n  ${leafErrors.join('\n  ')}`);

  const isTutorialI18nKey = (k) =>
    k.startsWith('tutorial.') ||
    k === 'help.openTutorial' ||
    k === 'help.tutorialCardTitle' ||
    k === 'help.tutorialCardDesc' ||
    k === 'settings.tutorialLabel' ||
    k === 'settings.tutorialSub' ||
    k === 'settings.replayTutorialBtn';
  const enTutorialKeys = Object.keys(DICTS.en || {}).filter(isTutorialI18nKey);
  const plTutorialKeys = Object.keys(DICTS.pl || {}).filter(isTutorialI18nKey);
  assert.ok(enTutorialKeys.length >= 14, `Expected >= 14 tutorial/help i18n keys, found ${enTutorialKeys.length}`);
  assert.deepEqual(plTutorialKeys.sort(), enTutorialKeys.sort(), 'EN and PL tutorial i18n keys must match 1:1');

  for (const locale of ['en', 'pl']) {
    for (const key of enTutorialKeys) {
      const val = DICTS[locale][key];
      assert.ok(typeof val === 'string' && val.trim().length > 0, `Empty i18n key ${locale}.${key}`);
      assert.equal(
        FORBIDDEN_PL_QUEEN_RE.test(val),
        false,
        `Forbidden "Królowa" in i18n key ${locale}.${key}: "${val}"`
      );
    }
  }
});

export const run = suite.run;
if (isMainModule(import.meta.url)) {
  await runStandalone(suite);
}
