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

  // Default maxPlies (12) covers Sector II–IV 7–12 ply lines (e.g. crypt_gambit ply-7 Ng5)
  const deepBook = ['e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+ c6'];
  const deepChess = new Chess();
  for (const uci of ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6']) {
    assert.ok(deepChess.moveUci(uci));
  }
  assert.deepEqual(matchOpeningBookCandidates(deepChess, deepBook), ['f3g5']);
  const deepPicked = await adapter.pickBossMove(deepChess, {
    openingBook: deepBook,
    rng: () => 0
  });
  assert.equal(deepPicked.source, 'book');
  assert.equal(deepPicked.uci, 'f3g5');

  // Reaches ply 11 (12th half-move) under default cap and stops at ply 12
  for (const uci of ['f3g5', 'd7d5', 'e4d5', 'c6a5', 'c4b5']) {
    assert.ok(deepChess.moveUci(uci));
  }
  assert.deepEqual(matchOpeningBookCandidates(deepChess, deepBook), ['c7c6']);
  assert.ok(deepChess.moveUci('c7c6'));
  assert.deepEqual(matchOpeningBookCandidates(deepChess, ['e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+ c6 dxc6']), []);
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

suite.test('blunderFilterCp prunes high-CPL blunders vs Stockfish true refBestCp and renormalizes surviving probs', async () => {
  const { Chess } = await importChesscrypt('chess.js');
  const { EngineAdapter } = await importChesscrypt('adapters/engine-adapter.js');

  const chess = new Chess(); // 32 pieces (middlegame/opening)
  const rootFen = chess.fen();
  const fenAfter = (uci) => {
    const c = chess.clone();
    assert.ok(c.moveUci(uci));
    return c.fen();
  };

  // True Stockfish refBestMove is e2e4 (+40 cp for White).
  // d2d4 is +10 cp (loss 30 cp <= 130 -> survives).
  // g1f3 is -50 cp (loss 90 cp <= 130 -> survives).
  // f2f3 is -250 cp (loss 290 cp > 130 -> PRUNED!).
  const evalByFen = new Map([
    [rootFen, { cp: 40, mate: null, bestMove: 'e2e4', pv: ['e2e4'] }],
    // Side-to-move after White's move is Black -> negate White's cp!
    [fenAfter('d2d4'), { cp: -10, mate: null, bestMove: 'd7d5', pv: ['d7d5'] }],
    [fenAfter('g1f3'), { cp: 50, mate: null, bestMove: 'd7d5', pv: ['d7d5'] }],
    [fenAfter('f2f3'), { cp: 250, mate: null, bestMove: 'e7e5', pv: ['e7e5'] }]
  ]);

  let sfCalls = 0;
  const adapter = new EngineAdapter({
    maia: {
      isReady: () => true,
      predictMove: async () => ({
        uci: 'f2f3',
        prob: 0.55,
        distribution: [
          { uci: 'f2f3', prob: 0.55 }, // blunder!
          { uci: 'd2d4', prob: 0.30 }, // survives (0.30 / 0.45 = 2/3)
          { uci: 'g1f3', prob: 0.15 }  // survives (0.15 / 0.45 = 1/3)
        ]
      })
    },
    judge: {
      isReady: () => true,
      evaluate: async (fen) => {
        sfCalls++;
        return evalByFen.get(fen) || { cp: 0, mate: null, bestMove: null, pv: [] };
      }
    }
  });

  // rng=0.1 picks first surviving move (d2d4); rng=0.9 picks second surviving move (g1f3)
  const r1 = await adapter.pickBossMove(chess, { selfElo: 1850, blunderFilterCp: 130, rng: () => 0.1 });
  assert.equal(r1.source, 'maia_sf_filter');
  assert.equal(r1.injectedBest, false);
  assert.equal(r1.fastPath, false);
  assert.equal(r1.uci, 'd2d4');
  assert.equal(r1.topMoves.length, 2);
  assert.ok(!r1.topMoves.some((m) => m.uci === 'f2f3'), 'Blunder f2f3 must be pruned');
  assert.ok(Math.abs(r1.topMoves[0].prob - 2 / 3) < 1e-6);
  assert.ok(Math.abs(r1.topMoves[1].prob - 1 / 3) < 1e-6);
  assert.ok(sfCalls >= 4, 'Expected root anchor + candidate evaluations');

  const r2 = await adapter.pickBossMove(chess, { selfElo: 1850, blunderFilterCp: 130, rng: () => 0.9 });
  assert.equal(r2.uci, 'g1f3');
});

