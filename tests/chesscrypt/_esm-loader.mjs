/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Shared Node v20 ESM loader helper for Chess Crypt logic suites.
 *
 * Registers `_esm-hooks.mjs` via `node:module` `register()` so browser ES modules
 * under `chesscrypt/` (and their `?v=` query-string imports) load cleanly in plain
 * `node` with zero `package.json` inside `chesscrypt/`.
 */

import { register } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const THIS_DIR = dirname(fileURLToPath(import.meta.url));
export const TESTS_DIR = THIS_DIR;
export const REPO_ROOT = resolve(THIS_DIR, '..', '..');
export const CHESSCRYPT_DIR = resolve(REPO_ROOT, 'chesscrypt');
export const FIXTURES_DIR = resolve(THIS_DIR, 'fixtures');

const LOADER_SYM = Symbol.for('chesscrypt.esmLoaderRegistered');

export function registerChesscryptLoader() {
  if (!globalThis[LOADER_SYM]) {
    register('./_esm-hooks.mjs', import.meta.url);
    globalThis[LOADER_SYM] = true;
  }
}

export async function importChesscrypt(relPath) {
  registerChesscryptLoader();
  const absPath = resolve(CHESSCRYPT_DIR, relPath);
  return import(pathToFileURL(absPath).href);
}

export function createMemoryStorage(initial = {}) {
  const map = new Map();
  for (const [k, v] of Object.entries(initial)) {
    if (v !== undefined && v !== null) {
      map.set(k, typeof v === 'string' ? v : JSON.stringify(v));
    }
  }
  return {
    _map: map,
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    },
    clear() {
      map.clear();
    }
  };
}

/**
 * Tiny zero-dependency suite builder so each `.test.mjs` file works both
 * standalone (`node tests/chesscrypt/<suite>.test.mjs`) and via `run-all.mjs`.
 */
export function createSuite(suiteName) {
  const cases = [];

  function test(name, fn) {
    cases.push({ name, fn });
  }

  async function run() {
    const start = performance.now();
    let passed = 0;
    const failures = [];

    for (const tc of cases) {
      try {
        await tc.fn();
        passed++;
      } catch (err) {
        failures.push({ name: tc.name, err });
      }
    }

    const durationMs = Math.round(performance.now() - start);
    return {
      suiteName,
      total: cases.length,
      passed,
      failed: failures.length,
      failures,
      durationMs
    };
  }

  return { test, run };
}

export function isMainModule(metaUrl) {
  if (!process.argv[1]) return false;
  return pathToFileURL(resolve(process.argv[1])).href === metaUrl;
}

export async function runStandalone(suite) {
  const res = await suite.run();
  const icon = res.failed === 0 ? 'PASS' : 'FAIL';
  console.log(`[${icon}] ${res.suiteName} (${res.passed}/${res.total} passed, ${res.durationMs}ms)`);
  for (const f of res.failures) {
    console.error(`  ✗ ${f.name}`);
    console.error(`    ${f.err?.stack || f.err}`);
  }
  if (res.failed > 0) {
    process.exitCode = 1;
  }
}
