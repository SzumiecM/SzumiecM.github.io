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

suite.test('hasConcreteTacticalPunish detects hangs, bad sacrifices, forgotten recaptures, forks, mates, promotions, quiet slips & quiescence tail', async () => {
  const { Chess } = await importChesscrypt('chess.js');
  const { hasConcreteTacticalPunish } = await importChesscrypt('judge.js');

  const applyUci = (fen, uci) => {
    const c = new Chess(fen);
    const m = c.moveUci(uci);
    assert.ok(m, `Expected legal move ${uci} on ${fen}`);
    return c.fen();
  };

  // 1. Hanging piece (>= 2 net loss -> true)
  const hangBefore = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 2';
  const hangAfter = applyUci(hangBefore, 'f3h4');
  assert.equal(
    hasConcreteTacticalPunish({
      fenBefore: hangBefore,
      fenAfter: hangAfter,
      prevPv: ['f1c4', 'b8c6'],
      punishPv: ['d8h4', 'b1c3'],
      playerColor: 'w'
    }),
    true,
    'Hanging knight to Qxh4 must be tactical (true)'
  );

  // 2. Bad sacrifice Nxe5?? dxe5 (-2 net from fenBefore -> true)
  const sacBefore = 'rnbqkbnr/ppp2ppp/3p4/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 3';
  const sacAfter = applyUci(sacBefore, 'f3e5');
  assert.equal(
    hasConcreteTacticalPunish({
      fenBefore: sacBefore,
      fenAfter: sacAfter,
      prevPv: ['f1c4', 'f8e7'],
      punishPv: ['d6e5', 'f1c4'],
      playerColor: 'w'
    }),
    true,
    'Bad sacrifice Nxe5?? dxe5 must be tactical (true)'
  );

  // 3. Forgotten recapture (Bxf6, player plays h6??, boss retreats Bh4 while prevPv = ['g7f6'] -> true)
  const recapBefore = 'r1bqkb1r/pppp1ppp/2n2B2/4p3/4P3/5N2/PPPP1PPP/RN1QKB1R b KQkq - 0 4';
  const recapAfter = applyUci(recapBefore, 'h7h6');
  assert.equal(
    hasConcreteTacticalPunish({
      fenBefore: recapBefore,
      fenAfter: recapAfter,
      prevPv: ['g7f6', 'f1c4'],
      punishPv: ['f6h4', 'f8e7', 'f1c4', 'd7d6'],
      playerColor: 'b'
    }),
    true,
    'Forgotten recapture (prevPv gxf6, played h6, boss retreats Bh4) must be lethal (true)'
  );

  // 4. 2-move fork within 0..5 ply -> true
  const forkBefore = 'r1b1kbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNB1KB1R w KQkq - 0 3';
  const forkAfter = applyUci(forkBefore, 'a2a3');
  assert.equal(
    hasConcreteTacticalPunish({
      fenBefore: forkBefore,
      fenAfter: forkAfter,
      prevPv: ['f1b5', 'a7a6'],
      punishPv: ['c6d4', 'b2b3', 'd4c2', 'e1e2', 'c2a1', 'b1c3'],
      playerColor: 'w'
    }),
    true,
    '2-move knight fork winning a1 rook within 6 plies must be tactical (true)'
  );

  // 5. Forced mate -> true
  const mateBefore = 'rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2';
  const mateAfter = applyUci(mateBefore, 'g2g4');
  assert.equal(
    hasConcreteTacticalPunish({
      fenBefore: mateBefore,
      fenAfter: mateAfter,
      prevPv: ['e2e4', 'g8f6'],
      punishPv: ['d8h4'],
      playerColor: 'w'
    }),
    true,
    'Forced checkmate Qh4# must be tactical (true)'
  );

  // 6. Opponent 5-char UCI promotion (e2e1q) -> true
  const promoBefore = '6k1/8/8/8/8/7P/4pPPK/8 w - - 0 1';
  const promoAfter = applyUci(promoBefore, 'g2g3');
  assert.equal(
    hasConcreteTacticalPunish({
      fenBefore: promoBefore,
      fenAfter: promoAfter,
      prevPv: ['h2g3', 'g8f7'],
      punishPv: ['e2e1q', 'h3h4'],
      playerColor: 'w'
    }),
    true,
    'Opponent 5-char promotion e2e1q must be tactical (true)'
  );

  // 7. Equal trade (Bxf3 gxf3) inside quiet positional PV -> false
  const eqBefore = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P1b1/2NP1N2/PPP2PPP/R1BQK2R w KQkq - 0 5';
  const eqAfter = applyUci(eqBefore, 'a2a3');
  assert.equal(
    hasConcreteTacticalPunish({
      fenBefore: eqBefore,
      fenAfter: eqAfter,
      prevPv: ['h2h3', 'g4h5'],
      punishPv: ['g4f3', 'g2f3', 'd7d6', 'c1e3', 'c5b6', 'd1d2'],
      playerColor: 'w'
    }),
    false,
    'Equal piece trade Bxf3 gxf3 inside quiet PV must be non-tactical (false)'
  );

  // 8. Trade crossing ply 5->6->7 resolved by quiescence tail -> false
  // At ply 4 (i=4) Black plays Rxd1 (-5 for White); at ply 5 (i=5) White plays Bxf6 (-2 for White — would
  // falsely look like a blunder if cut at ply 5!); quiescence tail continues i=6 gxf6, i=7 Rxd1 -> net 0!
  const qBefore = '3r2k1/ppp2ppp/5n2/6B1/8/8/PPP2PPP/3RR1K1 w - - 0 1';
  const qAfter = applyUci(qBefore, 'h2h3');
  assert.equal(
    hasConcreteTacticalPunish({
      fenBefore: qBefore,
      fenAfter: qAfter,
      prevPv: ['g5e3', 'h7h6'],
      punishPv: ['h7h6', 'a2a3', 'a7a6', 'b2b3', 'd8d1', 'g5f6', 'g7f6', 'e1d1', 'g8g7'],
      playerColor: 'w'
    }),
    false,
    'Mid-exchange crossing ply 5->6->7 must settle to 0 via quiescence tail (false)'
  );

  // 9. Quiet maneuvering PV -> false
  const quietBefore = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQK2R w KQkq - 0 5';
  const quietAfter = applyUci(quietBefore, 'a2a3');
  assert.equal(
    hasConcreteTacticalPunish({
      fenBefore: quietBefore,
      fenAfter: quietAfter,
      prevPv: ['e1g1', 'd7d6'],
      punishPv: ['c5b6', 'c1e3', 'd7d6', 'h2h3', 'c8e6', 'c4b3'],
      playerColor: 'w'
    }),
    false,
    'Pure quiet maneuvering PV must return false'
  );

  // 10. Empty or illegal PV -> fail-safe true
  assert.equal(
    hasConcreteTacticalPunish({
      fenBefore: quietBefore,
      fenAfter: quietAfter,
      prevPv: ['e1g1'],
      punishPv: [],
      playerColor: 'w'
    }),
    true,
    'Empty punishPv must fail-safe to true (lethal)'
  );
  assert.equal(
    hasConcreteTacticalPunish({
      fenBefore: quietBefore,
      fenAfter: quietAfter,
      prevPv: ['e1g1'],
      punishPv: ['c5b6', 'z9z9'],
      playerColor: 'w'
    }),
    true,
    'Illegal UCI in punishPv must fail-safe to true (lethal)'
  );

  // 11. Regression: temporary sacrifice in prevPv (Rxc6 bxc6 d4) must NEVER depress baselineMat below fenBefore
  const sacPrevBefore = 'r2qk2r/pp3ppp/2n5/4p3/4P3/2R2N2/PPPP1PPP/1NBQKB1R w Kkq - 0 1';
  const sacPrevAfter = applyUci(sacPrevBefore, 'f3h4');
  assert.equal(
    hasConcreteTacticalPunish({
      fenBefore: sacPrevBefore,
      fenAfter: sacPrevAfter,
      prevPv: ['c3c6', 'b7c6', 'd2d4'],
      punishPv: ['d8h4', 'd2d3'],
      playerColor: 'w'
    }),
    true,
    'Exchange sacrifice in prevPv must not depress baselineMat and spare a hanging knight (Nh4?? Qxh4)'
  );
});

