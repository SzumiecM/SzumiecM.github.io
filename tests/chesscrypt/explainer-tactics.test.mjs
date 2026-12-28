/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Tier 1 Logic Suite: Tactical Explainer (`explainer.js`)
 *
 * Covers:
 *  - Sacrificial discovered attack (`Nxc6!`)
 *  - `Qc8+` check-fork defender accuracy (`canRecaptureForkTarget`)
 *  - `isStaggered` fallback guard & `evaluateRiposteEarned`
 */

import assert from 'node:assert/strict';
import {
  createSuite,
  importChesscrypt,
  isMainModule,
  runStandalone
} from './_esm-loader.mjs';

const suite = createSuite('explainer-tactics');

suite.test('sacrificial discovered attack Nxc6! classifies as discovered_attack (not buried as unsafe)', async () => {
  const { Chess } = await importChesscrypt('chess.js');
  const { classifyMovePrinciple, hasTacticalStaggerPayoff } = await importChesscrypt('explainer.js');

  // White Knight on e5 captures defended c6 pawn (Nxc6!), sacrificing the knight to
  // uncover White Rook on e1 directly attacking Black Queen on e8.
  const fen = 'r3qrk1/1p3ppp/2p5/4N3/8/8/PPPP1PPP/R3R1K1 w - - 0 1';
  const chess = new Chess(fen);
  const san = chess.uciToSan('e5c6');
  assert.equal(san, 'Nxc6');

  const principleEn = classifyMovePrinciple(fen, 'e5c6', { evalCp: 520, locale: 'en' });
  assert.ok(principleEn, 'Expected non-null principle for sacrificial Nxc6!');
  assert.equal(principleEn.key, 'discovered_attack');
  assert.equal(principleEn.isFallback, false);
  assert.ok(principleEn.shortTag.length > 0);
  assert.ok(principleEn.foresightHint.length > 0);

  const principlePl = classifyMovePrinciple(fen, 'e5c6', { evalCp: 520, locale: 'pl' });
  assert.equal(principlePl.key, 'discovered_attack');
  assert.ok(principlePl.foresightHint.length > 0);

  // Also qualifies as a concrete tactical stagger payoff
  assert.equal(
    hasTacticalStaggerPayoff(fen, ['e5c6', 'b7c6', 'e1e8'], 'w', { evalCp: 520 }),
    true
  );
});

suite.test('Qc8+ check-fork defender accuracy distinguishes defended vs undefended a8 Rook', async () => {
  const { Chess } = await importChesscrypt('chess.js');
  const { classifyMovePrinciple } = await importChesscrypt('explainer.js');

  // Case A: Black Rook on a8 IS defended by Ra6 — after Qc8+ Kh8, if Qxa8 then Rxa8!
  // Naive pin-aware attacker check while in check would falsely mark Ra6 pinned/illegal.
  // `canRecaptureForkTarget` must recognize Ra6 defends a8 -> NOT a fork ('forcing_check').
  const defendedFen = 'r6k/5ppp/r7/8/8/8/5PPP/2Q3K1 w - - 0 1';
  assert.equal(new Chess(defendedFen).uciToSan('c1c8'), 'Qc8+');
  const defendedPrinciple = classifyMovePrinciple(defendedFen, 'c1c8', { evalCp: 100, locale: 'en' });
  assert.ok(defendedPrinciple);
  assert.notEqual(
    defendedPrinciple.key,
    'win_fork',
    `Qc8+ against Ra6-defended a8 Rook must NOT be misclassified as win_fork (got ${defendedPrinciple.key})`
  );
  assert.equal(defendedPrinciple.key, 'forcing_check');

  // Case B: Remove Ra6 defender -> a8 Rook is genuinely undefended -> true check-fork ('win_fork')!
  const undefendedFen = 'r6k/5ppp/8/8/8/8/5PPP/2Q3K1 w - - 0 1';
  assert.equal(new Chess(undefendedFen).uciToSan('c1c8'), 'Qc8+');
  const undefendedPrinciple = classifyMovePrinciple(undefendedFen, 'c1c8', { evalCp: 500, locale: 'en' });
  assert.ok(undefendedPrinciple);
  assert.equal(undefendedPrinciple.key, 'win_fork');
});

