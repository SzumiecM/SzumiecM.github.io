/**
 * Doggos — Lean, Offline-First Service Worker
 * Works identically at subpath (https://szumiecm.github.io/doggos/) or root.
 * Never force-reloads an active game tab.
 */

'use strict';

const ASSET_VERSION = '11';
const CACHE_NAME = `doggos-shell-v${ASSET_VERSION}`;
const CACHE_PREFIX = 'doggos-shell-';

const SHELL_ASSETS = [
  './',
  './index.html',
  './logo.svg',
  './manifest.webmanifest',
  `./style.css?v=${ASSET_VERSION}`,
  `./src/engine/rng.js?v=${ASSET_VERSION}`,
  `./src/engine/config.js?v=${ASSET_VERSION}`,
  `./src/engine/sim.js?v=${ASSET_VERSION}`,
  `./src/engine/solver.js?v=${ASSET_VERSION}`,
  `./src/engine/generator.js?v=${ASSET_VERSION}`,
  `./src/engine/worker.js?v=${ASSET_VERSION}`,
  `./src/ui/svgTheme.js?v=${ASSET_VERSION}`,
  `./src/ui/spriteAtlas.js?v=${ASSET_VERSION}`,
  `./src/ui/render.js?v=${ASSET_VERSION}`,
  `./src/ui/app.js?v=${ASSET_VERSION}`,
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Navigation requests: network-first with instant offline cache fallback
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put('./index.html', copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.open(CACHE_NAME).then((c) => c.match('./index.html').then((cached) => cached || c.match('./'))))
    );
    return;
  }

  // Static app assets: cache-first by exact URL (versioned ?v=N prevents stale module shadowing!)
  event.respondWith(
    caches.open(CACHE_NAME).then((cache) => cache.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.ok && res.type === 'basic') {
          cache.put(req, res.clone()).catch(() => {});
        }
        return res;
      });
    }))
  );
});
