/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chesscrypt — Standalone Browser Validation Harness for Adaptive Mimic Boss
 *
 * Strictly testing-only (unlinked from index.html). Evaluates real production
 * `maia3-5m.fp16.onnx` candidate distributions at 1200 Elo (Mirror Wraith)
 * plus Stockfish 19 WASM (`judge.js`) centipawn loss deltas on flipped top moves.
 */

import { Chess } from '../chess.js?v=2';
import { Maia3Engine, MOVE_TAG, computeBossMoveTags } from '../maia.js?v=8';
import { StockfishJudge, evalForColor } from '../judge.js?v=10';
import {
  EngineAdapter,
  applyMimicStyleOverridesToCandidates,
  matchOpeningBookCandidates,
  countBoardPieces
} from '../adapters/engine-adapter.js?v=16';
import { buildMimicCounterPlan } from '../campaign/habit-profiler.js?v=6';
import { SECTOR_ORDER, SECTORS } from '../data/sectors.js?v=4';
import { BOSS_ORDER, BOSSES } from '../data/bosses.js?v=4';

const MIMIC_ELO = 1200;
const SF_EVAL_NODES = 24000;
const SF_FILTER_NODES = 18000;
const SF_STARTFEN_NODES = 40000;
const SIM_MIMIC_HABIT_PROFILE = Object.freeze({
  games: 6,
  openingsW: Object.freeze({ 'e4 e5 Nf3 Nc6': 3 }),
  openingsB: Object.freeze({ 'e4 c5 Nf3 d6': 3 }),
  castleSide: Object.freeze({ k: 5, q: 0, none: 1 }),
  avgCastleMove: 6,
  earlyQueenTradeRate: 0,
  captureAggressionRate: 0.2
});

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

// Curated High-Elo Blunder-Filter Calibration positions:
//  - middlegame: > 7 pieces, sharp tactical/positional middlegames
//  - mate: forced mate in 2 (tests mate preservation & True-Best Injection Fallback)
//  - endgame: <= 7 pieces (tests effectiveFilterCp = min(cp, 70) & no prob >= 0.85 skip)
const BLUNDER_FILTER_POSITIONS = [
  {
    id: 'bf_mg_dragon',
    category: 'middlegame',
    label: 'Sicilian Dragon Yugoslav (Black)',
    fen: '2rq1rk1/pp1bppbp/2np1np1/8/3NP3/1BN1BP2/PPPQ2PP/2KR3R b - - 8 11'
  },
  {
    id: 'bf_mg_ruy',
    category: 'middlegame',
    label: 'Ruy Lopez Chigorin (White)',
    fen: 'r1bq1rk1/2p1bppp/p1np1n2/1p2p3/4P3/1BP2N1P/PP1P1PP1/RNBQR1K1 w - - 0 10'
  },
  {
    id: 'bf_mg_carlsbad',
    category: 'middlegame',
    label: 'QGD Carlsbad Structure (White)',
    fen: 'r2q1rk1/pp1nbppp/2p1pn2/3p2B1/2PP4/2N1PN2/PP2BPPP/R2Q1RK1 w - - 4 9'
  },
  {
    id: 'bf_mg_hanging_tactic',
    category: 'middlegame',
    label: 'Open Center Tactical Tension (White)',
    fen: 'r1b2rk1/ppp2ppp/2n1pq2/3p4/3P4/2PB1N2/PP3PPP/R2Q1RK1 w - - 0 11'
  },
  {
    id: 'bf_trap_backrank_only',
    category: 'middlegame',
    label: 'Trap: Greedy Qxe2?? Hangs Back-Rank Mate (Black)',
    fen: '6k1/5ppp/4p3/8/8/4P2P/rq2QPP1/2RR2K1 b - - 0 24'
  },
  {
    id: 'bf_trap_fried_liver',
    category: 'middlegame',
    label: 'Sharp Tactical Sacrifice: Fried Liver (White)',
    fen: 'r1bq1rk1/ppp2ppp/2n5/3np1N1/2B5/8/PPPP1PPP/RNBQK2R w KQ - 0 7'
  },
  {
    id: 'bf_mate_quiet_qh6',
    category: 'mate',
    label: 'Quiet Forced Mate-in-2 (1. Qh6!)',
    fen: '5rk1/5p1p/5Pp1/8/8/8/3Q1PPP/3R2K1 w - - 0 35',
    expectMate: true
  },
  {
    id: 'bf_mate_smothered_sac',
    category: 'mate',
    label: 'Queen-Sac Smothered Mate-in-2 (1. Qg8+!)',
    fen: '5r1k/6pp/7N/8/8/1Q6/5PPP/6K1 w - - 0 35',
    expectMate: true
  },
  {
    id: 'bf_eg_lucena',
    category: 'endgame',
    label: 'Pure Endgame (5 pcs) Lucena Rook Win',
    fen: '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 50'
  },
  {
    id: 'bf_eg_kp_opposition',
    category: 'endgame',
    label: 'Pure Endgame (3 pcs) King+Pawn Opposition',
    fen: '8/3k4/8/3P4/3K4/8/8/8 w - - 0 55'
  },
  {
    id: 'bf_eg_opposition_only',
    category: 'endgame',
    label: 'Pure Endgame (3 pcs) Only-Move Draw 1. Kf2!',
    fen: '8/8/8/8/4pk2/8/4K3/8 w - - 0 55'
  },
  {
    id: 'bf_eg_rook_pawns',
    category: 'endgame',
    label: 'Pure Endgame (7 pcs) Rook+Pawns Activity',
    fen: '8/5pk1/8/8/5P2/6PK/4r3/3R4 w - - 0 48'
  },
  {
    id: 'bf_eg_bishop_pawn',
    category: 'endgame',
    label: 'Pure Endgame (4 pcs) Bishop+Pawn Conversion',
    fen: '8/8/3k4/8/3B4/3K4/4P3/8 w - - 0 55'
  }
];

