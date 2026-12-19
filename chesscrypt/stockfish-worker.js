/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chesscrypt — Stockfish WASM Worker Wrapper with Cache API Persistence
 *
 * Wraps unmodified ./vendor/stockfish-19-lite-single.js in a same-origin dedicated
 * Web Worker (worker-src 'self', zero blob: URLs) so stockfish-19-lite-single.wasm
 * is persisted in the browser Cache API across GitHub Pages' 10-minute max-age window
 * and streamed directly into WebAssembly.instantiateStreaming() on warm boots.
 */

'use strict';

const CACHE_NAME = 'chesscrypt-maia3-v1';
// Matches vendor/SHA256SUMS prefix for stockfish-19-lite-single.wasm
const STOCKFISH_WASM_VERSION = 'ee4f115bdb2d32ca';

(function installStockfishWasmCache() {
  if (typeof self.fetch !== 'function') return;

  const origFetch = self.fetch.bind(self);
  const hashTarget = decodeURIComponent((self.location.hash || '').slice(1).split(',')[0] || '');
  const wasmUrl = new URL(
    hashTarget || './vendor/stockfish-19-lite-single.wasm',
    self.location.href
  );
  const wasmBaseUrl = `${wasmUrl.origin}${wasmUrl.pathname}`;
  const wasmCacheKey = `${wasmBaseUrl}?v=${STOCKFISH_WASM_VERSION}`;
  // Chromium strips #hash from self.location.href when serving a Worker from SW Cache,
  // causing unmodified stockfish-19-lite-single.js to fall back to <worker>.wasm.
  const fallbackWasmPath = self.location.pathname.replace(/\.js$/i, '.wasm');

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

  self.fetch = async function cachedStockfishFetch(input, init) {
    let reqUrl;
    try {
      const raw = typeof input === 'string'
        ? input
        : (input && typeof input.url === 'string' ? input.url : String(input));
      reqUrl = new URL(raw, self.location.href);
    } catch {
      return origFetch(input, init);
    }

    const isTargetWasm =
      reqUrl.origin === wasmUrl.origin &&
      (reqUrl.pathname === wasmUrl.pathname || reqUrl.pathname === fallbackWasmPath);
    if (!isTargetWasm) {
      return origFetch(input, init);
    }

    let cache = null;
    if (typeof caches !== 'undefined') {
      try {
        cache = await caches.open(CACHE_NAME);
        const cached = await cache.match(wasmCacheKey);
        if (cached && cached.ok) {
          return ensureWasmContentType(cached);
        }
      } catch {
        cache = null;
      }
    }

    const res = await origFetch(wasmUrl.href, init);
    if (res.ok && cache) {
      const clone = res.clone();
      clone.arrayBuffer()
        .then((buf) =>
          cache.put(
            wasmCacheKey,
            new Response(buf, {
              status: 200,
              headers: { 'Content-Type': 'application/wasm' }
            })
          )
        )
        .then(async () => {
          const keys = await cache.keys();
          for (const req of keys) {
            if (
              (req.url === wasmBaseUrl || req.url.startsWith(`${wasmBaseUrl}?`)) &&
              req.url !== wasmCacheKey
            ) {
              await cache.delete(req);
            }
          }
        })
        .catch(() => {});
    }

    return res.ok ? ensureWasmContentType(res) : res;
  };
})();

importScripts('./vendor/stockfish-19-lite-single.js');
