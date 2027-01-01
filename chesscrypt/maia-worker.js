/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chesscrypt — Dedicated Web Worker for Local Maia-3 ONNX Runtime Web Engine
 *
 * Offloads ONNX Runtime WASM loading, Cache API persistence, session compilation,
 * board tensor encoding, and neural inference off the main thread so iOS Safari
 * animations, touch dragging, and scrolling never freeze.
 *
 * 100% same-origin (worker-src 'self'), zero external requests, zero blob: workers,
 * zero SharedArrayBuffer / COOP-COEP requirements.
 */

'use strict';

const CACHE_NAME = 'chesscrypt-maia3-v1';
const ORT_SCRIPT_URL = './vendor/ort.wasm.min.js';
const ORT_WASM_URL = './vendor/ort-wasm-simd-threaded.wasm';
// Matches vendor/SHA256SUMS prefix for ort-wasm-simd-threaded.wasm
const ORT_WASM_VERSION = '4b884c203b0fa48d';
const ORT_WASM_EXPECTED_BYTES = 14848852;

const MODEL_URL = './vendor/maia3-5m.fp16.onnx';
const MODEL_EXPECTED_BYTES = 10971596;
const META_URL = './vendor/maia3-meta.json';

const FILES = 'abcdefgh';
const DEFAULT_CHANNELS = ['P', 'N', 'B', 'R', 'Q', 'K', 'p', 'n', 'b', 'r', 'q', 'k'];
const DEFAULT_PROMOS = ['q', 'r', 'b', 'n'];

// Compact move-feature bitmask flags (mirrored in maia.js)
const MOVE_TAG_CHECK = 1 << 0;
const MOVE_TAG_CAPTURE = 1 << 1;
const MOVE_TAG_CASTLE = 1 << 2;
const MOVE_TAG_PAWN_PUSH_KING = 1 << 3;
const MOVE_TAG_DEVELOPMENT = 1 << 4;
const MOVE_TAG_MAJOR_ACTIVATION = 1 << 5;
const MOVE_TAG_KNIGHT_OR_SIDELINE = 1 << 6;

const STYLE_PROFILES = {
  relentless: {
    openTemp: 1.05,
    midTemp: 1.04,
    openTopP: 0.97,
    midTopP: 0.96,
    maxMult: 1.9
  },
  trickster: {
    openTemp: 1.06,
    midTemp: 1.06,
    openTopP: 0.98,
    midTopP: 0.97,
    maxMult: 1.75
  },
  steadfast: {
    openTemp: 0.95,
    midTemp: 0.91,
    openTopP: 0.96,
    midTopP: 0.93,
    maxMult: 1.75
  },
  schemer: {
    openTemp: 0.97,
    midTemp: 0.95,
    openTopP: 0.95,
    midTopP: 0.94,
    maxMult: 1.85
  }
};

// Minimum pre-multiplier post-temperature probability required before a persona can apply
// an upward (>1.0) style multiplier; prevents boosting rare hanging-check hallucinations.
const STYLE_BOOST_MIN_BASE_PROB = 0.025;

function readMoveTagMask(moveTags, uci) {
  if (!moveTags || typeof moveTags !== 'object') return 0;
  const entry = moveTags[uci];
  if (typeof entry === 'number') return entry | 0;
  if (entry && typeof entry === 'object') {
    let mask = 0;
    if (entry.isCheck) mask |= MOVE_TAG_CHECK;
    if (entry.isCapture) mask |= MOVE_TAG_CAPTURE;
    if (entry.isCastle) mask |= MOVE_TAG_CASTLE;
    if (entry.isPawnPushTowardEnemyKing) mask |= MOVE_TAG_PAWN_PUSH_KING;
    if (entry.isDevelopment) mask |= MOVE_TAG_DEVELOPMENT;
    if (entry.isMajorActivation) mask |= MOVE_TAG_MAJOR_ACTIVATION;
    if (entry.isKnightOrSideline) mask |= MOVE_TAG_KNIGHT_OR_SIDELINE;
    return mask;
  }
  return 0;
}

