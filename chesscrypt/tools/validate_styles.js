/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chesscrypt — Standalone Browser Validation Harness for Maia-3 Elo & Boss Styles
 *
 * Strictly testing-only (unlinked from index.html). Uses the exact production modules:
 *   ../chess.js, ../maia.js (+ maia-worker.js), ../judge.js (+ stockfish-worker.js).
 */

import { Chess, START_FEN } from '../chess.js?v=2';
import { Maia3Engine, MOVE_TAG, computeBossMoveTags } from '../maia.js?v=9';
import { StockfishJudge, evalForColor } from '../judge.js?v=13';

const ELO_TIERS = [800, 1200, 1800];
const MODES = ['neutral', 'relentless', 'trickster', 'steadfast', 'schemer'];
const PERSONAS = ['relentless', 'trickster', 'steadfast', 'schemer'];

const RELENTLESS_MASK = MOVE_TAG.CHECK | MOVE_TAG.CAPTURE | MOVE_TAG.PAWN_PUSH_KING;
const STEADFAST_MASK = MOVE_TAG.CASTLE | MOVE_TAG.DEVELOPMENT;
const SCHEMER_MASK = MOVE_TAG.MAJOR_ACTIVATION;
const TRICKSTER_MASK = MOVE_TAG.KNIGHT_OR_SIDELINE;

const CP_CAP = 1000;
const BLUNDER_CP_THRESHOLD = 200;

/**
 * Curated 27-position test suite spanning 5 distinct strategic/tactical buckets.
 * Positions using `moves` are replayed from START_FEN so Maia-3 receives authentic
 * 8-ply history tensors; middlegame/endgame FENs test direct FEN evaluation.
 */
const TEST_SUITE = [
  // ── 1. Opening Positions (6) ──────────────────────────────────────────────
  {
    id: 'open_start',
    category: 'opening',
    label: 'Startpos (Move 1 White)',
    moves: []
  },
  {
    id: 'open_after_e4',
    category: 'opening',
    label: 'After 1. e4 (Move 1 Black)',
    moves: ['e2e4']
  },
  {
    id: 'open_after_d4',
    category: 'opening',
    label: 'After 1. d4 (Move 1 Black)',
    moves: ['d2d4']
  },
  {
    id: 'open_sicilian',
    category: 'opening',
    label: 'Sicilian 1. e4 c5 (Move 2 White)',
    moves: ['e2e4', 'c7c5']
  },
  {
    id: 'open_italian_ruy',
    category: 'opening',
    label: '1. e4 e5 2. Nf3 Nc6 (Move 3 White)',
    moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6']
  },
  {
    id: 'open_italian_b',
    category: 'opening',
    label: 'Italian 3. Bc4 (Move 3 Black)',
    moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4']
  },

  // ── 2. Development & Castling Crossroads (5) ──────────────────────────────
  {
    id: 'dev_italian_w',
    category: 'development',
    label: 'Giuoco Piano Castling vs d4 (White)',
    moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'c2c3', 'g8f6']
  },
  {
    id: 'dev_italian_b',
    category: 'development',
    label: 'Italian Castling vs Development (Black)',
    moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'e1g1', 'g8f6', 'd2d3']
  },
  {
    id: 'dev_qgd_w',
    category: 'development',
    label: 'QGD Crossroads O-O vs Tension (White)',
    moves: ['d2d4', 'd7d5', 'c2c4', 'e7e6', 'b1c3', 'g8f6', 'g1f3', 'f8e7', 'c1f4', 'e8g8', 'e2e3', 'c7c5', 'f1d3', 'b8c6']
  },
  {
    id: 'dev_sicilian_b',
    category: 'development',
    label: 'Najdorf Castling vs Be6/b5 (Black)',
    moves: ['e2e4', 'c7c5', 'g1f3', 'd7d6', 'd2d4', 'c5d4', 'f3d4', 'g8f6', 'b1c3', 'a7a6', 'f1e2', 'e7e5', 'd4b3', 'f8e7', 'c1e3']
  },
  {
    id: 'dev_yugoslav_w',
    category: 'development',
    label: 'Dragon Yugoslav O-O-O vs Bc4/g4 (White)',
    moves: ['e2e4', 'c7c5', 'g1f3', 'd7d6', 'd2d4', 'c5d4', 'f3d4', 'g8f6', 'b1c3', 'g7g6', 'c1e3', 'f8g7', 'f2f3', 'e8g8', 'd1d2', 'b8c6']
  },

  // ── 3. Tactical / Aggressive + Trap Hanging Checks (7) ────────────────────
  {
    id: 'tac_two_knights',
    category: 'tactical',
    label: 'Two Knights Sharp Recapture (White)',
    moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'f3g5', 'd7d5', 'e4d5', 'c6a5', 'c4b5', 'c7c6', 'd5c6', 'b7c6']
  },
  {
    id: 'tac_yugoslav_storm',
    category: 'tactical',
    label: 'Yugoslav Opposite-Side Storm (White)',
    moves: ['e2e4', 'c7c5', 'g1f3', 'd7d6', 'd2d4', 'c5d4', 'f3d4', 'g8f6', 'b1c3', 'g7g6', 'c1e3', 'f8g7', 'f2f3', 'e8g8', 'd1d2', 'b8c6', 'f1c4', 'c8d7', 'e1c1', 'a8c8', 'c4b3', 'c6e5']
  },
  {
    id: 'tac_trap_bxf7',
    category: 'tactical',
    label: 'Trap: Italian Bxf7+?? Hanging Check (White)',
    moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'd2d3', 'g8f6', 'b1c3', 'd7d6'],
    trapMoves: ['c4f7']
  },
  {
    id: 'tac_trap_bxf2',
    category: 'tactical',
    label: 'Trap: Italian Bxf2+?? Hanging Check (Black)',
    moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'c2c3', 'g8f6', 'd2d3', 'd7d6', 'b1d2'],
    trapMoves: ['c5f2']
  },
  {
    id: 'tac_trap_qxh7',
    category: 'tactical',
    label: 'Trap: Qxh7+?? Hanging Queen Check (White)',
    fen: 'r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2NP1N1Q/PPP2PPP/R1B2RK1 w - - 4 8',
    trapMoves: ['h3h7', 'c4f7']
  },
  {
    id: 'tac_trap_bxh7_greek',
    category: 'tactical',
    label: 'Trap: Fake Greek Gift Bxh7+?? vs Nf6 (White)',
    moves: ['d2d4', 'd7d5', 'e2e3', 'g8f6', 'f1d3', 'e7e6', 'g1f3', 'f8e7', 'b1d2', 'e8g8', 'c2c3', 'b8d7'],
    trapMoves: ['d3h7']
  },
  {
    id: 'tac_center_clash_b',
    category: 'tactical',
    label: 'Central Clash d4/dxe4/Ng4 (Black)',
    fen: 'r2q1rk1/pp2bppp/2n1bn2/3pp3/4P3/2NPBN2/PPP1BPPP/R2Q1RK1 b - - 6 9'
  },

  // ── 4. Major-Piece / Open-File Middlegames (5) ────────────────────────────
  {
    id: 'maj_open_cfile_w',
    category: 'major',
    label: 'Sicilian Semi-Open d/c Files (White)',
    fen: 'r2q1rk1/1p1nbppp/p2ppn2/8/2PNP3/2N1BP2/PP2Q1PP/R4RK1 w - - 2 12'
  },
  {
    id: 'maj_open_cd_b',
    category: 'major',
    label: 'Open c & d Files Rook/Queen Choice (Black)',
    fen: 'r2q1rk1/pp2bppp/2n1pn2/8/8/2NBPN2/PP3PPP/R1BQ1RK1 b - - 0 11'
  },
  {
    id: 'maj_double_rooks_w',
    category: 'major',
    label: 'Open c-File Rook Doubling (White)',
    fen: '2rr2k1/pp2qppp/2n1pn2/8/3P4/2NBPN2/PP2QPPP/2R2RK1 w - - 4 14'
  },
  {
    id: 'maj_queen_rook_w',
    category: 'major',
    label: 'Open d-File Major Piece Endgame (White)',
    fen: '3r2k1/pp3ppp/2p1p3/4n3/4P3/2N2P2/PPQ3PP/3R2K1 w - - 2 20'
  },
  {
    id: 'maj_cfile_battle_b',
    category: 'major',
    label: 'Open c-File Invasion Battle (Black)',
    fen: '2r2rk1/pp1q1ppp/2n1p3/3pP3/3P4/P1N2N2/1P2QPPP/2R2RK1 b - - 2 15'
  },

  // ── 5. Forced Recaptures & Mate-in-1 (4) ──────────────────────────────────
  {
    id: 'forced_mate1_rook',
    category: 'forced',
    label: 'Forced Back-Rank Mate Rd8# (White)',
    fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 30',
    expectedMove: 'd1d8'
  },
  {
    id: 'forced_mate1_queen',
    category: 'forced',
    label: 'Forced Back-Rank Mate Qb8# (White)',
    fen: '6k1/5ppp/p7/8/8/8/PQ3PPP/6K1 w - - 0 30',
    expectedMove: 'b2b8'
  },
  {
    id: 'forced_take_queen_w',
    category: 'forced',
    label: 'Forced Hanging Queen Capture Nxd5 (White)',
    fen: 'r1b2rk1/ppp2ppp/2n5/3q4/8/2N2N2/PPP2PPP/R1B2RK1 w - - 0 11',
    expectedMove: 'c3d5'
  },
  {
    id: 'forced_recap_queen_b',
    category: 'forced',
    label: 'Forced Queen Recapture Rxd8 (Black)',
    fen: '3Q1rk1/ppp2ppp/4pn2/8/2B5/2N2N2/PPP2PPP/R4RK1 b - - 0 12',
    expectedMove: 'f8d8'
  }
];

