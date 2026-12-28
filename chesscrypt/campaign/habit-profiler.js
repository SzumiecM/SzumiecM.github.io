/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chess Crypt — Adaptive Mimic Boss Habit Profiler
 *
 * Compact (~1 KB) rolling 12-game player habit profiler persisted inside
 * `chesscrypt_campaign_v1.habitProfile` via `save-store.js`.
 *
 * Updates at game end across both Trainer and Crypt modes:
 *  - Top 3 opening ply sequences (first 4 plies) as White and as Black
 *  - Castling side frequency (`k` / `q` / `none`) & average castling move
 *  - Early queen-trade rate (both queens off board by move 14)
 *  - Capture aggression rate
 *
 * Exposes `buildMimicCounterPlan(habitProfile, playerColor, locale)` returning
 * `{ adapted, habitKey, openingCounterBook, styleOverrides, calloutText }`.
 * Zero DOM or engine dependencies — 100% pure & unit-testable.
 */

export const HABIT_WINDOW_SIZE = 12;
export const MIN_GAMES_FOR_ADAPTATION = 3;
export const MAX_TOP_OPENINGS = 3;
export const OPENING_PREFIX_PLIES = 4;
export const EARLY_QUEEN_TRADE_MAX_MOVE = 14;
export const EARLY_QUEEN_TRADE_MAX_PLY = EARLY_QUEEN_TRADE_MAX_MOVE * 2;
const STANDARD_START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const DEFAULT_MIMIC_BOOK = Object.freeze([
  'e4 e5 Nf3 Nc6 Bb5 a6',
  'd4 Nf6 c4 e6 Nf3 d5',
  'c4 e5 Nc3 Nf6 Nf3',
  'e4 c5 Nf3 e6 d4 cxd4'
]);

const KINGSIDE_STORM_BOOK_WHEN_PLAYER_W = Object.freeze([
  'e4 c5 Nf3 d6 d4 cxd4 Nxd4',
  'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4',
  'd4 Nf6 c4 g6 Nc3 Bg7',
  'd4 Nf6 c4 c5 d5 e6',
  'c4 e5 Nc3 Nf6 g3 d5'
]);

const KINGSIDE_STORM_BOOK_WHEN_PLAYER_B = Object.freeze([
  'e4 c5 Nf3 d6 d4 cxd4',
  'e4 e5 Nf3 Nc6 Bc4 Nf6',
  'd4 Nf6 c4 g6 Nc3 Bg7',
  'd4 d5 c4 e6 Nc3 Nf6'
]);

const QUEENSIDE_STORM_BOOK_WHEN_PLAYER_W = Object.freeze([
  'e4 c5 Nf3 Nc6 d4 cxd4',
  'd4 d5 c4 c6 Nc3 Nf6',
  'e4 e5 Nf3 Nc6 Bb5 a6',
  'c4 c5 Nc3 Nc6 g3 g6'
]);

const QUEENSIDE_STORM_BOOK_WHEN_PLAYER_B = Object.freeze([
  'd4 d5 c4 e6 Nc3 c6',
  'e4 c5 Nf3 d6 d4 cxd4',
  'e4 e5 Nf3 Nc6 Bb5 a6',
  'c4 e5 Nc3 Nf6 Nf3 Nc6'
]);

const KEEP_QUEENS_BOOK_WHEN_PLAYER_W = Object.freeze([
  'e4 c5 Nf3 e6 d4 cxd4',
  'e4 e6 d4 d5 Nc3 Bb4',
  'd4 Nf6 c4 g6 Nc3 Bg7',
  'e4 e5 Nf3 Nc6 Bc4 Bc5'
]);

const KEEP_QUEENS_BOOK_WHEN_PLAYER_B = Object.freeze([
  'e4 c5 Nf3 d6 d4 cxd4',
  'e4 e5 Nf3 Nc6 Bc4 Bc5',
  'd4 Nf6 c4 e6 Nc3 Bb4',
  'e4 e6 d4 d5 e5 c5'
]);

const SOLID_COUNTER_BOOK_WHEN_PLAYER_W = Object.freeze([
  'e4 c6 d4 d5 Nc3 dxe4',
  'd4 d5 c4 c6 Nf3 Nf6',
  'e4 e6 d4 d5 Nd2 Nf6',
  'Nf3 d5 d4 Nf6 c4 c6'
]);

