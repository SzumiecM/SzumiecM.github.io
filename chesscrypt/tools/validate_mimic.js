/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chesscrypt — Standalone Browser Validation Harness for Adaptive Mimic Boss
 *
 * Strictly testing-only (unlinked from index.html). Evaluates real production
 * `maia3-5m.fp16.onnx` candidate distributions at 1200 Elo (Mirror Wraith)
 * plus Stockfish 19 WASM (`judge.js`) centipawn loss deltas on flipped top moves.
 */

import { Chess } from '../chess.js?v=1';
import { Maia3Engine, MOVE_TAG, computeBossMoveTags } from '../maia.js?v=8';
import { StockfishJudge, evalForColor } from '../judge.js?v=9';
import {
  applyMimicStyleOverridesToCandidates,
  matchOpeningBookCandidates
} from '../adapters/engine-adapter.js?v=11';
import { buildMimicCounterPlan } from '../campaign/habit-profiler.js?v=4';

const MIMIC_ELO = 1200;
const SF_EVAL_NODES = 24000;

const QUEEN_TRADE_POSITIONS = [
  {
    id: 'qt_scand_qf3',
    label: 'Scandinavian 3. Qf3 (Black Qxf3 vs Qe6/Qa5)',
    moves: ['e2e4', 'd7d5', 'e4d5', 'd8d5', 'd1f3'],
    tradeMoves: ['d5f3']
  },
  {
    id: 'qt_berlin_qxd8',
    label: 'Open d-file Queen Tension Qxd8+ (White)',
    fen: 'r1bqk2r/ppp2ppp/2n2n2/2b1p3/4P3/2N2N2/PPP2PPP/R1BQKB1R w KQkq - 0 6',
    tradeMoves: ['d1d8']
  },
  {
    id: 'qt_sicilian_dfile',
    label: 'Open d-file Queen Tension Qxd1+ (Black)',
    fen: 'r2qkb1r/pp3ppp/2n2n2/2p1p3/4P3/2N2N2/PPP2PPP/R1BQKB1R b KQkq - 0 7',
    tradeMoves: ['d8d1']
  },
  {
    id: 'qt_french_exchange',
    label: 'French Exchange Qe2 vs Qe7 Trade (White Qxe7)',
    moves: ['e2e4', 'e7e6', 'd2d4', 'd7d5', 'e4d5', 'e6d5', 'g1f3', 'g8f6', 'f1d3', 'f8d6', 'e1g1', 'e8g8', 'f1e1', 'f8e8', 'd1e2', 'd8e7'],
    tradeMoves: ['e2e7']
  },
  {
    id: 'qt_qgd_qa4_qd7',
    label: 'Forced-Bypass Check: QGD Free Queen Qxa4 (Black)',
    fen: 'r1b2rk1/pp1q1ppp/4pn2/2pp4/Q7/2P1PN2/PP1PBPPP/R1B2RK1 b - - 2 9',
    tradeMoves: ['d7a4'],
    expectForcedBypass: true
  }
];

const KINGSIDE_STORM_POSITIONS = [
  // Realistic non-Sicilian 1200 middlegames right after opponent castles kingside (O-O)
  {
    id: 'ks_italian_oo_w',
    label: 'Italian After Black O-O (White)',
    moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'd2d3', 'g8f6', 'b1c3', 'd7d6', 'c1e3', 'e8g8']
  },
  {
    id: 'ks_four_knights_oo_w',
    label: 'Four Knights After Black O-O (White)',
    moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'b1c3', 'g8f6', 'f1b5', 'f8b4', 'd2d3', 'e8g8', 'c1d2', 'd7d6']
  },
  {
    id: 'ks_london_oo_w',
    label: 'London System After Black O-O (White)',
    moves: ['d2d4', 'd7d5', 'c1f4', 'g8f6', 'e2e3', 'e7e6', 'b1d2', 'f8d6', 'f4g3', 'e8g8', 'g1f3', 'c7c5', 'c2c3', 'b8c6']
  },
  // Sharp unbalanced structures
  {
    id: 'ks_dragon_yugoslav_w',
    label: 'Sicilian Dragon Yugoslav O-O-O / g4 / h4 (White)',
    moves: ['e2e4', 'c7c5', 'g1f3', 'd7d6', 'd2d4', 'c5d4', 'f3d4', 'g8f6', 'b1c3', 'g7g6', 'c1e3', 'f8g7', 'f2f3', 'e8g8', 'd1d2', 'b8c6']
  },
  {
    id: 'ks_yugoslav_push_w',
    label: 'Yugoslav Post-O-O-O Pawn Storm h4/g4 (White)',
    moves: ['e2e4', 'c7c5', 'g1f3', 'd7d6', 'd2d4', 'c5d4', 'f3d4', 'g8f6', 'b1c3', 'g7g6', 'c1e3', 'f8g7', 'f2f3', 'e8g8', 'd1d2', 'b8c6', 'f1c4', 'c8d7', 'e1c1', 'a8c8', 'c4b3', 'c6e5']
  },
  {
    id: 'ks_kid_black_storm',
    label: 'King’s Indian Attacking f5/g5 vs White O-O (Black)',
    fen: 'r1bq1rk1/ppp1n1bp/3p1np1/3Pp3/2P1P3/2N2N2/PP2BPPP/R1BQ1RK1 b - - 2 9'
  },
  {
    id: 'ks_french_storm_w',
    label: 'French Classical h4 / g4 vs Black O-O (White)',
    fen: 'r1bq1rk1/pp1nbppp/2p1pn2/3pP3/3P4/2N2N2/PPP1BPPP/R1BQ1RK1 w - - 2 9'
  }
];