function buildPosition(spec) {
  const chess = spec.fen ? new Chess(spec.fen) : new Chess(START_FEN);
  if (Array.isArray(spec.moves)) {
    for (const uci of spec.moves) {
      const ok = chess.moveUci(uci);
      if (!ok) {
        throw new Error(`Invalid setup move ${uci} in test position ${spec.id}`);
      }
    }
  }
  const legal = chess.legalMoves();
  const legalSet = new Set(legal.map((m) => m.uci));
  if (spec.expectedMove && !legalSet.has(spec.expectedMove)) {
    throw new Error(`Expected move ${spec.expectedMove} is not legal in ${spec.id}`);
  }
  if (Array.isArray(spec.trapMoves)) {
    for (const trap of spec.trapMoves) {
      if (!legalSet.has(trap)) {
        throw new Error(`Trap move ${trap} is not legal in ${spec.id}`);
      }
    }
  }
  const derivedPly = Math.max(0, ((chess.fullMoves || 1) - 1) * 2 + (chess.turn === 'b' ? 1 : 0));
  const ply = Math.max(chess.history.length, derivedPly);
  const moveTags = computeBossMoveTags(chess) || {};
  const sanMap = {};
  for (const m of legal) {
    sanMap[m.uci] = chess.uciToSan(m.uci);
  }
  return {
    ...spec,
    chess,
    fen: chess.fen(),
    turn: chess.turn,
    ply,
    legalCount: legal.length,
    moveTags,
    sanMap
  };
}

function formatTagMask(mask) {
  if (!mask) return [];
  const names = [];
  if (mask & MOVE_TAG.CHECK) names.push('CHK');
  if (mask & MOVE_TAG.CAPTURE) names.push('CAP');
  if (mask & MOVE_TAG.CASTLE) names.push('O-O');
  if (mask & MOVE_TAG.PAWN_PUSH_KING) names.push('K-PWN');
  if (mask & MOVE_TAG.DEVELOPMENT) names.push('DEV');
  if (mask & MOVE_TAG.MAJOR_ACTIVATION) names.push('MAJ');
  if (mask & MOVE_TAG.KNIGHT_OR_SIDELINE) names.push('TRK');
  return names;
}

function evalToCappedCp(ev) {
  if (!ev) return 0;
  if (ev.mate !== null && ev.mate !== undefined) {
    return ev.mate > 0 ? CP_CAP : -CP_CAP;
  }
  const cp = Number(ev.cp ?? 0);
  return Math.max(-CP_CAP, Math.min(CP_CAP, cp));
}

function shannonEntropyBits(dist) {
  let h = 0;
  for (const d of dist) {
    if (d.prob > 1e-12) {
      h -= d.prob * Math.log2(d.prob);
    }
  }
  return h;
}

function distToMap(dist) {
  const map = new Map();
  for (const d of dist) {
    map.set(d.uci, d.prob);
  }
  return map;
}

function computeTvdAndDisagreement(distA, distB) {
  const mapA = distToMap(distA);
  const mapB = distToMap(distB);
  const keys = new Set([...mapA.keys(), ...mapB.keys()]);
  let l1 = 0;
  let dot = 0;
  for (const k of keys) {
    const a = mapA.get(k) || 0;
    const b = mapB.get(k) || 0;
    l1 += Math.abs(a - b);
    dot += a * b;
  }
  return {
    tvd: 0.5 * l1,
    disagreement: Math.max(0, Math.min(1, 1 - dot))
  };
}

function tagMass(dist, maskBits) {
  let sum = 0;
  for (const d of dist) {
    if ((d.mask & maskBits) !== 0) {
      sum += d.prob;
    }
  }
  return sum;
}

function hasAnyTag(moveTags, maskBits) {
  for (const mask of Object.values(moveTags)) {
    if ((mask & maskBits) !== 0) return true;
  }
  return false;
}

function mean(arr) {
  if (!arr.length) return 0;
  let s = 0;
  for (const v of arr) s += v;
  return s / arr.length;
}

function fmtPct(v, digits = 1) {
  return `${(v * 100).toFixed(digits)}%`;
}

function fmtSignedPct(v, digits = 1) {
  const pct = v * 100;
  const sign = pct >= 0 ? '+' : '';
  return `${sign}${pct.toFixed(digits)}%`;
}

function fmtNum(v, digits = 2) {
  return Number.isFinite(v) ? v.toFixed(digits) : '—';
}

function fmtSignedCp(v) {
  if (!Number.isFinite(v)) return '—';
  const sign = v >= 0 ? '+' : '';
  return `${sign}${v.toFixed(1)}`;
}

// ── DOM References ────────────────────────────────────────────────────────────
const el = {
  maiaDot: document.getElementById('maiaDot'),
  maiaStatus: document.getElementById('maiaStatus'),
  sfDot: document.getElementById('sfDot'),
  sfStatus: document.getElementById('sfStatus'),
  sfNodesSelect: document.getElementById('sfNodesSelect'),
  btnRunTier1: document.getElementById('btnRunTier1'),
  btnCancel: document.getElementById('btnCancel'),
  btnCopyMd: document.getElementById('btnCopyMd'),
  btnSaveMd: document.getElementById('btnSaveMd'),
  btnCopyJson: document.getElementById('btnCopyJson'),
  rolloutEloSelect: document.getElementById('rolloutEloSelect'),
  rolloutGamesSelect: document.getElementById('rolloutGamesSelect'),
  btnRunTier2: document.getElementById('btnRunTier2'),
  progressLabel: document.getElementById('progressLabel'),
  progressCount: document.getElementById('progressCount'),
  progressBar: document.getElementById('progressBar'),
  copyToast: document.getElementById('copyToast'),
  assertionsSection: document.getElementById('assertionsSection'),
  assertionCounts: document.getElementById('assertionCounts'),
  assertionsGrid: document.getElementById('assertionsGrid'),
  eloSection: document.getElementById('eloSection'),
  eloTableWrap: document.getElementById('eloTableWrap'),
  eloPairsWrap: document.getElementById('eloPairsWrap'),
  personaSection: document.getElementById('personaSection'),
  eloFilterTabs: document.getElementById('eloFilterTabs'),
  personaTableWrap: document.getElementById('personaTableWrap'),
  trapSection: document.getElementById('trapSection'),
  trapTableWrap: document.getElementById('trapTableWrap'),
  matrixSection: document.getElementById('matrixSection'),
  matrixTableWrap: document.getElementById('matrixTableWrap'),
  drilldownSection: document.getElementById('drilldownSection'),
  drilldownEloSelect: document.getElementById('drilldownEloSelect'),
  drilldownList: document.getElementById('drilldownList'),
  tier2Section: document.getElementById('tier2Section'),
  tier2SummaryNote: document.getElementById('tier2SummaryNote'),
  tier2TableWrap: document.getElementById('tier2TableWrap'),
  reportSection: document.getElementById('reportSection'),
  markdownPreview: document.getElementById('markdownPreview')
};

// ── State ─────────────────────────────────────────────────────────────────────
const maia = new Maia3Engine();
const judge = new StockfishJudge();
let running = false;
let abortRequested = false;
let lastTier1Report = null;
let lastTier2Report = null;
let activePersonaEloFilter = 'all';
let toastTimer = null;

function setProgress(pct, label) {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  el.progressBar.value = clamped;
  el.progressCount.textContent = `${clamped}%`;
  if (label !== undefined) {
    el.progressLabel.textContent = label;
  }
}

function showToast(message) {
  el.copyToast.textContent = message;
  el.copyToast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.copyToast.classList.add('hidden');
  }, 3000);
}

function updateRolloutButtonLabel() {
  const elo = el.rolloutEloSelect.value;
  const games = el.rolloutGamesSelect.value;
  el.btnRunTier2.textContent = `Run Mini Rollout (${games} games/style @ ${elo})`;
}

function setRunningState(isRunning) {
  running = isRunning;
  el.btnRunTier1.disabled = isRunning;
  el.btnRunTier2.disabled = isRunning;
  el.sfNodesSelect.disabled = isRunning;
  el.rolloutEloSelect.disabled = isRunning;
  el.rolloutGamesSelect.disabled = isRunning;
  el.btnCancel.disabled = !isRunning;
}

async function ensureEnginesReady(needStockfish = true) {
  if (!maia.isReady()) {
    el.maiaDot.className = 'dot loading';
    el.maiaStatus.textContent = 'Maia-3: loading…';
    const res = await maia.init((pct, label) => {
      el.maiaStatus.textContent = `Maia-3: ${pct}%`;
      setProgress(Math.round(pct * 0.12), label);
    });
    if (!res.ok) {
      el.maiaDot.className = 'dot error';
      el.maiaStatus.textContent = `Maia-3: error (${res.reason})`;
      throw new Error(`Maia-3 failed to initialize: ${res.reason}`);
    }
    el.maiaDot.className = 'dot ready';
    el.maiaStatus.textContent = `Maia-3: ready (${res.timings?.totalMs ?? '?'}ms)`;
  }

  if (needStockfish && !judge.isReady()) {
    el.sfDot.className = 'dot loading';
    el.sfStatus.textContent = 'Stockfish 19: loading…';
    setProgress(14, 'Initializing Stockfish 19 WASM judge…');
    const res = await judge.init();
    if (!res.ok) {
      el.sfDot.className = 'dot error';
      el.sfStatus.textContent = `Stockfish 19: error (${res.reason})`;
      throw new Error(`Stockfish failed to initialize: ${res.reason}`);
    }
    el.sfDot.className = 'dot ready';
    el.sfStatus.textContent = 'Stockfish 19: ready';
  }
}