const SOLID_COUNTER_BOOK_WHEN_PLAYER_B = Object.freeze([
  'd4 d5 Nf3 Nf6 Bf4 e6',
  'e4 e5 Nf3 Nc6 Bb5 a6',
  'c4 e5 Nc3 Nf6 g3 d5',
  'd4 Nf6 c4 e6 Nf3 d5'
]);

function normalizeSanToken(token) {
  return String(token || '')
    .trim()
    .replace(/0-0-0/g, 'O-O-O')
    .replace(/0-0/g, 'O-O')
    .replace(/[+#!?]+$/g, '');
}

function normalizeHistoryMove(entry, plyIndex) {
  if (!entry || typeof entry !== 'object') return null;
  const inner = entry.move && typeof entry.move === 'object' ? entry.move : entry;
  const rawSan = typeof entry.san === 'string' && entry.san
    ? entry.san
    : (typeof inner.san === 'string' ? inner.san : '');
  const san = normalizeSanToken(rawSan);
  const color = inner.color === 'w' || inner.color === 'b'
    ? inner.color
    : (plyIndex % 2 === 0 ? 'w' : 'b');
  const flags = typeof inner.flags === 'string' ? inner.flags : '';
  const captured = typeof inner.captured === 'string' && inner.captured
    ? inner.captured.toLowerCase()
    : (san.includes('x') ? 'x' : null);
  const piece = typeof inner.piece === 'string' && inner.piece
    ? inner.piece.toLowerCase()
    : null;
  return { san, color, flags, captured, piece };
}

function roundTo(val, decimals) {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

function topCountRecord(countsMap, limit = MAX_TOP_OPENINGS) {
  const sorted = Array.from(countsMap.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit);
  const out = {};
  for (const [key, val] of sorted) {
    out[key] = val;
  }
  return out;
}

/**
 * Extract a compact per-game habit summary from a completed game's move history.
 * Returns `null` if the player made zero moves (e.g. instant resign on ply 0)
 * or if the game started from a curated non-standard FEN (e.g. Side Crypts).
 */
export function extractGameHabitSummary({ history = [], playerColor = 'w', startFen = null } = {}) {
  if (!Array.isArray(history) || history.length === 0) return null;
  if (typeof startFen === 'string' && startFen.trim() && startFen.trim() !== STANDARD_START_FEN) {
    return null;
  }
  const pColor = playerColor === 'b' ? 'b' : 'w';

  const normalized = [];
  for (let i = 0; i < history.length; i++) {
    const m = normalizeHistoryMove(history[i], i);
    if (m) normalized.push(m);
  }
  if (normalized.length === 0) return null;

  let playerMoveCount = 0;
  let playerCaptureCount = 0;
  let castleSide = 'n'; // 'k' | 'q' | 'n'
  let castleMove = 0;
  let whiteQueenOffEarly = false;
  let blackQueenOffEarly = false;

  for (let ply = 0; ply < normalized.length; ply++) {
    const m = normalized[ply];
    const moveNum = Math.floor(ply / 2) + 1;

    if (ply < EARLY_QUEEN_TRADE_MAX_PLY && m.captured === 'q') {
      if (m.color === 'w') {
        blackQueenOffEarly = true;
      } else {
        whiteQueenOffEarly = true;
      }
    }

    if (m.color === pColor) {
      playerMoveCount++;
      if (m.captured) {
        playerCaptureCount++;
      }
      if (castleSide === 'n') {
        if (m.flags === 'k' || m.san === 'O-O') {
          castleSide = 'k';
          castleMove = moveNum;
        } else if (m.flags === 'q' || m.san === 'O-O-O') {
          castleSide = 'q';
          castleMove = moveNum;
        }
      }
    }
  }

  if (playerMoveCount === 0) return null;

  const openingTokens = normalized
    .slice(0, OPENING_PREFIX_PLIES)
    .map((m) => m.san)
    .filter(Boolean);
  const openingSeq = openingTokens.length >= 2 ? openingTokens.join(' ') : '';
  const earlyQueenTrade = whiteQueenOffEarly && blackQueenOffEarly ? 1 : 0;
  const captureAggression = roundTo(playerCaptureCount / playerMoveCount, 2);

  return {
    c: pColor,
    o: openingSeq,
    k: castleSide,
    km: castleMove,
    eq: earlyQueenTrade,
    ca: captureAggression
  };
}

function sanitizeCompactEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const c = raw.c === 'b' ? 'b' : 'w';
  const o = typeof raw.o === 'string' ? raw.o.trim().slice(0, 32) : '';
  const k = raw.k === 'k' || raw.k === 'q' ? raw.k : 'n';
  const kmNum = Number(raw.km);
  const km = k !== 'n' && Number.isFinite(kmNum) && kmNum > 0 ? Math.min(99, Math.floor(kmNum)) : 0;
  const eq = raw.eq ? 1 : 0;
  const caNum = Number(raw.ca);
  const ca = Number.isFinite(caNum) ? roundTo(Math.max(0, Math.min(1, caNum)), 2) : 0;
  return { c, o, k, km, eq, ca };
}

/**
 * Recompute aggregate habit metrics purely from the rolling `recent` window (max 12 games).
 */
export function aggregateHabitWindow(recentEntries = []) {
  const recent = Array.isArray(recentEntries)
    ? recentEntries.map(sanitizeCompactEntry).filter(Boolean).slice(-HABIT_WINDOW_SIZE)
    : [];

  const countsW = new Map();
  const countsB = new Map();
  const castleSide = { k: 0, q: 0, none: 0 };
  let castleMoveSum = 0;
  let castleMoveCount = 0;
  let earlyQueenSum = 0;
  let captureAggSum = 0;

  for (const entry of recent) {
    if (entry.o) {
      const targetMap = entry.c === 'b' ? countsB : countsW;
      targetMap.set(entry.o, (targetMap.get(entry.o) || 0) + 1);
    }

    if (entry.k === 'k') {
      castleSide.k++;
      if (entry.km > 0) {
        castleMoveSum += entry.km;
        castleMoveCount++;
      }
    } else if (entry.k === 'q') {
      castleSide.q++;
      if (entry.km > 0) {
        castleMoveSum += entry.km;
        castleMoveCount++;
      }
    } else {
      castleSide.none++;
    }

    earlyQueenSum += entry.eq ? 1 : 0;
    captureAggSum += entry.ca;
  }

  const games = recent.length;
  return {
    games,
    openingsW: topCountRecord(countsW, MAX_TOP_OPENINGS),
    openingsB: topCountRecord(countsB, MAX_TOP_OPENINGS),
    castleSide,
    avgCastleMove: castleMoveCount > 0 ? roundTo(castleMoveSum / castleMoveCount, 1) : 0,
    earlyQueenTradeRate: games > 0 ? roundTo(earlyQueenSum / games, 2) : 0,
    captureAggressionRate: games > 0 ? roundTo(captureAggSum / games, 2) : 0,
    recent
  };
}

/**
 * Pure update: append one completed game to `prevProfile`, evicting beyond 12 games.
 */
export function updateHabitProfile(prevProfile, gameInput) {
  const prevRecent = Array.isArray(prevProfile?.recent) ? prevProfile.recent : [];
  const entry = extractGameHabitSummary(gameInput);
  if (!entry) {
    return aggregateHabitWindow(prevRecent);
  }
  const nextRecent = [...prevRecent, entry].slice(-HABIT_WINDOW_SIZE);
  return aggregateHabitWindow(nextRecent);
}

/**
 * Record a completed game into `saveStore`'s `chesscrypt_campaign_v1.habitProfile`.
 * Early-returns without writing when `extractGameHabitSummary` returns `null`
 * (preserving legacy saves and avoiding redundant storage churn).
 */
export function recordCompletedGame(saveStore, gameInput) {
  const entry = extractGameHabitSummary(gameInput);
  if (!saveStore || typeof saveStore.loadCampaignState !== 'function') {
    return entry ? updateHabitProfile(null, gameInput) : aggregateHabitWindow([]);
  }
  const current = saveStore.loadCampaignState();
  if (!entry) {
    return current?.habitProfile || aggregateHabitWindow([]);
  }
  const prevRecent = Array.isArray(current?.habitProfile?.recent) ? current.habitProfile.recent : [];
  const nextProfile = aggregateHabitWindow([...prevRecent, entry].slice(-HABIT_WINDOW_SIZE));
  saveStore.saveCampaignState({ habitProfile: nextProfile });
  return nextProfile;
}

function buildOpeningCounterLines(openingSeq, playerColor) {
  const norm = String(openingSeq || '').trim();
  const isPlayerW = playerColor !== 'b';

  if (isPlayerW) {
    // Mimic plays Black against player's favorite White opening
    if (/^e4\s+e5/i.test(norm) || /^e4\b/i.test(norm)) {
      return [
        'e4 c5 Nf3 d6 d4 cxd4',
        'e4 c5 Nf3 Nc6 d4 cxd4',
        'e4 e5 Nf3 Nc6 Bc4 Nf6',
        'e4 c6 d4 d5 Nc3 dxe4'
      ];
    }
    if (/^d4\s+d5/i.test(norm) || /^d4\b/i.test(norm)) {
      return [
        'd4 Nf6 c4 g6 Nc3 Bg7',
        'd4 Nf6 c4 e6 Nc3 Bb4',
        'd4 d5 c4 c6 Nf3 Nf6',
        'd4 f5 g3 Nf6 Bg2 e6'
      ];
    }
    if (/^Nf3\b/i.test(norm) || /^c4\b/i.test(norm)) {
      return [
        'Nf3 d5 c4 d4 e3 Nc6',
        'c4 e5 Nc3 Nf6 g3 d5',
        'Nf3 Nf6 g3 d5 Bg2 c6'
      ];
    }
    return [...KINGSIDE_STORM_BOOK_WHEN_PLAYER_W];
  }

  // Mimic plays White against player's favorite Black defense
  if (/^\S+\s+c5/i.test(norm)) {
    return [
      'e4 c5 Nf3 d6 d4 cxd4',
      'e4 c5 Nc3 Nc6 f4 g6',
      'e4 c5 c3 Nf6 e5 Nd5'
    ];
  }
  if (/^\S+\s+e5/i.test(norm)) {
    return [
      'e4 e5 Nf3 Nc6 d4 exd4',
      'e4 e5 f4 exf4 Nf3 g5',
      'e4 e5 Nf3 Nc6 Bb5 a6'
    ];
  }
  if (/^\S+\s+e6/i.test(norm)) {
    return [
      'e4 e6 d4 d5 Nc3 Bb4',
      'e4 e6 d4 d5 e5 c5'
    ];
  }
  if (/^\S+\s+c6/i.test(norm)) {
    return [
      'e4 c6 d4 d5 e5 Bf5',
      'e4 c6 d4 d5 Nc3 dxe4'
    ];
  }
  if (/^\S+\s+Nf6/i.test(norm)) {
    return [
      'd4 Nf6 c4 e6 Nc3 Bb4',
      'd4 Nf6 c4 g6 Nc3 Bg7',
      'c4 Nf6 Nc3 e6 e4 d5'
    ];
  }
  if (/^\S+\s+d5/i.test(norm)) {
    return [
      'd4 d5 c4 e6 Nc3 Nf6',
      'e4 d5 exd5 Qxd5 Nc3 Qa5'
    ];
  }
  return [...KINGSIDE_STORM_BOOK_WHEN_PLAYER_B];
}

function getTopOpeningForColor(profile, playerColor) {
  const pColor = playerColor === 'b' ? 'b' : 'w';
  const mapObj = pColor === 'b' ? profile?.openingsB : profile?.openingsW;
  if (!mapObj || typeof mapObj !== 'object') return null;

  let bestSeq = null;
  let bestCount = 0;
  let mapTotal = 0;
  for (const [seq, count] of Object.entries(mapObj)) {
    const n = Number(count);
    if (!Number.isFinite(n) || n <= 0) continue;
    mapTotal += n;
    if (n > bestCount) {
      bestCount = n;
      bestSeq = seq;
    }
  }
  if (!bestSeq) return null;

  // Use true total games played as `pColor` (from rolling window when present) rather than
  // only the truncated top-3 opening sum, so varied repertoires don't inflate opening share.
  const recentColorGames = Array.isArray(profile?.recent)
    ? profile.recent.filter((entry) => entry && (entry.c === 'b' ? 'b' : 'w') === pColor && entry.o).length
    : 0;
  const total = Math.max(mapTotal, recentColorGames);

  return { seq: bestSeq, count: bestCount, total };
}

/**
 * Build a tailored Mimic counter-plan from `habitProfile`, player color, and locale ('en' | 'pl').
 *
 * Returns:
 *  {
 *    adapted: boolean,
 *    habitKey: string,
 *    openingCounterBook: string[],
 *    styleOverrides: {
 *      bossStyle: 'relentless' | 'trickster' | 'steadfast' | 'schemer',
 *      temperature: number,
 *      avoidQueenTrades: boolean,
 *      castleStormSide: 'k' | 'q' | null,
 *      punishOverextension: boolean
 *    },
 *    calloutText: string
 *  }
 */
export function buildMimicCounterPlan(habitProfile, playerColor = 'w', locale = 'en') {
  const isPl = String(locale || 'en').toLowerCase().startsWith('pl');
  const pColor = playerColor === 'b' ? 'b' : 'w';
  const rawGames = Number(habitProfile?.games);
  const games = Number.isFinite(rawGames) ? Math.max(0, Math.floor(rawGames)) : 0;

  if (!habitProfile || games < MIN_GAMES_FOR_ADAPTATION) {
    return {
      adapted: false,
      habitKey: 'insufficient_data',
      openingCounterBook: [...DEFAULT_MIMIC_BOOK],
      styleOverrides: {
        bossStyle: 'schemer',
        temperature: 0.96,
        avoidQueenTrades: false,
        castleStormSide: null,
        punishOverextension: false
      },
      calloutText: isPl
        ? 'Mimik bada Twoją postawę…'
        : 'The Mimic studies your stance…'
    };
  }

  const safeNonNeg = (v) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  };
  const castleK = Math.min(games, Math.floor(safeNonNeg(habitProfile?.castleSide?.k)));
  const castleQ = Math.min(games, Math.floor(safeNonNeg(habitProfile?.castleSide?.q)));
  const avgCastleMove = safeNonNeg(habitProfile?.avgCastleMove);
  const rawEarlyQueen = Number(habitProfile?.earlyQueenTradeRate);
  const earlyQueenRate = Number.isFinite(rawEarlyQueen) ? Math.max(0, Math.min(1, rawEarlyQueen)) : 0;
  const rawCaptureAgg = Number(habitProfile?.captureAggressionRate);
  const captureAggRate = Number.isFinite(rawCaptureAgg) ? Math.max(0, Math.min(1, rawCaptureAgg)) : 0;

  const castleKRate = castleK / games;
  const castleQRate = castleQ / games;
  const topOpening = getTopOpeningForColor(habitProfile, pColor);

  const candidates = [];

  if (earlyQueenRate >= 0.45) {
    candidates.push({
      key: 'early_queen_trader',
      score: earlyQueenRate * 1.15
    });
  }

  if (castleK >= 2 && castleKRate >= 0.55) {
    candidates.push({
      key: 'kingside_castler',
      score: castleKRate * 1.0
    });
  }

  if (castleQ >= 2 && castleQRate >= 0.50) {
    candidates.push({
      key: 'queenside_castler',
      score: castleQRate * 1.05
    });
  }

  if (topOpening && topOpening.count >= 2 && topOpening.total > 0 && topOpening.count / topOpening.total >= 0.5) {
    const share = topOpening.count / topOpening.total;
    candidates.push({
      key: 'favorite_opening',
      score: share * 0.92,
      opening: topOpening.seq
    });
  }

  if (captureAggRate >= 0.30) {
    candidates.push({
      key: 'capture_aggressor',
      score: Math.min(0.90, captureAggRate * 2.2)
    });
  }

  candidates.sort((a, b) => b.score - a.score);
  const top = candidates[0] || { key: 'balanced_adapt', score: 0 };

  if (top.key === 'kingside_castler') {
    const roundedMove = avgCastleMove > 0 ? Math.round(avgCastleMove) : 0;
    const calloutText = isPl
      ? (roundedMove > 0
        ? `Często robisz krótką roszadę (śr. ruch ${roundedMove}) — Mimik szykuje szturm pionowy na skrzydło królewskie.`
        : 'Często kryjesz króla krótką roszadą — Mimik szykuje szturm pionowy na Twoje skrzydło.')
      : (roundedMove > 0
        ? `You castle kingside often (avg. move ${roundedMove}) — the Mimic prepares an opposite-side pawn storm.`
        : 'You castle kingside relentlessly — the Mimic prepares a sharp wing pawn storm.');

    return {
      adapted: true,
      habitKey: 'kingside_castler',
      openingCounterBook: pColor === 'w'
        ? [...KINGSIDE_STORM_BOOK_WHEN_PLAYER_W]
        : [...KINGSIDE_STORM_BOOK_WHEN_PLAYER_B],
      styleOverrides: {
        bossStyle: 'relentless',
        temperature: 0.95,
        avoidQueenTrades: false,
        castleStormSide: 'k',
        punishOverextension: false
      },
      calloutText
    };
  }

  if (top.key === 'queenside_castler') {
    const calloutText = isPl
      ? 'Chętnie grasz długą roszadę — Mimik kieruje atak pionowy wzdłuż linii a i b.'
      : 'You favor queenside castling — the Mimic aims its storm straight down the a- and b-files.';

    return {
      adapted: true,
      habitKey: 'queenside_castler',
      openingCounterBook: pColor === 'w'
        ? [...QUEENSIDE_STORM_BOOK_WHEN_PLAYER_W]
        : [...QUEENSIDE_STORM_BOOK_WHEN_PLAYER_B],
      styleOverrides: {
        bossStyle: 'relentless',
        temperature: 0.95,
        avoidQueenTrades: false,
        castleStormSide: 'q',
        punishOverextension: false
      },
      calloutText
    };
  }

  if (top.key === 'early_queen_trader') {
    const calloutText = isPl
      ? 'Wcześnie wymieniasz hetmany, by uprościć grę — Mimik unika wymiany hetmana i zaostrza taktykę.'
      : 'You trade queens early to simplify — the Mimic avoids queen trades and sharpens tactics.';

    return {
      adapted: true,
      habitKey: 'early_queen_trader',
      openingCounterBook: pColor === 'w'
        ? [...KEEP_QUEENS_BOOK_WHEN_PLAYER_W]
        : [...KEEP_QUEENS_BOOK_WHEN_PLAYER_B],
      styleOverrides: {
        bossStyle: 'trickster',
        temperature: 0.95,
        avoidQueenTrades: true,
        castleStormSide: null,
        punishOverextension: false
      },
      calloutText
    };
  }

  if (top.key === 'favorite_opening') {
    const seqLabel = top.opening;
    const calloutText = isPl
      ? `Chętnie wracasz do otwarcia ${seqLabel} — Mimik przygotował ostry wariant kontrujący.`
      : `You lean on ${seqLabel} — the Mimic loads a prepared counter-line.`;

    return {
      adapted: true,
      habitKey: 'favorite_opening',
      openingCounterBook: buildOpeningCounterLines(seqLabel, pColor),
      styleOverrides: {
        bossStyle: 'schemer',
        temperature: 0.97,
        avoidQueenTrades: false,
        castleStormSide: null,
        punishOverextension: false
      },
      calloutText
    };
  }

  if (top.key === 'capture_aggressor') {
    const calloutText = isPl
      ? 'Chętnie prowokujesz wczesne bicia — Mimik wzmacnia centrum i czyha na Twoje przeciągnięcie.'
      : 'You lunge into early captures — the Mimic fortifies and waits to punish overextension.';

    return {
      adapted: true,
      habitKey: 'capture_aggressor',
      openingCounterBook: pColor === 'w'
        ? [...SOLID_COUNTER_BOOK_WHEN_PLAYER_W]
        : [...SOLID_COUNTER_BOOK_WHEN_PLAYER_B],
      styleOverrides: {
        bossStyle: 'steadfast',
        temperature: 0.95,
        avoidQueenTrades: false,
        castleStormSide: null,
        punishOverextension: true
      },
      calloutText
    };
  }

  return {
    adapted: true,
    habitKey: 'balanced_adapt',
    openingCounterBook: [...DEFAULT_MIMIC_BOOK],
    styleOverrides: {
      bossStyle: 'schemer',
      temperature: 0.97,
      avoidQueenTrades: false,
      castleStormSide: null,
      punishOverextension: false
    },
    calloutText: isPl
      ? 'Grasz nad wyraz równo — Mimik odbija Twoją dyscyplinę i czeka na jedno potknięcie.'
      : 'Your play stays balanced — the Mimic mirrors your discipline and waits for one slip.'
  };
}