suite.test('detectBlunder quiet-slip downgrade obeys strictness, catastrophe, mate & backward-compat guards', async () => {
  const { Chess } = await importChesscrypt('chess.js');
  const { detectBlunder } = await importChesscrypt('judge.js');

  const quietBefore = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQK2R w KQkq - 0 5';
  const qc = new Chess(quietBefore);
  qc.moveUci('a2a3');
  const quietAfter = qc.fen();

  const prevEval = { cp: 40, mate: null, bestMove: 'e1g1', pv: ['e1g1', 'd7d6'] };
  const currQuietDrop = {
    cp: -240,
    mate: null,
    bestMove: 'c5b6',
    pv: ['c5b6', 'c1e3', 'd7d6', 'h2h3', 'c8e6', 'c4b3']
  };

  // Standard mode + quiet PV + currCp > -350 && dropCp < 350 -> downgraded to positional_slip
  const slip = detectBlunder(prevEval, currQuietDrop, {
    strictness: 'standard',
    playedUci: 'a2a3',
    fenBefore: quietBefore,
    fenAfter: quietAfter,
    playerColor: 'w'
  });
  assert.equal(slip.isBlunder, false);
  assert.equal(slip.isPositionalSlip, true);
  assert.equal(slip.isLethal, false);
  assert.equal(slip.shouldPause, false);
  assert.equal(slip.outcome, 'positional_slip');
  assert.equal(slip.reason, 'positional_slip');

  // Strict mode -> stays 100% lethal (zero quiet-slip mercy)
  const strictRes = detectBlunder(prevEval, currQuietDrop, {
    strictness: 'strict',
    playedUci: 'a2a3',
    fenBefore: quietBefore,
    fenAfter: quietAfter,
    playerColor: 'w'
  });
  assert.equal(strictRes.isBlunder, true);
  assert.equal(strictRes.isLethal, true);
  assert.equal(strictRes.outcome, 'blunder');

  // Catastrophic currCp <= -350 -> stays lethal even on quiet PV
  const deepDrop = detectBlunder(
    { cp: -30, mate: null, bestMove: 'e1g1', pv: ['e1g1'] },
    { ...currQuietDrop, cp: -350 },
    { strictness: 'standard', playedUci: 'a2a3', fenBefore: quietBefore, fenAfter: quietAfter, playerColor: 'w' }
  );
  assert.equal(deepDrop.isBlunder, true);
  assert.equal(deepDrop.outcome, 'blunder');

  // Catastrophic dropCp >= 350 -> stays lethal even when currCp > -350
  const hugeSwing = detectBlunder(
    { cp: 120, mate: null, bestMove: 'e1g1', pv: ['e1g1'] },
    { ...currQuietDrop, cp: -230 },
    { strictness: 'standard', playedUci: 'a2a3', fenBefore: quietBefore, fenAfter: quietAfter, playerColor: 'w' }
  );
  assert.equal(hugeSwing.isBlunder, true);
  assert.equal(hugeSwing.outcome, 'blunder');

  // Blowing forced mate (prevEval.mate > 0) -> stays lethal
  const blewMate = detectBlunder(
    { cp: null, mate: 3, bestMove: 'e1g1', pv: ['e1g1'] },
    { ...currQuietDrop, cp: -200 },
    { strictness: 'standard', playedUci: 'a2a3', fenBefore: quietBefore, fenAfter: quietAfter, playerColor: 'w' }
  );
  assert.equal(blewMate.isBlunder, true);
  assert.equal(blewMate.outcome, 'blunder');

  // Allowing forced mate (currEval.mate < 0) -> stays lethal
  const allowedMate = detectBlunder(
    prevEval,
    { cp: null, mate: -2, bestMove: 'c5b6', pv: ['c5b6'] },
    { strictness: 'standard', playedUci: 'a2a3', fenBefore: quietBefore, fenAfter: quietAfter, playerColor: 'w' }
  );
  assert.equal(allowedMate.isBlunder, true);
  assert.equal(allowedMate.reason, 'mate');

  // Backward-compatible when fenBefore/fenAfter omitted -> stays lethal blunder
  const legacyRes = detectBlunder(prevEval, currQuietDrop, {
    strictness: 'standard',
    playedUci: 'a2a3'
  });
  assert.equal(legacyRes.isBlunder, true);
  assert.equal(legacyRes.outcome, 'blunder');

  // Blowing a winning position (+2.9 -> -0.55, quiet PV) falls through to missed_win when Missed-Win is enabled...
  const winningQuietCollapse = detectBlunder(
    { cp: 290, mate: null, bestMove: 'e1g1', pv: ['e1g1', 'd7d6'] },
    { ...currQuietDrop, cp: -55 },
    {
      strictness: 'standard',
      missedWinMode: 'hint',
      playedUci: 'a2a3',
      fenBefore: quietBefore,
      fenAfter: quietAfter,
      playerColor: 'w'
    }
  );
  assert.equal(winningQuietCollapse.isBlunder, false);
  assert.equal(winningQuietCollapse.isPositionalSlip, undefined);
  assert.equal(winningQuietCollapse.isMissedWin, true);
  assert.equal(winningQuietCollapse.outcome, 'missed_win');

  // ...and surfaces positional_slip in the [-69, -50] sliver when Missed-Win is off (v3.3.2)
  const winningQuietCollapseOff = detectBlunder(
    { cp: 290, mate: null, bestMove: 'e1g1', pv: ['e1g1', 'd7d6'] },
    { ...currQuietDrop, cp: -55 },
    {
      strictness: 'standard',
      missedWinMode: 'off',
      playedUci: 'a2a3',
      fenBefore: quietBefore,
      fenAfter: quietAfter,
      playerColor: 'w'
    }
  );
  assert.equal(winningQuietCollapseOff.isBlunder, false);
  assert.equal(winningQuietCollapseOff.isPositionalSlip, true);
  assert.equal(winningQuietCollapseOff.outcome, 'positional_slip');
  assert.equal(winningQuietCollapseOff.reason, 'positional_slip');
});