const OVEREXTENSION_POSITIONS = [
  {
    id: 'ov_italian_dev_b',
    label: 'Italian Development vs Early Queen Sortie (Black)',
    moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'e1g1', 'g8f6', 'd2d3']
  },
  {
    id: 'ov_qgd_solid_w',
    label: 'QGD Solid Castling & Development (White)',
    moves: ['d2d4', 'd7d5', 'c2c4', 'e7e6', 'b1c3', 'g8f6', 'g1f3', 'f8e7', 'c1f4', 'e8g8']
  },
  {
    id: 'ov_caro_counter_b',
    label: 'Caro-Kann Solid Development (Black)',
    moves: ['e2e4', 'c7c6', 'd2d4', 'd7d5', 'b1c3', 'd5e4', 'c3e4', 'c8f5', 'e4g3', 'f5g6', 'h2h4', 'h7h6', 'g1f3']
  },
  {
    id: 'ov_scotch_dev_b',
    label: 'Scotch Recapture & Development (Black)',
    moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'd2d4', 'e5d4', 'f3d4', 'g8f6', 'b1c3']
  }
];

// Borderline 3%-15% risky weakening flank pushes / forced recaptures when castled same-side
const BORDERLINE_RISK_POSITIONS = [
  {
    id: 'risk_italian_g4_w',
    label: 'Same-Side O-O Italian: Risky g4/h4/f4 Flings (White)',
    moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'e1g1', 'g8f6', 'd2d3', 'd7d6', 'c2c3', 'e8g8'],
    riskyMoves: ['g2g4', 'h2h4', 'f2f4']
  },
  {
    id: 'risk_qgd_recapture_w',
    label: 'QGD Forced Recapture Bxc4 vs Flank Push g4/h4 (White)',
    moves: ['d2d4', 'd7d5', 'c2c4', 'e7e6', 'b1c3', 'g8f6', 'g1f3', 'f8e7', 'c1f4', 'e8g8', 'e2e3', 'c7c5', 'f1d3', 'b8c6', 'e1g1', 'd5c4'],
    riskyMoves: ['g2g4', 'h2h4', 'f2f4']
  },
  {
    id: 'risk_ruy_g5_b',
    label: 'Same-Side O-O Ruy Lopez: Risky g5/h5/f5 Flings (Black)',
    moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6', 'b5a4', 'g8f6', 'e1g1', 'f8e7', 'f1e1', 'b7b5', 'a4b3', 'e8g8', 'c2c3'],
    riskyMoves: ['g7g5', 'h7h5', 'f7f5']
  }
];

function buildChess(pos) {
  const c = new Chess();
  if (pos.fen) {
    c.load(pos.fen);
    return c;
  }
  for (const uci of pos.moves || []) {
    if (!c.moveUci(uci)) {
      throw new Error(`Illegal test move ${uci} in ${pos.id}`);
    }
  }
  return c;
}

function sumProb(dist, predicate) {
  let total = 0;
  for (const item of dist || []) {
    if (predicate(item)) total += Number(item.prob) || 0;
  }
  return total;
}

