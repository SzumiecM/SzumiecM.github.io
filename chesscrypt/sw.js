/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chess Crypt — Lean, Update-Safe & iOS-Quota-Safe Offline Service Worker
 *
 * Works identically at root (https://chesscrypt.com/) and subpath
 * (https://szumiecm.github.io/chesscrypt/) using relative scope resolution.
 *
 * Cache Architecture:
 *  - APP_CACHE (`chesscrypt-app-v1`):
 *      * Network-first (cache fallback offline) for navigation / `./` / `index.html`
 *        and `manifest.webmanifest`.
 *      * Cache-first by exact full URL for same-origin `?v=` versioned `.js`/`.css`/`.svg`
 *        app assets, `./icons/*.png`, and `./fonts/*.woff2`. Bounded cleanly to avoid unbounded growth.
 *  - VENDOR_CACHE (`chesscrypt-vendor-v1`):
 *      * Cache-first for lightweight `./vendor/*.js` and `./vendor/*.mjs` glue scripts.
 *      * Network-first (cache fallback offline) for `./vendor/maia3-meta.json`.
 *  - CRITICAL iOS Storage Guard:
 *      * `./vendor/*.wasm` and `./vendor/*.onnx` (~27 MB) are owned directly by
 *        `maia-worker.js` and `stockfish-worker.js` inside `chesscrypt-maia3-v1`.
 *      * This Service Worker NEVER intercepts or copies `.wasm`/`.onnx` responses
 *        and NEVER deletes `chesscrypt-maia3-v1` on `activate`.
 *  - Mid-Game Safety:
 *      * Never force-reloads active tabs on install/activate; updates apply cleanly
 *        on the next launch.
 */

'use strict';

const APP_CACHE = 'chesscrypt-app-v1';
const VENDOR_CACHE = 'chesscrypt-vendor-v1';
const APP_CACHE_PREFIX = 'chesscrypt-app-';
const VENDOR_CACHE_PREFIX = 'chesscrypt-vendor-';
const MAX_APP_CACHE_ENTRIES = 80;

const SCOPE_URL = new URL('./', self.location.href);
const SCOPE_PATH = SCOPE_URL.pathname;

const APP_SHELL_ASSETS = [
  './',
  './manifest.webmanifest',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './fonts/cinzel-v26-latin_latin-ext-regular.woff2',
  './fonts/cinzel-v26-latin_latin-ext-600.woff2',
  './fonts/cinzel-v26-latin_latin-ext-700.woff2'
];

const VENDOR_GLUE_ASSETS = [
  './vendor/ort.wasm.min.js',
  './vendor/ort-wasm-simd-threaded.mjs',
  './vendor/stockfish-19-lite-single.js',
  './vendor/maia3-meta.json'
];

const LARGE_BINARY_RE = /\.(?:wasm|onnx)$/i;
const VENDOR_SCRIPT_RE = /\.(?:m?js)$/i;
const VERSIONED_APP_EXT_RE = /\.(?:js|css|svg)$/i;
const ICON_PNG_RE = /^icons\/[^/]+\.png$/i;
const FONT_WOFF2_RE = /^fonts\/[^/]+\.woff2$/i;
const HTML_VERSIONED_REF_RE = /(?:href|src)="([^"?]+\.(?:js|css|svg)\?v=[^"]+)"/g;
const ES_IMPORT_VERSIONED_REF_RE = /\b(?:from\s*['"]|import\s*(?:\(\s*)?['"])(\.\.?\/[^'"]+\.js\?v=[^'"]+)['"]/g;
const WORKER_VERSIONED_REF_RE = /['"]((?:\.\/)?(?:stockfish|maia)-worker\.js\?v=[^'"]+)['"]/g;
const WORKER_HOST_REL_PATHS = new Set(['judge.js', 'maia.js']);
const MAX_IMPORT_SCAN_FILES = 120;
const NO_CACHE_INSTALL_RELS = new Set([
  './',
  './manifest.webmanifest',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './vendor/maia3-meta.json'
]);

function resolveInScope(relUrl) {
  const u = new URL(relUrl, SCOPE_URL);
  if (u.origin !== SCOPE_URL.origin || !u.pathname.startsWith(SCOPE_PATH)) {
    return null;
  }
  return u;
}

function getRelPath(url) {
  if (url.origin !== SCOPE_URL.origin || !url.pathname.startsWith(SCOPE_PATH)) {
    return null;
  }
  return url.pathname.slice(SCOPE_PATH.length);
}

function isProtectedAppKey(urlStr) {
  const u = new URL(urlStr);
  const rel = getRelPath(u);
  return (
    rel === '' ||
    rel === 'index.html' ||
    rel === 'manifest.webmanifest' ||
    (rel !== null && (ICON_PNG_RE.test(rel) || FONT_WOFF2_RE.test(rel)))
  );
}

function extractVersionedUrlsFromHtml(htmlText) {
  const urls = new Set();
  for (const match of htmlText.matchAll(HTML_VERSIONED_REF_RE)) {
    const u = resolveInScope(match[1]);
    if (!u) continue;
    const rel = getRelPath(u);
    if (!rel || rel.startsWith('vendor/') || LARGE_BINARY_RE.test(rel)) continue;
    urls.add(u.href);
  }
  return urls;
}

function stripJsComments(sourceText) {
  return sourceText
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[ \t])\/\/[^\n]*/gm, '$1');
}

function resolveVersionedJsRef(spec, baseHref) {
  try {
    const u = new URL(spec, baseHref);
    const rel = getRelPath(u);
    if (!rel || rel.startsWith('vendor/') || LARGE_BINARY_RE.test(rel)) return null;
    if (!u.searchParams.has('v') || !/\.js$/i.test(rel)) return null;
    return u.href;
  } catch {
    return null;
  }
}

function extractJsDependencyUrls(sourceText, baseHref) {
  const urls = new Set();
  const clean = stripJsComments(sourceText);

  for (const match of clean.matchAll(ES_IMPORT_VERSIONED_REF_RE)) {
    const resolved = resolveVersionedJsRef(match[1], baseHref);
    if (resolved) urls.add(resolved);
  }

  const baseRel = getRelPath(new URL(baseHref));
  if (baseRel && WORKER_HOST_REL_PATHS.has(baseRel)) {
    for (const match of clean.matchAll(WORKER_VERSIONED_REF_RE)) {
      const resolved = resolveVersionedJsRef(match[1], SCOPE_URL.href);
      if (resolved) urls.add(resolved);
    }
  }
  return urls;
}

function isScannableAppJsHref(href) {
  try {
    const u = new URL(href);
    const rel = getRelPath(u);
    return Boolean(rel && !rel.startsWith('vendor/') && !LARGE_BINARY_RE.test(rel) && /\.js$/i.test(rel));
  } catch {
    return false;
  }
}

async function collectActiveAppUrls(cache) {
  const rootHref = new URL('./', SCOPE_URL).href;
  const indexHref = new URL('./index.html', SCOPE_URL).href;
  const rootRes = (await cache.match(rootHref)) || (await cache.match(indexHref));
  if (!rootRes) return null;

  const htmlText = await rootRes.text();
  const active = extractVersionedUrlsFromHtml(htmlText);
  const visited = new Set();
  const queue = Array.from(active).filter(isScannableAppJsHref);

  while (queue.length > 0 && visited.size < MAX_IMPORT_SCAN_FILES) {
    const href = queue.shift();
    if (visited.has(href)) continue;
    visited.add(href);

    const modRes = await cache.match(href);
    if (!modRes) continue;
    const modText = await modRes.text();
    for (const depHref of extractJsDependencyUrls(modText, href)) {
      active.add(depHref);
      if (!visited.has(depHref) && isScannableAppJsHref(depHref)) {
        queue.push(depHref);
      }
    }
  }

  return active;
}

let activePrunePromise = null;

function pruneAppCache(cache) {
  if (activePrunePromise) return activePrunePromise;
  activePrunePromise = (async () => {
    try {
      const keys = await cache.keys();
      if (keys.length <= MAX_APP_CACHE_ENTRIES) return;
      const activeUrls = await collectActiveAppUrls(cache);
      // Avoid blind FIFO eviction if the cached HTML asset list is unavailable
      if (!activeUrls) return;
      let excess = keys.length - MAX_APP_CACHE_ENTRIES;
      for (const req of keys) {
        if (excess <= 0) break;
        if (isProtectedAppKey(req.url) || activeUrls.has(req.url)) continue;
        await cache.delete(req);
        excess -= 1;
      }
    } catch {
      // Best-effort cache bound
    } finally {
      activePrunePromise = null;
    }
  })();
  return activePrunePromise;
}

function isCacheableResponse(res) {
  return Boolean(
    res &&
    res.status === 200 &&
    !res.redirected &&
    (res.type === 'basic' || res.type === 'default')
  );
}

async function safeCacheFetch(cache, urlHref, fetchOpts) {
  try {
    const res = fetchOpts ? await fetch(urlHref, fetchOpts) : await fetch(urlHref);
    if (isCacheableResponse(res)) {
      await cache.put(urlHref, res.clone());
      return res;
    }
  } catch {
    // Offline or transient failure during best-effort pre-warm
  }
  return null;
}

async function prewarmVersionedAssetsFromHtml(appCache, htmlText) {
  const visited = new Set();
  let frontier = Array.from(extractVersionedUrlsFromHtml(htmlText));

  // Recursive BFS over first-party versioned JS static/dynamic imports + worker scripts
  // so Visit #1 caches all lazy chunks & engine workers offline (strictly skipping vendor/ & .wasm/.onnx)
  while (frontier.length > 0 && visited.size < MAX_IMPORT_SCAN_FILES) {
    const batch = [];
    for (const href of frontier) {
      if (!visited.has(href)) {
        visited.add(href);
        batch.push(href);
      }
    }
    if (batch.length === 0) break;

    const nextFrontier = new Set();
    await Promise.allSettled(
      batch.map(async (href) => {
        let res = await appCache.match(href);
        if (!res) {
          res = await safeCacheFetch(appCache, href);
        }
        if (res && isScannableAppJsHref(href)) {
          const modText = await res.clone().text();
          for (const depHref of extractJsDependencyUrls(modText, href)) {
            if (!visited.has(depHref)) {
              nextFrontier.add(depHref);
            }
          }
        }
      })
    );
    frontier = Array.from(nextFrontier);
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const [appCache, vendorCache] = await Promise.all([
      caches.open(APP_CACHE),
      caches.open(VENDOR_CACHE)
    ]);

    // Pre-warm navigation shell + manifest + icons + self-hosted fonts (revalidate mutable entrypoints & unversioned icons)
    const shellResults = await Promise.allSettled(
      APP_SHELL_ASSETS.map(async (rel) => {
        const u = resolveInScope(rel);
        if (!u) return null;
        const opts = NO_CACHE_INSTALL_RELS.has(rel) ? { cache: 'no-cache' } : undefined;
        const res = await safeCacheFetch(appCache, u.href, opts);
        if (rel === './' && res) {
          const htmlText = await res.clone().text();
          await prewarmVersionedAssetsFromHtml(appCache, htmlText);
        }
        return res;
      })
    );
    void shellResults;

    // Pre-warm lightweight vendor glue & metadata (~160 KB total; NEVER .wasm/.onnx)
    await Promise.allSettled(
      VENDOR_GLUE_ASSETS.map((rel) => {
        const u = resolveInScope(rel);
        const opts = NO_CACHE_INSTALL_RELS.has(rel) ? { cache: 'no-cache' } : undefined;
        return u ? safeCacheFetch(vendorCache, u.href, opts) : null;
      })
    );

    await pruneAppCache(appCache);
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(
      names.map((name) => {
        const isStaleApp = name.startsWith(APP_CACHE_PREFIX) && name !== APP_CACHE;
        const isStaleVendor = name.startsWith(VENDOR_CACHE_PREFIX) && name !== VENDOR_CACHE;
        // Strictly preserve `chesscrypt-maia3-v1` and any unrelated caches
        if (isStaleApp || isStaleVendor) {
          return caches.delete(name);
        }
        return Promise.resolve(false);
      })
    );

    const appCache = await caches.open(APP_CACHE);
    await pruneAppCache(appCache);

    if (self.clients && typeof self.clients.claim === 'function') {
      await self.clients.claim();
    }
  })());
});