function computeStyleMultiplier(style, mask, rank, baseProb, candidateCount, maxMult) {
  let mult = 1.0;

  if (style === 'relentless') {
    if (mask & MOVE_TAG_CHECK) mult *= 1.6;
    if (mask & MOVE_TAG_CAPTURE) mult *= 1.55;
    if (mask & MOVE_TAG_PAWN_PUSH_KING) mult *= 1.65;
  } else if (style === 'trickster') {
    // Gently soften rank-1 consensus when a genuine alternative exists (never override forced recaptures/mates)
    if (rank === 0 && candidateCount >= 2 && baseProb < 0.88) {
      mult *= 0.84;
    }
    if (mask & MOVE_TAG_KNIGHT_OR_SIDELINE) mult *= 1.45;
    if (mask & MOVE_TAG_CHECK) mult *= 1.2;
    if (mask & MOVE_TAG_PAWN_PUSH_KING) mult *= 1.2;
  } else if (style === 'steadfast') {
    if (mask & MOVE_TAG_CASTLE) mult *= 1.55;
    if (mask & MOVE_TAG_DEVELOPMENT) mult *= 1.38;
  } else if (style === 'schemer') {
    if (mask & MOVE_TAG_MAJOR_ACTIVATION) mult *= 1.78;
    if (mask & MOVE_TAG_CHECK) mult *= 1.15;
  }

  // Never inflate low-probability tail moves (e.g. hanging sacrifices like Qxh7+??)
  if (baseProb < STYLE_BOOST_MIN_BASE_PROB && mult > 1.0) {
    mult = 1.0;
  }

  return Math.min(mult, maxMult);
}

const ORT_WASM_HREF = new URL(ORT_WASM_URL, self.location.href).href;
const ORT_WASM_PATH = new URL(ORT_WASM_HREF).pathname;
const ORT_WASM_ORIGIN = new URL(ORT_WASM_HREF).origin;
const ORT_WASM_CACHE_KEY = `${ORT_WASM_HREF}?v=${ORT_WASM_VERSION}`;
const MODEL_BASE_HREF = new URL(MODEL_URL, self.location.href).href;
const META_HREF = new URL(META_URL, self.location.href).href;
const VENDOR_DIR_HREF = new URL('./vendor/', self.location.href).href;

const origFetch = self.fetch.bind(self);

let session = null;
let meta = null;
let moveToIndex = null;
let channelIndexMap = new Map();
let historySlots = 8;
let initPromise = null;
let predictQueue = Promise.resolve();
let minActivePredictId = 0;

function ensureWasmContentType(res) {
  const ct = res.headers.get('content-type') || '';
  if (ct.toLowerCase().includes('application/wasm')) return res;
  const headers = new Headers(res.headers);
  headers.delete('content-encoding');
  headers.delete('content-length');
  headers.set('Content-Type', 'application/wasm');
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers
  });
}

// Intercept ORT's internal fetch of ort-wasm-simd-threaded.wasm so it streams
// directly from Cache API into WebAssembly.instantiateStreaming() without
// retaining an extra 15 MB JS ArrayBuffer copy in memory.
if (typeof caches !== 'undefined') {
  self.fetch = async function cachedOrtWasmFetch(input, init) {
    let reqUrl;
    try {
      const raw = typeof input === 'string'
        ? input
        : (input && typeof input.url === 'string' ? input.url : String(input));
      reqUrl = new URL(raw, self.location.href);
    } catch {
      return origFetch(input, init);
    }

    if (reqUrl.origin !== ORT_WASM_ORIGIN || reqUrl.pathname !== ORT_WASM_PATH) {
      return origFetch(input, init);
    }

    try {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(ORT_WASM_CACHE_KEY);
      if (cached && cached.ok) {
        return ensureWasmContentType(cached);
      }
    } catch {
      // Fall through to network fetch
    }

    const res = await origFetch(input, init);
    return res.ok ? ensureWasmContentType(res) : res;
  };
}

function mirrorRankChar(rankCh) {
  return String(9 - Number(rankCh));
}

function mirrorUci(uci) {
  if (!uci || uci.length < 4) return uci;
  return (
    uci[0] +
    mirrorRankChar(uci[1]) +
    uci[2] +
    mirrorRankChar(uci[3]) +
    (uci.slice(4) || '')
  );
}

function buildDefaultMoveToIndex(squareOrder = 'a1_to_h8') {
  const map = new Map();
  const sqAlg = (idx) => {
    const file = idx & 7;
    const rank = squareOrder === 'a8_to_h1' ? 8 - (idx >> 3) : (idx >> 3) + 1;
    return FILES[file] + rank;
  };

  for (let from = 0; from < 64; from++) {
    const fAlg = sqAlg(from);
    for (let to = 0; to < 64; to++) {
      map.set(fAlg + sqAlg(to), from * 64 + to);
    }
  }

  let promoIdx = 4096;
  for (let ff = 0; ff < 8; ff++) {
    for (let tf = 0; tf < 8; tf++) {
      for (const p of DEFAULT_PROMOS) {
        map.set(`${FILES[ff]}7${FILES[tf]}8${p}`, promoIdx++);
      }
    }
  }
  return map;
}