function pct(x) {
  return `${(x * 100).toFixed(1)}%`;
}

function deltaPct(after, before) {
  const diff = (after - before) * 100;
  return `${diff >= 0 ? '+' : ''}${diff.toFixed(1)} pp`;
}

function scoreCp(ev) {
  if (!ev) return 0;
  if (ev.mate !== null && ev.mate !== undefined) {
    return ev.mate >= 0 ? 1000 : -1000;
  }
  return Math.max(-1000, Math.min(1000, ev.cp ?? 0));
}

const dom = {
  maiaDot: document.getElementById('maiaDot'),
  maiaStatus: document.getElementById('maiaStatus'),
  sfDot: document.getElementById('sfDot'),
  sfStatus: document.getElementById('sfStatus'),
  btnRun: document.getElementById('btnRunMimicEval'),
  btnCopy: document.getElementById('btnCopyReport'),
  progress: document.getElementById('evalProgress'),
  output: document.getElementById('reportOutput')
};

const maia = new Maia3Engine();
const judge = new StockfishJudge();
let lastMarkdown = '';

async function ensureEngines() {
  let maiaOk = maia.isReady();
  let sfOk = judge.isReady();

  if (!maiaOk) {
    dom.maiaDot.className = 'dot loading';
    dom.maiaStatus.textContent = 'Maia-3: loading…';
    const res = await maia.init((p, label) => {
      dom.maiaStatus.textContent = `Maia-3: ${Math.round(p)}% (${label})`;
    });
    maiaOk = Boolean(res.ok);
    dom.maiaDot.className = maiaOk ? 'dot ready' : 'dot error';
    dom.maiaStatus.textContent = maiaOk ? 'Maia-3: ready (5M)' : `Maia-3: failed (${res.reason})`;
  }

  if (!sfOk) {
    dom.sfDot.className = 'dot loading';
    dom.sfStatus.textContent = 'Stockfish 19: loading…';
    const res = await judge.init();
    sfOk = Boolean(res?.ok || judge.isReady());
    dom.sfDot.className = sfOk ? 'dot ready' : 'dot error';
    dom.sfStatus.textContent = sfOk ? 'Stockfish 19: ready' : 'Stockfish 19: unavailable';
  }

  return { maiaOk, sfOk };
}

async function evalMoveCp(chess, uci) {
  if (!judge.isReady() || !uci) return null;
  const mover = chess.turn;
  const sim = chess.clone();
  if (!sim.moveUci(uci)) return null;
  const raw = await judge.evaluate(sim.fen(), { nodes: SF_EVAL_NODES });
  if (!raw) return null;
  return scoreCp(evalForColor(raw, sim.turn, mover));
}

async function formatFlipCpl(chess, baseUci, mimicUci) {
  if (!baseUci || !mimicUci) return '—';
  if (baseUci === mimicUci) return '0 cp';
  if (!judge.isReady()) return 'n/a';
  const [cpBase, cpMimic] = await Promise.all([
    evalMoveCp(chess, baseUci),
    evalMoveCp(chess, mimicUci)
  ]);
  if (cpBase === null || cpMimic === null) return 'n/a';
  const diff = cpMimic - cpBase;
  return `${diff >= 0 ? '+' : ''}${Math.round(diff)} cp`;
}

async function queryDistribution(chess, styleOverrides = null) {
  const tags = styleOverrides ? computeBossMoveTags(chess) : null;
  // Query the exact same raw Maia-3 distribution (T = 0.95, style: null) that
  // `engine-adapter.js` fetches for Mimic turns so forced-move bypass is an exact 0.0 pp match.
  const pred = await maia.predictMove(chess, {
    selfElo: MIMIC_ELO,
    oppoElo: MIMIC_ELO,
    temperature: 0.95,
    style: null,
    moveTags: null,
    returnDistribution: true
  });
  const dist = Array.isArray(pred?.distribution) && pred.distribution.length > 0
    ? pred.distribution
    : (pred?.topMoves || []);
  if (!styleOverrides) return dist;
  return applyMimicStyleOverridesToCandidates(chess, dist, styleOverrides, tags);
}