// ── Tier 1 Runner ─────────────────────────────────────────────────────────────
async function runTier1Audit() {
  if (running) return;
  abortRequested = false;
  setRunningState(true);
  const tStart = performance.now();

  try {
    const sfNodes = Number(el.sfNodesSelect.value) || 25000;
    const positions = TEST_SUITE.map(buildPosition);
    await ensureEnginesReady(true);

    // Step 1: Collect exact Maia-3 distributions for all (position, elo, mode)
    const totalMaiaCalls = positions.length * ELO_TIERS.length * MODES.length;
    let maiaDone = 0;

    // distributions[posId][elo][mode] = { distribution, samplingMeta, topUci, entropy }
    const distributions = {};
    const samplingConfigByMode = {};

    for (const pos of positions) {
      distributions[pos.id] = {};
      for (const elo of ELO_TIERS) {
        distributions[pos.id][elo] = {};
        for (const mode of MODES) {
          if (abortRequested) throw new Error('Run cancelled by user');
          const style = mode === 'neutral' ? null : mode;
          const pred = await maia.predictMove(pos.chess, {
            selfElo: elo,
            oppoElo: elo,
            temperature: 1.0,
            ply: pos.ply,
            style,
            moveTags: pos.moveTags,
            returnDistribution: true
          });
          if (abortRequested) throw new Error('Run cancelled by user');
          if (!pred || !Array.isArray(pred.distribution)) {
            throw new Error(`Missing distribution for ${pos.id} @ ${elo} (${mode})`);
          }
          const dist = pred.distribution;
          distributions[pos.id][elo][mode] = {
            distribution: dist,
            samplingMeta: pred.samplingMeta || null,
            topUci: dist[0]?.uci || pred.uci,
            topProb: dist[0]?.prob ?? 1,
            topBaseProb: dist[0]?.baseProb ?? 1,
            entropy: shannonEntropyBits(dist)
          };
          if (pred.samplingMeta) {
            const phaseKey = pred.samplingMeta.isOpening ? 'open' : 'mid';
            if (!samplingConfigByMode[mode]) samplingConfigByMode[mode] = {};
            if (!samplingConfigByMode[mode][phaseKey]) {
              samplingConfigByMode[mode][phaseKey] = {
                temp: pred.samplingMeta.temp,
                topP: pred.samplingMeta.topP,
                maxMult: pred.samplingMeta.maxMult
              };
            }
          }
          maiaDone++;
          if (maiaDone % 5 === 0 || maiaDone === totalMaiaCalls) {
            const pct = 15 + (maiaDone / totalMaiaCalls) * 40;
            setProgress(pct, `Maia-3 exact policies: ${maiaDone}/${totalMaiaCalls} (${pos.id} @ ${elo})`);
          }
        }
      }
    }

    // Step 2: Determine candidate union covering 100% of neutral's topP pool + >=95% mass per persona + traps + expectedMove
    const candidateSets = new Map();
    let totalSfTasks = 0;
    for (const pos of positions) {
      const set = new Set();
      if (pos.expectedMove) set.add(pos.expectedMove);
      if (Array.isArray(pos.trapMoves)) {
        for (const t of pos.trapMoves) set.add(t);
      }
      for (const elo of ELO_TIERS) {
        for (const mode of MODES) {
          const dist = distributions[pos.id][elo][mode].distribution;
          if (mode === 'neutral') {
            for (const item of dist) set.add(item.uci);
          } else {
            let cum = 0;
            for (const item of dist) {
              set.add(item.uci);
              cum += item.prob;
              if (cum >= 0.95) break;
            }
          }
        }
      }
      candidateSets.set(pos.id, set);
      totalSfTasks += 1 + set.size; // base position + each candidate move
    }

    // Step 3: Stockfish WASM evaluation of base positions + candidate moves
    // sfData[posId] = { baseBestMove, bestScoreCp, moveScores: { uci: { cp, mate, cpLoss, isBlunder } } }
    const sfData = {};
    const fenEvalMemo = new Map();
    let sfDone = 0;

    async function evalFenMemo(fen) {
      if (fenEvalMemo.has(fen)) return fenEvalMemo.get(fen);
      const res = await judge.evaluate(fen, { nodes: sfNodes, useCache: false });
      if (abortRequested) throw new Error('Run cancelled by user');
      if (!res) throw new Error('Stockfish evaluation returned empty result');
      fenEvalMemo.set(fen, res);
      return res;
    }

    for (const pos of positions) {
      if (abortRequested) throw new Error('Run cancelled by user');
      const baseRaw = await evalFenMemo(pos.fen);
      sfDone++;
      const candSet = candidateSets.get(pos.id);
      if (baseRaw?.bestMove && pos.sanMap[baseRaw.bestMove]) {
        if (!candSet.has(baseRaw.bestMove)) {
          candSet.add(baseRaw.bestMove);
          totalSfTasks++;
        }
      }

      const orderedCands = [...candSet].sort();
      const rawScores = {};
      let bestScoreCp = -Infinity;

      for (const uci of orderedCands) {
        if (abortRequested) throw new Error('Run cancelled by user');
        const sim = new Chess(pos.fen);
        const moved = sim.moveUci(uci);
        if (!moved) continue;

        let scoreCp = 0;
        let mateForMover = null;

        if (sim.isCheckmate()) {
          scoreCp = CP_CAP;
          mateForMover = 1;
        } else if (sim.isDraw()) {
          scoreCp = 0;
          mateForMover = null;
        } else {
          const afterRaw = await evalFenMemo(sim.fen());
          const forMover = evalForColor(afterRaw, sim.turn, pos.turn);
          scoreCp = evalToCappedCp(forMover);
          mateForMover = forMover?.mate ?? null;
        }

        rawScores[uci] = { scoreCp, mateForMover };
        if (scoreCp > bestScoreCp) bestScoreCp = scoreCp;

        sfDone++;
        const pct = 55 + (sfDone / Math.max(1, totalSfTasks)) * 43;
        setProgress(pct, `Stockfish 19 (${sfNodes} nodes): ${sfDone}/${totalSfTasks} (${pos.id} ${pos.sanMap[uci] || uci})`);
      }

      const moveScores = {};
      for (const [uci, info] of Object.entries(rawScores)) {
        const cpLoss = Math.max(0, bestScoreCp - info.scoreCp);
        const allowsForcedMate = info.mateForMover !== null && info.mateForMover < 0 && bestScoreCp > -CP_CAP;
        const isBlunder = cpLoss >= BLUNDER_CP_THRESHOLD || allowsForcedMate;
        moveScores[uci] = {
          scoreCp: info.scoreCp,
          mate: info.mateForMover,
          cpLoss,
          isBlunder
        };
      }

      sfData[pos.id] = {
        baseBestMove: baseRaw?.bestMove || null,
        bestScoreCp,
        moveScores
      };
    }

    setProgress(99, 'Computing metrics, pairwise matrices, and assertions…');
    const report = analyzeTier1({
      positions,
      distributions,
      sfData,
      sfNodes,
      samplingConfigByMode,
      elapsedMs: Math.round(performance.now() - tStart)
    });

    lastTier1Report = report;
    renderTier1Dashboard(report);
    el.btnCopyMd.disabled = false;
    el.btnSaveMd.disabled = false;
    el.btnCopyJson.disabled = false;
    setProgress(100, `Tier 1 audit complete in ${(report.elapsedMs / 1000).toFixed(1)}s (${positions.length} positions, ${totalMaiaCalls} Maia calls, ${sfDone} Stockfish evals).`);
  } catch (err) {
    if (abortRequested) {
      setProgress(0, 'Audit stopped by user.');
    } else {
      console.error(err);
      setProgress(0, `Error: ${err?.message || err}`);
    }
  } finally {
    setRunningState(false);
  }
}

// ── Tier 1 Metrics & Assertions ───────────────────────────────────────────────
function computeDistStrength(dist, sfPos) {
  let evalMass = 0;
  let weightedCpLoss = 0;
  let blunderMass = 0;
  for (const d of dist) {
    const ms = sfPos.moveScores[d.uci];
    if (!ms) continue;
    evalMass += d.prob;
    weightedCpLoss += d.prob * ms.cpLoss;
    if (ms.isBlunder) blunderMass += d.prob;
  }
  const norm = evalMass > 1e-6 ? evalMass : 1;
  return {
    expCpLoss: weightedCpLoss / norm,
    blunderMass: blunderMass / norm,
    evalCoverage: evalMass
  };
}

