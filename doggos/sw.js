/**
 * Doggos — Lean, Offline-First Service Worker
 * Works identically at subpath (https://szumiecm.github.io/doggos/) or root.
 * Never force-reloads an active game tab.
 */

'use strict';

const CACHE_NAME = 'doggos-shell-v10';
const CACHE_PREFIX = 'doggos-shell-';

const SHELL_ASSETS = [
  './',
  './index.html',
  './style.css',
  './logo.svg',
  './manifest.webmanifest',
  './src/engine/rng.js',
  './src/engine/config.js',
  './src/engine/sim.js',
  './src/engine/solver.js',
  './src/engine/generator.js',
  './src/engine/worker.js',
  './src/ui/svgTheme.js',
  './src/ui/spriteAtlas.js',
  './src/ui/render.js',
  './src/ui/app.js',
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
        .catch(() => caches.match('./index.html').then((cached) => cached || caches.match('./')))
    );
    return;
  }

  // Static app assets: network-first (prevents stale mixed ES modules on update) with instant offline cache fallback
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          const cacheKey = url.origin + url.pathname;
          caches.open(CACHE_NAME).then((c) => c.put(cacheKey, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }))
  );
});