function encodeFenPlane(fen, perspectiveColor, chMap, squareOrder, target, stride, offsetInSlot) {
  const placement = fen.split(' ')[0];
  const rows = placement.split('/');
  const flip = perspectiveColor === 'b';

  for (let fenRow = 0; fenRow < 8; fenRow++) {
    let file = 0;
    for (const ch of rows[fenRow]) {
      if (ch >= '1' && ch <= '8') {
        file += Number(ch);
        continue;
      }
      const mappedCh = flip
        ? (ch === ch.toUpperCase() ? ch.toLowerCase() : ch.toUpperCase())
        : ch;
      const chIdx = chMap.get(mappedCh);
      if (chIdx !== undefined) {
        const canonicalRank = flip ? fenRow : 7 - fenRow;
        const sqIdx = squareOrder === 'a8_to_h1'
          ? (7 - canonicalRank) * 8 + file
          : canonicalRank * 8 + file;
        target[sqIdx * stride + offsetInSlot + chIdx] = 1.0;
      }
      file++;
    }
  }
}

function configureContract() {
  const channels = meta?.pieceChannels || DEFAULT_CHANNELS;
  channelIndexMap = new Map();
  channels.forEach((ch, idx) => channelIndexMap.set(ch, idx));

  const squareOrder = meta?.squareOrder || 'a1_to_h8';
  if (Array.isArray(meta?.moves) && meta.moves.length > 0) {
    moveToIndex = new Map();
    meta.moves.forEach((uci, idx) => {
      if (uci) moveToIndex.set(uci, idx);
    });
  } else {
    moveToIndex = buildDefaultMoveToIndex(squareOrder);
  }

  let slots = meta?.historySlots;
  if (!slots && session) {
    const inputNames = session.inputNames || [];
    const boardInputName =
      meta?.inputs?.tokens ||
      inputNames.find((n) => /token|board|history/i.test(n)) ||
      inputNames[0];
    const metaList = session.inputMetadata;
    const metaEntry = Array.isArray(metaList)
      ? metaList.find((m) => m?.name === boardInputName)
      : metaList?.[boardInputName];
    const shape = metaEntry?.shape;
    const lastDim = Array.isArray(shape) ? Number(shape[shape.length - 1]) : NaN;
    slots = Number.isFinite(lastDim) && lastDim >= 12 && lastDim % 12 === 0
      ? lastDim / 12
      : 8;
  }
  historySlots = slots || 8;
}

async function openCacheSafe() {
  if (typeof caches === 'undefined') return null;
  try {
    return await caches.open(CACHE_NAME);
  } catch {
    return null;
  }
}

async function pruneStaleKeys(cache, baseHref, keepHref) {
  if (!cache) return;
  try {
    const keys = await cache.keys();
    for (const req of keys) {
      if (
        (req.url === baseHref || req.url.startsWith(`${baseHref}?`)) &&
        req.url !== keepHref
      ) {
        await cache.delete(req);
      }
    }
  } catch {
    // Ignore cache pruning errors
  }
}

async function fetchMetaFromNetwork(cache) {
  try {
    const res = await origFetch(META_HREF, { cache: 'no-cache' });
    if (res.ok) {
      const text = await res.text();
      const parsed = JSON.parse(text);
      if (cache) {
        cache
          .put(META_HREF, new Response(text, { headers: { 'Content-Type': 'application/json' } }))
          .catch(() => {});
      }
      return parsed;
    }
  } catch {
    // Ignore network failures; caller may have fallback
  }
  return null;
}

async function streamToUint8Array(res, expectedBytes, onBytes) {
  const headerLen = Number(res.headers.get('content-length')) || 0;
  // When served with gzip/brotli, content-length is compressed while reader yields
  // uncompressed bytes. Clamp denominator to expected uncompressed size when known.
  const total = Math.max(headerLen, expectedBytes || 0);

  if (!res.body) {
    const buf = await res.arrayBuffer();
    const out = new Uint8Array(buf);
    onBytes(out.byteLength, Math.max(total, out.byteLength));
    return out;
  }

  const reader = res.body.getReader();
  const chunks = [];
  let received = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.byteLength;
    onBytes(received, Math.max(total, received));
  }

  const combined = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  onBytes(received, received);
  return combined;
}