suite.test('isStaggered fallback guard switches quiet fallback from improve_piece to tactical_strike', async () => {
  const { classifyMovePrinciple, evaluateRiposteEarned } = await importChesscrypt('explainer.js');

  // Quiet developing-complete Italian position where h2h3 hits fallback step 15
  const quietFen = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 0 5';

  const normalFallback = classifyMovePrinciple(quietFen, 'h2h3', {
    evalCp: 20,
    isStaggered: false,
    locale: 'en'
  });
  assert.ok(normalFallback);
  assert.equal(normalFallback.key, 'improve_piece');
  assert.equal(normalFallback.isFallback, true);

  const staggeredFallback = classifyMovePrinciple(quietFen, 'h2h3', {
    evalCp: 20,
    isStaggered: true,
    locale: 'en'
  });
  assert.ok(staggeredFallback);
  assert.equal(staggeredFallback.key, 'tactical_strike');
  assert.equal(staggeredFallback.isFallback, true);

  // Riposte evaluator shared by Trainer & Seeker's Lens
  assert.equal(
    evaluateRiposteEarned({
      wasBossStaggered: true,
      staggerEnabled: true,
      playedUci: 'e5c6',
      prevEval: { bestMove: 'e5c6', cp: 450, mate: null },
      currEval: { cp: 430, mate: null },
      verdict: { isBlunder: false, isMissedWin: false, winDrop: 1, currWin: 88 }
    }),
    true
  );

  // Not earned if stagger disabled or player blundered
  assert.equal(
    evaluateRiposteEarned({
      wasBossStaggered: true,
      staggerEnabled: false,
      playedUci: 'e5c6',
      prevEval: { bestMove: 'e5c6' },
      currEval: { cp: 430, mate: null },
      verdict: { isBlunder: false, isMissedWin: false, winDrop: 0 }
    }),
    false
  );
  assert.equal(
    evaluateRiposteEarned({
      wasBossStaggered: true,
      staggerEnabled: true,
      playedUci: 'a2a3',
      prevEval: { bestMove: 'e5c6' },
      currEval: { cp: -200, mate: null },
      verdict: { isBlunder: true, isMissedWin: false, winDrop: 40 }
    }),
    false
  );
});

suite.test('pinned-defender capture Qxd5 classifies as exploit_pinned_defender in EN & PL (piece & pawn + stagger)', async () => {
  const { Chess } = await importChesscrypt('chess.js');
  const { classifyMovePrinciple, attackersOf, hasTacticalStaggerPayoff } = await importChesscrypt('explainer.js');

  // Re8 pins White's e4 pawn to Ke1; Black's Qxd5 captures the Knight safely because e4 cannot recapture.
  const fen = 'rnb1r1k1/ppp2ppp/8/3N2q1/3PP3/5P2/PP4PP/R2QKB1R b KQ - 0 1';
  const chess = new Chess(fen);
  assert.equal(chess.uciToSan('g5d5'), 'Qxd5');
  const played = chess.moveUci('g5d5');
  assert.ok(played);
  assert.equal(attackersOf(chess, played.to, 'w', { respectPins: true }).length, 0);
  assert.equal(
    attackersOf(chess, played.to, 'w', { respectPins: false }).some((a) => a.type !== 'k'),
    true
  );

  const principleEn = classifyMovePrinciple(fen, 'g5d5', { evalCp: 420, locale: 'en' });
  assert.ok(principleEn);
  assert.equal(principleEn.key, 'exploit_pinned_defender');
  assert.equal(principleEn.isFallback, false);
  assert.equal(principleEn.shortTag, 'Exploit pinned defender');
  assert.equal(principleEn.foresightHint, 'An enemy defender is pinned — look for a winning capture.');

  const principlePl = classifyMovePrinciple(fen, 'g5d5', { evalCp: 420, locale: 'pl' });
  assert.ok(principlePl);
  assert.equal(principlePl.key, 'exploit_pinned_defender');
  assert.equal(principlePl.isFallback, false);
  assert.equal(principlePl.shortTag, 'Wykorzystaj związanego obrońcę');
  assert.equal(principlePl.foresightHint, 'Obrońca rywala jest związany — szukaj zyskownego bicia.');

  // Piece-value pinned-defender capture still qualifies for Boss Stagger (even if a desperado nets < 2 in PV)
  const desperadoFen = 'r1b1r1k1/ppp2ppp/8/3N2q1/n2PP3/5P2/PP4PP/R2QKB1R b KQ - 0 1';
  assert.equal(
    hasTacticalStaggerPayoff(desperadoFen, ['g5d5', 'd1a4'], 'b', { evalCp: 320 }),
    true
  );

  // Pawn-capture branch (`capVal === 1`): still classifies as `exploit_pinned_defender`,
  // while NOT auto-qualifying Boss Stagger on a single-pawn win without follow-up.
  const pawnFen = 'rnb1r1k1/ppp2ppp/8/3P2q1/3PP3/5P2/PP4PP/R2QKB1R b KQ - 0 1';
  assert.equal(new Chess(pawnFen).uciToSan('g5d5'), 'Qxd5');
  const pawnEn = classifyMovePrinciple(pawnFen, 'g5d5', { evalCp: 120, locale: 'en' });
  assert.equal(pawnEn?.key, 'exploit_pinned_defender');
  const pawnPl = classifyMovePrinciple(pawnFen, 'g5d5', { evalCp: 120, locale: 'pl' });
  assert.equal(pawnPl?.key, 'exploit_pinned_defender');
  assert.equal(
    hasTacticalStaggerPayoff(pawnFen, ['g5d5'], 'b', { evalCp: 120 }),
    false
  );
});

