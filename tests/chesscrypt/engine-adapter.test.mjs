/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Tier 1 Logic Suite: EngineAdapter (`adapters/engine-adapter.js`)
 */

import assert from 'node:assert/strict';
import {
  createSuite,
  importChesscrypt,
  isMainModule,
  runStandalone
} from './_esm-loader.mjs';

const suite = createSuite('engine-adapter');

suite.test('openingBook matches SAN and UCI prefixes up to maxPlies and skips Maia', async () => {
  const { Chess } = await importChesscrypt('chess.js');
  const { EngineAdapter, matchOpeningBookCandidates } =
    await importChesscrypt('adapters/engine-adapter.js');

  const book = ['e4 e5 Nf3 Nc6 Bc4', 'e2e4 e7e5 g1f3 b8c6 f1b5'];
  const chess = new Chess();

  // Ply 0
  assert.deepEqual(matchOpeningBookCandidates(chess, book, 6), ['e2e4']);

  // Play 1. e4 e5 2. Nf3 Nc6 -> expects Bc4 or Bb5
  for (const uci of ['e2e4', 'e7e5', 'g1f3', 'b8c6']) {
    assert.ok(chess.moveUci(uci));
  }
  const ply4 = matchOpeningBookCandidates(chess, book, 6);
  assert.deepEqual(ply4.sort(), ['f1b5', 'f1c4']);

  // Respects maxPlies cap
  assert.deepEqual(matchOpeningBookCandidates(chess, book, 4), []);

  // EngineAdapter returns source:'book' without invoking Maia
  let maiaCalls = 0;
  const adapter = new EngineAdapter({
    maia: {
      isReady: () => true,
      predictMove: async () => {
        maiaCalls++;
        return { uci: 'd2d3', prob: 0.5 };
      }
    },
    judge: { isReady: () => false }
  });

  const picked = await adapter.pickBossMove(chess, {
    openingBook: book,
    openingBookMaxPlies: 6,
    rng: () => 0
  });
  assert.equal(picked.source, 'book');
  assert.ok(['f1c4', 'f1b5'].includes(picked.uci));
  assert.equal(maiaCalls, 0);

  // Off-book custom startFen returns [] by default
  const customChess = new Chess('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1');
  assert.deepEqual(matchOpeningBookCandidates(customChess, ['e5 Nf3'], 6), []);
});

suite.test('applyMimicStyleOverridesToCandidates bypasses forced moves (baseProb >= 0.75)', async () => {
  const { Chess } = await importChesscrypt('chess.js');
  const { applyMimicStyleOverridesToCandidates } =
    await importChesscrypt('adapters/engine-adapter.js');

  // Black has a free queen capture Qxa4 (d7a4) — must NOT be suppressed when baseProb >= 0.75
  const chess = new Chess('r1b2rk1/pp1q1ppp/4pn2/2pp4/Q7/2P1PN2/PP1PBPPP/R1B2RK1 b - - 2 9');
  const raw = [
    { uci: 'd7a4', prob: 0.60, baseProb: 0.80 },
    { uci: 'b7b6', prob: 0.30, baseProb: 0.15 },
    { uci: 'a7a6', prob: 0.10, baseProb: 0.05 }
  ];

  const out = applyMimicStyleOverridesToCandidates(chess, raw, {
    bossStyle: 'trickster',
    avoidQueenTrades: true,
    castleStormSide: 'k'
  });

  assert.equal(out[0].uci, 'd7a4');
  assert.ok(Math.abs(out[0].prob - 0.80) < 1e-9, `Expected exact 0.80 bypass prob, got ${out[0].prob}`);
  assert.ok(Math.abs(out[1].prob - 0.15) < 1e-9);
  assert.ok(Math.abs(out[2].prob - 0.05) < 1e-9);
});

