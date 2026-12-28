/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Tier 1 Logic Suite: Battery & Zero-Idle-Drain Invariants
 *
 * Fails if:
 *  - Any `chesscrypt/**\/*.css` introduces an `infinite` CSS animation outside `.status-dot.loading`
 *  - Any `chesscrypt/**\/*.js` introduces `setInterval`
 */

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import {
  CHESSCRYPT_DIR,
  createSuite,
  importChesscrypt,
  isMainModule,
  runStandalone
} from './_esm-loader.mjs';

const suite = createSuite('battery-invariants');

function walkChesscrypt(dir, ext, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'vendor' || entry.name === 'node_modules') continue;
    const full = resolve(dir, entry.name);
    if (entry.isDirectory()) {
      walkChesscrypt(full, ext, out);
    } else if (entry.name.endsWith(ext)) {
      out.push(full);
    }
  }
  return out;
}

function stripCssComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

function stripJsComments(code) {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[ \t])\/\/[^\n]*/gm, '$1');
}

/**
 * Brace-aware CSS scanner returning `{ selector, declaration }` pairs for any
 * declaration containing the standalone token `infinite`.
 */
function findInfiniteCssDeclarations(cssText) {
  const clean = stripCssComments(cssText);
  const stack = [];
  let buf = '';
  let quote = null;
  const hits = [];

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (quote) {
      buf += ch;
      if (ch === '\\' && i + 1 < clean.length) {
        buf += clean[++i];
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '\'' || ch === '"') {
      quote = ch;
      buf += ch;
      continue;
    }
    if (ch === '{') {
      stack.push(buf.trim());
      buf = '';
    } else if (ch === '}') {
      const decl = buf.trim();
      if (decl && /\binfinite\b/i.test(decl)) {
        hits.push({ selector: stack[stack.length - 1] || '', declaration: decl });
      }
      stack.pop();
      buf = '';
    } else if (ch === ';') {
      const decl = buf.trim();
      if (decl && /\binfinite\b/i.test(decl)) {
        hits.push({ selector: stack[stack.length - 1] || '', declaration: decl });
      }
      buf = '';
    } else {
      buf += ch;
    }
  }

  return hits;
}

suite.test('zero infinite CSS animations outside .status-dot.loading across chesscrypt/**/*.css', () => {
  const cssFiles = walkChesscrypt(CHESSCRYPT_DIR, '.css');
  assert.ok(cssFiles.length >= 1, 'Expected at least style.css under chesscrypt/');

  const violations = [];
  for (const absPath of cssFiles) {
    const relPath = relative(CHESSCRYPT_DIR, absPath).split('\\').join('/');
    const css = readFileSync(absPath, 'utf8');
    const hits = findInfiniteCssDeclarations(css);
    for (const hit of hits) {
      const normalizedSelector = hit.selector.replace(/\s+/g, ' ').trim();
      const allowed = normalizedSelector === '.status-dot.loading';
      if (!allowed) {
        violations.push(`${relPath} -> "${normalizedSelector}" { ${hit.declaration} }`);
      }
    }
  }

  assert.deepEqual(
    violations,
    [],
    `Disallowed infinite CSS animation(s) detected:\n  ${violations.join('\n  ')}`
  );
});

