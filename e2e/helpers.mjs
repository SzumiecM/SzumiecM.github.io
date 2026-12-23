/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Shared Playwright E2E helpers & invariant assertions for Chess Crypt.
 */

import { expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const THIS_DIR = dirname(fileURLToPath(import.meta.url));
export const FIXTURES_DIR = resolve(THIS_DIR, '..', 'tests', 'chesscrypt', 'fixtures');
export const APP_URL = '/chesscrypt/';

const FILES = 'abcdefgh';

export function algToSq(alg) {
  const col = FILES.indexOf(alg[0]);
  const rank = Number(alg[1]);
  return (8 - rank) * 8 + col;
}

export function loadFixtureJson(filename) {
  return JSON.parse(readFileSync(resolve(FIXTURES_DIR, filename), 'utf8'));
}

/**
 * Attach global runtime monitors (console.error, pageerror, CSP violations, HTTP 404).
 * Call BEFORE navigating to the page.
 */
export async function attachRuntimeMonitors(page) {
  const state = {
    consoleErrors: [],
    pageErrors: [],
    httpErrors: []
  };

  await page.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener('securitypolicyviolation', (ev) => {
      window.__cspViolations.push({
        directive: ev.violatedDirective,
        effectiveDirective: ev.effectiveDirective,
        blockedURI: ev.blockedURI,
        sourceFile: ev.sourceFile
      });
    });

    // Capture synchronous boot.js pre-hydration the instant <body> attaches,
    // strictly BEFORE deferred <script type="module" src="app.js"> runs.
    window.__bootPrehydration = null;
    const captureBootState = () => {
      if (window.__bootPrehydration || !document.documentElement || !document.body) return;
      window.__bootPrehydration = {
        ...document.documentElement.dataset,
        lang: document.documentElement.lang
      };
    };
    const bootObserver = new MutationObserver(() => {
      captureBootState();
      if (window.__bootPrehydration) bootObserver.disconnect();
    });
    bootObserver.observe(document, { childList: true, subtree: true });
  });

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      state.consoleErrors.push(msg.text());
    }
  });

  page.on('pageerror', (err) => {
    state.pageErrors.push(err?.message || String(err));
  });

  page.on('response', (res) => {
    if (res.status() >= 400) {
      state.httpErrors.push(`${res.status()} ${res.url()}`);
    }
  });

  return {
    async assertClean() {
      const cspViolations = await page.evaluate(() => window.__cspViolations || []);
      expect(state.consoleErrors, `Unexpected console.error: ${state.consoleErrors.join(' | ')}`).toEqual([]);
      expect(state.pageErrors, `Unexpected pageerror: ${state.pageErrors.join(' | ')}`).toEqual([]);
      expect(cspViolations, `Unexpected CSP violations: ${JSON.stringify(cspViolations)}`).toEqual([]);
      expect(state.httpErrors, `Unexpected HTTP >= 400 responses: ${state.httpErrors.join(' | ')}`).toEqual([]);
    }
  };
}

/**
 * Seed localStorage keys cleanly on first load (only runs once per test via a
 * sessionStorage guard so `page.reload()` tests real persistence rather than re-seeding).
 */
export async function seedStorageOnce(page, entries) {
  await page.addInitScript((seedEntries) => {
    if (sessionStorage.getItem('__e2e_seeded')) return;
    sessionStorage.setItem('__e2e_seeded', '1');
    localStorage.clear();
    for (const [key, val] of Object.entries(seedEntries)) {
      if (val === null || val === undefined) continue;
      localStorage.setItem(key, typeof val === 'string' ? val : JSON.stringify(val));
    }
  }, entries);
}

export async function waitForAppHydrated(page) {
  await page.waitForFunction(() => {
    const shell = document.getElementById('appShell');
    return Boolean(shell) && !shell.classList.contains('app-hydrating');
  });
}

export async function waitForJudgeReady(page) {
  await page.waitForFunction(() => {
    const el = document.getElementById('diagJudge');
    return Boolean(el) && el.classList.contains('ok');
  }, { timeout: 25_000 });
}

export async function clickSquare(page, alg) {
  const sq = algToSq(alg);
  await page.locator(`#boardMount .sb-sq[data-sq="${sq}"]`).click();
}

export async function playBoardMove(page, fromAlg, toAlg) {
  await clickSquare(page, fromAlg);
  await clickSquare(page, toAlg);
}

/**
 * Assert zero horizontal page overflow across the document.
 */
export async function assertNoHorizontalOverflow(page, label = '') {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth
  }));
  expect(
    metrics.scrollWidth,
    `Horizontal overflow ${label}: scrollWidth=${metrics.scrollWidth} > clientWidth=${metrics.clientWidth}`
  ).toBeLessThanOrEqual(metrics.clientWidth);
}

/**
 * Assert mobile `.hud-top-row` keeps `.brand-cluster` and all visible `.header-icons`
 * strictly on a single horizontal row with zero wrapping or right-edge clipping.
 */
export async function assertMobileHeaderSingleRow(page, { expectedMinIcons = 4, label = '' } = {}) {
  const info = await page.evaluate(() => {
    const vw = window.innerWidth;
    const brand = document.querySelector('.hud-top-row .brand-cluster');
    const iconsWrap = document.querySelector('.hud-top-row .header-icons');
    const buttons = Array.from(document.querySelectorAll('.hud-top-row .header-icons .icon-btn'))
      .filter((el) => {
        const style = getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
      })
      .map((el) => {
        const r = el.getBoundingClientRect();
        return { id: el.id, top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width };
      });
    const brandRect = brand ? brand.getBoundingClientRect() : null;
    const iconsRect = iconsWrap ? iconsWrap.getBoundingClientRect() : null;
    return { vw, brandRect, iconsRect, buttons };
  });

  expect(info.buttons.length, `Visible header icons (${label})`).toBeGreaterThanOrEqual(expectedMinIcons);
  expect(info.brandRect, `Missing .brand-cluster (${label})`).not.toBeNull();
  expect(info.iconsRect, `Missing .header-icons (${label})`).not.toBeNull();

  // Brand cluster and icons container must share vertical band (not wrapped) and not collide horizontally
  expect(
    info.iconsRect.top,
    `Header icons wrapped below brand-cluster (${label}): icons.top=${info.iconsRect.top}, brand.bottom=${info.brandRect.bottom}`
  ).toBeLessThan(info.brandRect.bottom);
  expect(
    info.brandRect.right,
    `Brand cluster overlapped header icons (${label}): brand.right=${info.brandRect.right} > icons.left=${info.iconsRect.left}`
  ).toBeLessThanOrEqual(info.iconsRect.left + 1);

  // Every visible icon button must sit on the exact same row (within 4px) and fit inside viewport
  const firstTop = info.buttons[0].top;
  for (const btn of info.buttons) {
    expect(
      Math.abs(btn.top - firstTop),
      `Icon #${btn.id} wrapped to another row (${label}): top=${btn.top} vs firstTop=${firstTop}`
    ).toBeLessThanOrEqual(4);
    expect(
      btn.left,
      `Icon #${btn.id} clipped past left viewport edge (${label}): left=${btn.left}`
    ).toBeGreaterThanOrEqual(-1);
    expect(
      btn.right,
      `Icon #${btn.id} clipped past right viewport edge (${label}): right=${btn.right} > vw=${info.vw}`
    ).toBeLessThanOrEqual(info.vw + 1);
  }
}
