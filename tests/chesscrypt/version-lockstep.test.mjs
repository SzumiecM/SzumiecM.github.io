/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Tier 1 Logic Suite: Transitive `?v=` Cache-Busting Lockstep, Head Order & `_headers`
 */

import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, posix, relative, resolve } from 'node:path';
import {
  CHESSCRYPT_DIR,
  createSuite,
  isMainModule,
  runStandalone
} from './_esm-loader.mjs';

const suite = createSuite('version-lockstep');

function walkFiles(dir, predicate, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'vendor' || entry.name === 'node_modules') continue;
    const full = resolve(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, predicate, out);
    } else if (predicate(full, entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function stripJsComments(code) {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[ \t])\/\/[^\n]*/gm, '$1');
}

function toRelPosix(absPath) {
  return relative(CHESSCRYPT_DIR, absPath).split('\\').join('/');
}

function parseVersionedRef(rawSpec) {
  const [rawPath, query = ''] = rawSpec.split('?');
  const params = new URLSearchParams(query);
  const v = params.get('v');
  return { rawPath, v };
}

suite.test('all index.html & chesscrypt/**/*.js app imports/tags share 100% locked ?v= versions', () => {
  const indexPath = resolve(CHESSCRYPT_DIR, 'index.html');
  const html = readFileSync(indexPath, 'utf8');

  // Map canonical chesscrypt-relative path -> Map<version, string[] of sources>
  const versionMap = new Map();
  const staticImportGraph = new Map();
  const dynamicImportGraph = new Map();
  const preloaded = new Set();
  const bareRefs = [];
  const missingFiles = [];

  const recordRef = (sourceLabel, targetRel, v) => {
    const normalized = posix.normalize(targetRel).replace(/^\.\//, '');
    if (normalized.startsWith('vendor/') || normalized.startsWith('icons/')) return normalized;
    const absTarget = resolve(CHESSCRYPT_DIR, normalized);
    if (!existsSync(absTarget)) {
      missingFiles.push(`${sourceLabel} -> ${normalized}`);
    }
    if (!v || !/^\d+$/.test(v)) {
      bareRefs.push(`${sourceLabel} -> ${normalized} (v=${String(v)})`);
      return normalized;
    }
    if (!versionMap.has(normalized)) versionMap.set(normalized, new Map());
    const byVer = versionMap.get(normalized);
    if (!byVer.has(v)) byVer.set(v, []);
    byVer.get(v).push(sourceLabel);
    return normalized;
  };

  // 1. Parse index.html <link rel="stylesheet|modulepreload|icon">, <script src>, and <img src="logo*.svg">
  const htmlAttrRe = /<(link|script|img)\b([^>]*)>/gi;
  for (const m of html.matchAll(htmlAttrRe)) {
    const tag = m[1].toLowerCase();
    const attrs = m[2];
    const relMatch = attrs.match(/\brel=["']([^"']+)["']/i);
    const hrefMatch = attrs.match(/\bhref=["']([^"']+)["']/i);
    const srcMatch = attrs.match(/\bsrc=["']([^"']+)["']/i);
    const ref = hrefMatch?.[1] || srcMatch?.[1] || '';
    if (!ref || /^https?:\/\//i.test(ref)) continue;

    if (tag === 'link') {
      const rel = (relMatch?.[1] || '').toLowerCase();
      if (rel === 'stylesheet' || rel === 'modulepreload' || rel === 'icon') {
        const { rawPath, v } = parseVersionedRef(ref);
        if (/\.(?:js|css|svg)$/i.test(rawPath)) {
          const canonical = recordRef(`index.html<link rel="${rel}">`, rawPath, v);
          if (rel === 'modulepreload') {
            preloaded.add(canonical);
          }
        }
      }
    } else if (tag === 'script' && srcMatch) {
      const { rawPath, v } = parseVersionedRef(ref);
      if (/\.js$/i.test(rawPath)) {
        recordRef('index.html<script>', rawPath, v);
      }
    } else if (tag === 'img' && srcMatch) {
      const { rawPath, v } = parseVersionedRef(ref);
      if (/\.svg$/i.test(rawPath)) {
        recordRef('index.html<img>', rawPath, v);
      }
    }
  }

  // 2. Parse ALL chesscrypt/**/*.js (including tools/validate_styles.js & tools/validate_mimic.js)
  const jsFiles = walkFiles(CHESSCRYPT_DIR, (_full, name) => name.endsWith('.js'));
  assert.ok(jsFiles.some((f) => toRelPosix(f) === 'tools/validate_styles.js'));
  assert.ok(jsFiles.some((f) => toRelPosix(f) === 'tools/validate_mimic.js'));

  const fromImportRe = /\b(?:import|export)\s+[^;]*?\bfrom\s*['"](\.\.?\/[^'"]+)['"]/g;
  const sideEffectImportRe = /\bimport\s*['"](\.\.?\/[^'"]+)['"]/g;
  const dynamicImportRe = /\bimport\s*\(\s*['"](\.\.?\/[^'"]+)['"]\s*\)/g;
  const workerUrlRe = /['"](\.\.?\/(?:maia|stockfish)-worker\.js(?:\?[^'"]*)?)['"]/g;

  for (const absFile of jsFiles) {
    const relFile = toRelPosix(absFile);
    const code = stripJsComments(readFileSync(absFile, 'utf8'));
    const dirPosix = dirname(relFile).split('\\').join('/');
    if (!staticImportGraph.has(relFile)) staticImportGraph.set(relFile, new Set());
    if (!dynamicImportGraph.has(relFile)) dynamicImportGraph.set(relFile, new Set());

    const checkSpec = (spec, kind, graphKind = 'static') => {
      const { rawPath, v } = parseVersionedRef(spec);
      if (!rawPath.endsWith('.js')) return;
      const joined = dirPosix === '.' ? rawPath : `${dirPosix}/${rawPath}`;
      const canonical = posix.normalize(joined).replace(/^\.\//, '');
      if (canonical.startsWith('vendor/')) return;
      recordRef(`${relFile} (${kind})`, canonical, v);
      if (graphKind === 'static') {
        staticImportGraph.get(relFile).add(canonical);
      } else if (graphKind === 'dynamic') {
        dynamicImportGraph.get(relFile).add(canonical);
      }
    };

    for (const m of code.matchAll(fromImportRe)) checkSpec(m[1], 'import', 'static');
    for (const m of code.matchAll(sideEffectImportRe)) checkSpec(m[1], 'side-effect-import', 'static');
    for (const m of code.matchAll(dynamicImportRe)) checkSpec(m[1], 'dynamic-import', 'dynamic');
    for (const m of code.matchAll(workerUrlRe)) checkSpec(m[1], 'worker-url', 'none');
  }

  assert.deepEqual(missingFiles, [], `Missing referenced files: ${missingFiles.join(', ')}`);
  assert.deepEqual(bareRefs, [], `Bare/unversioned app imports or asset refs found:\n  ${bareRefs.join('\n  ')}`);

  const drifts = [];
  for (const [target, byVer] of versionMap.entries()) {
    if (byVer.size > 1) {
      const detail = Array.from(byVer.entries())
        .map(([v, srcs]) => `?v=${v} in [${srcs.join(', ')}]`)
        .join(' vs ');
      drifts.push(`${target}: ${detail}`);
    }
  }
  assert.deepEqual(drifts, [], `Version (?v=) lockstep drift detected:\n  ${drifts.join('\n  ')}`);

  // 3. Static BFS from app.js: EVERY statically imported ES module must have
  //    <link rel="modulepreload"> in index.html.
  const staticReachable = new Set(['app.js']);
  const staticQueue = ['app.js'];
  while (staticQueue.length > 0) {
    const cur = staticQueue.shift();
    for (const next of staticImportGraph.get(cur) || []) {
      if (!staticReachable.has(next)) {
        staticReachable.add(next);
        staticQueue.push(next);
      }
    }
  }
  assert.ok(staticReachable.size >= 15, `Expected >= 15 static transitive app modules, found ${staticReachable.size}`);

  const missingPreloads = Array.from(staticReachable)
    .filter((mod) => !preloaded.has(mod))
    .sort();
  assert.deepEqual(
    missingPreloads,
    [],
    `Static transitive app.js module(s) missing <link rel="modulepreload"> in index.html:\n  ${missingPreloads.join('\n  ')}`
  );

  // 4. Full BFS (static + dynamic): lazy-only modules (reachable ONLY through dynamic
  //    import() edges) must NOT be redundantly preloaded in index.html, while still
  //    having locked ?v= versions verified above (cached offline by sw.js BFS).
  const allReachable = new Set(staticReachable);
  const fullQueue = Array.from(staticReachable);
  while (fullQueue.length > 0) {
    const cur = fullQueue.shift();
    for (const next of [...(staticImportGraph.get(cur) || []), ...(dynamicImportGraph.get(cur) || [])]) {
      if (!allReachable.has(next)) {
        allReachable.add(next);
        fullQueue.push(next);
      }
    }
  }

  const lazyOnlyModules = Array.from(allReachable)
    .filter((mod) => !staticReachable.has(mod))
    .sort();
  assert.ok(
    lazyOnlyModules.length >= 4,
    `Expected >= 4 Stage-1 lazy-only modules, found: ${lazyOnlyModules.join(', ')}`
  );

  const redundantLazyPreloads = lazyOnlyModules.filter((mod) => preloaded.has(mod));
  assert.deepEqual(
    redundantLazyPreloads,
    [],
    `Lazy dynamic-import module(s) must NOT have redundant <link rel="modulepreload"> in index.html:\n  ${redundantLazyPreloads.join('\n  ')}`
  );
});

suite.test('index.html keeps boot.js below style.css and all modulepreload tags', () => {
  const html = readFileSync(resolve(CHESSCRYPT_DIR, 'index.html'), 'utf8');
  const headMatch = html.match(/<head>([\s\S]*?)<\/head>/i);
  assert.ok(headMatch, 'Missing <head> in index.html');
  const head = headMatch[1];

  const bootMatch = head.match(/<script\b[^>]*src=["']boot\.js\?v=\d+["'][^>]*>/i);
  assert.ok(bootMatch, 'Missing versioned boot.js <script> in <head>');
  const bootIdx = bootMatch.index;

  const stylesheetMatches = Array.from(head.matchAll(/<link\b[^>]*rel=["']stylesheet["'][^>]*>/gi));
  assert.ok(stylesheetMatches.length >= 1, 'Expected at least 1 stylesheet link in <head>');
  for (const m of stylesheetMatches) {
    assert.ok(
      m.index < bootIdx,
      `Stylesheet link must appear BEFORE boot.js (found after boot.js: ${m[0]})`
    );
  }

  const preloadMatches = Array.from(head.matchAll(/<link\b[^>]*rel=["']modulepreload["'][^>]*>/gi));
  assert.ok(preloadMatches.length >= 10, 'Expected modulepreload links in <head>');
  for (const m of preloadMatches) {
    assert.ok(
      m.index < bootIdx,
      `modulepreload link must appear BEFORE boot.js (found after boot.js: ${m[0]})`
    );
  }
});

suite.test('_headers keeps /sw.js no-cache AFTER /*.js immutable', () => {
  const raw = readFileSync(resolve(CHESSCRYPT_DIR, '_headers'), 'utf8');
  const lines = raw.split(/\r?\n/);

  const blocks = [];
  let cur = null;
  for (const line of lines) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      cur = { path: line.trim(), rules: [] };
      blocks.push(cur);
    } else if (cur) {
      cur.rules.push(line.trim());
    }
  }

  const jsRuleIdx = blocks.findIndex((b) => b.path === '/*.js');
  const swRuleIdx = blocks.findIndex((b) => b.path === '/sw.js');
  assert.ok(jsRuleIdx >= 0, 'Missing /*.js rule in _headers');
  assert.ok(swRuleIdx >= 0, 'Missing /sw.js rule in _headers');
  assert.ok(swRuleIdx > jsRuleIdx, '/sw.js rule MUST appear AFTER /*.js rule in _headers');

  const jsBlock = blocks[jsRuleIdx];
  assert.ok(
    jsBlock.rules.some((r) => /Cache-Control:.*immutable/i.test(r)),
    '/*.js rule must mark versioned JS immutable'
  );

  const swBlock = blocks[swRuleIdx];
  assert.ok(
    swBlock.rules.some((r) => r === '! Cache-Control'),
    '/sw.js rule must clear inherited Cache-Control with "! Cache-Control"'
  );
  assert.ok(
    swBlock.rules.some((r) => /^Cache-Control:\s*no-cache$/i.test(r)),
    '/sw.js rule must set Cache-Control: no-cache'
  );
});

export const run = suite.run;
if (isMainModule(import.meta.url)) {
  await runStandalone(suite);
}