suite.test('zero setInterval calls across chesscrypt/**/*.js', () => {
  const jsFiles = walkChesscrypt(CHESSCRYPT_DIR, '.js');
  assert.ok(jsFiles.length >= 10, 'Expected JS files under chesscrypt/');

  const violations = [];
  for (const absPath of jsFiles) {
    const relPath = relative(CHESSCRYPT_DIR, absPath).split('\\').join('/');
    const code = stripJsComments(readFileSync(absPath, 'utf8'));
    if (/\bsetInterval\s*\(/.test(code)) {
      violations.push(relPath);
    }
  }

  assert.deepEqual(
    violations,
    [],
    `Disallowed setInterval() usage detected in:\n  ${violations.join('\n  ')}`
  );
});

suite.test('audio.js guards resume/suspend race with _suspendRequested and avoids waking idle-suspended ctx', async () => {
  const { SoulsAudio } = await importChesscrypt('audio.js');

  let resolveResume;
  let suspendCalls = 0;
  let resumeCalls = 0;

  class FakeAudioContext {
    constructor() {
      this.state = 'suspended';
      this.currentTime = 0;
      this.sampleRate = 44100;
      this.destination = {};
    }
    resume() {
      resumeCalls++;
      return new Promise((res) => {
        resolveResume = () => {
          this.state = 'running';
          res();
        };
      });
    }
    suspend() {
      suspendCalls++;
      this.state = 'suspended';
      return Promise.resolve();
    }
  }

  const prevAudioCtx = globalThis.AudioContext;
  globalThis.AudioContext = FakeAudioContext;
  try {
    const audio = new SoulsAudio({ idleSuspendMs: 60000 });
    assert.equal(audio.needsGestureUnlock(), true, 'Must need initial gesture unlock before ctx exists');

    // Race: unlock() starts async resume(), then tab hides and calls suspend() BEFORE resume resolves
    audio.unlock();
    assert.equal(resumeCalls, 1);
    audio.suspend();
    assert.equal(audio._suspendRequested, true);

    // Resolve delayed resume() -> must immediately re-suspend instead of staying running!
    resolveResume();
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(audio.ctx.state, 'suspended', 'AudioContext must re-suspend if suspend() was requested mid-resume');
    assert.ok(suspendCalls >= 1, 'Expected suspend() to be called after late resume settlement');

    // Now unlock cleanly (no racing suspend)
    audio.unlock();
    resolveResume();
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(audio.ctx.state, 'running');
    assert.equal(audio.needsGestureUnlock(), false);

    // Idle suspend -> needsGestureUnlock() must stay false so silent taps do NOT wake DSP
    audio.suspend();
    assert.equal(audio.ctx.state, 'suspended');
    assert.equal(audio.needsGestureUnlock(), false, 'Idle-suspended ctx must not trigger gesture unlock');

    // iOS Safari 'interrupted' state MUST trigger gesture unlock recovery
    audio.ctx.state = 'interrupted';
    assert.equal(audio.needsGestureUnlock(), true, 'iOS interrupted ctx must trigger gesture unlock');
  } finally {
    if (prevAudioCtx === undefined) delete globalThis.AudioContext;
    else globalThis.AudioContext = prevAudioCtx;
  }
});

suite.test('app.js wires pagehide (not unload) and cancels in-flight engine work when backgrounded', () => {
  const appCode = stripJsComments(readFileSync(resolve(CHESSCRYPT_DIR, 'app.js'), 'utf8'));
  assert.ok(
    /window\.addEventListener\s*\(\s*['"]pagehide['"]/.test(appCode),
    'app.js must listen for window pagehide to flush saves and stop workers cleanly'
  );
  assert.ok(
    !/window\.addEventListener\s*\(\s*['"]unload['"]/.test(appCode),
    'app.js must NOT register a legacy unload listener (breaks bfcache)'
  );
  const suspendBlock = appCode.match(/_suspendBackgroundWork\s*\(\)\s*\{[\s\S]*?\n  \}/);
  assert.ok(suspendBlock, 'Expected _suspendBackgroundWork() in app.js');
  assert.ok(
    suspendBlock[0].includes('this._flushActiveRunSave()'),
    '_suspendBackgroundWork() must synchronously flush coalesced active-run saves'
  );
  assert.ok(
    /this\.engine\?\.cancelAll\?\.\(\)/.test(suspendBlock[0]),
    '_suspendBackgroundWork() must cancel in-flight Stockfish/Maia engine work'
  );
});

export const run = suite.run;
if (isMainModule(import.meta.url)) {
  await runStandalone(suite);
}