suite.test('capture next to enemy King with no pinned non-king defender stays win_material (not exploit_pinned_defender)', async () => {
  const { Chess } = await importChesscrypt('chess.js');
  const { classifyMovePrinciple, attackersOf } = await importChesscrypt('explainer.js');

  // White plays Qxf7+ (supported by Bc4) next to Black's Kg8.
  // Only the Black King geometrically attacks f7 (and cannot capture into Bc4's defense),
  // so this must classify as `win_material` and never false-trigger `exploit_pinned_defender`.
  const fen = '6k1/pp3n1p/8/7Q/2B5/8/5PPP/6K1 w - - 0 1';
  const chess = new Chess(fen);
  assert.equal(chess.uciToSan('h5f7'), 'Qxf7+');
  const played = chess.moveUci('h5f7');
  assert.ok(played);
  assert.equal(chess.isCheckmate(), false);
  assert.equal(attackersOf(chess, played.to, 'b', { respectPins: true }).length, 0);
  const rawAtt = attackersOf(chess, played.to, 'b', { respectPins: false });
  assert.equal(rawAtt.length, 1);
  assert.equal(rawAtt[0].type, 'k');

  const principleEn = classifyMovePrinciple(fen, 'h5f7', { evalCp: 500, locale: 'en' });
  assert.ok(principleEn);
  assert.equal(principleEn.key, 'win_material');

  const principlePl = classifyMovePrinciple(fen, 'h5f7', { evalCp: 500, locale: 'pl' });
  assert.ok(principlePl);
  assert.equal(principlePl.key, 'win_material');
});

suite.test('buildGameHistorySteps resolves Step-0 rewind cleanly on Black-to-move startFen (F04)', async () => {
  const { Chess } = await importChesscrypt('chess.js');
  const { buildGameHistorySteps } = await importChesscrypt('explainer.js');

  // Black-to-move custom startFen (like Crypt void_gambit & Black Grimoire scrolls)
  const blackStartFen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
  const blackChess = new Chess(blackStartFen);
  assert.ok(blackChess.moveUci('e7e5'));
  assert.ok(blackChess.moveUci('g1f3'));

  const blackSteps = buildGameHistorySteps({
    chess: blackChess,
    moveEvalLog: [],
    playerColor: 'b',
    locale: 'en'
  });
  assert.equal(blackSteps[0].ply, 0);
  assert.equal(blackSteps[0].rewindToPly, 0, 'Black-to-move startFen Step 0 must rewind to ply 0');

  // Standard White-to-move startFen when playing Black still rewinds Step 0 to ply 1
  const stdChess = new Chess();
  assert.ok(stdChess.moveUci('e2e4'));
  assert.ok(stdChess.moveUci('e7e5'));
  const stdBlackSteps = buildGameHistorySteps({
    chess: stdChess,
    moveEvalLog: [],
    playerColor: 'b',
    locale: 'en'
  });
  assert.equal(stdBlackSteps[0].rewindToPly, 1);
});

