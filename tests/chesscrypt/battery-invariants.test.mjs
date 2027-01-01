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

suite.test('audio.js uses cue-aware idle suspend timing and never truncates longer active cues', async () => {
  const { SoulsAudio } = await importChesscrypt('audio.js');

  const noopParam = () => ({
    setValueAtTime() {},
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {}
  });
  class MockAudioContext {
    constructor() {
      this.state = 'running';
      this.currentTime = 0;
      this.sampleRate = 44100;
      this.destination = {};
      this.suspendCount = 0;
    }
    resume() {
      this.state = 'running';
      return Promise.resolve();
    }
    suspend() {
      this.suspendCount++;
      this.state = 'suspended';
      return Promise.resolve();
    }
    createOscillator() {
      return { type: 'sine', frequency: noopParam(), detune: noopParam(), connect() {}, start() {}, stop() {} };
    }
    createGain() {
      return { gain: noopParam(), connect() {} };
    }
    createBiquadFilter() {
      return { type: 'lowpass', frequency: noopParam(), Q: noopParam(), connect() {} };
    }
    createBuffer(ch, len, sr) {
      return { sampleRate: sr, getChannelData: () => new Float32Array(len) };
    }
    createBufferSource() {
      return { buffer: null, loop: false, connect() {}, start() {}, stop() {} };
    }
  }

  const prevAudioCtx = globalThis.AudioContext;
  globalThis.AudioContext = MockAudioContext;
  try {
    // 1. Verify default cue-aware idle pad (2000 ms) and silent unlock suspend (500 ms)
    const audio = new SoulsAudio();
    assert.equal(audio._idleTailPadMs, 2000);
    assert.equal(audio._silentUnlockMs, 500);

    const beforeUnlock = Date.now();
    audio.unlock();
    const unlockSpan = audio._suspendDeadline - beforeUnlock;
    assert.ok(unlockSpan >= 450 && unlockSpan <= 700, `Silent unlock must schedule ~500ms suspend, got ${unlockSpan}ms`);

    // 2. Short move cue (80ms tail + 2000ms pad = 2080ms) extends deadline cleanly
    const beforeMove = Date.now();
    audio.playMove();
    const moveSpan = audio._suspendDeadline - beforeMove;
    assert.ok(moveSpan >= 2000 && moveSpan <= 2300, `playMove must schedule ~2080ms suspend, got ${moveSpan}ms`);

    // 3. Long defeat cue (3000ms tail + 2000ms pad = 5000ms) extends deadline,
    //    and a subsequent silent unlock() MUST NOT shorten the active defeat deadline!
    const beforeDefeat = Date.now();
    audio.playDefeat();
    const defeatDeadline = audio._suspendDeadline;
    assert.ok(defeatDeadline - beforeDefeat >= 4900, 'playDefeat must schedule >= 5000ms suspend');
    audio.unlock();
    assert.equal(audio._suspendDeadline, defeatDeadline, 'Silent unlock must never truncate an active longer cue');
    audio.suspend();

    // 4. Live fast timer verification: silent unlock actually suspends ctx after ~25ms
    const fastAudio = new SoulsAudio({ idleTailPadMs: 40, silentUnlockSuspendMs: 20 });
    fastAudio.unlock();
    assert.equal(fastAudio.ctx.state, 'running');
    await new Promise((r) => setTimeout(r, 45));
    assert.equal(fastAudio.ctx.state, 'suspended', 'Silent unlock timer must suspend AudioContext');
  } finally {
    if (prevAudioCtx === undefined) delete globalThis.AudioContext;
    else globalThis.AudioContext = prevAudioCtx;
  }
});

suite.test('CSS enforces zero backdrop-filter blur on .souls-overlay and zero box-shadow inside @keyframes', () => {
  const cssFiles = walkChesscrypt(CHESSCRYPT_DIR, '.css');
  const styleCss = stripCssComments(readFileSync(resolve(CHESSCRYPT_DIR, 'style.css'), 'utf8'));

  // 1. .souls-overlay must not apply backdrop-filter: blur(...)
  const overlayBlocks = styleCss.match(/\.souls-overlay\s*\{[^}]*\}/g) || [];
  assert.ok(overlayBlocks.length >= 1, 'Expected .souls-overlay block in style.css');
  for (const block of overlayBlocks) {
    assert.equal(
      /backdrop-filter\s*:\s*blur/i.test(block),
      false,
      `.souls-overlay must not use backdrop-filter: blur:\n${block}`
    );
  }

  // 1b. .sb-sq must not use layout/paint/strict/content containment (creates stacking context that occludes upward-sliding pieces)
  const sbSqBlocks = styleCss.match(/\.sb-sq\s*\{[^}]*\}/g) || [];
  assert.ok(sbSqBlocks.length >= 1, 'Expected .sb-sq block in style.css');
  for (const block of sbSqBlocks) {
    assert.equal(
      /\bcontain\s*:[^;]*\b(layout|paint|strict|content)\b/i.test(block),
      false,
      `.sb-sq must not create a stacking context via layout/paint containment:\n${block}`
    );
  }

  // 2. Zero @keyframes animating box-shadow across all chesscrypt/**/*.css
  const boxShadowKeyframes = [];
  for (const absPath of cssFiles) {
    const relPath = relative(CHESSCRYPT_DIR, absPath).split('\\').join('/');
    const css = stripCssComments(readFileSync(absPath, 'utf8'));
    const re = /@keyframes\s+([\w-]+)\s*\{/g;
    let m;
    while ((m = re.exec(css))) {
      let idx = m.index + m[0].length;
      let depth = 1;
      while (idx < css.length && depth > 0) {
        if (css[idx] === '{') depth++;
        else if (css[idx] === '}') depth--;
        idx++;
      }
      const body = css.slice(m.index, idx);
      if (/\bbox-shadow\s*:/i.test(body)) {
        boxShadowKeyframes.push(`${relPath} -> @keyframes ${m[1]}`);
      }
    }
  }
  assert.deepEqual(
    boxShadowKeyframes,
    [],
    `Non-composited box-shadow animation(s) detected in @keyframes:\n  ${boxShadowKeyframes.join('\n  ')}`
  );
});

export const run = suite.run;
if (isMainModule(import.meta.url)) {
  await runStandalone(suite);
}