async function runAudit() {
  dom.btnRun.disabled = true;
  dom.btnCopy.disabled = true;
  dom.output.textContent = 'Booting local Maia-3 5M ONNX + Stockfish 19 WASM workers…';

  const { maiaOk } = await ensureEngines();
  if (!maiaOk) {
    dom.output.textContent = 'Maia-3 failed to initialize. Serve chesscrypt/ over HTTP with vendor files installed.';
    dom.btnRun.disabled = false;
    return;
  }

  const lines = [];
  lines.push('# Chess Crypt — Adaptive Mimic Boss Maia-3 + Stockfish Audit (1200 Elo)');
  lines.push('');

  const qtPlanW = buildMimicCounterPlan({
    games: 5,
    earlyQueenTradeRate: 0.8,
    castleSide: { k: 2, q: 0, none: 3 }
  }, 'w', 'en');
  const qtPlanB = buildMimicCounterPlan({
    games: 5,
    earlyQueenTradeRate: 0.8,
    castleSide: { k: 2, q: 0, none: 3 }
  }, 'b', 'en');

  const ksPlanW = buildMimicCounterPlan({
    games: 5,
    earlyQueenTradeRate: 0.0,
    castleSide: { k: 5, q: 0, none: 0 },
    avgCastleMove: 6
  }, 'w', 'en');
  const ksPlanB = buildMimicCounterPlan({
    games: 5,
    earlyQueenTradeRate: 0.0,
    castleSide: { k: 5, q: 0, none: 0 },
    avgCastleMove: 6
  }, 'b', 'en');

  const ovPlanW = buildMimicCounterPlan({
    games: 5,
    earlyQueenTradeRate: 0.0,
    castleSide: { k: 1, q: 0, none: 4 },
    captureAggressionRate: 0.42
  }, 'w', 'en');
  const ovPlanB = buildMimicCounterPlan({
    games: 5,
    earlyQueenTradeRate: 0.0,
    castleSide: { k: 1, q: 0, none: 4 },
    captureAggressionRate: 0.42
  }, 'b', 'en');

  let done = 0;
  const total =
    QUEEN_TRADE_POSITIONS.length +
    KINGSIDE_STORM_POSITIONS.length +
    OVEREXTENSION_POSITIONS.length +
    BORDERLINE_RISK_POSITIONS.length;

  const step = (msg) => {
    done++;
    dom.progress.textContent = `${done}/${total} · ${msg}`;
  };

  // 1. Early Queen-Trade Avoidance + Forced-Move Bypass
  lines.push('## 1. Early-Queen-Trader Counter (`avoidQueenTrades: true`, forced-move bypass `>= 75%`)');
  lines.push('| Position | Baseline P(Q-trade) | Mimic P(Q-trade) | Delta | Top Move (Base -> Mimic) | SF Δcp |');
  lines.push('|---|---:|---:|---:|---|---:|');
  let qtNonForcedBase = 0;
  let qtNonForcedMimic = 0;
  let qtNonForcedCount = 0;
  for (const pos of QUEEN_TRADE_POSITIONS) {
    step(pos.id);
    const chess = buildChess(pos);
    const baseDist = await queryDistribution(chess, null);
    const mimicDist = await queryDistribution(chess, qtPlanW.styleOverrides);
    const tradeSet = new Set(pos.tradeMoves);
    const pBase = sumProb(baseDist, (c) => tradeSet.has(c.uci));
    const pMimic = sumProb(mimicDist, (c) => tradeSet.has(c.uci));
    if (!pos.expectForcedBypass) {
      qtNonForcedBase += pBase;
      qtNonForcedMimic += pMimic;
      qtNonForcedCount++;
    }
    const sfDelta = await formatFlipCpl(chess, baseDist[0]?.uci, mimicDist[0]?.uci);
    lines.push(
      `| ${pos.label} | ${pct(pBase)} | ${pct(pMimic)} | ${deltaPct(pMimic, pBase)} | \`${baseDist[0]?.uci || '-'}\` -> \`${mimicDist[0]?.uci || '-'}\` | ${sfDelta} |`
    );
  }
  lines.push(`**Average non-forced Q-trade probability:** ${pct(qtNonForcedBase / qtNonForcedCount)} -> ${pct(qtNonForcedMimic / qtNonForcedCount)} (${deltaPct(qtNonForcedMimic / qtNonForcedCount, qtNonForcedBase / qtNonForcedCount)})`);
  lines.push('');

  // 2. Kingside-Castler Storm (Non-Sicilian 1200 O-O Middlegames + Sharp Structures)
  lines.push('## 2. Kingside-Castler Counter (`castleStormSide: "k"`, style `relentless`)');
  lines.push('| Position | Baseline P(Storm/O-O-O/Check) | Mimic P(Storm/O-O-O/Check) | Delta | Top Move (Base -> Mimic) | SF Δcp |');
  lines.push('|---|---:|---:|---:|---|---:|');
  let ksBaseSum = 0;
  let ksMimicSum = 0;
  for (const pos of KINGSIDE_STORM_POSITIONS) {
    step(pos.id);
    const chess = buildChess(pos);
    const legal = new Map(chess.legalMoves().map((m) => [m.uci, m]));
    const tags = computeBossMoveTags(chess) || {};
    const isStormMove = (c) => {
      const m = legal.get(c.uci);
      const mask = tags[c.uci] || 0;
      if (!m) return false;
      const toCol = m.to & 7;
      return Boolean(
        m.flags === 'q' ||
        (m.piece === 'p' && toCol >= 5) ||
        (mask & MOVE_TAG.PAWN_PUSH_KING) ||
        (mask & MOVE_TAG.CHECK)
      );
    };
    const baseDist = await queryDistribution(chess, null);
    const mimicDist = await queryDistribution(chess, ksPlanW.styleOverrides);
    const pBase = sumProb(baseDist, isStormMove);
    const pMimic = sumProb(mimicDist, isStormMove);
    ksBaseSum += pBase;
    ksMimicSum += pMimic;
    const sfDelta = await formatFlipCpl(chess, baseDist[0]?.uci, mimicDist[0]?.uci);
    lines.push(
      `| ${pos.label} | ${pct(pBase)} | ${pct(pMimic)} | ${deltaPct(pMimic, pBase)} | \`${baseDist[0]?.uci || '-'}\` -> \`${mimicDist[0]?.uci || '-'}\` | ${sfDelta} |`
    );
  }
  lines.push(`**Average storm/attack probability:** ${pct(ksBaseSum / KINGSIDE_STORM_POSITIONS.length)} -> ${pct(ksMimicSum / KINGSIDE_STORM_POSITIONS.length)} (${deltaPct(ksMimicSum / KINGSIDE_STORM_POSITIONS.length, ksBaseSum / KINGSIDE_STORM_POSITIONS.length)})`);
  lines.push('');

  // 3. Overextension Counter-Punch
  lines.push('## 3. Capture-Aggressor Counter (`punishOverextension: true`, style `steadfast`)');
  lines.push('| Position | Baseline P(Solid/Dev/Castle) | Mimic P(Solid/Dev/Castle) | Delta | Top Move (Base -> Mimic) | SF Δcp |');
  lines.push('|---|---:|---:|---:|---|---:|');
  let ovBaseSum = 0;
  let ovMimicSum = 0;
  for (const pos of OVEREXTENSION_POSITIONS) {
    step(pos.id);
    const chess = buildChess(pos);
    const tags = computeBossMoveTags(chess) || {};
    const isSolid = (c) => Boolean((tags[c.uci] || 0) & (MOVE_TAG.CASTLE | MOVE_TAG.DEVELOPMENT));
    const baseDist = await queryDistribution(chess, null);
    const mimicDist = await queryDistribution(chess, ovPlanW.styleOverrides);
    const pBase = sumProb(baseDist, isSolid);
    const pMimic = sumProb(mimicDist, isSolid);
    ovBaseSum += pBase;
    ovMimicSum += pMimic;
    const sfDelta = await formatFlipCpl(chess, baseDist[0]?.uci, mimicDist[0]?.uci);
    lines.push(
      `| ${pos.label} | ${pct(pBase)} | ${pct(pMimic)} | ${deltaPct(pMimic, pBase)} | \`${baseDist[0]?.uci || '-'}\` -> \`${mimicDist[0]?.uci || '-'}\` | ${sfDelta} |`
    );
  }
  lines.push(`**Average solid/dev probability:** ${pct(ovBaseSum / OVEREXTENSION_POSITIONS.length)} -> ${pct(ovMimicSum / OVEREXTENSION_POSITIONS.length)} (${deltaPct(ovMimicSum / OVEREXTENSION_POSITIONS.length, ovBaseSum / OVEREXTENSION_POSITIONS.length)})`);
  lines.push('');

  // 4. Borderline 3%-15% Risky Flank-Push / Forced-Recapture Guard
  lines.push('## 4. Borderline Risky Flank-Push & Forced-Recapture Guard');
  lines.push('| Position | Baseline P(Risky) | Kingside-Storm P(Risky) | Top Move (Base -> Storm) | SF Δcp |');
  lines.push('|---|---:|---:|---|---:|');
  for (const pos of BORDERLINE_RISK_POSITIONS) {
    step(pos.id);
    const chess = buildChess(pos);
    const riskySet = new Set(pos.riskyMoves);
    const baseDist = await queryDistribution(chess, null);
    const ksDist = await queryDistribution(chess, ksPlanW.styleOverrides);
    const pBase = sumProb(baseDist, (c) => riskySet.has(c.uci));
    const pKs = sumProb(ksDist, (c) => riskySet.has(c.uci));
    const sfDelta = await formatFlipCpl(chess, baseDist[0]?.uci, ksDist[0]?.uci);
    lines.push(
      `| ${pos.label} | ${pct(pBase)} | ${pct(pKs)} | \`${baseDist[0]?.uci || '-'}\` -> \`${ksDist[0]?.uci || '-'}\` | ${sfDelta} |`
    );
  }
  lines.push('');

  // 5. Multi-Ply Opening Counter-Book Audit (Mimic as Black AND White)
  lines.push('## 5. Opening Counter-Book Audit (Black & White)');
  const afterE4 = buildChess({ id: 'b_e4', moves: ['e2e4'] });
  const afterD4 = buildChess({ id: 'b_d4', moves: ['d2d4'] });
  const afterSic = buildChess({ id: 'b_sic', moves: ['e2e4', 'c7c5', 'g1f3'] });
  const startPos = buildChess({ id: 'w_start', moves: [] });
  const afterE4E5 = buildChess({ id: 'w_e4e5', moves: ['e2e4', 'e7e5'] });

  lines.push(`- **Mimic as Black** vs \`1. e4\` (Kingside-Castler): \`${matchOpeningBookCandidates(afterE4, ksPlanW.openingCounterBook, 6).join(', ') || 'none'}\``);
  lines.push(`- **Mimic as Black** vs \`1. d4\` (Kingside-Castler): \`${matchOpeningBookCandidates(afterD4, ksPlanW.openingCounterBook, 6).join(', ') || 'none'}\``);
  lines.push(`- **Mimic as Black** vs \`1. e4 c5 2. Nf3\` (Kingside-Castler): \`${matchOpeningBookCandidates(afterSic, ksPlanW.openingCounterBook, 6).join(', ') || 'none'}\``);
  lines.push(`- **Mimic as Black** vs \`1. e4\` (Capture-Aggressor): \`${matchOpeningBookCandidates(afterE4, ovPlanW.openingCounterBook, 6).join(', ') || 'none'}\``);
  lines.push(`- **Mimic as White** at move 1 (Kingside-Castler): \`${matchOpeningBookCandidates(startPos, ksPlanB.openingCounterBook, 6).join(', ') || 'none'}\``);
  lines.push(`- **Mimic as White** after \`1. e4 e5\` (Early-Queen-Trader): \`${matchOpeningBookCandidates(afterE4E5, qtPlanB.openingCounterBook, 6).join(', ') || 'none'}\``);
  lines.push(`- **Mimic as White** at move 1 (Capture-Aggressor): \`${matchOpeningBookCandidates(startPos, ovPlanB.openingCounterBook, 6).join(', ') || 'none'}\``);

  lastMarkdown = lines.join('\n');
  dom.output.textContent = lastMarkdown;
  dom.progress.textContent = 'Audit complete.';
  dom.btnCopy.disabled = false;
  dom.btnRun.disabled = false;
}

dom.btnRun.addEventListener('click', () => {
  runAudit().catch((err) => {
    dom.output.textContent = `Audit error: ${err?.message || String(err)}`;
    dom.btnRun.disabled = false;
  });
});

dom.btnCopy.addEventListener('click', async () => {
  if (!lastMarkdown) return;
  try {
    await navigator.clipboard.writeText(lastMarkdown);
    dom.progress.textContent = 'Markdown report copied to clipboard.';
  } catch {
    dom.progress.textContent = 'Clipboard blocked — copy directly from the text box.';
  }
});