suite.test('blunderFilterCp triggers True-Best Injection Fallback when all Maia candidates miss only-move or forced mate', async () => {
  const { Chess } = await importChesscrypt('chess.js');
  const { EngineAdapter } = await importChesscrypt('adapters/engine-adapter.js');

  // Quiet forced Mate-in-2 (1. Qh6! threatens Qg7#; 20+ pieces)
  const mateFen = '5rk1/5p1p/5Pp1/8/8/8/3Q1PPP/3R2K1 w - - 0 35';
  const chess = new Chess(mateFen);
  const fenAfter = (uci) => {
    const c = chess.clone();
    assert.ok(c.moveUci(uci));
    return c.fen();
  };

  // Maia misses d2h6 completely and suggests non-mating moves d2d7 / d1e1
  const evalByFen = new Map([
    [mateFen, { cp: null, mate: 2, bestMove: 'd2h6', pv: ['d2h6'] }],
    [fenAfter('d2d7'), { cp: -180, mate: null, bestMove: 'f8a8', pv: ['f8a8'] }],
    [fenAfter('d1e1'), { cp: -120, mate: null, bestMove: 'f8a8', pv: ['f8a8'] }]
  ]);

  const adapter = new EngineAdapter({
    maia: {
      isReady: () => true,
      predictMove: async () => ({
        uci: 'd2d7',
        prob: 0.6,
        distribution: [
          { uci: 'd2d7', prob: 0.60 },
          { uci: 'd1e1', prob: 0.40 }
        ]
      })
    },
    judge: {
      isReady: () => true,
      evaluate: async (fen) => evalByFen.get(fen) || { cp: 0, mate: null, bestMove: null, pv: [] }
    }
  });

  const res = await adapter.pickBossMove(chess, { selfElo: 2000, blunderFilterCp: 110, rng: () => 0.2 });
  assert.equal(res.source, 'maia_sf_filter');
  assert.equal(res.injectedBest, true);
  assert.equal(res.uci, 'd2h6', 'Must inject Stockfish refBestMove d2h6 when Maia misses forced mate');

  // Also test non-mate only-move defense where every Maia candidate loses > 110 cp vs refBestCp
  const onlyChess = new Chess();
  const rootFen = onlyChess.fen();
  const onlyAdapter = new EngineAdapter({
    maia: {
      isReady: () => true,
      predictMove: async () => ({
        uci: 'a2a3',
        prob: 0.5,
        distribution: [
          { uci: 'a2a3', prob: 0.50 },
          { uci: 'h2h3', prob: 0.50 }
        ]
      })
    },
    judge: {
      isReady: () => true,
      evaluate: async (fen) => {
        if (fen === rootFen) return { cp: 150, mate: null, bestMove: 'e2e4', pv: ['e2e4'] };
        // Every Maia candidate drops to -200 cp for White (i.e. +200 cp for Black to move)
        return { cp: 200, mate: null, bestMove: 'e7e5', pv: ['e7e5'] };
      }
    }
  });
  const onlyRes = await onlyAdapter.pickBossMove(onlyChess, { selfElo: 2000, blunderFilterCp: 110 });
  assert.equal(onlyRes.injectedBest, true);
  assert.equal(onlyRes.uci, 'e2e4');
});

suite.test('blunderFilterCp enforces <=7-piece endgame tighten (min(cp, 70), no 0.85 skip) while keeping middlegame 0.85 fast-path', async () => {
  const { Chess } = await importChesscrypt('chess.js');
  const { EngineAdapter, countBoardPieces } = await importChesscrypt('adapters/engine-adapter.js');

  // 1. Middlegame (> 7 pieces) with top Maia prob >= 0.85 -> fast-path skips Stockfish completely!
  const midChess = new Chess();
  assert.equal(countBoardPieces(midChess), 32);
  let midSfCalls = 0;
  const midAdapter = new EngineAdapter({
    maia: {
      isReady: () => true,
      predictMove: async () => ({
        uci: 'e2e4',
        prob: 0.90,
        distribution: [
          { uci: 'e2e4', prob: 0.90 },
          { uci: 'd2d4', prob: 0.10 }
        ]
      })
    },
    judge: {
      isReady: () => true,
      evaluate: async () => {
        midSfCalls++;
        return { cp: 0, mate: null, bestMove: 'd2d4', pv: ['d2d4'] };
      }
    }
  });
  const midRes = await midAdapter.pickBossMove(midChess, { selfElo: 1850, blunderFilterCp: 160 });
  assert.equal(midRes.fastPath, true);
  assert.equal(midRes.isPureEndgame, false);
  assert.equal(midRes.effectiveFilterCp, 160);
  assert.equal(midRes.uci, 'e2e4');
  assert.equal(midSfCalls, 0, 'Middlegame prob >= 0.85 fast path must make 0 Stockfish calls');

  // 2. Pure Endgame (<= 7 pieces, 3 pieces K+P vs K) with top Maia prob = 0.92:
  //    MUST NOT skip Stockfish! Must tighten effectiveFilterCp from 160 -> 70 cp!
  //    Natural-looking d5d6 (loss 120 cp: would survive 160 cp, MUST BE PRUNED at 70 cp!) -> injects d4e5!
  const egFen = '8/3k4/8/3P4/3K4/8/8/8 w - - 0 55';
  const egChess = new Chess(egFen);
  assert.equal(countBoardPieces(egChess), 3);

  const egAfterD6 = egChess.clone();
  assert.ok(egAfterD6.moveUci('d5d6'));

  let egSfCalls = 0;
  const egAdapter = new EngineAdapter({
    maia: {
      isReady: () => true,
      predictMove: async () => ({
        uci: 'd5d6',
        prob: 0.92,
        distribution: [
          { uci: 'd5d6', prob: 0.92 }, // loses 120 cp (0 vs +120) -> pruned by tightened 70 cp cap!
          { uci: 'd4c4', prob: 0.08 }  // loses 100 cp (+20 vs +120) -> also pruned at 70 cp!
        ]
      })
    },
    judge: {
      isReady: () => true,
      evaluate: async (fen) => {
        egSfCalls++;
        if (fen === egFen) return { cp: 120, mate: null, bestMove: 'd4e5', pv: ['d4e5'] };
        if (fen === egAfterD6.fen()) return { cp: 0, mate: null, bestMove: 'd7d6', pv: ['d7d6'] };
        return { cp: -20, mate: null, bestMove: 'd7d6', pv: ['d7d6'] };
      }
    }
  });

  const egRes = await egAdapter.pickBossMove(egChess, { selfElo: 1750, blunderFilterCp: 160 });
  assert.equal(egRes.isPureEndgame, true);
  assert.equal(egRes.effectiveFilterCp, 70);
  assert.equal(egRes.fastPath, false, 'Pure endgame (<= 7 pcs) must NEVER take the prob >= 0.85 fast path');
  assert.equal(egRes.injectedBest, true);
  assert.equal(egRes.uci, 'd4e5', 'Tightened 70 cp endgame filter must inject refBestMove d4e5');
  assert.ok(egSfCalls >= 2);
});

