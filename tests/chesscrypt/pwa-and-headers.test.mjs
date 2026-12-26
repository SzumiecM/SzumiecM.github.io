/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Tier 1 Logic Suite: PWA Manifest, Behavioral SW & boot.js VM Checks, and Cloudflare `_headers`
 */

import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
import {
  CHESSCRYPT_DIR,
  createMemoryStorage,
  createSuite,
  isMainModule,
  runStandalone
} from './_esm-loader.mjs';

const suite = createSuite('pwa-and-headers');

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function assertValidPngFile(absPath, label) {
  assert.ok(existsSync(absPath), `Missing PNG icon: ${label}`);
  const buf = readFileSync(absPath);
  assert.ok(buf.length >= 64, `PNG icon unexpectedly small: ${label}`);
  assert.equal(buf.subarray(0, 8).equals(PNG_MAGIC), true, `Invalid PNG magic bytes in ${label}`);
}

function createMockCacheBucket() {
  const entries = new Map();
  return {
    _entries: entries,
    async match(key) {
      const k = typeof key === 'string' ? key : key?.url;
      return entries.get(k) || undefined;
    },
    async put(key, res) {
      const k = typeof key === 'string' ? key : key?.url;
      entries.set(k, res);
    },
    async keys() {
      return Array.from(entries.keys(), (url) => ({ url }));
    },
    async delete(key) {
      const k = typeof key === 'string' ? key : key?.url;
      return entries.delete(k);
    }
  };
}

function createMockResponse(bodyText = 'ok', { status = 200, type = 'basic', redirected = false } = {}) {
  const res = {
    status,
    type,
    redirected,
    ok: status >= 200 && status < 300,
    clone() {
      return createMockResponse(bodyText, { status, type, redirected });
    },
    async text() {
      return bodyText;
    }
  };
  return res;
}

suite.test('manifest.webmanifest is valid JSON with relative URLs and valid PNG icons', () => {
  const manifestPath = resolve(CHESSCRYPT_DIR, 'manifest.webmanifest');
  const raw = readFileSync(manifestPath, 'utf8');
  const manifest = JSON.parse(raw);

  assert.equal(manifest.name, 'Chess Crypt');
  assert.equal(manifest.short_name, 'Chess Crypt');
  assert.equal(manifest.display, 'standalone');

  for (const field of ['id', 'start_url', 'scope']) {
    const val = manifest[field];
    assert.equal(typeof val, 'string', `manifest.${field} must be a string`);
    assert.ok(val.startsWith('./'), `manifest.${field} must be relative ("./..."), got "${val}"`);
  }

  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 3, 'Expected >= 3 PWA icons');
  for (const icon of manifest.icons) {
    assert.ok(
      typeof icon.src === 'string' && icon.src.startsWith('./icons/'),
      `Icon src must be relative ("./icons/..."), got "${icon.src}"`
    );
    assertValidPngFile(resolve(CHESSCRYPT_DIR, icon.src), icon.src);
  }

  assertValidPngFile(resolve(CHESSCRYPT_DIR, 'icons/icon-180.png'), 'icons/icon-180.png');
});