function createProgressReporter() {
  let lastPct = -1;
  let lastLabel = '';
  let lastSentAt = 0;

  return function report(pct, label, force = false) {
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    const now = performance.now();
    if (!force && clamped === lastPct && label === lastLabel) return;
    if (!force && clamped < 100 && clamped > 0 && label === lastLabel && now - lastSentAt < 65) return;
    lastPct = clamped;
    lastLabel = label;
    lastSentAt = now;
    self.postMessage({ type: 'progress', pct: clamped, label });
  };
}

async function runInit() {
  const t0 = performance.now();
  const report = createProgressReporter();

  try {
    report(4, 'Loading local Maia-3 runtime…', true);
    if (!self.ort) {
      importScripts(ORT_SCRIPT_URL);
    }
    const ort = self.ort;
    if (!ort) {
      throw new Error('onnxruntime-web loaded without global ort');
    }

    ort.env.wasm.numThreads = 1;
    ort.env.wasm.proxy = false;
    ort.env.wasm.wasmPaths = VENDOR_DIR_HREF;
    ort.env.wasm.wasmBinary = null;

    const cache = await openCacheSafe();

    // Check metadata and ORT WASM cache state in parallel
    const [cachedMetaRes, cachedWasmRes] = cache
      ? await Promise.all([
          cache.match(META_HREF).catch(() => null),
          cache.match(ORT_WASM_CACHE_KEY).catch(() => null)
        ])
      : [null, null];

    const cachedWasm = Boolean(cachedWasmRes && cachedWasmRes.ok);
    let metaFromCache = false;

    const wasmTotal = ORT_WASM_EXPECTED_BYTES;
    let modelTotal = MODEL_EXPECTED_BYTES;
    let wasmLoaded = cachedWasm ? wasmTotal : 0;
    let modelLoaded = 0;

    const emitDownloadProgress = () => {
      const total = wasmTotal + modelTotal;
      const loaded = Math.min(total, wasmLoaded + modelLoaded);
      const frac = total > 0 ? loaded / total : 0;
      const pct = 8 + frac * 74; // 8%..82%
      const dispPct = Math.min(99, Math.round(frac * 100));
      report(pct, `Downloading Maia-3 (${dispPct}%)…`);
    };

    // Start ORT WASM prefetch immediately on cache miss so it downloads in parallel
    // with maia3-meta.json and maia3-5m.fp16.onnx instead of serially after them.
    let wasmFallbackBytes = null;
    const wasmTask = cachedWasm
      ? Promise.resolve(true)
      : (async () => {
          const res = await origFetch(ORT_WASM_HREF, { credentials: 'same-origin' });
          if (!res.ok) {
            throw new Error(`Missing ${ORT_WASM_URL} (HTTP ${res.status}).`);
          }
          let bytes = await streamToUint8Array(res, ORT_WASM_EXPECTED_BYTES, (rec) => {
            wasmLoaded = Math.min(wasmTotal, rec);
            emitDownloadProgress();
          });
          wasmLoaded = wasmTotal;
          emitDownloadProgress();

          // Persist to Cache API and drop the 15 MB JS buffer so ORT streams directly
          // from disk cache into WebAssembly.instantiateStreaming().
          let persisted = false;
          if (cache) {
            try {
              await cache.put(
                ORT_WASM_CACHE_KEY,
                new Response(bytes, {
                  status: 200,
                  headers: { 'Content-Type': 'application/wasm' }
                })
              );
              persisted = true;
              pruneStaleKeys(cache, ORT_WASM_HREF, ORT_WASM_CACHE_KEY);
            } catch {
              persisted = false;
            }
          }
          if (!persisted) {
            wasmFallbackBytes = bytes;
          }
          bytes = null;
          return persisted;
        })();
    // Prevent unhandledrejection if wasmTask rejects before Promise.all awaits it
    wasmTask.catch(() => {});

    // Resolve metadata: cache-first on warm boot (0 network RTT), network on cold boot
    if (cachedMetaRes && cachedMetaRes.ok) {
      try {
        meta = await cachedMetaRes.json();
        metaFromCache = true;
      } catch {
        meta = await fetchMetaFromNetwork(cache);
      }
    } else {
      meta = await fetchMetaFromNetwork(cache);
    }

    if (Number(meta?.sizeBytes) > 0) {
      modelTotal = Number(meta.sizeBytes);
    }

    const modelCacheKey = meta?.sha256
      ? `${MODEL_BASE_HREF}?sha256=${String(meta.sha256).slice(0, 16)}`
      : MODEL_BASE_HREF;

    const cachedModelRes = cache
      ? await cache.match(modelCacheKey).catch(() => null)
      : null;
    const cachedModel = Boolean(cachedModelRes && cachedModelRes.ok);

    if (cachedWasm && cachedModel) {
      report(52, 'Loading cached Maia-3…', true);
    } else if (!cachedWasm || !cachedModel) {
      if (cachedModel) modelLoaded = modelTotal;
      emitDownloadProgress();
    }

    const modelTask = cachedModel
      ? (async () => {
          const buf = await cachedModelRes.arrayBuffer();
          modelLoaded = modelTotal;
          return new Uint8Array(buf);
        })()
      : (async () => {
          const res = await origFetch(MODEL_BASE_HREF, { credentials: 'same-origin' });
          if (!res.ok) {
            throw new Error(
              `Missing ${MODEL_URL} (HTTP ${res.status}). Run tools/export_maia3_onnx.py to compile Maia-3 locally.`
            );
          }
          const bytes = await streamToUint8Array(res, modelTotal, (rec) => {
            modelLoaded = Math.min(modelTotal, rec);
            emitDownloadProgress();
          });
          modelLoaded = modelTotal;
          emitDownloadProgress();

          if (cache) {
            try {
              await cache.put(
                modelCacheKey,
                new Response(bytes, {
                  status: 200,
                  headers: { 'Content-Type': 'application/octet-stream' }
                })
              );
              pruneStaleKeys(cache, MODEL_BASE_HREF, modelCacheKey);
            } catch {
              // Ignore Cache API quota or storage errors
            }
          }
          return bytes;
        })();

    let [, modelBytes] = await Promise.all([wasmTask, modelTask]);
    const tFetchDone = performance.now();

    report(86, 'Initializing Maia-3 session…', true);

    if (wasmFallbackBytes) {
      ort.env.wasm.wasmBinary =
        wasmFallbackBytes.byteOffset === 0 &&
        wasmFallbackBytes.byteLength === wasmFallbackBytes.buffer.byteLength
          ? wasmFallbackBytes.buffer
          : wasmFallbackBytes;
    }

    try {
      // 'basic' avoids 15-25s single-threaded WASM graph-fusion stalls on mobile CPUs
      session = await ort.InferenceSession.create(modelBytes, {
        executionProviders: ['wasm'],
        graphOptimizationLevel: 'basic'
      });
    } finally {
      // Release large temporary buffers promptly to minimize iOS Safari peak RAM
      modelBytes = null;
      wasmFallbackBytes = null;
      ort.env.wasm.wasmBinary = null;
    }

    configureContract();
    const tReady = performance.now();

    report(100, 'Maia-3 ready', true);

    // Quietly revalidate metadata in the background on warm boot so future
    // weight updates take effect on the next reload without blocking startup.
    if (metaFromCache && cache) {
      fetchMetaFromNetwork(cache).catch(() => {});
    }

    return {
      ok: true,
      reason: 'Maia-3 5M (Local ONNX · Worker)',
      historySlots,
      cachedWasm,
      cachedModel,
      timings: {
        fetchMs: Math.round(tFetchDone - t0),
        sessionMs: Math.round(tReady - tFetchDone),
        totalMs: Math.round(tReady - t0)
      }
    };
  } catch (err) {
    session = null;
    return {
      ok: false,
      reason: err?.message || 'Maia-3 vendor files not installed yet'
    };
  }
}