suite.test('blunderFilterCp cancels cleanly on cancelAll() with zero leaked worker calls', async () => {
  const { Chess } = await importChesscrypt('chess.js');
  const { EngineAdapter } = await importChesscrypt('adapters/engine-adapter.js');

  const chess = new Chess();
  let evalCalls = 0;
  const adapter = new EngineAdapter({
    maia: {
      isReady: () => true,
      predictMove: async () => ({
        uci: 'e2e4',
        prob: 0.4,
        distribution: [
          { uci: 'e2e4', prob: 0.4 },
          { uci: 'd2d4', prob: 0.3 },
          { uci: 'g1f3', prob: 0.3 }
        ]
      })
    },
    judge: {
      isReady: () => true,
      cancelAll: () => {},
      evaluate: async () => {
        evalCalls++;
        // Cancel immediately after first root anchor call starts
        adapter.cancelAll();
        return { cp: 20, mate: null, bestMove: 'c2c4', pv: ['c2c4'] };
      }
    }
  });

  const res = await adapter.pickBossMove(chess, { selfElo: 1900, blunderFilterCp: 120 });
  assert.equal(res, null, 'Cancelled pickBossMove must resolve to null');
  assert.equal(evalCalls, 1, 'Cancelled filter loop must not issue any subsequent Stockfish calls');
});

suite.test('blunderFilterCp falls back to raw Maia move when Stockfish fails without cancellation', async () => {
  const { Chess } = await importChesscrypt('chess.js');
  const { EngineAdapter } = await importChesscrypt('adapters/engine-adapter.js');

  const chess = new Chess();

  // Case 1: Root anchor Stockfish call fails (returns null) without user cancellation
  const rootFailAdapter = new EngineAdapter({
    maia: {
      isReady: () => true,
      predictMove: async () => ({
        uci: 'e2e4',
        prob: 0.45,
        distribution: [
          { uci: 'e2e4', prob: 0.45 },
          { uci: 'd2d4', prob: 0.35 }
        ]
      })
    },
    judge: {
      isReady: () => true,
      evaluate: async () => null
    }
  });

  const rootFailRes = await rootFailAdapter.pickBossMove(chess, { selfElo: 1850, blunderFilterCp: 130 });
  assert.ok(rootFailRes, 'Non-cancel Stockfish failure on root anchor must NOT return null and stall boss turn');
  assert.equal(rootFailRes.uci, 'e2e4');
  assert.equal(rootFailRes.source, 'maia');

  // Case 2: Candidate Stockfish call throws mid-filter without user cancellation
  let calls = 0;
  const candFailAdapter = new EngineAdapter({
    maia: {
      isReady: () => true,
      predictMove: async () => ({
        uci: 'd2d4',
        prob: 0.5,
        distribution: [
          { uci: 'd2d4', prob: 0.5 },
          { uci: 'e2e4', prob: 0.5 }
        ]
      })
    },
    judge: {
      isReady: () => true,
      evaluate: async () => {
        calls++;
        if (calls === 1) return { cp: 25, mate: null, bestMove: 'c2c4', pv: ['c2c4'] };
        throw new Error('Stockfish worker crashed');
      }
    }
  });

  const candFailRes = await candFailAdapter.pickBossMove(chess, { selfElo: 1850, blunderFilterCp: 130 });
  assert.ok(candFailRes, 'Non-cancel Stockfish crash mid-filter must fall back to Maia instead of stalling');
  assert.equal(candFailRes.uci, 'd2d4');
  assert.equal(candFailRes.source, 'maia');
});

export const run = suite.run;
if (isMainModule(import.meta.url)) {
  await runStandalone(suite);
}