const BLUNDER_FILTER_THRESHOLDS = [
  { id: 'raw', label: 'Raw Maia-3 5M (null)', cp: null },
  { id: 'cp160', label: 'SF Filter 160 cp', cp: 160 },
  { id: 'cp130', label: 'SF Filter 130 cp', cp: 130 },
  { id: 'cp110', label: 'SF Filter 110 cp', cp: 110 }
];

const dom = {
  maiaDot: document.getElementById('maiaDot'),
  maiaStatus: document.getElementById('maiaStatus'),
  sfDot: document.getElementById('sfDot'),
  sfStatus: document.getElementById('sfStatus'),
  tabMimic: document.getElementById('tabMimic'),
  tabBlunderFilter: document.getElementById('tabBlunderFilter'),
  tabCampaignBalance: document.getElementById('tabCampaignBalance'),
  panelMimic: document.getElementById('panelMimic'),
  panelBlunderFilter: document.getElementById('panelBlunderFilter'),
  panelCampaignBalance: document.getElementById('panelCampaignBalance'),
  btnRun: document.getElementById('btnRunMimicEval'),
  btnCopy: document.getElementById('btnCopyReport'),
  progress: document.getElementById('evalProgress'),
  bfEloSelect: document.getElementById('bfEloSelect'),
  bfSamplesSelect: document.getElementById('bfSamplesSelect'),
  btnRunFilterCal: document.getElementById('btnRunFilterCal'),
  btnCopyFilterReport: document.getElementById('btnCopyFilterReport'),
  bfProgress: document.getElementById('bfProgress'),
  cbPlayerEloSelect: document.getElementById('cbPlayerEloSelect'),
  cbGamesSelect: document.getElementById('cbGamesSelect'),
  cbMaxPliesSelect: document.getElementById('cbMaxPliesSelect'),
  btnRunCampaignBalance: document.getElementById('btnRunCampaignBalance'),
  btnCopyCampaignReport: document.getElementById('btnCopyCampaignReport'),
  cbProgress: document.getElementById('cbProgress'),
  reportHeading: document.getElementById('reportHeading'),
  output: document.getElementById('reportOutput')
};

const maia = new Maia3Engine();
const judge = new StockfishJudge();
const adapter = new EngineAdapter({ maia, judge });
let lastMarkdown = '';
let lastFilterMarkdown = '';
let lastCampaignMarkdown = '';
let activeRunBusy = false;

function setAllRunsBusy(busy) {
  activeRunBusy = Boolean(busy);
  if (dom.btnRun) dom.btnRun.disabled = activeRunBusy;
  if (dom.btnRunFilterCal) dom.btnRunFilterCal.disabled = activeRunBusy;
  if (dom.btnRunCampaignBalance) dom.btnRunCampaignBalance.disabled = activeRunBusy;
}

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
  if (activeRunBusy) return;
  setAllRunsBusy(true);
  dom.btnCopy.disabled = true;
  dom.output.textContent = 'Booting local Maia-3 5M ONNX + Stockfish 19 WASM workers…';

  try {
  const { maiaOk } = await ensureEngines();
  if (!maiaOk) {
    dom.output.textContent = 'Maia-3 failed to initialize. Serve chesscrypt/ over HTTP with vendor files installed.';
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
  } finally {
    setAllRunsBusy(false);
  }
}