suite.test('applyMimicStyleOverridesToCandidates enforces 0.025 realism floor and suppresses queen trades', async () => {
  const { Chess } = await importChesscrypt('chess.js');
  const { applyMimicStyleOverridesToCandidates } =
    await importChesscrypt('adapters/engine-adapter.js');

  // Position where White can castle queenside (e1c1) or push h-pawn (h2h4) or play rare g2g4
  const stormChess = new Chess('r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2NP1N2/PPPQ1PPP/R3K2R w KQ - 2 7');
  const stormCandidates = [
    { uci: 'e1c1', prob: 0.20, baseProb: 0.20 }, // O-O-O (above 0.025 floor -> boosted!)
    { uci: 'a2a3', prob: 0.50, baseProb: 0.50 }, // neutral move
    { uci: 'g2g4', prob: 0.01, baseProb: 0.01 }, // below 0.025 floor -> NO upward boost!
    { uci: 'h2h3', prob: 0.29, baseProb: 0.29 }
  ];

  const stormOut = applyMimicStyleOverridesToCandidates(stormChess, stormCandidates, {
    bossStyle: 'relentless',
    castleStormSide: 'k',
    avoidQueenTrades: false,
    punishOverextension: false
  });
  const byUci = new Map(stormOut.map((c) => [c.uci, c.prob]));

  // Ratio of O-O-O vs neutral a2a3 must increase cleanly (1.75x castle storm boost)
  const oooRatio = byUci.get('e1c1') / byUci.get('a2a3');
  assert.ok(oooRatio > 0.20 / 0.50 + 0.15, `Expected O-O-O boost, got ratio ${oooRatio}`);

  // Ratio of sub-floor g2g4 (0.01) vs neutral a2a3 (0.50) must stay EXACTLY 0.01 / 0.50 = 0.02
  const rareRatio = byUci.get('g2g4') / byUci.get('a2a3');
  assert.ok(
    Math.abs(rareRatio - 0.02) < 1e-9,
    `Expected sub-0.025 move g2g4 to receive 1.0x multiplier (ratio 0.02), got ${rareRatio}`
  );

  // Queen trade suppression when maxBaseProb < 0.75
  const tradeChess = new Chess('r1bqk2r/ppp2ppp/2n2n2/2b1p3/4P3/2N2N2/PPP2PPP/R1BQKB1R w KQkq - 0 6');
  const tradeCandidates = [
    { uci: 'd1d8', prob: 0.45, baseProb: 0.45 }, // Qxd8+
    { uci: 'f1c4', prob: 0.35, baseProb: 0.35 },
    { uci: 'f1b5', prob: 0.20, baseProb: 0.20 }
  ];
  const tradeOut = applyMimicStyleOverridesToCandidates(tradeChess, tradeCandidates, {
    bossStyle: 'trickster',
    avoidQueenTrades: true,
    castleStormSide: null,
    punishOverextension: false
  });
  const tradeMap = new Map(tradeOut.map((c) => [c.uci, c.prob]));
  assert.ok(tradeMap.get('d1d8') < 0.20, `Expected Qxd8+ suppressed below 0.20, got ${tradeMap.get('d1d8')}`);
  assert.ok(tradeMap.get('f1c4') > tradeMap.get('d1d8'));
});

suite.test('Trainer null passthrough preserves exact Maia prediction without distribution overhead', async () => {
  const { Chess } = await importChesscrypt('chess.js');
  const { EngineAdapter } = await importChesscrypt('adapters/engine-adapter.js');

  let receivedOpts = null;
  const mockPred = {
    uci: 'e2e4',
    prob: 0.42,
    wdl: [0.51, 0.29, 0.20],
    topMoves: [{ uci: 'e2e4', prob: 0.42 }, { uci: 'd2d4', prob: 0.35 }]
  };

  const adapter = new EngineAdapter({
    maia: {
      isReady: () => true,
      predictMove: async (_chess, opts) => {
        receivedOpts = opts;
        return mockPred;
      }
    },
    judge: {
      isReady: () => true,
      pickFallbackMove: async () => 'd2d4'
    }
  });

  const chess = new Chess();
  const res = await adapter.pickBossMove(chess, {
    selfElo: 1000,
    oppoElo: 1000,
    temperature: 1.0,
    style: null,
    openingBook: null,
    blunderFilterCp: null,
    styleOverrides: null
  });

  assert.equal(receivedOpts.returnDistribution, undefined);
  assert.equal(receivedOpts.style, null);
  assert.deepEqual(res, {
    uci: 'e2e4',
    source: 'maia',
    prob: 0.42,
    wdl: [0.51, 0.29, 0.20],
    topMoves: mockPred.topMoves
  });

  // Stockfish fallback when Maia is unavailable
  const fallbackAdapter = new EngineAdapter({
    maia: { isReady: () => false },
    judge: { isReady: () => true, pickFallbackMove: async () => 'g1f3' }
  });
  const fb = await fallbackAdapter.pickBossMove(chess, { selfElo: 1000 });
  assert.equal(fb.source, 'stockfish_fallback');
  assert.equal(fb.uci, 'g1f3');

  // Neither engine ready -> source:'none'
  const emptyAdapter = new EngineAdapter({
    maia: { isReady: () => false },
    judge: { isReady: () => false }
  });
  const noneRes = await emptyAdapter.pickBossMove(chess);
  assert.deepEqual(noneRes, { uci: null, source: 'none', prob: null, wdl: null, topMoves: null });
});

export const run = suite.run;
if (isMainModule(import.meta.url)) {
  await runStandalone(suite);
}