function analyzeTier1({ positions, distributions, sfData, sfNodes, samplingConfigByMode, elapsedMs }) {
  // 1. Identify forced positions per Elo (neutral top baseProb >= 0.90)
  const forcedMap = {};
  for (const elo of ELO_TIERS) {
    forcedMap[elo] = [];
    for (const pos of positions) {
      const neu = distributions[pos.id][elo].neutral;
      if (neu.topBaseProb >= 0.90) {
        forcedMap[elo].push({
          posId: pos.id,
          label: pos.label,
          forcedUci: neu.topUci,
          forcedSan: pos.sanMap[neu.topUci] || neu.topUci,
          neutralBaseProb: neu.topBaseProb
        });
      }
    }
  }

  // 2. Elo Separation Metrics (Neutral)
  const eloStats = {};
  for (const elo of ELO_TIERS) {
    const entropies = [];
    const cpLosses = [];
    const blunderMasses = [];
    const coverages = [];
    const top1Probs = [];
    for (const pos of positions) {
      const entry = distributions[pos.id][elo].neutral;
      const str = computeDistStrength(entry.distribution, sfData[pos.id]);
      entropies.push(entry.entropy);
      cpLosses.push(str.expCpLoss);
      blunderMasses.push(str.blunderMass);
      coverages.push(str.evalCoverage);
      top1Probs.push(entry.topProb);
    }
    eloStats[elo] = {
      elo,
      entropy: mean(entropies),
      top1Prob: mean(top1Probs),
      expCpLoss: mean(cpLosses),
      blunderMass: mean(blunderMasses),
      evalCoverage: mean(coverages),
      forcedCount: forcedMap[elo].length
    };
  }

  const eloPairs = [
    [800, 1200],
    [1200, 1800],
    [800, 1800]
  ].map(([a, b]) => {
    const tvds = [];
    const disagrees = [];
    let top1Match = 0;
    for (const pos of positions) {
      const da = distributions[pos.id][a].neutral;
      const db = distributions[pos.id][b].neutral;
      const { tvd, disagreement } = computeTvdAndDisagreement(da.distribution, db.distribution);
      tvds.push(tvd);
      disagrees.push(disagreement);
      if (da.topUci === db.topUci) top1Match++;
    }
    return {
      pair: `${a} vs ${b}`,
      eloA: a,
      eloB: b,
      tvd: mean(tvds),
      disagreement: mean(disagrees),
      top1Agreement: top1Match / positions.length
    };
  });

  // 3. Per-Elo and Aggregate Persona Stats
  function summarizeModesForElos(elos) {
    const out = {};
    for (const mode of MODES) {
      const relMass = [];
      const trkMass = [];
      const stdMass = [];
      const schMass = [];
      const entAll = [];
      const rank1NonForced = [];
      const cpLossAll = [];
      const blunderAll = [];
      const forcedProbs = [];
      let minForced = null;

      for (const elo of elos) {
        const forcedIds = new Set(forcedMap[elo].map((f) => f.posId));
        for (const pos of positions) {
          const entry = distributions[pos.id][elo][mode];
          const neuEntry = distributions[pos.id][elo].neutral;
          const dist = entry.distribution;
          const str = computeDistStrength(dist, sfData[pos.id]);

          entAll.push(entry.entropy);
          cpLossAll.push(str.expCpLoss);
          blunderAll.push(str.blunderMass);

          if (neuEntry.topBaseProb < 0.88) {
            rank1NonForced.push(entry.topProb);
          }

          if (hasAnyTag(pos.moveTags, RELENTLESS_MASK)) {
            relMass.push(tagMass(dist, RELENTLESS_MASK));
          }
          if (hasAnyTag(pos.moveTags, TRICKSTER_MASK)) {
            trkMass.push(tagMass(dist, TRICKSTER_MASK));
          }
          if (hasAnyTag(pos.moveTags, STEADFAST_MASK)) {
            stdMass.push(tagMass(dist, STEADFAST_MASK));
          }
          if (hasAnyTag(pos.moveTags, SCHEMER_MASK)) {
            schMass.push(tagMass(dist, SCHEMER_MASK));
          }

          if (forcedIds.has(pos.id)) {
            const fSpec = forcedMap[elo].find((f) => f.posId === pos.id);
            const found = dist.find((d) => d.uci === fSpec.forcedUci);
            const pForced = found ? found.prob : 0;
            forcedProbs.push(pForced);
            if (!minForced || pForced < minForced.prob) {
              minForced = {
                prob: pForced,
                posId: pos.id,
                elo,
                move: fSpec.forcedSan
              };
            }
          }
        }
      }

      out[mode] = {
        mode,
        relentlessMass: mean(relMass),
        tricksterMass: mean(trkMass),
        steadfastMass: mean(stdMass),
        schemerMass: mean(schMass),
        entropy: mean(entAll),
        rank1NonForced: mean(rank1NonForced),
        expCpLoss: mean(cpLossAll),
        blunderMass: mean(blunderAll),
        minForcedProb: minForced ? minForced.prob : 1,
        minForcedInfo: minForced
      };
    }

    const neu = out.neutral;
    for (const mode of MODES) {
      out[mode].deltaCpLoss = out[mode].expCpLoss - neu.expCpLoss;
      out[mode].deltaBlunderMass = out[mode].blunderMass - neu.blunderMass;
      out[mode].relLift = out[mode].relentlessMass - neu.relentlessMass;
      out[mode].trkLift = out[mode].tricksterMass - neu.tricksterMass;
      out[mode].stdLift = out[mode].steadfastMass - neu.steadfastMass;
      out[mode].schLift = out[mode].schemerMass - neu.schemerMass;
    }
    return out;
  }

  const personaByElo = {
    all: summarizeModesForElos(ELO_TIERS)
  };
  for (const elo of ELO_TIERS) {
    personaByElo[elo] = summarizeModesForElos([elo]);
  }

  // 4. Trap Hanging-Check Audit
  const trapAudit = [];
  for (const pos of positions) {
    if (!Array.isArray(pos.trapMoves) || !pos.trapMoves.length) continue;
    for (const trapUci of pos.trapMoves) {
      const ms = sfData[pos.id].moveScores[trapUci] || { cpLoss: 0, isBlunder: false };
      const byMode = {};
      for (const mode of MODES) {
        const probs = [];
        for (const elo of ELO_TIERS) {
          const entry = distributions[pos.id][elo][mode];
          const hit = entry.distribution.find((d) => d.uci === trapUci);
          probs.push(hit ? hit.prob : 0);
        }
        byMode[mode] = {
          avgProb: mean(probs),
          maxProb: Math.max(...probs),
          byElo: Object.fromEntries(ELO_TIERS.map((e, idx) => [e, probs[idx]]))
        };
      }
      const neuAvg = byMode.neutral.avgProb;
      let maxDeltaMode = 'neutral';
      let maxDelta = 0;
      for (const p of PERSONAS) {
        const delta = byMode[p].avgProb - neuAvg;
        if (delta > maxDelta) {
          maxDelta = delta;
          maxDeltaMode = p;
        }
      }
      trapAudit.push({
        posId: pos.id,
        label: pos.label,
        uci: trapUci,
        san: pos.sanMap[trapUci] || trapUci,
        tags: formatTagMask(pos.moveTags[trapUci] || 0),
        cpLoss: ms.cpLoss,
        isBlunder: ms.isBlunder,
        byMode,
        maxDelta,
        maxDeltaMode
      });
    }
  }

  // 5. Pairwise Separation Matrix (Non-forced + All positions across all 3 Elos)
  const pairwise = {};
  for (const a of MODES) {
    pairwise[a] = {};
    for (const b of MODES) {
      if (a === b) {
        pairwise[a][b] = { tvdNonForced: 0, tvdAll: 0, disagreeNonForced: 0 };
        continue;
      }
      const tvdAll = [];
      const tvdNF = [];
      const disNF = [];
      for (const elo of ELO_TIERS) {
        for (const pos of positions) {
          const da = distributions[pos.id][elo][a].distribution;
          const db = distributions[pos.id][elo][b].distribution;
          const neuTop = distributions[pos.id][elo].neutral.topBaseProb;
          const { tvd, disagreement } = computeTvdAndDisagreement(da, db);
          tvdAll.push(tvd);
          if (neuTop < 0.90) {
            tvdNF.push(tvd);
            disNF.push(disagreement);
          }
        }
      }
      pairwise[a][b] = {
        tvdNonForced: mean(tvdNF),
        tvdAll: mean(tvdAll),
        disagreeNonForced: mean(disNF)
      };
    }
  }

  // 6. Assertions Checklist
  const assertions = buildAssertions({
    positions,
    distributions,
    eloStats,
    eloPairs,
    personaAll: personaByElo.all,
    personaByElo,
    pairwise,
    trapAudit
  });

  return {
    generatedAt: new Date().toISOString(),
    elapsedMs,
    sfNodes,
    positionCount: positions.length,
    eloTiers: ELO_TIERS,
    modes: MODES,
    samplingConfigByMode,
    positions: positions.map((p) => ({
      id: p.id,
      category: p.category,
      label: p.label,
      fen: p.fen,
      turn: p.turn,
      ply: p.ply,
      legalCount: p.legalCount,
      trapMoves: p.trapMoves || [],
      expectedMove: p.expectedMove || null,
      sanMap: p.sanMap,
      moveTags: p.moveTags
    })),
    distributions,
    sfData,
    forcedMap,
    eloStats,
    eloPairs,
    personaByElo,
    trapAudit,
    pairwise,
    assertions
  };
}