dom.btnRun.addEventListener('click', () => {
  runAudit().catch((err) => {
    dom.output.textContent = `Audit error: ${err?.message || String(err)}`;
    setAllRunsBusy(false);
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

function setActiveTab(tab) {
  const isMimic = tab === 'mimic';
  const isFilter = tab === 'filter';
  const isBalance = tab === 'balance';

  dom.tabMimic?.classList.toggle('active', isMimic);
  dom.tabMimic?.setAttribute('aria-selected', String(isMimic));
  dom.tabBlunderFilter?.classList.toggle('active', isFilter);
  dom.tabBlunderFilter?.setAttribute('aria-selected', String(isFilter));
  dom.tabCampaignBalance?.classList.toggle('active', isBalance);
  dom.tabCampaignBalance?.setAttribute('aria-selected', String(isBalance));

  dom.panelMimic?.classList.toggle('hidden', !isMimic);
  dom.panelBlunderFilter?.classList.toggle('hidden', !isFilter);
  dom.panelCampaignBalance?.classList.toggle('hidden', !isBalance);

  if (dom.reportHeading) {
    dom.reportHeading.textContent = isBalance
      ? 'Campaign Balance & startFen Report'
      : isFilter
        ? 'Blunder-Filter Calibration Report'
        : 'Summary Report';
  }
  if (isBalance && lastCampaignMarkdown) {
    dom.output.textContent = lastCampaignMarkdown;
  } else if (isFilter && lastFilterMarkdown) {
    dom.output.textContent = lastFilterMarkdown;
  } else if (isMimic && lastMarkdown) {
    dom.output.textContent = lastMarkdown;
  }
}

dom.tabMimic?.addEventListener('click', () => setActiveTab('mimic'));
dom.tabBlunderFilter?.addEventListener('click', () => setActiveTab('filter'));
dom.tabCampaignBalance?.addEventListener('click', () => setActiveTab('balance'));

function makeSeededRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function sampleFromDistribution(entries, rng) {
  if (!Array.isArray(entries) || entries.length === 0) return null;
  const total = entries.reduce((acc, e) => acc + Math.max(0, Number(e?.prob) || 0), 0);
  if (total <= 0) return entries[0]?.uci || null;
  let r = rng() * total;
  for (const e of entries) {
    r -= Math.max(0, Number(e?.prob) || 0);
    if (r <= 0) return e.uci;
  }
  return entries[entries.length - 1]?.uci || null;
}

async function evalPositionRef(chess) {
  const mover = chess.turn;
  const raw = await judge.evaluate(chess.fen(), { nodes: SF_EVAL_NODES });
  if (!raw) return null;
  const ev = evalForColor(raw, mover, mover);
  return {
    bestMove: ev?.bestMove || ev?.pv?.[0] || null,
    cp: scoreCp(ev),
    mate: ev?.mate ?? null
  };
}

async function evalMoveDetail(chess, uci) {
  const mover = chess.turn;
  const sim = chess.clone();
  if (!sim.moveUci(uci)) return null;
  if (sim.isCheckmate()) return { cp: 1000, mate: 1 };
  if (sim.isDraw()) return { cp: 0, mate: null };
  const raw = await judge.evaluate(sim.fen(), { nodes: SF_EVAL_NODES });
  if (!raw) return null;
  const ev = evalForColor(raw, sim.turn, mover);
  return { cp: scoreCp(ev), mate: ev?.mate ?? null };
}

async function runBlunderFilterCalibration() {
  if (!dom.btnRunFilterCal || activeRunBusy) return;
  setAllRunsBusy(true);
  if (dom.btnCopyFilterReport) dom.btnCopyFilterReport.disabled = true;
  dom.output.textContent = 'Booting local Maia-3 5M ONNX + Stockfish 19 WASM workers…';

  try {
  const { maiaOk, sfOk } = await ensureEngines();
  if (!maiaOk || !sfOk) {
    dom.output.textContent = 'Both Maia-3 and Stockfish 19 must be ready to run Blunder-Filter Calibration.';
    return;
  }

  const targetElo = Number(dom.bfEloSelect?.value) || 2000;
  const samplesPerPos = Math.max(1, Number(dom.bfSamplesSelect?.value) || 4);
  const totalSteps = BLUNDER_FILTER_POSITIONS.length * (1 + BLUNDER_FILTER_THRESHOLDS.length);
  let stepDone = 0;
  const tick = (msg) => {
    stepDone++;
    if (dom.bfProgress) dom.bfProgress.textContent = `${stepDone}/${totalSteps} · ${msg}`;
  };

  // Pre-compute Stockfish true reference anchors & move eval cache per position
  const refs = new Map();
  const moveEvalCache = new Map();
  for (const pos of BLUNDER_FILTER_POSITIONS) {
    tick(`anchor ${pos.id}`);
    const chess = buildChess(pos);
    refs.set(pos.id, await evalPositionRef(chess));
  }

  const statsByTier = [];
  const perPosRows = [];

  for (const tier of BLUNDER_FILTER_THRESHOLDS) {
    let totalSamples = 0;
    let totalCpl = 0;
    let blundersOver200 = 0;
    let mateTrials = 0;
    let mateConverted = 0;
    let endgameTrials = 0;
    let endgameConverted = 0;
    let injectedCount = 0;
    let fastPathCount = 0;
    let totalMs = 0;
    let varietySum = 0;

    for (let pIdx = 0; pIdx < BLUNDER_FILTER_POSITIONS.length; pIdx++) {
      const pos = BLUNDER_FILTER_POSITIONS[pIdx];
      tick(`${tier.id} · ${pos.id}`);
      const chess = buildChess(pos);
      const ref = refs.get(pos.id);
      const pieceCount = countBoardPieces(chess);
      const distinctMoves = new Set();
      let posCplSum = 0;
      let posInjected = 0;

      for (let s = 0; s < samplesPerPos; s++) {
        const rng = makeSeededRng((pIdx + 1) * 1009 + (s + 1) * 97);
        const t0 = performance.now();
        let picked;
        if (tier.cp === null) {
          // Sample Raw Maia-3 5M using the EXACT same seeded RNG draw as filtered tiers
          // (eliminating Math.random() vs seeded RNG comparison noise)
          const pred = await maia.predictMove(chess, {
            selfElo: targetElo,
            oppoElo: targetElo,
            temperature: 1.0,
            returnDistribution: true
          });
          const dist = Array.isArray(pred?.distribution) && pred.distribution.length > 0
            ? pred.distribution
            : (pred?.topMoves || []);
          picked = {
            uci: sampleFromDistribution(dist, rng) || pred?.uci || null,
            injectedBest: false,
            fastPath: false
          };
        } else {
          picked = await adapter.pickBossMove(chess, {
            selfElo: targetElo,
            oppoElo: targetElo,
            temperature: 1.0,
            blunderFilterCp: tier.cp,
            filterEvalNodes: 18000,
            rng
          });
        }
        totalMs += performance.now() - t0;

        const uci = picked?.uci || null;
        if (!uci) continue;
        distinctMoves.add(uci);
        if (picked.injectedBest) {
          injectedCount++;
          posInjected++;
        }
        if (picked.fastPath) fastPathCount++;

        const cacheKey = `${pos.id}|${uci}`;
        let mvEval = moveEvalCache.get(cacheKey);
        if (!mvEval) {
          mvEval = await evalMoveDetail(chess, uci);
          moveEvalCache.set(cacheKey, mvEval);
        }

        const cpl = ref && mvEval ? Math.max(0, ref.cp - mvEval.cp) : 0;
        totalSamples++;
        totalCpl += cpl;
        posCplSum += cpl;
        if (cpl > 200) blundersOver200++;

        if (pos.category === 'mate') {
          mateTrials++;
          if (mvEval && mvEval.mate !== null && mvEval.mate > 0) mateConverted++;
        }
        if (pos.category === 'endgame') {
          endgameTrials++;
          if (cpl <= 70) endgameConverted++;
        }
      }

      varietySum += distinctMoves.size;
      if (tier.id === 'raw' || tier.id === 'cp110') {
        perPosRows.push({
          tierId: tier.id,
          pos,
          pieceCount,
          avgCpl: posCplSum / samplesPerPos,
          moves: Array.from(distinctMoves).join(', '),
          injected: posInjected
        });
      }
    }

    statsByTier.push({
      tier,
      avgCpl: totalSamples ? totalCpl / totalSamples : 0,
      blunderRate: totalSamples ? blundersOver200 / totalSamples : 0,
      mateRate: mateTrials ? mateConverted / mateTrials : 0,
      endgameRate: endgameTrials ? endgameConverted / endgameTrials : 0,
      avgVariety: varietySum / BLUNDER_FILTER_POSITIONS.length,
      avgMs: totalSamples ? totalMs / totalSamples : 0,
      injectedCount,
      fastPathCount,
      totalSamples
    });
  }

  const lines = [];
  lines.push(`# Chess Crypt — High-Elo Blunder-Filter Calibration (${targetElo} Elo · ${samplesPerPos} samples/pos)`);
  lines.push('');
  lines.push('## Summary Comparison (Raw Maia-3 5M vs. `blunderFilterCp` 160 / 130 / 110)');
  lines.push('| Profile | Avg CPL | Blunder Rate (>200 cp) | Mate Conversion | Pure Endgame (≤7 pcs) Conv. | Move Variety (uniq/pos) | Injected Best | Fast-Path | Avg ms/move |');
  lines.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const row of statsByTier) {
    lines.push(
      `| ${row.tier.label} | ${row.avgCpl.toFixed(1)} cp | ${pct(row.blunderRate)} | ${pct(row.mateRate)} | ${pct(row.endgameRate)} | ${row.avgVariety.toFixed(2)} | ${row.injectedCount}/${row.totalSamples} | ${row.fastPathCount}/${row.totalSamples} | ${Math.round(row.avgMs)} ms |`
    );
  }
  lines.push('');
  lines.push('## Position Drill-Down (Raw Maia-3 5M vs. 110 cp Filter)');
  lines.push('| Category | Position | Pieces | Raw CPL | Raw Moves | 110cp CPL | 110cp Moves | 110cp Injected |');
  lines.push('|---|---|---:|---:|---|---:|---|---:|');
  for (const pos of BLUNDER_FILTER_POSITIONS) {
    const rawR = perPosRows.find((r) => r.tierId === 'raw' && r.pos.id === pos.id);
    const f110 = perPosRows.find((r) => r.tierId === 'cp110' && r.pos.id === pos.id);
    lines.push(
      `| ${pos.category} | ${pos.label} | ${rawR?.pieceCount ?? '-'} | ${rawR ? rawR.avgCpl.toFixed(0) : '-'} cp | \`${rawR?.moves || '-'}\` | ${f110 ? f110.avgCpl.toFixed(0) : '-'} cp | \`${f110?.moves || '-'}\` | ${f110?.injected ?? 0}/${samplesPerPos} |`
    );
  }

  lastFilterMarkdown = lines.join('\n');
  dom.output.textContent = lastFilterMarkdown;
  if (dom.bfProgress) dom.bfProgress.textContent = 'Calibration complete.';
  if (dom.btnCopyFilterReport) dom.btnCopyFilterReport.disabled = false;
  } finally {
    setAllRunsBusy(false);
  }
}

dom.btnRunFilterCal?.addEventListener('click', () => {
  runBlunderFilterCalibration().catch((err) => {
    dom.output.textContent = `Calibration error: ${err?.message || String(err)}`;
    setAllRunsBusy(false);
  });
});

dom.btnCopyFilterReport?.addEventListener('click', async () => {
  if (!lastFilterMarkdown) return;
  try {
    await navigator.clipboard.writeText(lastFilterMarkdown);
    if (dom.bfProgress) dom.bfProgress.textContent = 'Markdown report copied to clipboard.';
  } catch {
    if (dom.bfProgress) dom.bfProgress.textContent = 'Clipboard blocked — copy directly from the text box.';
  }
});

// ============================================================================
// Campaign Balance & Curated `startFen` Check (Dev-Only)
// ============================================================================

async function sampleMaiaBotMove(chess, selfElo, rng, { style = null } = {}) {
  const moveTags = style ? computeBossMoveTags(chess) : null;
  const pred = await maia.predictMove(chess, {
    selfElo,
    oppoElo: selfElo,
    temperature: 1.0,
    style,
    moveTags,
    returnDistribution: true
  });
  const dist = Array.isArray(pred?.distribution) && pred.distribution.length > 0
    ? pred.distribution
    : (pred?.topMoves || []);
  const uci = sampleFromDistribution(dist, rng) || pred?.uci || null;
  if (uci) return uci;
  const legal = chess.legalMoves();
  return legal[0]?.uci || null;
}

async function runBotVsBossRollout({
  boss,
  simPlayerElo,
  games,
  maxPlies,
  seedOffset = 0,
  rawBaseline = false,
  onGameStart = () => {}
}) {
  let wins = 0;
  let draws = 0;
  let losses = 0;
  let wWins = 0;
  let wDraws = 0;
  let wLosses = 0;
  let bWins = 0;
  let bDraws = 0;
  let bLosses = 0;
  let bossMoves = 0;
  let bossMsSum = 0;
  let bossCplSum = 0;
  let bossCplSamples = 0;
  let totalPlies = 0;

  const startFen = typeof boss.startFen === 'string' && boss.startFen.trim()
    ? boss.startFen.trim()
    : null;
  const isMimic = !rawBaseline && Boolean(boss.isMimic || boss.aiMode === 'mimic');
  const effectiveFilterCp = rawBaseline ? null : (boss.blunderFilterCp ?? null);
  const firstColor = boss.colorBias === 'b' ? 'b' : 'w';

  for (let g = 0; g < games; g++) {
    const playerColor = g % 2 === 0 ? firstColor : (firstColor === 'w' ? 'b' : 'w');
    onGameStart(g + 1, games, playerColor);
    const rng = makeSeededRng((seedOffset + 1) * 7919 + (g + 1) * 313);
    const chess = startFen ? new Chess(startFen) : new Chess();

    const mimicPlan = isMimic
      ? buildMimicCounterPlan(SIM_MIMIC_HABIT_PROFILE, playerColor, 'en')
      : null;
    const effectiveStyle = rawBaseline
      ? null
      : (mimicPlan?.styleOverrides?.bossStyle || boss.styleProfile);
    const styleOverrides = mimicPlan?.styleOverrides || null;
    const openingBook = startFen || rawBaseline
      ? null
      : (mimicPlan?.openingCounterBook?.length
        ? mimicPlan.openingCounterBook
        : (Array.isArray(boss.openingBook) && boss.openingBook.length > 0 ? boss.openingBook : null));

    let plies = 0;
    let bossNonBookPlies = 0;

    while (!chess.isCheckmate() && !chess.isDraw() && plies < maxPlies) {
      const isPlayerTurn = chess.turn === playerColor;
      if (isPlayerTurn) {
        const uci = await sampleMaiaBotMove(chess, simPlayerElo, rng);
        if (!uci || !chess.moveUci(uci)) break;
      } else {
        const chessBefore = chess.clone();
        let uci = null;
        let source = 'maia';
        let moveMs = 0;

        // 1. Check opening book first (never pollutes neural latency or CPL stats)
        if (openingBook) {
          const bookCandidates = matchOpeningBookCandidates(chess, openingBook, 6);
          if (bookCandidates.length > 0) {
            uci = bookCandidates[Math.floor(rng() * bookCandidates.length)];
            source = 'book';
          }
        }

        // 2. Neural move selection timed BEFORE any Stockfish grading (zero LRU cache hit bias!)
        if (!uci) {
          const t0 = performance.now();
          if (effectiveFilterCp !== null || styleOverrides) {
            const picked = await adapter.pickBossMove(chess, {
              selfElo: boss.elo,
              oppoElo: boss.elo,
              temperature: 1.0,
              style: effectiveStyle,
              styleOverrides,
              openingBook: null,
              blunderFilterCp: effectiveFilterCp,
              filterEvalNodes: SF_FILTER_NODES,
              rng
            });
            uci = picked?.uci || null;
            source = picked?.source || 'maia';
          } else {
            // Seeded sampling on unfiltered bosses guarantees reproducible rollouts
            uci = await sampleMaiaBotMove(chess, boss.elo, rng, { style: effectiveStyle });
            source = 'maia';
          }
          moveMs = performance.now() - t0;
        }

        if (!uci) uci = chess.legalMoves()[0]?.uci || null;
        if (!uci) break;

        if (source !== 'book') {
          bossMsSum += moveMs;
          bossMoves++;

          // Sample independent Stockfish CPL AFTER timing `pickBossMove` using deeper
          // SF_EVAL_NODES (24k) with `useCache: false` to prevent cache/self-grading bias.
          const sampleCpl = bossNonBookPlies % 3 === 0 && bossNonBookPlies < 30;
          bossNonBookPlies++;

          if (sampleCpl) {
            const mover = chessBefore.turn;
            const rawPre = await judge.evaluate(chessBefore.fen(), {
              nodes: SF_EVAL_NODES,
              useCache: false
            });
            const preRef = rawPre ? scoreCp(evalForColor(rawPre, mover, mover)) : null;
            if (preRef !== null) {
              const sim = chessBefore.clone();
              if (sim.moveUci(uci)) {
                let postCp = null;
                if (sim.isCheckmate()) {
                  postCp = 1000;
                } else if (sim.isDraw()) {
                  postCp = 0;
                } else {
                  const rawPost = await judge.evaluate(sim.fen(), {
                    nodes: SF_EVAL_NODES,
                    useCache: false
                  });
                  if (rawPost) {
                    postCp = scoreCp(evalForColor(rawPost, sim.turn, mover));
                  }
                }
                if (postCp !== null) {
                  bossCplSum += Math.max(0, preRef - postCp);
                  bossCplSamples++;
                }
              }
            }
          }
        }

        if (!chess.moveUci(uci)) break;
      }
      plies++;
    }

    totalPlies += plies;

    let outcome = 'd';
    if (chess.isCheckmate()) {
      outcome = chess.turn !== playerColor ? 'w' : 'l';
    } else if (chess.isDraw()) {
      outcome = 'd';
    } else {
      // Adjudicate ply-capped rollout via Stockfish from simulated player's perspective
      const rawEnd = await judge.evaluate(chess.fen(), { nodes: SF_EVAL_NODES, useCache: false });
      const evPlayer = rawEnd ? evalForColor(rawEnd, chess.turn, playerColor) : null;
      const mate = evPlayer?.mate ?? null;
      const cp = scoreCp(evPlayer);
      if ((mate !== null && mate > 0) || cp >= 150) {
        outcome = 'w';
      } else if ((mate !== null && mate < 0) || cp <= -150) {
        outcome = 'l';
      } else {
        outcome = 'd';
      }
    }

    if (outcome === 'w') {
      wins++;
      if (playerColor === 'w') wWins++;
      else bWins++;
    } else if (outcome === 'l') {
      losses++;
      if (playerColor === 'w') wLosses++;
      else bLosses++;
    } else {
      draws++;
      if (playerColor === 'w') wDraws++;
      else bDraws++;
    }
  }

  const scorePct = games > 0 ? (wins + 0.5 * draws) / games : 0;
  return {
    boss,
    rawBaseline,
    simPlayerElo,
    games,
    wins,
    draws,
    losses,
    wWdl: `${wWins}-${wDraws}-${wLosses}`,
    bWdl: `${bWins}-${bDraws}-${bLosses}`,
    scorePct,
    bossAvgCpl: bossCplSamples > 0 ? bossCplSum / bossCplSamples : 0,
    bossAvgMs: bossMoves > 0 ? bossMsSum / bossMoves : 0,
    avgPlies: games > 0 ? totalPlies / games : 0
  };
}

async function runCampaignBalanceCheck() {
  if (!dom.btnRunCampaignBalance || activeRunBusy) return;
  setAllRunsBusy(true);
  if (dom.btnCopyCampaignReport) dom.btnCopyCampaignReport.disabled = true;
  dom.output.textContent = 'Booting local Maia-3 5M ONNX + Stockfish 19 WASM workers…';

  try {
  const { maiaOk, sfOk } = await ensureEngines();
  if (!maiaOk || !sfOk) {
    dom.output.textContent = 'Both Maia-3 and Stockfish 19 must be ready to run Campaign Balance Check.';
    return;
  }

  const simPlayerElo = Number(dom.cbPlayerEloSelect?.value) || 1400;
  const gamesPerMatchup = Math.max(1, Number(dom.cbGamesSelect?.value) || 6);
  const maxPlies = Math.max(12, Number(dom.cbMaxPliesSelect?.value) || 60);
  const runStartMs = performance.now();

  const sideCryptBosses = BOSS_ORDER
    .map((id) => BOSSES[id])
    .filter((b) => typeof b?.startFen === 'string' && b.startFen.trim().length > 0);
  const filteredSideCryptCount = sideCryptBosses.filter((b) => b.blunderFilterCp !== null).length;
  const sectorLords = SECTOR_ORDER.map((secId) => BOSSES[SECTORS[secId].lordNodeId]).filter(Boolean);
  const totalUnits =
    sideCryptBosses.length +
    (sideCryptBosses.length + filteredSideCryptCount + sectorLords.length) * gamesPerMatchup;
  let doneUnits = 0;
  const tick = (msg) => {
    doneUnits++;
    if (dom.cbProgress) dom.cbProgress.textContent = `${doneUnits}/${totalUnits} · ${msg}`;
  };

  // 1. Score all curated `startFen` Side Crypts with Stockfish (|cp| <= 80 fairness gate)
  const startFenRows = [];
  for (const boss of sideCryptBosses) {
    tick(`startFen eval ${boss.id}`);
    const chess = new Chess(boss.startFen);
    const raw = await judge.evaluate(chess.fen(), { nodes: SF_STARTFEN_NODES, useCache: false });
    const evWhite = raw ? evalForColor(raw, chess.turn, 'w') : null;
    const cpWhite = evWhite ? scoreCp(evWhite) : 0;
    const mateWhite = evWhite?.mate ?? null;
    const pass = mateWhite === null && Math.abs(cpWhite) <= 80;
    startFenRows.push({
      boss,
      sectorRoman: SECTORS[boss.sectorId]?.roman || '?',
      sideToMove: chess.turn === 'w' ? 'White' : 'Black',
      pieces: countBoardPieces(chess),
      cpWhite,
      mateWhite,
      bestMove: raw?.bestMove || raw?.pv?.[0] || '-',
      pass
    });
  }

  // 2. Mirror-Elo Maia rollouts vs. curated `startFen` Side Crypts (+ raw-vs-raw baseline for filtered bosses)
  const mirrorRows = [];
  for (let i = 0; i < sideCryptBosses.length; i++) {
    const boss = sideCryptBosses[i];
    if (boss.blunderFilterCp !== null) {
      const rawRes = await runBotVsBossRollout({
        boss,
        simPlayerElo: boss.elo,
        games: gamesPerMatchup,
        maxPlies,
        seedOffset: 100 + i * 2,
        rawBaseline: true,
        onGameStart: (g, total, color) => tick(`mirror-raw ${boss.id} g${g}/${total} (${color})`)
      });
      mirrorRows.push(rawRes);
    }
    const res = await runBotVsBossRollout({
      boss,
      simPlayerElo: boss.elo,
      games: gamesPerMatchup,
      maxPlies,
      seedOffset: 100 + i * 2 + 1,
      rawBaseline: false,
      onGameStart: (g, total, color) => tick(`mirror ${boss.id} g${g}/${total} (${color})`)
    });
    mirrorRows.push(res);
  }

  // 3. Simulated Player (default 1400 Elo) Maia vs. all 4 Sector Lords
  const lordRows = [];
  for (let i = 0; i < sectorLords.length; i++) {
    const boss = sectorLords[i];
    const res = await runBotVsBossRollout({
      boss,
      simPlayerElo,
      games: gamesPerMatchup,
      maxPlies,
      seedOffset: 200 + i,
      onGameStart: (g, total, color) => tick(`lord ${boss.id} g${g}/${total} (${color})`)
    });
    lordRows.push(res);
  }

  const elapsedSec = ((performance.now() - runStartMs) / 1000).toFixed(1);
  const lines = [];
  lines.push(`# Chess Crypt — Campaign Balance & \`startFen\` Audit`);
  lines.push(`> Config: \`simPlayerElo = ${simPlayerElo}\` · \`games/matchup = ${gamesPerMatchup}\` · \`maxPlies = ${maxPlies}\` · \`filterNodes = ${SF_FILTER_NODES}\` · \`cplNodes = ${SF_EVAL_NODES} (uncached, non-book only)\` · \`elapsed = ${elapsedSec}s\``);
  lines.push('');

  lines.push('## 1. Curated `startFen` Side Crypts — Stockfish Starting Eval Gate (`|cp| <= 80`)');
  lines.push('| Boss | Sector | Side to Move | Pieces | SF Eval (White) | Best Move | Gate (`|cp| <= 80`) |');
  lines.push('|---|---|---|---:|---:|---|---|');
  for (const r of startFenRows) {
    const evalStr = r.mateWhite !== null
      ? `M${r.mateWhite}`
      : `${r.cpWhite >= 0 ? '+' : ''}${Math.round(r.cpWhite)} cp`;
    lines.push(
      `| ${r.boss.name.en} (\`${r.boss.id}\`) | Sector ${r.sectorRoman} | ${r.sideToMove} | ${r.pieces} | ${evalStr} | \`${r.bestMove}\` | ${r.pass ? 'PASS' : 'WARN'} |`
    );
  }
  lines.push('');

  lines.push('## 2. Mirror-Elo Maia Rollouts vs. Curated `startFen` Side Crypts');
  lines.push('| Side Crypt Boss | Profile | Mirror Bot | Sim W-D-L (W / B) | Sim Score | Boss Avg CPL | Boss ms/move | Avg Plies |');
  lines.push('|---|---|---:|---|---:|---:|---:|---:|');
  for (const r of mirrorRows) {
    const profileTag = r.rawBaseline
      ? `${r.boss.elo} (raw baseline)`
      : (r.boss.blunderFilterCp ? `${r.boss.elo} (${r.boss.blunderFilterCp}cp)` : `${r.boss.elo} (${r.boss.styleProfile})`);
    lines.push(
      `| ${r.boss.name.en} (\`${r.boss.id}\`) | ${profileTag} | ${r.simPlayerElo} | ${r.wins}-${r.draws}-${r.losses} (\`${r.wWdl}\` / \`${r.bWdl}\`) | ${pct(r.scorePct)} | ${r.bossAvgCpl.toFixed(1)} cp | ${Math.round(r.bossAvgMs)} ms | ${r.avgPlies.toFixed(1)} |`
    );
  }
  lines.push('');

  lines.push(`## 3. Sector-Lord Ladder (${simPlayerElo}-Elo Maia vs. Sectors I–IV Lords)`);
  lines.push('| Sector | Lord | Profile | Sim W-D-L (W / B) | Sim Score | Boss Avg CPL | Boss ms/move | Avg Plies |');
  lines.push('|---|---|---|---|---:|---:|---:|---:|');
  for (const r of lordRows) {
    const secRoman = SECTORS[r.boss.sectorId]?.roman || '?';
    const profileTag = r.boss.blunderFilterCp
      ? `${r.boss.elo} (${r.boss.blunderFilterCp}cp)`
      : (r.boss.isMimic ? `${r.boss.elo} (mimic)` : `${r.boss.elo} (${r.boss.styleProfile})`);
    lines.push(
      `| Sector ${secRoman} | ${r.boss.name.en} (\`${r.boss.id}\`) | ${profileTag} | ${r.wins}-${r.draws}-${r.losses} (\`${r.wWdl}\` / \`${r.bWdl}\`) | ${pct(r.scorePct)} | ${r.bossAvgCpl.toFixed(1)} cp | ${Math.round(r.bossAvgMs)} ms | ${r.avgPlies.toFixed(1)} |`
    );
  }

  lastCampaignMarkdown = lines.join('\n');
  dom.output.textContent = lastCampaignMarkdown;
  if (dom.cbProgress) dom.cbProgress.textContent = 'Campaign balance check complete.';
  if (dom.btnCopyCampaignReport) dom.btnCopyCampaignReport.disabled = false;
  } finally {
    setAllRunsBusy(false);
  }
}

dom.btnRunCampaignBalance?.addEventListener('click', () => {
  runCampaignBalanceCheck().catch((err) => {
    dom.output.textContent = `Campaign balance error: ${err?.message || String(err)}`;
    setAllRunsBusy(false);
  });
});

dom.btnCopyCampaignReport?.addEventListener('click', async () => {
  if (!lastCampaignMarkdown) return;
  try {
    await navigator.clipboard.writeText(lastCampaignMarkdown);
    if (dom.cbProgress) dom.cbProgress.textContent = 'Markdown report copied to clipboard.';
  } catch {
    if (dom.cbProgress) dom.cbProgress.textContent = 'Clipboard blocked — copy directly from the text box.';
  }
});