const PREDICT_CACHE_MAX = 16;
const predictLruCache = new Map();
let reusableBoardBuf = null;
let reusableHistBuf = null;
let reusableSelfEloF32 = new Float32Array(1);
let reusableOppoEloF32 = new Float32Array(1);
let reusableSelfEloI32 = new Int32Array(1);
let reusableOppoEloI32 = new Int32Array(1);
let reusableSelfEloI64 = typeof BigInt64Array === 'function' ? new BigInt64Array(1) : null;
let reusableOppoEloI64 = typeof BigInt64Array === 'function' ? new BigInt64Array(1) : null;

function buildPredictCacheKey(recentFens, turn, selfElo, oppoElo, slots) {
  const count = Math.max(slots, 8);
  const start = Math.max(0, recentFens.length - count);
  let key = `${selfElo}|${oppoElo}|${turn}`;
  for (let i = start; i < recentFens.length; i++) {
    key += `|${recentFens[i]}`;
  }
  return key;
}

function getCachedInference(key) {
  if (!predictLruCache.has(key)) return null;
  const hit = predictLruCache.get(key);
  predictLruCache.delete(key);
  predictLruCache.set(key, hit);
  return hit;
}

function setCachedInference(key, value) {
  if (predictLruCache.has(key)) predictLruCache.delete(key);
  predictLruCache.set(key, value);
  if (predictLruCache.size > PREDICT_CACHE_MAX) {
    const oldest = predictLruCache.keys().next().value;
    predictLruCache.delete(oldest);
  }
}