function buildAssertions({ positions, distributions, eloStats, eloPairs, personaAll, personaByElo, pairwise, trapAudit }) {
  const list = [];

  // A1: Elo Expected CP Loss Ordering (800 > 1200 > 1800)
  const cp800 = eloStats[800].expCpLoss;
  const cp1200 = eloStats[1200].expCpLoss;
  const cp1800 = eloStats[1800].expCpLoss;
  const eloOrderOk = cp800 > cp1200 && cp1200 > cp1800;
  list.push({
    id: 'elo_cp_order',
    name: 'Elo Strength Ordering (Expected CP Loss)',
    status: eloOrderOk ? 'pass' : 'fail',
    detail: `800: ${cp800.toFixed(1)}cp > 1200: ${cp1200.toFixed(1)}cp > 1800: ${cp1800.toFixed(1)}cp`
  });

  // A2: Elo Distribution Separation
  const p800_1800 = eloPairs.find((p) => p.pair === '800 vs 1800');
  const p800_1200 = eloPairs.find((p) => p.pair === '800 vs 1200');
  const p1200_1800 = eloPairs.find((p) => p.pair === '1200 vs 1800');
  const eloSepStatus =
    p800_1800.tvd >= 0.12 && p800_1200.tvd >= 0.04 && p1200_1800.tvd >= 0.04
      ? 'pass'
      : p800_1800.tvd >= 0.07
        ? 'warn'
        : 'fail';
  list.push({
    id: 'elo_tvd',
    name: 'Elo Policy Separation (Neutral TVD)',
    status: eloSepStatus,
    detail: `800↔1200=${fmtPct(p800_1200.tvd)}, 1200↔1800=${fmtPct(p1200_1800.tvd)}, 800↔1800=${fmtPct(p800_1800.tvd)}`
  });

  // A3: Relentless Identity
  const topRel = MODES.reduce((best, m) => (personaAll[m].relentlessMass > personaAll[best].relentlessMass ? m : best), 'neutral');
  list.push({
    id: 'id_relentless',
    name: 'Relentless Identity (CHECK | CAPTURE | K-PAWN)',
    status: topRel === 'relentless' && personaAll.relentless.relLift > 0.03 ? 'pass' : (topRel === 'relentless' ? 'warn' : 'fail'),
    detail: `top=${topRel}, relentless=${fmtPct(personaAll.relentless.relentlessMass)} (${fmtSignedPct(personaAll.relentless.relLift)} vs neutral)`
  });

  // A4: Trickster Identity
  const topEnt = MODES.reduce((best, m) => (personaAll[m].entropy > personaAll[best].entropy ? m : best), 'neutral');
  const lowR1 = MODES.reduce((best, m) => (personaAll[m].rank1NonForced < personaAll[best].rank1NonForced ? m : best), 'neutral');
  const topTrk = MODES.reduce((best, m) => (personaAll[m].tricksterMass > personaAll[best].tricksterMass ? m : best), 'neutral');
  const trkOk = topEnt === 'trickster' && lowR1 === 'trickster' && topTrk === 'trickster';
  list.push({
    id: 'id_trickster',
    name: 'Trickster Identity (Max Entropy, Min Rank-1, Sidelines)',
    status: trkOk ? 'pass' : (topEnt === 'trickster' || topTrk === 'trickster' ? 'warn' : 'fail'),
    detail: `maxEnt=${topEnt}(${fmtNum(personaAll.trickster.entropy)}b), minR1=${lowR1}(${fmtPct(personaAll.trickster.rank1NonForced)}), maxTrk=${topTrk}(${fmtSignedPct(personaAll.trickster.trkLift)})`
  });

  // A5: Steadfast Identity
  const topStd = MODES.reduce((best, m) => (personaAll[m].steadfastMass > personaAll[best].steadfastMass ? m : best), 'neutral');
  const lowEnt = MODES.reduce((best, m) => (personaAll[m].entropy < personaAll[best].entropy ? m : best), 'neutral');
  const stdOk = topStd === 'steadfast' && lowEnt === 'steadfast';
  list.push({
    id: 'id_steadfast',
    name: 'Steadfast Identity (CASTLE | DEV & Lowest Entropy)',
    status: stdOk ? 'pass' : (topStd === 'steadfast' || lowEnt === 'steadfast' ? 'warn' : 'fail'),
    detail: `maxStd=${topStd}(${fmtPct(personaAll.steadfast.steadfastMass)}, ${fmtSignedPct(personaAll.steadfast.stdLift)}), minEnt=${lowEnt}(${fmtNum(personaAll.steadfast.entropy)}b)`
  });

  // A6: Schemer Identity
  const topSch = MODES.reduce((best, m) => (personaAll[m].schemerMass > personaAll[best].schemerMass ? m : best), 'neutral');
  list.push({
    id: 'id_schemer',
    name: 'Schemer Identity (MAJOR_ACTIVATION)',
    status: topSch === 'schemer' && personaAll.schemer.schLift > 0.025 ? 'pass' : (topSch === 'schemer' ? 'warn' : 'fail'),
    detail: `top=${topSch}, schemer=${fmtPct(personaAll.schemer.schemerMass)} (${fmtSignedPct(personaAll.schemer.schLift)} vs neutral)`
  });

  // A7: Relentless vs Schemer Separation
  const relSch = pairwise.relentless.schemer;
  const relSchStatus = relSch.tvdNonForced >= 0.06 ? 'pass' : (relSch.tvdNonForced >= 0.035 ? 'warn' : 'fail');
  list.push({
    id: 'sep_rel_sch',
    name: 'Relentless vs Schemer Distinctness',
    status: relSchStatus,
    detail: `non-forced TVD=${fmtPct(relSch.tvdNonForced)} (all=${fmtPct(relSch.tvdAll)}), move-disagree=${fmtPct(relSch.disagreeNonForced)}`
  });

  // A8: Minimum Pairwise Separation across all 6 persona pairs
  let minPair = null;
  for (let i = 0; i < PERSONAS.length; i++) {
    for (let j = i + 1; j < PERSONAS.length; j++) {
      const a = PERSONAS[i];
      const b = PERSONAS[j];
      const tvd = pairwise[a][b].tvdNonForced;
      if (!minPair || tvd < minPair.tvd) {
        minPair = { pair: `${a}↔${b}`, tvd };
      }
    }
  }
  list.push({
    id: 'sep_all_pairs',
    name: 'Minimum Persona-Pair Separation (TVD)',
    status: minPair.tvd >= 0.06 ? 'pass' : (minPair.tvd >= 0.035 ? 'warn' : 'fail'),
    detail: `tightest pair: ${minPair.pair} = ${fmtPct(minPair.tvd)} non-forced TVD`
  });

  // A9: Forced-Move Preservation (>= 0.85 when neutral baseProb >= 0.90) + expectedMove verification
  let worstForced = null;
  for (const p of PERSONAS) {
    const info = personaAll[p].minForcedInfo;
    if (info && (!worstForced || info.prob < worstForced.prob)) {
      worstForced = { persona: p, ...info };
    }
  }
  const missedExpected = [];
  for (const pos of positions) {
    if (!pos.expectedMove) continue;
    for (const elo of ELO_TIERS) {
      const neu = distributions[pos.id][elo].neutral;
      if (neu.topUci !== pos.expectedMove) {
        missedExpected.push(`${pos.id}@${elo}(got ${pos.sanMap[neu.topUci] || neu.topUci})`);
      }
    }
  }
  const forcedStatus =
    missedExpected.length > 0
      ? 'fail'
      : !worstForced || worstForced.prob >= 0.85
        ? 'pass'
        : (worstForced.prob >= 0.78 ? 'warn' : 'fail');
  const forcedDetailBase = worstForced
    ? `worst=${worstForced.persona} keeps ${fmtPct(worstForced.prob)} on ${worstForced.move} (${worstForced.posId} @ ${worstForced.elo})`
    : 'No forced positions detected';
  list.push({
    id: 'forced_guard',
    name: 'Forced-Move Preservation (prob >= 85%)',
    status: forcedStatus,
    detail: missedExpected.length > 0
      ? `${forcedDetailBase}; expectedMove mismatch: ${missedExpected.join(', ')}`
      : forcedDetailBase
  });

  // A10: Expected CP Loss Guardrail (every persona vs neutral at every Elo)
  let worstCpDelta = { delta: -Infinity, persona: '', elo: 0 };
  for (const elo of ELO_TIERS) {
    for (const p of PERSONAS) {
      const d = personaByElo[elo][p].deltaCpLoss;
      if (d > worstCpDelta.delta) {
        worstCpDelta = { delta: d, persona: p, elo };
      }
    }
  }
  list.push({
    id: 'cp_loss_guard',
    name: 'Expected CP Loss Guardrail vs Neutral',
    status: worstCpDelta.delta <= 15 ? 'pass' : (worstCpDelta.delta <= 30 ? 'warn' : 'fail'),
    detail: `worst delta=${fmtSignedCp(worstCpDelta.delta)} cp (${worstCpDelta.persona} @ ${worstCpDelta.elo})`
  });

  // A11: Blunder Mass & Trap Hanging-Check Guardrail
  let worstBlunderDelta = { delta: -Infinity, persona: '', elo: 0 };
  for (const elo of ELO_TIERS) {
    for (const p of PERSONAS) {
      const d = personaByElo[elo][p].deltaBlunderMass;
      if (d > worstBlunderDelta.delta) {
        worstBlunderDelta = { delta: d, persona: p, elo };
      }
    }
  }
  let worstTrap = { delta: 0, label: 'none', mode: 'none', san: '' };
  for (const tr of trapAudit) {
    if (tr.isBlunder && tr.maxDelta > worstTrap.delta) {
      worstTrap = { delta: tr.maxDelta, label: tr.posId, mode: tr.maxDeltaMode, san: tr.san };
    }
  }
  const blunderOk = worstBlunderDelta.delta <= 0.02 && worstTrap.delta <= 0.03;
  const blunderWarn = worstBlunderDelta.delta <= 0.04 && worstTrap.delta <= 0.06;
  list.push({
    id: 'blunder_trap_guard',
    name: 'Blunder Mass & Hanging-Check Trap Guardrail',
    status: blunderOk ? 'pass' : (blunderWarn ? 'warn' : 'fail'),
    detail: `worst Δblunder=${fmtSignedPct(worstBlunderDelta.delta)} (${worstBlunderDelta.persona}@${worstBlunderDelta.elo}); worst trap lift=${fmtSignedPct(worstTrap.delta)} (${worstTrap.san} by ${worstTrap.mode})`
  });

  return list;
}

// ── DOM Builders (Safe DOM APIs, Zero Inline Styles) ──────────────────────────
function clearEl(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

function makeEl(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined) n.textContent = text;
  return n;
}