async function networkFirst(request, cacheName, cacheKey, fallbackKeys = []) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(request);
    if (isCacheableResponse(res)) {
      await cache.put(cacheKey, res.clone());
    }
    return res;
  } catch {
    const direct = await cache.match(cacheKey);
    if (direct) return direct;
    for (const key of fallbackKeys) {
      const hit = await cache.match(key);
      if (hit) return hit;
    }
    throw new Error('Offline and not cached');
  }
}

async function cacheFirst(request, cacheName, cacheKey, onPut = null) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  const res = await fetch(request);
  if (isCacheableResponse(res)) {
    await cache.put(cacheKey, res.clone());
    if (typeof onPut === 'function') {
      onPut(cache);
    }
  }
  return res;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (!request || request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Ignore cross-origin requests (e.g., cloudflareinsights.com) and out-of-scope paths
  const relPath = getRelPath(url);
  if (relPath === null) return;

  // Never intercept the Service Worker script itself
  if (relPath === 'sw.js') return;

  // CRITICAL iOS Storage Guard: pass .wasm and .onnx through untouched so workers
  // continue owning them exclusively inside `chesscrypt-maia3-v1` (zero 27 MB x2 duplication)
  if (LARGE_BINARY_RE.test(relPath)) return;

  // 1. Entrypoint HTML (`./` / `index.html`) — Network-first with offline fallback
  // Strictly scoped to root/index.html so navigating to other in-scope files (e.g. tools/ or LICENSE)
  // never overwrites the cached app shell.
  if (relPath === '' || relPath === 'index.html') {
    const rootHref = new URL('./', SCOPE_URL).href;
    const indexHref = new URL('./index.html', SCOPE_URL).href;
    event.respondWith(networkFirst(request, APP_CACHE, rootHref, [indexHref]));
    return;
  }

  // 2. Web App Manifest — Network-first with offline fallback
  if (relPath === 'manifest.webmanifest') {
    const manifestHref = new URL('./manifest.webmanifest', SCOPE_URL).href;
    event.respondWith(networkFirst(request, APP_CACHE, manifestHref));
    return;
  }

  // 3. Vendor metadata — Network-first with offline fallback in VENDOR_CACHE
  if (relPath === 'vendor/maia3-meta.json') {
    event.respondWith(networkFirst(request, VENDOR_CACHE, url.href));
    return;
  }

  // 4. Lightweight vendor glue scripts (.js / .mjs) — Cache-first in VENDOR_CACHE
  if (relPath.startsWith('vendor/') && VENDOR_SCRIPT_RE.test(relPath)) {
    event.respondWith(cacheFirst(request, VENDOR_CACHE, url.href));
    return;
  }

  // 5. Same-origin ?v= versioned app assets (.js / .css / .svg) — Cache-first by exact full URL
  if (!relPath.startsWith('vendor/') && url.searchParams.has('v') && VERSIONED_APP_EXT_RE.test(relPath)) {
    let pruneTask = Promise.resolve();
    const responsePromise = cacheFirst(request, APP_CACHE, url.href, (cache) => {
      pruneTask = pruneAppCache(cache);
    });
    event.respondWith(responsePromise);
    event.waitUntil(responsePromise.then(() => pruneTask, () => {}));
    return;
  }

  // 6. PWA raster icons (./icons/*.png) & self-hosted WOFF2 fonts (./fonts/*.woff2) — Cache-first in APP_CACHE
  if (ICON_PNG_RE.test(relPath) || FONT_WOFF2_RE.test(relPath)) {
    event.respondWith(cacheFirst(request, APP_CACHE, url.href));
  }
});