suite.test('analyzeBlunder formats BLUNDER · <MOTIF> badges in EN & PL and omits filler for positional', async () => {
  const { Chess } = await importChesscrypt('chess.js');
  const { analyzeBlunder } = await importChesscrypt('explainer.js');
  const { DICTS } = await importChesscrypt('i18n.js');

  // Verify EN/PL 1:1 key parity for pm.motif.* and slip.*
  const enNewKeys = Object.keys(DICTS.en).filter((k) => k.startsWith('pm.motif.') || k.startsWith('slip.')).sort();
  const plNewKeys = Object.keys(DICTS.pl).filter((k) => k.startsWith('pm.motif.') || k.startsWith('slip.')).sort();
  assert.deepEqual(plNewKeys, enNewKeys, 'pm.motif.* and slip.* keys must match 1:1 in EN and PL');
  assert.equal(enNewKeys.length, 11, 'Expected 8 tactical pm.motif.* + 3 slip.* keys');

  const runBlunder = ({ fenBefore, playedUci, verdict, locale }) => {
    const c = new Chess(fenBefore);
    const played = c.moveUci(playedUci);
    assert.ok(played, `Expected legal ${playedUci}`);
    return analyzeBlunder({
      fenBefore,
      fenAfter: c.fen(),
      playedMove: played,
      moveNumber: 5,
      playerColor: played.color,
      verdict,
      locale
    });
  };

  // 1. Mate motif
  const mateFen = 'rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2';
  const mateVerdict = {
    reason: 'mate',
    mateIn: 1,
    prevCp: 0,
    currCp: -10000,
    prevMate: null,
    currMate: -1,
    dropCp: 10000,
    punishUci: 'd8h4',
    punishPv: ['d8h4'],
    missedBestUci: 'e2e4',
    missedBestPv: ['e2e4']
  };
  assert.equal(runBlunder({ fenBefore: mateFen, playedUci: 'g2g4', verdict: mateVerdict, locale: 'en' }).badge, 'BLUNDER · MATE');
  assert.equal(runBlunder({ fenBefore: mateFen, playedUci: 'g2g4', verdict: mateVerdict, locale: 'pl' }).badge, 'PODSTAWKA · MAT');

  // 2. Fork motif (Nc2+ forking Ke1 and Ra1)
  const forkFen = 'r1b1kbnr/pppp1ppp/8/4p3/3nP3/5N2/PPPP1PPP/RNB1KB1R w KQkq - 0 4';
  const forkVerdict = {
    reason: 'cp',
    prevCp: 0,
    currCp: -520,
    prevMate: null,
    currMate: null,
    dropCp: 520,
    punishUci: 'd4c2',
    punishPv: ['d4c2', 'e1e2', 'c2a1'],
    missedBestUci: 'f3d4',
    missedBestPv: ['f3d4']
  };
  const forkEn = runBlunder({ fenBefore: forkFen, playedUci: 'a2a3', verdict: forkVerdict, locale: 'en' });
  const forkPl = runBlunder({ fenBefore: forkFen, playedUci: 'a2a3', verdict: forkVerdict, locale: 'pl' });
  assert.equal(forkEn.motif, 'fork');
  assert.equal(forkEn.badge, 'BLUNDER · FORK');
  assert.equal(forkPl.badge, 'PODSTAWKA · WIDEŁKI');

  // 3. Trapped piece motif (quiet move c5 traps White's b4 Bishop, won on ply 2)
  const trappedFen = '6k1/pp3ppp/2p5/8/1B6/8/PPP2PPP/6K1 w - - 0 1';
  const trappedVerdict = {
    reason: 'cp',
    prevCp: 300,
    currCp: -250,
    prevMate: null,
    currMate: null,
    dropCp: 550,
    punishUci: 'c6c5',
    punishPv: ['c6c5', 'g1f1', 'c5b4'],
    missedBestUci: 'b4c3',
    missedBestPv: ['b4c3']
  };
  const trappedEn = runBlunder({ fenBefore: trappedFen, playedUci: 'h2h3', verdict: trappedVerdict, locale: 'en' });
  const trappedPl = runBlunder({ fenBefore: trappedFen, playedUci: 'h2h3', verdict: trappedVerdict, locale: 'pl' });
  assert.equal(trappedEn.motif, 'trapped');
  assert.equal(trappedEn.badge, 'BLUNDER · TRAPPED');
  assert.equal(trappedPl.badge, 'PODSTAWKA · ODCIĘTA');

  // 4. Poisoned recapture / trap motif (Black plays Rxg3! — White's f2 pawn is pinned by Bc5 to Kg1 and cannot recapture)
  const pinnedTrapFen = '6k1/ppp2pp1/6r1/2b5/8/6N1/PPP2PP1/6K1 w - - 0 1';
  const trapVerdict = {
    reason: 'cp',
    prevCp: 0,
    currCp: -320,
    prevMate: null,
    currMate: null,
    dropCp: 320,
    punishUci: 'g6g3',
    punishPv: ['g6g3', 'g1f1', 'g3g6'],
    missedBestUci: 'g3e4',
    missedBestPv: ['g3e4']
  };
  const trapEn = runBlunder({ fenBefore: pinnedTrapFen, playedUci: 'a2a3', verdict: trapVerdict, locale: 'en' });
  const trapPl = runBlunder({ fenBefore: pinnedTrapFen, playedUci: 'a2a3', verdict: trapVerdict, locale: 'pl' });
  assert.equal(trapEn.motif, 'poisoned');
  assert.equal(trapEn.badge, 'BLUNDER · TRAP');
  assert.equal(trapPl.badge, 'PODSTAWKA · PUŁAPKA');

  // 5. Positional motif -> plain BLUNDER / PODSTAWKA (no filler tag)
  const posFen = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQK2R w KQkq - 0 5';
  const posVerdict = {
    reason: 'cp',
    prevCp: 30,
    currCp: -210,
    prevMate: null,
    currMate: null,
    dropCp: 240,
    punishUci: 'c5b6',
    punishPv: ['c5b6', 'c1e3', 'd7d6', 'h2h3'],
    missedBestUci: 'e1g1',
    missedBestPv: ['e1g1']
  };
  const posEn = runBlunder({ fenBefore: posFen, playedUci: 'a2a3', verdict: posVerdict, locale: 'en' });
  const posPl = runBlunder({ fenBefore: posFen, playedUci: 'a2a3', verdict: posVerdict, locale: 'pl' });
  assert.equal(posEn.badge, 'BLUNDER');
  assert.equal(posPl.badge, 'PODSTAWKA');

  // 6. Regression: Qe1?? leaving c2 pawn undefended when Nxc2 forks Qe1 & Ra1 MUST classify as FORK (not UNDEFENDED)
  const qe1ForkFen = 'r1bqk2r/pppp1ppp/5n2/4p3/1n2P3/2NP1N2/PPP2PPP/R1BQ1RK1 w kq - 0 7';
  const qe1ForkVerdict = {
    reason: 'cp',
    prevCp: 20,
    currCp: -540,
    prevMate: null,
    currMate: null,
    dropCp: 560,
    punishUci: 'b4c2',
    punishPv: ['b4c2', 'e1d1', 'c2a1'],
    missedBestUci: 'a2a3',
    missedBestPv: ['a2a3']
  };
  const qe1En = runBlunder({ fenBefore: qe1ForkFen, playedUci: 'd1e1', verdict: qe1ForkVerdict, locale: 'en' });
  const qe1Pl = runBlunder({ fenBefore: qe1ForkFen, playedUci: 'd1e1', verdict: qe1ForkVerdict, locale: 'pl' });
  assert.equal(qe1En.motif, 'fork');
  assert.equal(qe1En.badge, 'BLUNDER · FORK');
  assert.equal(qe1Pl.badge, 'PODSTAWKA · WIDEŁKI');

  // 7. Regression: Distant ply-6 discovered attack on a piece that moved there later must NOT hijack motif
  const horizonFen = 'r3kb1r/ppp1qppp/2n2n2/4P3/8/3P4/PPP2PPP/RNBQKB1R w KQkq - 0 6';
  const horizonVerdict = {
    reason: 'cp',
    prevCp: 10,
    currCp: -220,
    prevMate: null,
    currMate: null,
    dropCp: 230,
    punishUci: 'c6e5',
    punishPv: ['c6e5', 'f1e2', 'a7a6', 'c1e3', 'a8d8', 'e1g1', 'e5g4'],
    missedBestUci: 'd3d4',
    missedBestPv: ['d3d4']
  };
  const horizonEn = runBlunder({ fenBefore: horizonFen, playedUci: 'b1a3', verdict: horizonVerdict, locale: 'en' });
  assert.notEqual(horizonEn.motif, 'discovered');
  assert.notEqual(horizonEn.badge, 'BLUNDER · DISCOVERED');

  // 8. Basic hanging piece stays plain BLUNDER / PODSTAWKA (no redundant HANGING suffix)
  const hangFen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 2';
  const hangVerdict = {
    reason: 'cp',
    prevCp: 20,
    currCp: -320,
    prevMate: null,
    currMate: null,
    dropCp: 340,
    punishUci: 'd8h4',
    punishPv: ['d8h4', 'b1c3'],
    missedBestUci: 'f1c4',
    missedBestPv: ['f1c4']
  };
  const hangEn = runBlunder({ fenBefore: hangFen, playedUci: 'f3h4', verdict: hangVerdict, locale: 'en' });
  const hangPl = runBlunder({ fenBefore: hangFen, playedUci: 'f3h4', verdict: hangVerdict, locale: 'pl' });
  assert.equal(hangEn.motif, 'hung_piece');
  assert.equal(hangEn.badge, 'BLUNDER');
  assert.equal(hangPl.badge, 'PODSTAWKA');

  // 9. Forgotten recapture prose: missed taking escaping piece says "missed taking ... lets it escape" (EN & PL gender)
  const bishopEscFen = 'r1bqkb1r/pppp1ppp/2n2B2/4p3/4P3/5N2/PPPP1PPP/RN1QKB1R b KQkq - 0 4';
  const bishopEscVerdict = {
    reason: 'cp',
    prevCp: 0,
    currCp: -320,
    prevMate: null,
    currMate: null,
    dropCp: 320,
    punishUci: 'f6h4',
    punishPv: ['f6h4', 'f8e7'],
    missedBestUci: 'g7f6',
    missedBestPv: ['g7f6']
  };
  const bEscEn = runBlunder({ fenBefore: bishopEscFen, playedUci: 'h7h6', verdict: bishopEscVerdict, locale: 'en' });
  const bEscPl = runBlunder({ fenBefore: bishopEscFen, playedUci: 'h7h6', verdict: bishopEscVerdict, locale: 'pl' });
  assert.equal(bEscEn.badge, 'BLUNDER');
  assert.equal(bEscPl.badge, 'PODSTAWKA');
  assert.ok(bEscEn.headline.includes('missed taking the bishop on f6'), bEscEn.headline);
  assert.ok(bEscEn.headline.includes('lets it escape'), bEscEn.headline);
  assert.ok(bEscPl.headline.includes('nie bije gońca na f6'), bEscPl.headline);
  assert.ok(bEscPl.headline.includes('pozwala mu uciec'), bEscPl.headline);

  const rookEscFen = '4k3/ppp2ppp/8/8/8/r7/PPPP1PPP/R3K3 w Q - 0 1';
  const rookEscVerdict = {
    reason: 'cp',
    prevCp: 10,
    currCp: -480,
    prevMate: null,
    currMate: null,
    dropCp: 490,
    punishUci: 'a3a6',
    punishPv: ['a3a6', 'e1e2'],
    missedBestUci: 'b2a3',
    missedBestPv: ['b2a3']
  };
  const rEscPl = runBlunder({ fenBefore: rookEscFen, playedUci: 'h2h3', verdict: rookEscVerdict, locale: 'pl' });
  assert.ok(rEscPl.headline.includes('nie bije wieży na a3'), rEscPl.headline);
  assert.ok(rEscPl.headline.includes('pozwala jej uciec'), rEscPl.headline);
});

export const run = suite.run;
if (isMainModule(import.meta.url)) {
  await runStandalone(suite);
}