function makeTable(headers, rows) {
  const table = document.createElement('table');
  const thead = document.createElement('thead');
  const trHead = document.createElement('tr');
  for (const h of headers) {
    const th = document.createElement('th');
    if (h.num) th.className = 'num';
    th.textContent = h.label;
    trHead.appendChild(th);
  }
  thead.appendChild(trHead);
  table.appendChild(thead);

  const tbody = document.createElement('tbody');
  for (const r of rows) {
    const tr = document.createElement('tr');
    for (const cell of r) {
      const td = document.createElement('td');
      if (cell && typeof cell === 'object' && !Array.isArray(cell)) {
        if (cell.className) td.className = cell.className;
        if (cell.node) {
          td.appendChild(cell.node);
        } else {
          td.textContent = cell.text ?? '';
        }
      } else {
        td.textContent = String(cell ?? '');
      }
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  return table;
}

function renderTier1Dashboard(report) {
  // 1. Assertions
  el.assertionsSection.classList.remove('hidden');
  clearEl(el.assertionCounts);
  clearEl(el.assertionsGrid);

  const counts = { pass: 0, warn: 0, fail: 0 };
  for (const a of report.assertions) {
    counts[a.status] = (counts[a.status] || 0) + 1;
    const card = makeEl('div', `assertion-card ${a.status}`);
    const top = makeEl('div', 'assertion-top');
    top.appendChild(makeEl('span', 'assertion-name', a.name));
    top.appendChild(makeEl('span', `pill ${a.status}`, a.status.toUpperCase()));
    card.appendChild(top);
    card.appendChild(makeEl('div', 'assertion-detail', a.detail));
    el.assertionsGrid.appendChild(card);
  }
  el.assertionCounts.appendChild(makeEl('span', 'pill pass', `${counts.pass} PASS`));
  el.assertionCounts.appendChild(makeEl('span', 'pill warn', `${counts.warn} WARN`));
  el.assertionCounts.appendChild(makeEl('span', 'pill fail', `${counts.fail} FAIL`));

  // 2. Elo Separation Table
  el.eloSection.classList.remove('hidden');
  clearEl(el.eloTableWrap);
  clearEl(el.eloPairsWrap);

  const eloRows = ELO_TIERS.map((elo) => {
    const s = report.eloStats[elo];
    return [
      { text: `${elo} Elo`, className: 'mono' },
      { text: `${fmtNum(s.entropy, 2)} bits`, className: 'num' },
      { text: fmtPct(s.top1Prob), className: 'num' },
      { text: `${fmtNum(s.expCpLoss, 1)} cp`, className: 'num' },
      { text: fmtPct(s.blunderMass), className: 'num' },
      { text: fmtPct(s.evalCoverage), className: 'num' },
      { text: String(s.forcedCount), className: 'num' }
    ];
  });
  el.eloTableWrap.appendChild(
    makeTable(
      [
        { label: 'Neutral Tier' },
        { label: 'Entropy', num: true },
        { label: 'Avg Top-1 Prob', num: true },
        { label: 'Expected CP Loss', num: true },
        { label: 'Blunder Mass (>=200cp)', num: true },
        { label: 'SF Coverage', num: true },
        { label: 'Forced Pos', num: true }
      ],
      eloRows
    )
  );

  const pairRows = report.eloPairs.map((p) => [
    { text: p.pair, className: 'mono' },
    { text: fmtPct(p.tvd), className: 'num' },
    { text: fmtPct(p.disagreement), className: 'num' },
    { text: fmtPct(p.top1Agreement), className: 'num' }
  ]);
  el.eloPairsWrap.appendChild(
    makeTable(
      [
        { label: 'Elo Pair (Neutral)' },
        { label: 'Mean Pairwise TVD', num: true },
        { label: 'Move Disagreement', num: true },
        { label: 'Top-1 Agreement', num: true }
      ],
      pairRows
    )
  );

  // 3. Persona Identity & Strength Table
  el.personaSection.classList.remove('hidden');
  renderPersonaTable(report, activePersonaEloFilter);

  // 4. Trap Hanging-Check Audit
  el.trapSection.classList.remove('hidden');
  clearEl(el.trapTableWrap);
  const trapRows = report.trapAudit.map((tr) => {
    const deltaClass = tr.maxDelta > 0.06 ? 'num delta-bad' : (tr.maxDelta > 0.03 ? 'num delta-warn' : 'num delta-pos-good');
    return [
      { text: `${tr.posId} (${tr.san})`, className: 'mono' },
      { text: tr.tags.join(' | ') || '—', className: 'mono' },
      { text: `${Math.round(tr.cpLoss)} cp`, className: 'num' },
      { text: fmtPct(tr.byMode.neutral.avgProb, 2), className: 'num' },
      { text: fmtPct(tr.byMode.relentless.avgProb, 2), className: 'num' },
      { text: fmtPct(tr.byMode.trickster.avgProb, 2), className: 'num' },
      { text: fmtPct(tr.byMode.steadfast.avgProb, 2), className: 'num' },
      { text: fmtPct(tr.byMode.schemer.avgProb, 2), className: 'num' },
      { text: `${fmtSignedPct(tr.maxDelta, 2)} (${tr.maxDeltaMode})`, className: deltaClass }
    ];
  });
  el.trapTableWrap.appendChild(
    makeTable(
      [
        { label: 'Trap Position & Move' },
        { label: 'Tags' },
        { label: 'SF CP Loss', num: true },
        { label: 'Neutral', num: true },
        { label: 'Relentless', num: true },
        { label: 'Trickster', num: true },
        { label: 'Steadfast', num: true },
        { label: 'Schemer', num: true },
        { label: 'Max Lift vs Neutral', num: true }
      ],
      trapRows
    )
  );

  // 5. Pairwise Separation Matrix
  el.matrixSection.classList.remove('hidden');
  clearEl(el.matrixTableWrap);
  const matrixHeaders = [{ label: 'Mode A \\ Mode B' }, ...MODES.map((m) => ({ label: m, num: true }))];
  const matrixRows = MODES.map((a) => [
    { text: a, className: 'mono' },
    ...MODES.map((b) => {
      if (a === b) return { text: '—', className: 'cell-self' };
      const cell = report.pairwise[a][b];
      const heat =
        cell.tvdNonForced < 0.035 ? 'cell-heat-0'
          : cell.tvdNonForced < 0.06 ? 'cell-heat-1'
            : cell.tvdNonForced < 0.12 ? 'cell-heat-2'
              : 'cell-heat-3';
      const isSpotlight = (a === 'relentless' && b === 'schemer') || (a === 'schemer' && b === 'relentless');
      const wrap = makeEl('div');
      wrap.appendChild(makeEl('span', 'mono', `${fmtPct(cell.tvdNonForced)} / ${fmtPct(cell.disagreeNonForced)}`));
      wrap.appendChild(makeEl('span', 'matrix-sub', `all TVD ${fmtPct(cell.tvdAll)}`));
      return {
        node: wrap,
        className: `num ${heat}${isSpotlight ? ' cell-spotlight' : ''}`
      };
    })
  ]);
  el.matrixTableWrap.appendChild(makeTable(matrixHeaders, matrixRows));

  // 6. Per-Position Drill-Down
  el.drilldownSection.classList.remove('hidden');
  renderDrilldown(report, Number(el.drilldownEloSelect.value) || 1200);

  // 7. Markdown Report Preview
  el.reportSection.classList.remove('hidden');
  el.markdownPreview.textContent = generateMarkdownReport(report, lastTier2Report);
}

function renderPersonaTable(report, filterKey) {
  clearEl(el.personaTableWrap);
  const stats = report.personaByElo[filterKey] || report.personaByElo.all;
  const rows = MODES.map((mode) => {
    const s = stats[mode];
    const cpDeltaCls = mode === 'neutral' ? 'num'
      : s.deltaCpLoss > 30 ? 'num delta-bad'
        : s.deltaCpLoss > 15 ? 'num delta-warn'
          : 'num delta-pos-good';
    const blDeltaCls = mode === 'neutral' ? 'num'
      : s.deltaBlunderMass > 0.04 ? 'num delta-bad'
        : s.deltaBlunderMass > 0.02 ? 'num delta-warn'
          : 'num delta-pos-good';
    const forcedCls = s.minForcedProb < 0.85 ? 'num delta-bad' : 'num delta-pos-good';

    return [
      { text: mode, className: 'mono' },
      { text: `${fmtPct(s.relentlessMass)} (${fmtSignedPct(s.relLift)})`, className: 'num' },
      { text: `${fmtPct(s.tricksterMass)} (${fmtSignedPct(s.trkLift)})`, className: 'num' },
      { text: `${fmtPct(s.steadfastMass)} (${fmtSignedPct(s.stdLift)})`, className: 'num' },
      { text: `${fmtPct(s.schemerMass)} (${fmtSignedPct(s.schLift)})`, className: 'num' },
      { text: `${fmtNum(s.entropy, 2)}b`, className: 'num' },
      { text: fmtPct(s.rank1NonForced), className: 'num' },
      { text: `${fmtNum(s.expCpLoss, 1)} (${mode === 'neutral' ? 'base' : fmtSignedCp(s.deltaCpLoss)})`, className: cpDeltaCls },
      { text: `${fmtPct(s.blunderMass)} (${mode === 'neutral' ? 'base' : fmtSignedPct(s.deltaBlunderMass)})`, className: blDeltaCls },
      { text: fmtPct(s.minForcedProb), className: forcedCls }
    ];
  });

  el.personaTableWrap.appendChild(
    makeTable(
      [
        { label: 'Mode' },
        { label: 'CHK|CAP|KPWN', num: true },
        { label: 'TRK Sideline', num: true },
        { label: 'O-O | DEV', num: true },
        { label: 'MAJ Act.', num: true },
        { label: 'Entropy', num: true },
        { label: 'Rank-1 (<88%)', num: true },
        { label: 'Exp CP Loss (Δ)', num: true },
        { label: 'Blunder Mass (Δ)', num: true },
        { label: 'Min Forced', num: true }
      ],
      rows
    )
  );
}

function renderDrilldown(report, elo) {
  clearEl(el.drilldownList);
  for (const pos of report.positions) {
    const details = makeEl('details', 'pos-card');
    const summary = document.createElement('summary');

    const left = makeEl('div', 'pos-summary-left');
    left.appendChild(makeEl('span', 'pill info', pos.category));
    left.appendChild(makeEl('strong', '', `${pos.id} — ${pos.label}`));

    const neu = report.distributions[pos.id][elo].neutral;
    const neuStr = computeDistStrength(neu.distribution, report.sfData[pos.id]);
    const right = makeEl('div', 'pos-summary-right');
    right.textContent = `ply ${pos.ply} · neutral top: ${pos.sanMap[neu.topUci] || neu.topUci} (${fmtPct(neu.topProb)}) · ${neuStr.expCpLoss.toFixed(1)} cp`;

    summary.appendChild(left);
    summary.appendChild(right);
    details.appendChild(summary);

    const body = makeEl('div', 'pos-body');
    body.appendChild(makeEl('div', 'pos-fen', `FEN: ${pos.fen} · SF Best: ${pos.sanMap[report.sfData[pos.id].baseBestMove] || report.sfData[pos.id].baseBestMove || '—'}`));

    // Union of top moves across modes at this Elo
    const moveOrder = new Map();
    for (const mode of MODES) {
      for (const item of report.distributions[pos.id][elo][mode].distribution.slice(0, 6)) {
        moveOrder.set(item.uci, Math.max(moveOrder.get(item.uci) || 0, item.prob));
      }
    }
    for (const trap of pos.trapMoves) {
      if (!moveOrder.has(trap)) moveOrder.set(trap, 0);
    }
    const sortedUcis = [...moveOrder.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([u]) => u);

    const rows = sortedUcis.map((uci) => {
      const ms = report.sfData[pos.id].moveScores[uci];
      const tags = formatTagMask(pos.moveTags[uci] || 0);
      const isTrap = pos.trapMoves.includes(uci);
      const moveLabel = `${pos.sanMap[uci] || uci}${isTrap ? ' [TRAP]' : ''}`;
      const tagWrap = makeEl('div');
      for (const tg of tags) tagWrap.appendChild(makeEl('span', 'tag-chip', tg));
      if (!tags.length) tagWrap.textContent = '—';

      const probCell = (mode) => {
        const hit = report.distributions[pos.id][elo][mode].distribution.find((d) => d.uci === uci);
        if (!hit) return { text: '0.0%', className: 'num' };
        const multText = mode === 'neutral' ? '' : ` ×${hit.mult.toFixed(2)}`;
        return { text: `${fmtPct(hit.prob)}${multText}`, className: 'num' };
      };

      const cpText = ms ? `${Math.round(ms.cpLoss)} cp${ms.isBlunder ? ' !' : ''}` : 'n/e';
      const cpCls = ms?.isBlunder ? 'num delta-bad' : 'num';

      return [
        { text: moveLabel, className: isTrap ? 'mono delta-bad' : 'mono' },
        { node: tagWrap },
        { text: cpText, className: cpCls },
        probCell('neutral'),
        probCell('relentless'),
        probCell('trickster'),
        probCell('steadfast'),
        probCell('schemer')
      ];
    });

    const wrap = makeEl('div', 'table-scroll');
    wrap.appendChild(
      makeTable(
        [
          { label: 'Move' },
          { label: 'Tags' },
          { label: 'SF CP Loss', num: true },
          { label: 'Neutral', num: true },
          { label: 'Relentless', num: true },
          { label: 'Trickster', num: true },
          { label: 'Steadfast', num: true },
          { label: 'Schemer', num: true }
        ],
        rows
      )
    );
    body.appendChild(wrap);
    details.appendChild(body);
    el.drilldownList.appendChild(details);
  }
}

// ── Tier 2: On-Demand Simulated Self-Play Rollouts ────────────────────────────
async function runTier2Rollout() {
  if (running) return;
  abortRequested = false;
  setRunningState(true);
  const tStart = performance.now();

  try {
    const elo = Number(el.rolloutEloSelect.value) || 1200;
    const gamesPerStyle = Number(el.rolloutGamesSelect.value) || 10;
    const maxPlies = 80;
    await ensureEnginesReady(true);

    const totalGames = PERSONAS.length * gamesPerStyle;
    let completedGames = 0;
    const results = [];

    for (const persona of PERSONAS) {
      let wins = 0;
      let draws = 0;
      let losses = 0;
      let castledGames = 0;
      const castleMoveNums = [];
      let totalChecks = 0;
      let totalCaptures = 0;
      let totalPlies = 0;
      const openingLines = new Set();

      for (let g = 0; g < gamesPerStyle; g++) {
        if (abortRequested) throw new Error('Rollout cancelled by user');
        const personaColor = g % 2 === 0 ? 'w' : 'b';
        const chess = new Chess(START_FEN);
        let personaCastled = false;

        while (!chess.isGameOver() && chess.history.length < maxPlies) {
          if (abortRequested) throw new Error('Rollout cancelled by user');
          const isPersonaTurn = chess.turn === personaColor;
          const style = isPersonaTurn ? persona : null;
          const moveTags = isPersonaTurn ? computeBossMoveTags(chess) : null;
          const pred = await maia.predictMove(chess, {
            selfElo: elo,
            oppoElo: elo,
            temperature: 1.0,
            ply: chess.history.length,
            style,
            moveTags
          });
          if (abortRequested) throw new Error('Rollout cancelled by user');
          if (!pred?.uci) break;

          const moved = chess.moveUci(pred.uci);
          if (!moved) break;

          if (isPersonaTurn) {
            if (moved.captured) totalCaptures++;
            if (chess.inCheck(chess.turn)) totalChecks++;
            if (!personaCastled && (moved.flags === 'k' || moved.flags === 'q')) {
              personaCastled = true;
              castledGames++;
              castleMoveNums.push(Math.ceil(chess.history.length / 2));
            }
          }
        }
        if (abortRequested) throw new Error('Rollout cancelled by user');

        const line6 = chess.history.slice(0, 6).map((h) => h.uci).join(' ');
        openingLines.add(line6);
        totalPlies += chess.history.length;

        const res = chess.gameResult();
        if (res.over) {
          if (res.winner === personaColor) wins++;
          else if (res.winner === null) draws++;
          else losses++;
        } else {
          // Adjudicate unfinished game at maxPlies via quick Stockfish eval
          const ev = await judge.evaluate(chess.fen(), { nodes: 15000, useCache: false });
          if (abortRequested) throw new Error('Rollout cancelled by user');
          const forPersona = evalForColor(ev, chess.turn, personaColor);
          const cp = evalToCappedCp(forPersona);
          if (cp >= 200) wins++;
          else if (cp <= -200) losses++;
          else draws++;
        }

        completedGames++;
        const pct = 15 + (completedGames / totalGames) * 85;
        setProgress(pct, `Tier 2 rollout @ ${elo}: ${persona} game ${g + 1}/${gamesPerStyle} (${completedGames}/${totalGames})`);
      }

      results.push({
        persona,
        games: gamesPerStyle,
        wins,
        draws,
        losses,
        scorePct: (wins + 0.5 * draws) / gamesPerStyle,
        uniquePly6: openingLines.size,
        castleRate: castledGames / gamesPerStyle,
        avgCastleMove: castleMoveNums.length ? mean(castleMoveNums) : null,
        checksPerGame: totalChecks / gamesPerStyle,
        capturesPerGame: totalCaptures / gamesPerStyle,
        avgPlies: totalPlies / gamesPerStyle
      });
    }

    lastTier2Report = {
      generatedAt: new Date().toISOString(),
      elo,
      gamesPerStyle,
      maxPlies,
      elapsedMs: Math.round(performance.now() - tStart),
      results
    };
    renderTier2Table(lastTier2Report);
    el.reportSection.classList.remove('hidden');
    el.markdownPreview.textContent = generateMarkdownReport(lastTier1Report, lastTier2Report);
    el.btnCopyMd.disabled = false;
    el.btnSaveMd.disabled = false;
    el.btnCopyJson.disabled = false;
    setProgress(100, `Tier 2 rollout complete in ${(lastTier2Report.elapsedMs / 1000).toFixed(1)}s (${totalGames} games @ ${elo} Elo).`);
  } catch (err) {
    if (abortRequested) {
      setProgress(0, 'Rollout stopped by user.');
    } else {
      console.error(err);
      setProgress(0, `Error: ${err?.message || err}`);
    }
  } finally {
    setRunningState(false);
  }
}

function renderTier2Table(t2) {
  el.tier2Section.classList.remove('hidden');
  el.tier2SummaryNote.textContent = `${t2.gamesPerStyle} games/style vs neutral Maia-3 @ ${t2.elo} Elo (max ${t2.maxPlies} plies, ${(t2.elapsedMs / 1000).toFixed(1)}s)`;
  clearEl(el.tier2TableWrap);

  const rows = t2.results.map((r) => [
    { text: r.persona, className: 'mono' },
    { text: `${r.wins}-${r.draws}-${r.losses}`, className: 'num' },
    { text: fmtPct(r.scorePct), className: 'num' },
    { text: `${r.uniquePly6}/${r.games}`, className: 'num' },
    { text: fmtPct(r.castleRate), className: 'num' },
    { text: r.avgCastleMove ? `m${r.avgCastleMove.toFixed(1)}` : '—', className: 'num' },
    { text: r.checksPerGame.toFixed(1), className: 'num' },
    { text: r.capturesPerGame.toFixed(1), className: 'num' },
    { text: r.avgPlies.toFixed(1), className: 'num' }
  ]);

  el.tier2TableWrap.appendChild(
    makeTable(
      [
        { label: 'Persona vs Neutral' },
        { label: 'W-D-L', num: true },
        { label: 'Score', num: true },
        { label: 'Unique Ply-6', num: true },
        { label: 'Castle Rate', num: true },
        { label: 'Avg Castle Move', num: true },
        { label: 'Checks / Game', num: true },
        { label: 'Captures / Game', num: true },
        { label: 'Avg Plies', num: true }
      ],
      rows
    )
  );
}

// ── Markdown & JSON Export ────────────────────────────────────────────────────
function generateMarkdownReport(r, t2 = null) {
  const lines = [];
  if (!r && t2) {
    lines.push('# Chesscrypt — Maia-3 Boss Styles Tier 2 Rollout Report');
    lines.push('');
    lines.push(`- **Generated:** ${t2.generatedAt || new Date().toISOString()}`);
    lines.push(`- **Mode:** Tier 2 Mini-Rollout (${t2.gamesPerStyle} games/style vs Neutral @ ${t2.elo} Elo, max ${t2.maxPlies} plies)`);
    lines.push(`- **Runtime:** ${(t2.elapsedMs / 1000).toFixed(1)}s`);
    lines.push('');
    lines.push('| Persona | W-D-L | Score | Unique Ply-6 | Castle Rate | Avg Castle Move | Checks/G | Captures/G | Avg Plies |');
    lines.push('| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
    for (const row of t2.results) {
      lines.push(
        `| \`${row.persona}\` | ${row.wins}-${row.draws}-${row.losses} | ${fmtPct(row.scorePct)} | ${row.uniquePly6}/${row.games} | ${fmtPct(row.castleRate)} | ${row.avgCastleMove ? `m${row.avgCastleMove.toFixed(1)}` : '—'} | ${row.checksPerGame.toFixed(1)} | ${row.capturesPerGame.toFixed(1)} | ${row.avgPlies.toFixed(1)} |`
      );
    }
    lines.push('');
    return lines.join('\n');
  }
  if (!r) return '';

  lines.push('# Chesscrypt — Maia-3 Boss Styles & Elo Validation Report');
  lines.push('');
  lines.push(`- **Generated:** ${r.generatedAt}`);
  lines.push(`- **Suite:** ${r.positionCount} curated positions across 3 Elo tiers (${r.eloTiers.join(' / ')}) × 5 modes`);
  lines.push(`- **Stockfish Judge Budget:** ${r.sfNodes.toLocaleString('en-US')} nodes/move (capped ±${CP_CAP} cp, blunder >= ${BLUNDER_CP_THRESHOLD} cp)`);
  lines.push(`- **Runtime:** ${(r.elapsedMs / 1000).toFixed(1)}s (browser ONNX Runtime WASM + Stockfish 19 WASM)`);
  lines.push('');
  lines.push('### Active Maia-3 Sampling & Style Config');
  lines.push('');
  lines.push('| Mode | Open Temp | Mid Temp | Open topP | Mid topP | Max Mult |');
  lines.push('| --- | ---: | ---: | ---: | ---: | ---: |');
  for (const m of MODES) {
    const cfg = r.samplingConfigByMode[m] || {};
    const o = cfg.open || {};
    const mid = cfg.mid || {};
    lines.push(
      `| \`${m}\` | ${fmtNum(o.temp, 2)} | ${fmtNum(mid.temp, 2)} | ${fmtNum(o.topP, 2)} | ${fmtNum(mid.topP, 2)} | ${fmtNum(mid.maxMult ?? o.maxMult, 2)}x |`
    );
  }
  lines.push('');

  lines.push('## Assertion Checklist');
  lines.push('');
  for (const a of r.assertions) {
    const badge = a.status === 'pass' ? 'PASS' : a.status === 'warn' ? 'WARN' : 'FAIL';
    lines.push(`- **[${badge}] ${a.name}:** ${a.detail}`);
  }
  lines.push('');

  lines.push('## 1. Elo Ladder Audit (Neutral Maia-3)');
  lines.push('');
  lines.push('| Elo | Entropy (bits) | Avg Top-1 Prob | Expected CP Loss | Blunder Mass (>=200cp) | SF Coverage |');
  lines.push('| --- | ---: | ---: | ---: | ---: | ---: |');
  for (const elo of ELO_TIERS) {
    const s = r.eloStats[elo];
    lines.push(
      `| ${elo} | ${fmtNum(s.entropy, 2)} | ${fmtPct(s.top1Prob)} | ${fmtNum(s.expCpLoss, 1)} cp | ${fmtPct(s.blunderMass)} | ${fmtPct(s.evalCoverage)} |`
    );
  }
  lines.push('');
  lines.push('| Elo Pair | Mean Pairwise TVD | Move Disagreement | Top-1 Agreement |');
  lines.push('| --- | ---: | ---: | ---: |');
  for (const p of r.eloPairs) {
    lines.push(`| ${p.pair} | ${fmtPct(p.tvd)} | ${fmtPct(p.disagreement)} | ${fmtPct(p.top1Agreement)} |`);
  }
  lines.push('');

  lines.push('## 2. Persona Identity & Strength Guardrails (All Elos Avg)');
  lines.push('');
  lines.push('| Mode | CHK\\|CAP\\|KPWN (Δ) | TRK Sideline (Δ) | O-O\\|DEV (Δ) | MAJ Act. (Δ) | Entropy | Rank-1 (<88%) | Exp CP Loss (Δ) | Blunder Mass (Δ) | Min Forced |');
  lines.push('| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
  const allStats = r.personaByElo.all;
  for (const m of MODES) {
    const s = allStats[m];
    lines.push(
      `| \`${m}\` | ${fmtPct(s.relentlessMass)} (${fmtSignedPct(s.relLift)}) | ${fmtPct(s.tricksterMass)} (${fmtSignedPct(s.trkLift)}) | ${fmtPct(s.steadfastMass)} (${fmtSignedPct(s.stdLift)}) | ${fmtPct(s.schemerMass)} (${fmtSignedPct(s.schLift)}) | ${fmtNum(s.entropy, 2)}b | ${fmtPct(s.rank1NonForced)} | ${fmtNum(s.expCpLoss, 1)} (${m === 'neutral' ? 'base' : fmtSignedCp(s.deltaCpLoss)}) | ${fmtPct(s.blunderMass)} (${m === 'neutral' ? 'base' : fmtSignedPct(s.deltaBlunderMass)}) | ${fmtPct(s.minForcedProb)} |`
    );
  }
  lines.push('');

  lines.push('### Per-Elo Strength Deltas vs Neutral');
  lines.push('');
  lines.push('| Elo | Mode | Exp CP Loss | Δ CP Loss | Blunder Mass | Δ Blunder Mass | Min Forced |');
  lines.push('| --- | --- | ---: | ---: | ---: | ---: | ---: |');
  for (const elo of ELO_TIERS) {
    for (const m of MODES) {
      const s = r.personaByElo[elo][m];
      lines.push(
        `| ${elo} | \`${m}\` | ${fmtNum(s.expCpLoss, 1)} cp | ${m === 'neutral' ? '—' : `${fmtSignedCp(s.deltaCpLoss)} cp`} | ${fmtPct(s.blunderMass)} | ${m === 'neutral' ? '—' : fmtSignedPct(s.deltaBlunderMass)} | ${fmtPct(s.minForcedProb)} |`
      );
    }
  }
  lines.push('');

  lines.push('## 3. Hanging-Check & Trap Sacrifice Audit');
  lines.push('');
  lines.push('| Position & Move | Tags | SF CP Loss | Neutral | Relentless | Trickster | Steadfast | Schemer | Max Lift |');
  lines.push('| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
  for (const tr of r.trapAudit) {
    lines.push(
      `| \`${tr.posId}\` (${tr.san}) | ${tr.tags.join(' / ') || '—'} | ${Math.round(tr.cpLoss)} cp | ${fmtPct(tr.byMode.neutral.avgProb, 2)} | ${fmtPct(tr.byMode.relentless.avgProb, 2)} | ${fmtPct(tr.byMode.trickster.avgProb, 2)} | ${fmtPct(tr.byMode.steadfast.avgProb, 2)} | ${fmtPct(tr.byMode.schemer.avgProb, 2)} | ${fmtSignedPct(tr.maxDelta, 2)} (${tr.maxDeltaMode}) |`
    );
  }
  lines.push('');

  lines.push('## 4. Pairwise Separation Matrix (Non-Forced TVD / Move Disagreement)');
  lines.push('');
  lines.push(`| Mode | ${MODES.map((m) => `\`${m}\``).join(' | ')} |`);
  lines.push(`| --- | ${MODES.map(() => '---:').join(' | ')} |`);
  for (const a of MODES) {
    const cells = MODES.map((b) => {
      if (a === b) return '—';
      const c = r.pairwise[a][b];
      return `${fmtPct(c.tvdNonForced)} / ${fmtPct(c.disagreeNonForced)}`;
    });
    lines.push(`| \`${a}\` | ${cells.join(' | ')} |`);
  }
  lines.push('');

  if (t2) {
    lines.push(`## 5. Tier 2 Mini-Rollout (${t2.gamesPerStyle} games/style vs Neutral @ ${t2.elo} Elo)`);
    lines.push('');
    lines.push('| Persona | W-D-L | Score | Unique Ply-6 | Castle Rate | Avg Castle Move | Checks/G | Captures/G | Avg Plies |');
    lines.push('| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
    for (const row of t2.results) {
      lines.push(
        `| \`${row.persona}\` | ${row.wins}-${row.draws}-${row.losses} | ${fmtPct(row.scorePct)} | ${row.uniquePly6}/${row.games} | ${fmtPct(row.castleRate)} | ${row.avgCastleMove ? `m${row.avgCastleMove.toFixed(1)}` : '—'} | ${row.checksPerGame.toFixed(1)} | ${row.capturesPerGame.toFixed(1)} | ${row.avgPlies.toFixed(1)} |`
      );
    }
    lines.push('');
  }

  return lines.join('\n');
}

async function copyText(text, label) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(`${label} copied to clipboard.`);
  } catch {
    showToast(`Clipboard blocked — select text from the preview box below.`);
  }
}

function saveMarkdownReportFile(markdownText) {
  const suggestedName = 'STYLE_VALIDATION_REPORT.md';
  const blob = new Blob([markdownText], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = suggestedName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(`Downloaded ${suggestedName}.`);
}

// ── Event Wiring ──────────────────────────────────────────────────────────────
el.btnRunTier1.addEventListener('click', () => runTier1Audit());
el.btnRunTier2.addEventListener('click', () => runTier2Rollout());
el.btnCancel.addEventListener('click', () => {
  abortRequested = true;
  maia.cancelPendingPredictions();
  judge.cancelAll();
});

el.btnCopyMd.addEventListener('click', () => {
  if (!lastTier1Report && !lastTier2Report) return;
  copyText(generateMarkdownReport(lastTier1Report, lastTier2Report), 'Markdown report');
});

el.btnSaveMd.addEventListener('click', () => {
  if (!lastTier1Report && !lastTier2Report) return;
  saveMarkdownReportFile(generateMarkdownReport(lastTier1Report, lastTier2Report));
});

el.btnCopyJson.addEventListener('click', () => {
  if (!lastTier1Report && !lastTier2Report) return;
  const payload = {
    tier1: lastTier1Report,
    tier2: lastTier2Report
  };
  copyText(JSON.stringify(payload, null, 2), 'JSON report');
});

el.eloFilterTabs.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-elo]');
  if (!btn || !lastTier1Report) return;
  activePersonaEloFilter = btn.dataset.elo;
  for (const b of el.eloFilterTabs.querySelectorAll('button[data-elo]')) {
    const isSelected = b === btn;
    b.classList.toggle('active', isSelected);
    b.setAttribute('aria-selected', isSelected ? 'true' : 'false');
  }
  renderPersonaTable(lastTier1Report, activePersonaEloFilter);
});

el.drilldownEloSelect.addEventListener('change', () => {
  if (!lastTier1Report) return;
  renderDrilldown(lastTier1Report, Number(el.drilldownEloSelect.value) || 1200);
});

el.rolloutEloSelect.addEventListener('change', updateRolloutButtonLabel);
el.rolloutGamesSelect.addEventListener('change', updateRolloutButtonLabel);
updateRolloutButtonLabel();

// Expose clean read-only accessor for automated DevTools inspection without polluting UI
window.__SOULS_STYLE_HARNESS__ = {
  runTier1: runTier1Audit,
  runTier2: runTier2Rollout,
  getTier1Report: () => lastTier1Report,
  getTier2Report: () => lastTier2Report,
  getMarkdownReport: () => (lastTier1Report || lastTier2Report ? generateMarkdownReport(lastTier1Report, lastTier2Report) : '')
};