suite.test('Chess.isDraw() guards 50-move checkmate and O(1) Chess.clone() stays independent (F14)', async () => {
  const { Chess } = await importChesscrypt('chess.js');

  // Checkmate on halfmove clock 100 MUST be checkmate, NOT a 50-move draw
  const mateAt100Fen = '7k/6Q1/6K1/8/8/8/8/8 b - - 100 80';
  const mateChess = new Chess(mateAt100Fen);
  assert.equal(mateChess.isCheckmate(), true);
  assert.equal(mateChess.isFiftyMoveRule(), true);
  assert.equal(mateChess.isDraw(), false, 'Checkmate on 100th half-move must never report isDraw() === true');
  assert.equal(mateChess.gameResult().reason, 'checkmate');

  // O(1) Chess.clone() equivalence & full state independence
  const orig = new Chess();
  for (const uci of ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6']) {
    assert.ok(orig.moveUci(uci));
  }
  const cloned = orig.clone();
  assert.equal(cloned.fen(), orig.fen());
  assert.deepEqual(cloned.uciHistory(), orig.uciHistory());
  assert.deepEqual(cloned.castling, orig.castling);
  assert.equal(cloned.halfMoves, orig.halfMoves);
  assert.equal(cloned.fullMoves, orig.fullMoves);
  assert.equal(cloned.startFen, orig.startFen);

  // Mutating clone (move & undo) must not affect original
  assert.ok(cloned.moveUci('b5a4'));
  assert.notEqual(cloned.fen(), orig.fen());
  assert.equal(orig.history.length, 6);
  cloned.undo();
  assert.equal(cloned.fen(), orig.fen());
  cloned.undo();
  assert.equal(cloned.history.length, 5);
  assert.equal(orig.history.length, 6);
});

suite.test('judge.js effectiveCp handles undefined mate and mate===0 sign cleanly (F16)', async () => {
  const { effectiveCp, evalForColor, evalWinProb } = await importChesscrypt('judge.js');

  // Regression: `{ cp: 120 }` with `mate: undefined` previously returned -10000
  assert.equal(effectiveCp({ cp: 120 }), 120);
  assert.equal(effectiveCp({ cp: -350 }), -350);
  assert.equal(effectiveCp({ cp: 120, mate: null }), 120);

  // UCI `score mate 0` means fenSideToMove is already checkmated
  const wonByWhite = evalForColor({ cp: null, mate: 0 }, 'b', 'w');
  assert.equal(wonByWhite.checkmate, 'win');
  assert.equal(effectiveCp(wonByWhite), 10000);
  assert.equal(evalWinProb(wonByWhite), 100);

  const lostByWhite = evalForColor({ cp: null, mate: 0 }, 'w', 'w');
  assert.equal(lostByWhite.checkmate, 'loss');
  assert.equal(effectiveCp(lostByWhite), -10000);
  assert.equal(evalWinProb(lostByWhite), 0);
});

suite.test('analyzeBleedOut handles missing dropCp without NaN (F15)', async () => {
  const { Chess } = await importChesscrypt('chess.js');
  const { analyzeBleedOut } = await importChesscrypt('explainer.js');

  const chess = new Chess();
  const fenBefore = chess.fen();
  const played = chess.moveUci('f2f3');
  assert.ok(chess.moveUci('e7e5'));
  const fenBefore2 = chess.fen();
  const played2 = chess.moveUci('g2g4');

  const res = analyzeBleedOut({
    chess,
    moveEvalLog: [
      { plyIndex: 1, moveNumber: 1, played, fenBefore, prevCp: 20, currCp: -250, prevMate: null, currMate: null, winDrop: 25 },
      { plyIndex: 3, moveNumber: 2, played: played2, fenBefore: fenBefore2, prevCp: -250, currCp: -600, prevMate: null, currMate: null, winDrop: 20 }
    ],
    playerColor: 'w',
    finalEval: { cp: -600, mate: null },
    locale: 'en'
  });
  assert.ok(!res.copyText.includes('NaN'), `copyText must never contain NaN: ${res.copyText}`);
  for (const s of res.steps) {
    assert.ok(!String(s.caption || '').includes('NaN'), `caption must never contain NaN: ${s.caption}`);
  }
});

export const run = suite.run;
if (isMainModule(import.meta.url)) {
  await runStandalone(suite);
}
