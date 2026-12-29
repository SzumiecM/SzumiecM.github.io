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
const WOFF2_MAGIC = Buffer.from('wOF2', 'ascii');

function assertValidPngFile(absPath, label) {
  assert.ok(existsSync(absPath), `Missing PNG icon: ${label}`);
  const buf = readFileSync(absPath);
  assert.ok(buf.length >= 64, `PNG icon unexpectedly small: ${label}`);
  assert.equal(buf.subarray(0, 8).equals(PNG_MAGIC), true, `Invalid PNG magic bytes in ${label}`);
}

function assertValidWoff2File(absPath, label) {
  assert.ok(existsSync(absPath), `Missing WOFF2 font: ${label}`);
  const buf = readFileSync(absPath);
  assert.ok(buf.length >= 1024, `WOFF2 font unexpectedly small: ${label}`);
  assert.equal(buf.subarray(0, 4).equals(WOFF2_MAGIC), true, `Invalid WOFF2 magic bytes in ${label}`);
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
  assert.ok(existsSync(resolve(CHESSCRYPT_DIR, 'favicon.svg')), 'Missing favicon.svg');
  assertValidWoff2File(resolve(CHESSCRYPT_DIR, 'fonts/cinzel-v26-latin_latin-ext-regular.woff2'), 'fonts/cinzel-regular.woff2');
  assertValidWoff2File(resolve(CHESSCRYPT_DIR, 'fonts/cinzel-v26-latin_latin-ext-600.woff2'), 'fonts/cinzel-600.woff2');
  assertValidWoff2File(resolve(CHESSCRYPT_DIR, 'fonts/cinzel-v26-latin_latin-ext-700.woff2'), 'fonts/cinzel-700.woff2');
  assert.ok(existsSync(resolve(CHESSCRYPT_DIR, 'fonts/OFL.txt')), 'Missing fonts/OFL.txt license');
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
    ['https://szumiecm.github.io/chesscrypt/icons/icon-192.png', 'GET'],
    ['https://szumiecm.github.io/chesscrypt/fonts/cinzel-v26-latin_latin-ext-600.woff2', 'GET']
  ];
  for (const [url, method] of mustIntercept) {
    assert.equal(
      await dispatchFetch(url, method),
      true,
      `sw.js should handle offline caching for: ${method} ${url}`
    );
  }
});

