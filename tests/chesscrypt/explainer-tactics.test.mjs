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

export const run = suite.run;
if (isMainModule(import.meta.url)) {
  await runStandalone(suite);
}