suite.test('sw.js behaviorally preserves chesscrypt-maia3-v1, skips .wasm/.onnx/cross-origin/non-GET, and never reloads', async () => {
  const swPath = resolve(CHESSCRYPT_DIR, 'sw.js');
  const src = readFileSync(swPath, 'utf8');

  // Static guard: zero mid-game forced reloads
  assert.equal(/\blocation\.reload\s*\(/.test(src), false, 'sw.js must never call location.reload()');
  assert.equal(/\bclients\.navigate\s*\(/.test(src), false, 'sw.js must never force-navigate active tabs');

  // Execute sw.js inside an isolated VM context mounted at a subpath origin
  const listeners = new Map();
  const cacheStore = new Map([
    ['chesscrypt-maia3-v1', createMockCacheBucket()],
    ['unrelated-cache-v1', createMockCacheBucket()],
    ['chesscrypt-app-v0', createMockCacheBucket()],
    ['chesscrypt-vendor-v0', createMockCacheBucket()],
    ['chesscrypt-app-v1', createMockCacheBucket()],
    ['chesscrypt-vendor-v1', createMockCacheBucket()]
  ]);

  let clientsClaimed = false;
  const selfMock = {
    location: { href: 'https://szumiecm.github.io/chesscrypt/sw.js' },
    clients: {
      async claim() {
        clientsClaimed = true;
      }
    },
    addEventListener(type, fn) {
      listeners.set(type, fn);
    }
  };

  const cachesMock = {
    async keys() {
      return Array.from(cacheStore.keys());
    },
    async open(name) {
      if (!cacheStore.has(name)) cacheStore.set(name, createMockCacheBucket());
      return cacheStore.get(name);
    },
    async delete(name) {
      return cacheStore.delete(name);
    }
  };

  const sandbox = {
    self: selfMock,
    caches: cachesMock,
    URL,
    fetch: async () => createMockResponse('mock-body')
  };
  vm.createContext(sandbox);
  new vm.Script(src, { filename: 'sw.js' }).runInContext(sandbox);

  assert.equal(typeof listeners.get('install'), 'function');
  assert.equal(typeof listeners.get('activate'), 'function');
  assert.equal(typeof listeners.get('fetch'), 'function');

  // 1. Activate event: deletes stale app/vendor caches while strictly preserving `chesscrypt-maia3-v1`
  const activateWaits = [];
  listeners.get('activate')({ waitUntil: (p) => activateWaits.push(p) });
  await Promise.all(activateWaits);

  assert.equal(clientsClaimed, true, 'activate should claim clients');
  assert.equal(cacheStore.has('chesscrypt-maia3-v1'), true, 'activate MUST preserve chesscrypt-maia3-v1');
  assert.equal(cacheStore.has('unrelated-cache-v1'), true, 'activate MUST preserve unrelated caches');
  assert.equal(cacheStore.has('chesscrypt-app-v0'), false, 'activate should prune stale chesscrypt-app-v0');
  assert.equal(cacheStore.has('chesscrypt-vendor-v0'), false, 'activate should prune stale chesscrypt-vendor-v0');
  assert.equal(cacheStore.has('chesscrypt-app-v1'), true, 'activate must keep active app cache');
  assert.equal(cacheStore.has('chesscrypt-vendor-v1'), true, 'activate must keep active vendor cache');

  // 2. Fetch event: pass-through vs intercepted requests
  const dispatchFetch = async (url, method = 'GET') => {
    let responded = false;
    let resPromise = null;
    const waitPromises = [];
    listeners.get('fetch')({
      request: { url, method },
      respondWith(p) {
        responded = true;
        resPromise = p;
      },
      waitUntil(p) {
        waitPromises.push(p);
      }
    });
    if (resPromise) await resPromise;
    await Promise.all(waitPromises);
    return responded;
  };

  const mustPassThrough = [
    ['https://szumiecm.github.io/chesscrypt/vendor/stockfish-19-lite-single.wasm', 'GET'],
    ['https://szumiecm.github.io/chesscrypt/vendor/ort-wasm-simd-threaded.wasm', 'GET'],
    ['https://szumiecm.github.io/chesscrypt/vendor/maia3-5m.fp16.onnx', 'GET'],
    ['https://szumiecm.github.io/chesscrypt/sw.js', 'GET'],
    ['https://static.cloudflareinsights.com/beacon.min.js', 'GET'],
    ['https://szumiecm.github.io/other/app.js?v=1', 'GET'],
    ['https://szumiecm.github.io/chesscrypt/index.html', 'POST']
  ];
  for (const [url, method] of mustPassThrough) {
    assert.equal(
      await dispatchFetch(url, method),
      false,
      `sw.js must pass through untouched: ${method} ${url}`
    );
  }

  const mustIntercept = [
    ['https://szumiecm.github.io/chesscrypt/index.html', 'GET'],
    ['https://szumiecm.github.io/chesscrypt/manifest.webmanifest', 'GET'],
    ['https://szumiecm.github.io/chesscrypt/app.js?v=78', 'GET'],
    ['https://szumiecm.github.io/chesscrypt/campaign/crypt.css?v=1', 'GET'],
    ['https://szumiecm.github.io/chesscrypt/vendor/stockfish-19-lite-single.js', 'GET'],
    ['https://szumiecm.github.io/chesscrypt/icons/icon-192.png', 'GET']
  ];
  for (const [url, method] of mustIntercept) {
    assert.equal(
      await dispatchFetch(url, method),
      true,
      `sw.js should handle offline caching for: ${method} ${url}`
    );
  }
});

suite.test('boot.js synchronously pre-hydrates mode, cryptView, locale, and ownership-verified cosmetics', () => {
  const bootSrc = readFileSync(resolve(CHESSCRYPT_DIR, 'boot.js'), 'utf8');

  const runBoot = (storageInit) => {
    const root = { dataset: {}, lang: 'en' };
    const sandbox = {
      document: { documentElement: root },
      localStorage: createMemoryStorage(storageInit)
    };
    vm.createContext(sandbox);
    new vm.Script(bootSrc, { filename: 'boot.js' }).runInContext(sandbox);
    return root;
  };

  // Case 1: Active Crypt Battle with unlocked cosmetics, gilded aura (3 badges), and Polish locale
  const battleRoot = runBoot({
    chesscrypt_campaign_v1: {
      activeMode: 'crypt',
      activeCryptRun: { nodeId: 'hollow_pawn', pausedOnMap: false },
      unlockedBadges: ['first_slay', 'side_crypt_cleared', 'first_pure'],
      unlockedCosmetics: ['pieces_classic', 'board_obsidian', 'pieces_ashen_iron', 'board_cathedral_slate'],
      equippedCosmetics: { board: 'board_cathedral_slate', pieces: 'pieces_ashen_iron', aura: 'gilded' }
    },
    chesscrypt_prefs_v1: { locale: 'pl' }
  });
  assert.equal(battleRoot.dataset.hydrating, 'true');
  assert.equal(battleRoot.dataset.mode, 'crypt');
  assert.equal(battleRoot.dataset.cryptView, 'battle');
  assert.equal(battleRoot.dataset.crestTier, 'gilded');
  assert.equal(battleRoot.dataset.boardTheme, 'board_cathedral_slate');
  assert.equal(battleRoot.dataset.pieceFinish, 'pieces_ashen_iron');
  assert.equal(battleRoot.dataset.locale, 'pl');
  assert.equal(battleRoot.lang, 'pl');

  // Case 2: Paused on map + tampered locked cosmetics/aura fall back safely to defaults
  const lockedRoot = runBoot({
    chesscrypt_campaign_v1: {
      activeMode: 'crypt',
      activeCryptRun: { nodeId: 'hollow_pawn', pausedOnMap: true },
      unlockedBadges: ['first_slay'], // < 3 badges -> gilded not allowed
      unlockedCosmetics: ['pieces_classic', 'board_obsidian'],
      equippedCosmetics: { board: 'board_cathedral_slate', pieces: 'pieces_ashen_iron', aura: 'gilded' }
    }
  });
  assert.equal(lockedRoot.dataset.cryptView, 'map');
  assert.equal(lockedRoot.dataset.crestTier, 'iron');
  assert.equal(lockedRoot.dataset.boardTheme, 'board_obsidian');
  assert.equal(lockedRoot.dataset.pieceFinish, 'pieces_classic');

  // Case 3: 10+ badges seamlessly pre-hydrates 'abyssal' Board Backlight
  const abyssalRoot = runBoot({
    chesscrypt_campaign_v1: {
      activeMode: 'crypt',
      unlockedBadges: Array.from({ length: 10 }, (_, i) => `b_${i}`),
      equippedCosmetics: { board: 'board_obsidian', pieces: 'pieces_classic', aura: 'abyssal' }
    }
  });
  assert.equal(abyssalRoot.dataset.crestTier, 'abyssal');
});

suite.test('_headers sets security headers, no-cache on entrypoints, and non-immutable on vendor/icons', () => {
  const raw = readFileSync(resolve(CHESSCRYPT_DIR, '_headers'), 'utf8');
  const blocks = new Map();
  let curPath = null;
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      curPath = line.trim();
      blocks.set(curPath, []);
    } else if (curPath) {
      blocks.get(curPath).push(line.trim());
    }
  }

  const rootSec = blocks.get('/*') || [];
  assert.ok(rootSec.includes('X-Frame-Options: DENY'));
  assert.ok(rootSec.includes('X-Content-Type-Options: nosniff'));
  assert.ok(rootSec.includes('Referrer-Policy: no-referrer'));

  for (const entryPath of ['/sw.js', '/', '/index.html', '/manifest.webmanifest']) {
    const rules = blocks.get(entryPath) || [];
    assert.ok(rules.includes('! Cache-Control'), `${entryPath} must override inherited Cache-Control`);
    assert.ok(
      rules.some((r) => /^Cache-Control:\s*no-cache$/i.test(r)),
      `${entryPath} must set Cache-Control: no-cache`
    );
  }

  for (const mutablePath of ['/vendor/*', '/icons/*']) {
    const rules = blocks.get(mutablePath) || [];
    assert.ok(rules.length > 0, `Missing ${mutablePath} rule in _headers`);
    assert.equal(
      rules.some((r) => /immutable/i.test(r)),
      false,
      `${mutablePath} must NOT be marked immutable`
    );
  }

  const metaRules = blocks.get('/vendor/maia3-meta.json') || [];
  assert.ok(
    metaRules.some((r) => /max-age=0,\s*must-revalidate/i.test(r)),
    '/vendor/maia3-meta.json must revalidate'
  );

  const blockOrder = Array.from(blocks.keys());
  const rootCssIdx = blockOrder.indexOf('/*.css');
  const cryptCssIdx = blockOrder.indexOf('/campaign/*.css');
  assert.ok(rootCssIdx >= 0, 'Missing /*.css rule in _headers');
  assert.ok(cryptCssIdx > rootCssIdx, '/campaign/*.css rule MUST appear AFTER /*.css in _headers');

  const cryptCssRules = blocks.get('/campaign/*.css') || [];
  assert.ok(
    cryptCssRules.includes('! Cache-Control'),
    '/campaign/*.css rule must clear inherited /*.css Cache-Control with "! Cache-Control"'
  );
  assert.ok(
    cryptCssRules.some((r) => /Cache-Control:.*immutable/i.test(r)),
    '/campaign/*.css rule must mark versioned campaign stylesheets immutable'
  );
});

export const run = suite.run;
if (isMainModule(import.meta.url)) {
  await runStandalone(suite);
}