suite.test('sw.js recursively pre-warms & prune-protects lazy dynamic import() chunks while skipping vendor binaries', async () => {
  const swPath = resolve(CHESSCRYPT_DIR, 'sw.js');
  const src = readFileSync(swPath, 'utf8');

  const BASE = 'https://szumiecm.github.io/chesscrypt/';
  const listeners = new Map();
  const cacheStore = new Map();
  const fetchedUrls = [];
  const fetchedOpts = new Map();

  const mockFiles = new Map([
    [`${BASE}`, `<!doctype html><html><head>
      <link rel="stylesheet" href="style.css?v=69">
      <link rel="modulepreload" href="app.js?v=101">
      <link rel="modulepreload" href="judge.js?v=10">
      <link rel="modulepreload" href="campaign/map-view.js?v=38">
      <script src="boot.js?v=5"></script>
    </head></html>`],
    [`${BASE}manifest.webmanifest`, '{"name":"Chess Crypt"}'],
    [`${BASE}icons/icon-180.png`, 'png'],
    [`${BASE}icons/icon-192.png`, 'png'],
    [`${BASE}icons/icon-512.png`, 'png'],
    [`${BASE}icons/icon-maskable-512.png`, 'png'],
    [`${BASE}fonts/cinzel-v26-latin_latin-ext-regular.woff2`, 'woff2'],
    [`${BASE}fonts/cinzel-v26-latin_latin-ext-600.woff2`, 'woff2'],
    [`${BASE}fonts/cinzel-v26-latin_latin-ext-700.woff2`, 'woff2'],
    [`${BASE}style.css?v=69`, 'body{}'],
    [`${BASE}boot.js?v=5`, '/* boot */'],
    [`${BASE}app.js?v=101`, `
      import { x } from './ui-helpers.js?v=1';
      async function loadLazy() {
        await import('./explainer.js?v=58');
        await import('./campaign/tutorial-ui.js?v=15');
        await import('./campaign/grimoire-ui.js?v=7');
        // Vendor binary references must always be skipped even if mentioned
        // import('./vendor/maia3-5m.fp16.onnx?v=1');
      }
      const fakeVendor = () => import('./vendor/stockfish-19-lite-single.wasm?v=1');
      const fakeVendorJs = () => import('./vendor/ort.wasm.min.js?v=1');
    `],
    [`${BASE}ui-helpers.js?v=1`, 'export const x = 1;'],
    [`${BASE}judge.js?v=10`, `const w = new Worker('./stockfish-worker.js?v=4');`],
    [`${BASE}stockfish-worker.js?v=4`, '/* sf worker */'],
    [`${BASE}explainer.js?v=58`, `import { t } from './i18n.js?v=55';`],
    [`${BASE}i18n.js?v=55`, 'export const t = (k) => k;'],
    [`${BASE}campaign/map-view.js?v=38`, `const g = () => import('../data/grimoire.js?v=2');`],
    [`${BASE}campaign/tutorial-ui.js?v=15`, `import { TUTORIAL_STEPS } from '../data/tutorial.js?v=8';`],
    [`${BASE}data/tutorial.js?v=8`, 'export const TUTORIAL_STEPS = [];'],
    [`${BASE}campaign/grimoire-ui.js?v=7`, `import { GRIMOIRE_ORDER } from '../data/grimoire.js?v=2';`],
    [`${BASE}data/grimoire.js?v=2`, 'export const GRIMOIRE_ORDER = [];'],
    [`${BASE}vendor/ort.wasm.min.js`, '/* ort glue */'],
    [`${BASE}vendor/ort-wasm-simd-threaded.mjs`, '/* ort mjs */'],
    [`${BASE}vendor/stockfish-19-lite-single.js`, '/* sf glue */'],
    [`${BASE}vendor/maia3-meta.json`, '{"ok":true}']
  ]);

  const selfMock = {
    location: { href: `${BASE}sw.js` },
    clients: { async claim() {} },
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
    fetch: async (url, opts) => {
      const href = typeof url === 'string' ? url : url?.url;
      fetchedUrls.push(href);
      fetchedOpts.set(href, opts);
      if (mockFiles.has(href)) {
        return createMockResponse(mockFiles.get(href));
      }
      return createMockResponse('not-found', { status: 404 });
    }
  };
  vm.createContext(sandbox);
  new vm.Script(src, { filename: 'sw.js' }).runInContext(sandbox);

  // 1. Install pre-warm must discover all lazy dynamic import() chunks + their static deps + workers
  const installWaits = [];
  listeners.get('install')({ waitUntil: (p) => installWaits.push(p) });
  await Promise.all(installWaits);

  const appCache = cacheStore.get('chesscrypt-app-v1');
  assert.ok(appCache, 'Expected chesscrypt-app-v1 cache');

  const mustBePrewarmed = [
    `${BASE}app.js?v=101`,
    `${BASE}ui-helpers.js?v=1`,
    `${BASE}explainer.js?v=58`,
    `${BASE}i18n.js?v=55`,
    `${BASE}campaign/tutorial-ui.js?v=15`,
    `${BASE}data/tutorial.js?v=8`,
    `${BASE}campaign/grimoire-ui.js?v=7`,
    `${BASE}data/grimoire.js?v=2`,
    `${BASE}stockfish-worker.js?v=4`,
    `${BASE}fonts/cinzel-v26-latin_latin-ext-regular.woff2`,
    `${BASE}fonts/cinzel-v26-latin_latin-ext-600.woff2`,
    `${BASE}fonts/cinzel-v26-latin_latin-ext-700.woff2`
  ];
  for (const href of mustBePrewarmed) {
    assert.ok(
      appCache._entries.has(href),
      `sw.js install BFS must pre-warm lazy/transitive module: ${href}`
    );
  }

  // Mutable unversioned PWA icons must bypass HTTP cache during install so in-place icon updates propagate
  const mustRevalidateIcons = [
    `${BASE}icons/icon-180.png`,
    `${BASE}icons/icon-192.png`,
    `${BASE}icons/icon-512.png`,
    `${BASE}icons/icon-maskable-512.png`
  ];
  for (const href of mustRevalidateIcons) {
    assert.equal(
      fetchedOpts.get(href)?.cache,
      'no-cache',
      `sw.js install must fetch unversioned icon with cache: 'no-cache': ${href}`
    );
  }

  // Must NEVER cache vendor/ scripts or .wasm/.onnx binaries inside chesscrypt-app-v1
  for (const key of appCache._entries.keys()) {
    assert.equal(key.includes('/vendor/'), false, `chesscrypt-app-v1 must never cache vendor asset: ${key}`);
    assert.equal(/\.(?:wasm|onnx)(?:\?|$)/i.test(key), false, `chesscrypt-app-v1 must never cache binary: ${key}`);
  }
  assert.equal(
    fetchedUrls.some((u) => /\.(?:wasm|onnx)(?:\?|$)/i.test(u)),
    false,
    'sw.js BFS must never fetch .wasm or .onnx binaries'
  );

  // 2. Prune protection: stuff 80 stale old-versioned entries into appCache and trigger activate()
  for (let i = 1; i <= 80; i++) {
    await appCache.put(`${BASE}stale-old-chunk.js?v=${i}`, createMockResponse('stale'));
  }
  const activateWaits = [];
  listeners.get('activate')({ waitUntil: (p) => activateWaits.push(p) });
  await Promise.all(activateWaits);

  assert.ok(appCache._entries.size <= 80, `Expected pruned appCache <= 80 entries, got ${appCache._entries.size}`);
  for (const href of mustBePrewarmed) {
    assert.ok(
      appCache._entries.has(href),
      `pruneAppCache() MUST protect active lazy/transitive module from eviction: ${href}`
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

  const fontRules = blocks.get('/fonts/*') || [];
  assert.ok(fontRules.includes('! Cache-Control'), '/fonts/* rule must override inherited Cache-Control');
  assert.ok(
    fontRules.some((r) => /Cache-Control:.*immutable/i.test(r)),
    '/fonts/* rule must mark versioned self-hosted fonts immutable'
  );
});

export const run = suite.run;
if (isMainModule(import.meta.url)) {
  await runStandalone(suite);
}
