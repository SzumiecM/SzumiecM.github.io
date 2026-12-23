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

export const run = suite.run;
if (isMainModule(import.meta.url)) {
  await runStandalone(suite);
}