function getReusableFloat32(current, len) {
  if (current && current.length === len && current.buffer.byteLength >= len * 4) {
    current.fill(0);
    return current;
  }
  return new Float32Array(len);
}

async function runPredict(msg) {
  const {
    id,
    turn,
    recentFens,
    legalUcis,
    selfElo = 1000,
    oppoElo = 1000,
    temperature = 1.0,
    ply = null,
    style = null,
    moveTags = null,
    returnDistribution = false
  } = msg;

  if (id < minActivePredictId) {
    return { cancelled: true };
  }
  if (!session || !self.ort) {
    throw new Error('Maia-3 engine not initialized');
  }
  if (!Array.isArray(legalUcis) || legalUcis.length === 0) {
    return null;
  }
  if (legalUcis.length === 1) {
    const single = { uci: legalUcis[0], prob: 1, wdl: null, topMoves: [{ uci: legalUcis[0], prob: 1 }] };
    if (returnDistribution) {
      const resolvedPly = typeof ply === 'number' && Number.isFinite(ply)
        ? Math.max(0, Math.floor(ply))
        : (Array.isArray(recentFens) && recentFens.length < 8 ? Math.max(0, recentFens.length - 1) : 10);
      const isOpening = resolvedPly < 10;
      const styleProfile = typeof style === 'string' && Object.prototype.hasOwnProperty.call(STYLE_PROFILES, style)
        ? STYLE_PROFILES[style]
        : null;
      const baseTemp = Number.isFinite(temperature) ? temperature : 1.0;
      const temp = Math.max(
        0.05,
        styleProfile ? baseTemp * (isOpening ? styleProfile.openTemp : styleProfile.midTemp) : baseTemp
      );
      const topP = styleProfile
        ? (isOpening ? styleProfile.openTopP : styleProfile.midTopP)
        : (isOpening ? 0.98 : 0.97);
      single.distribution = [
        { uci: legalUcis[0], prob: 1, baseProb: 1, mult: 1, mask: readMoveTagMask(moveTags, legalUcis[0]) }
      ];
      single.samplingMeta = {
        style: styleProfile ? style : 'neutral',
        isOpening,
        temp,
        topP,
        maxMult: styleProfile ? styleProfile.maxMult : 1.0
      };
    }
    return single;
  }

  const ort = self.ort;
  const inputNames = session.inputNames;
  const outputNames = session.outputNames;
  const squareOrder = meta?.squareOrder || 'a1_to_h8';

  const cacheKey = buildPredictCacheKey(recentFens, turn, selfElo, oppoElo, historySlots);
  const cached = getCachedInference(cacheKey);

  let candidates = null;
  let wdl = null;

  if (cached) {
    candidates = legalUcis.map((uci) => ({
      uci,
      logit: cached.logitByUci.has(uci) ? cached.logitByUci.get(uci) : -1e9
    }));
    wdl = cached.wdl ? { ...cached.wdl } : null;
  } else {
    const feeds = {};
    let results = null;

    try {
      const boardInputName =
        meta?.inputs?.tokens ||
        inputNames.find((n) => /token|board|history/i.test(n)) ||
        inputNames[0];

      const channelsPerSlot = 12;
      const totalChannels = historySlots * channelsPerSlot;
      reusableBoardBuf = getReusableFloat32(reusableBoardBuf, 64 * totalChannels);
      const boardData = reusableBoardBuf;

      // Match CSSLab/maia3 uci.py + dataset.py bit-for-bit:
      // oldest -> newest, padding early plies with earliest position,
      // each slot mirrored by its OWN side-to-move.
      for (let slot = 0; slot < historySlots; slot++) {
        const fenIdx = Math.max(0, recentFens.length - historySlots + slot);
        const fen = recentFens[fenIdx] || recentFens[0];
        const slotTurn = fen.split(' ')[1] || turn;
        encodeFenPlane(
          fen,
          slotTurn,
          channelIndexMap,
          squareOrder,
          boardData,
          totalChannels,
          slot * channelsPerSlot
        );
      }
      feeds[boardInputName] = new ort.Tensor('float32', boardData, [1, 64, totalChannels]);

      const historyInputName = inputNames.find((n) => n !== boardInputName && /history/i.test(n));
      if (historyInputName) {
        reusableHistBuf = getReusableFloat32(reusableHistBuf, 64 * 96);
        const histData = reusableHistBuf;
        const fens8 = recentFens.slice(-8);
        for (let slot = 0; slot < 8; slot++) {
          const fenIdx = Math.max(0, fens8.length - 8 + slot);
          const fen = fens8[fenIdx] || fens8[0];
          const slotTurn = fen.split(' ')[1] || turn;
          encodeFenPlane(fen, slotTurn, channelIndexMap, squareOrder, histData, 96, slot * 12);
        }
        feeds[historyInputName] = new ort.Tensor('float32', histData, [1, 64, 96]);
      }

      const eloDtype = meta?.eloDtype || 'float32';
      const eloScale = typeof meta?.eloScale === 'number' ? meta.eloScale : 1;
      const eloOffset = typeof meta?.eloOffset === 'number' ? meta.eloOffset : 0;

      const makeEloTensor = (val, isSelf) => {
        const scaled = (val + eloOffset) * eloScale;
        if (eloDtype === 'int32') {
          let buf = isSelf ? reusableSelfEloI32 : reusableOppoEloI32;
          if (!buf || buf.buffer.byteLength < 4) {
            buf = new Int32Array(1);
            if (isSelf) reusableSelfEloI32 = buf; else reusableOppoEloI32 = buf;
          }
          buf[0] = Math.round(scaled);
          return new ort.Tensor('int32', buf, [1]);
        }
        if (eloDtype === 'int64') {
          let buf = isSelf ? reusableSelfEloI64 : reusableOppoEloI64;
          if (!buf || buf.buffer.byteLength < 8) {
            buf = new BigInt64Array(1);
            if (isSelf) reusableSelfEloI64 = buf; else reusableOppoEloI64 = buf;
          }
          buf[0] = BigInt(Math.round(scaled));
          return new ort.Tensor('int64', buf, [1]);
        }
        let buf = isSelf ? reusableSelfEloF32 : reusableOppoEloF32;
        if (!buf || buf.buffer.byteLength < 4) {
          buf = new Float32Array(1);
          if (isSelf) reusableSelfEloF32 = buf; else reusableOppoEloF32 = buf;
        }
        buf[0] = scaled;
        return new ort.Tensor('float32', buf, [1]);
      };

      const selfName = meta?.inputs?.eloSelf || inputNames.find((n) => /self/i.test(n));
      const oppoName = meta?.inputs?.eloOppo || inputNames.find((n) => /opp/i.test(n));
      if (selfName) feeds[selfName] = makeEloTensor(selfElo, true);
      if (oppoName) feeds[oppoName] = makeEloTensor(oppoElo, false);

      results = await session.run(feeds);

      if (id < minActivePredictId) {
        return { cancelled: true };
      }

      const policyName =
        meta?.outputs?.policy ||
        outputNames.find((n) => /move|policy/i.test(n)) ||
        outputNames[0];
      const valueName =
        meta?.outputs?.value ||
        outputNames.find((n) => /value|wdl/i.test(n));

      const logits = results[policyName].data;
      const logitByUci = new Map();
      candidates = [];
      for (const uci of legalUcis) {
        const canonicalUci = turn === 'b' ? mirrorUci(uci) : uci;
        let idx = moveToIndex.get(canonicalUci);
        if (idx === undefined && canonicalUci.length === 5 && canonicalUci[4] === 'q') {
          idx = moveToIndex.get(canonicalUci.slice(0, 4));
        }
        const score = idx !== undefined && idx < logits.length ? logits[idx] : -1e9;
        logitByUci.set(uci, score);
        candidates.push({ uci, logit: score });
      }

      if (valueName && results[valueName]) {
        const vd = results[valueName].data;
        if (vd.length >= 3) {
          const mx = Math.max(vd[0], vd[1], vd[2]);
          const e0 = Math.exp(vd[0] - mx);
          const e1 = Math.exp(vd[1] - mx);
          const e2 = Math.exp(vd[2] - mx);
          const s = e0 + e1 + e2;
          wdl = { loss: e0 / s, draw: e1 / s, win: e2 / s };
        }
      }

      setCachedInference(cacheKey, {
        logitByUci,
        wdl: wdl ? { ...wdl } : null
      });
    } finally {
      for (const t of Object.values(feeds)) {
        try { t?.dispose?.(); } catch { /* ignore */ }
      }
      if (results) {
        for (const t of Object.values(results)) {
          try { t?.dispose?.(); } catch { /* ignore */ }
        }
      }
    }
  }

  const resolvedPly = typeof ply === 'number' && Number.isFinite(ply)
    ? Math.max(0, Math.floor(ply))
    : (Array.isArray(recentFens) && recentFens.length < 8 ? Math.max(0, recentFens.length - 1) : 10);
  const isOpening = resolvedPly < 10;

  const styleProfile = typeof style === 'string' && Object.prototype.hasOwnProperty.call(STYLE_PROFILES, style)
    ? STYLE_PROFILES[style]
    : null;

  const baseTemp = Number.isFinite(temperature) ? temperature : 1.0;
  const rawTemp = styleProfile
    ? baseTemp * (isOpening ? styleProfile.openTemp : styleProfile.midTemp)
    : baseTemp;
  const temp = Math.max(0.05, rawTemp);
  const topP = styleProfile
    ? (isOpening ? styleProfile.openTopP : styleProfile.midTopP)
    : (isOpening ? 0.98 : 0.97);

  let maxLogit = -Infinity;
  for (const c of candidates) {
    if (c.logit > maxLogit) maxLogit = c.logit;
  }

  let sumExp = 0;
  for (const c of candidates) {
    c.weight = Math.exp((c.logit - maxLogit) / temp);
    sumExp += c.weight;
  }
  for (const c of candidates) {
    const p = sumExp > 0 ? c.weight / sumExp : 1 / candidates.length;
    c.baseProb = p;
    c.prob = p;
    c.mult = 1.0;
    c.mask = returnDistribution ? readMoveTagMask(moveTags, c.uci) : 0;
  }
  candidates.sort((a, b) => b.baseProb - a.baseProb);

  // Apply top-P nucleus filtering BEFORE style biasing so personas only reweight
  // human-plausible Maia-3 candidates and never resurrect pruned tail blunders.
  const pool = [];
  let cum = 0;
  for (const c of candidates) {
    pool.push(c);
    cum += c.baseProb;
    if (cum >= topP) break;
  }

  if (styleProfile) {
    let biasedSum = 0;
    for (let i = 0; i < pool.length; i++) {
      const c = pool[i];
      const mask = readMoveTagMask(moveTags, c.uci);
      const mult = computeStyleMultiplier(
        style,
        mask,
        i,
        c.baseProb,
        pool.length,
        styleProfile.maxMult
      );
      c.mask = mask;
      c.mult = mult;
      c.prob = c.baseProb * mult;
      biasedSum += c.prob;
    }
    if (biasedSum > 0) {
      for (const c of pool) {
        c.prob /= biasedSum;
      }
    }
    pool.sort((a, b) => b.prob - a.prob);
  } else {
    const basePoolSum = pool.reduce((acc, c) => acc + c.baseProb, 0);
    if (basePoolSum > 0) {
      for (const c of pool) {
        c.prob = c.baseProb / basePoolSum;
      }
    }
  }

  const poolSum = pool.reduce((acc, c) => acc + c.prob, 0);
  let r = Math.random() * poolSum;
  let chosen = pool[0];
  for (const c of pool) {
    r -= c.prob;
    if (r <= 0) {
      chosen = c;
      break;
    }
  }

  const out = {
    uci: chosen.uci,
    prob: chosen.prob,
    wdl,
    topMoves: pool.slice(0, 3).map(({ uci, prob }) => ({ uci, prob }))
  };
  if (returnDistribution) {
    out.distribution = pool.map((c) => ({
      uci: c.uci,
      prob: poolSum > 0 ? c.prob / poolSum : 1 / pool.length,
      baseProb: c.baseProb,
      mult: c.mult,
      mask: c.mask
    }));
    out.samplingMeta = {
      style: styleProfile ? style : 'neutral',
      isOpening,
      temp,
      topP,
      maxMult: styleProfile ? styleProfile.maxMult : 1.0
    };
  }
  return out;
}

self.onmessage = (e) => {
  const msg = e.data;
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'init') {
    if (!initPromise) {
      initPromise = runInit();
    }
    initPromise.then((res) => {
      if (!res.ok) initPromise = null;
      self.postMessage({ type: 'init-done', ...res });
    });
    return;
  }

  if (msg.type === 'cancel') {
    if (typeof msg.minId === 'number' && msg.minId > minActivePredictId) {
      minActivePredictId = msg.minId;
    }
    return;
  }

  if (msg.type === 'predict') {
    const reqId = msg.id;
    predictQueue = predictQueue
      .then(async () => {
        try {
          const result = await runPredict(msg);
          self.postMessage({ type: 'predict-done', id: reqId, ok: true, result });
        } catch (err) {
          self.postMessage({
            type: 'predict-done',
            id: reqId,
            ok: false,
            error: err?.message || 'Maia-3 inference failed'
          });
        }
      })
      .catch(() => {});
  }
};
