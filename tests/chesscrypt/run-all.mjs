#!/usr/bin/env node
/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chess Crypt — Tier 1 Fast Node Logic Gate Runner
 *
 * Runs all 10 zero-dependency Node v20 ESM test suites against unmodified
 * `chesscrypt/` in a single fast pass (< 3s).
 *
 * Usage:
 *   node tests/chesscrypt/run-all.mjs
 */

import { registerChesscryptLoader } from './_esm-loader.mjs';

registerChesscryptLoader();

const SUITE_MODULES = [
  './save-store.test.mjs',
  './achievement-bus.test.mjs',
  './engine-adapter.test.mjs',
  './sector-integrity.test.mjs',
  './grimoire.test.mjs',
  './tutorial.test.mjs',
  './campaign-playthrough.test.mjs',
  './explainer-tactics.test.mjs',
  './relics-and-mimic.test.mjs',
  './version-lockstep.test.mjs',
  './pwa-and-headers.test.mjs',
  './battery-invariants.test.mjs'
];

const totalStart = performance.now();
let totalPassed = 0;
let totalFailed = 0;
let totalCases = 0;

for (const modPath of SUITE_MODULES) {
  const mod = await import(modPath);
  const res = await mod.run();
  totalPassed += res.passed;
  totalFailed += res.failed;
  totalCases += res.total;

  const badge = res.failed === 0 ? 'PASS' : 'FAIL';
  console.log(`[${badge}] ${res.suiteName.padEnd(20)} ${res.passed}/${res.total} (${res.durationMs}ms)`);
  for (const f of res.failures) {
    console.error(`  ✗ ${f.name}`);
    console.error(`    ${f.err?.stack || f.err}`);
  }
}

const totalMs = Math.round(performance.now() - totalStart);
console.log('─'.repeat(56));
console.log(
  `Tier 1 Summary: ${totalPassed}/${totalCases} passed, ${totalFailed} failed (${totalMs}ms)`
);

if (totalFailed > 0) {
  process.exitCode = 1;
}
