/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Tier 2 Playwright E2E Suite — Global Viewport, Header, Board Floor & Banner Non-Shift Invariants
 *
 * Runs across all 4 configured viewports:
 *   - desktop-1280x800
 *   - iphone-390x844
 *   - android-360x640 (6 header icons with Fullscreen visible in Crypt Battle)
 *   - short-mobile-375x667
 */

import { test, expect } from '@playwright/test';
import {
  APP_URL,
  assertMobileHeaderSingleRow,
  assertNoHorizontalOverflow,
  attachRuntimeMonitors,
  loadFixtureJson,
  seedStorageOnce,
  waitForAppHydrated,
  waitForJudgeReady
} from '../helpers.mjs';

test.describe('Global Layout & Runtime Invariants', () => {
  test('Trainer live play: clean boot, single-row header, board size floor, and zero board shift on Foresight', async ({ page }, testInfo) => {
    const monitors = await attachRuntimeMonitors(page);
    await seedStorageOnce(page, {
      chesscrypt_prefs_v1: {
        bossElo: 1000,
        sideMode: 'w',
        playerColor: 'w',
        deathMode: 'blunder',
        flaskCap: 3,
        foresightCap: 3,
        bossStagger: true,
        locale: 'en'
      }
    });

    await page.goto(APP_URL);
    await waitForAppHydrated(page);
    await assertNoHorizontalOverflow(page, `Trainer (${testInfo.project.name})`);

    const viewport = page.viewportSize();
    const isMobile = viewport.width < 960;

    if (isMobile) {
      await assertMobileHeaderSingleRow(page, {
        expectedMinIcons: 4,
        label: `Trainer (${testInfo.project.name})`
      });

      const boardRect = await page.locator('#boardFrame').evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height };
      });

      if (viewport.width === 390 || viewport.width === 360) {
        expect(
          boardRect.width / viewport.width,
          `Live board width floor violated on ${testInfo.project.name}: ${boardRect.width}/${viewport.width}`
        ).toBeGreaterThanOrEqual(0.88);
      }

      if (viewport.width === 375 && viewport.height === 667) {
        expect(boardRect.top, 'Board top clipped on 375x667').toBeGreaterThanOrEqual(0);
        expect(boardRect.bottom, 'Board bottom clipped on 375x667').toBeLessThanOrEqual(viewport.height);
      }

      // Open real Foresight banner and assert ZERO board top/width shift
      await waitForJudgeReady(page);
      await expect(page.locator('#btnForesight')).toBeEnabled();

      const before = await page.locator('#boardFrame').evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { top: r.top, width: r.width };
      });

      await page.locator('#btnForesight').click();
      await expect(page.locator('#foresightBanner')).toBeVisible();

      const after = await page.locator('#boardFrame').evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom, width: r.width };
      });
      const foresightRect = await page.locator('#foresightBanner').evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom };
      });
      const dockRect = await page.locator('.rail-center-slot').evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom };
      });
      const footerRect = await page.locator('#statusFooter').evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom };
      });

      expect(Math.abs(after.top - before.top), 'Board top shifted when Foresight opened').toBeLessThanOrEqual(1);
      expect(Math.abs(after.width - before.width), 'Board width shifted when Foresight opened').toBeLessThanOrEqual(1);
      expect(footerRect.top, '#statusFooter overlapped #boardFrame').toBeGreaterThanOrEqual(after.bottom - 1);
      expect(dockRect.top, 'Live banner dock overlapped #statusFooter').toBeGreaterThanOrEqual(footerRect.bottom - 1);
      expect(foresightRect.top, 'Foresight banner overlapped #boardFrame').toBeGreaterThanOrEqual(after.bottom - 1);
      expect(dockRect.bottom, `Live banner dock clipped past viewport on ${testInfo.project.name}`).toBeLessThanOrEqual(viewport.height + 1);
      expect(footerRect.bottom, `#statusFooter sat too close to bottom edge on ${testInfo.project.name}`).toBeLessThanOrEqual(viewport.height - 50);

      await page.locator('#btnDismissForesight').click();
      await expect(page.locator('#foresightBanner')).toBeHidden();
    }

    await assertNoHorizontalOverflow(page, `Trainer post-Foresight (${testInfo.project.name})`);
    await monitors.assertClean();
  });

  test('Crypt Map & Crypt Battle: 6-icon single-row header, board floor, Stagger non-shift & zero overflow', async ({ page }, testInfo) => {
    const monitors = await attachRuntimeMonitors(page);
    const fixture = loadFixtureJson('mid-sector1-relics.json');
    const campaign = fixture.keys.chesscrypt_campaign_v1;

    // Seed active Crypt Battle with Seeker's Lens equipped and Boss Stagger active on ply 2
    const battleCampaign = {
      ...campaign,
      activeMode: 'crypt',
      activeCryptRun: {
        nodeId: 'hollow_pawn',
        sectorId: 'outer_nave',
        startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        moves: ['e2e4', 'f7f6'],
        playerColor: 'w',
        isShadowRematch: false,
        bossElo: 600,
        bossStyle: 'steadfast',
        cleanMoves: 1,
        noHitEligible: true,
        flasksLeft: 2,
        flasksSpent: 0,
        runFlaskCap: 2,
        foresightSpent: 0,
        foresightLeft: 1,
        foresightUnlockedFens: [],
        foresightActiveBanner: null,
        bossStaggerPly: 2,
        bossStaggerPreWin: 55,
        moveEvalLog: [],
        deepLostStreak: 0,
        bleedOutContinued: false,
        ironcladUsed: false,
        relicsUsed: 0,
        lastVitalityEval: { cp: 160, mate: null },
        loadout: ['hourglass', 'ironclad_seal', 'seekers_lens'],
        outcomeRecorded: false,
        pausedOnMap: false
      }
    };

    await seedStorageOnce(page, {
      chesscrypt_campaign_v1: battleCampaign
    });

    await page.goto(APP_URL);
    await waitForAppHydrated(page);

    await expect(page.locator('html')).toHaveAttribute('data-mode', 'crypt');
    await expect(page.locator('html')).toHaveAttribute('data-crypt-view', 'battle');
    await expect(page.locator('#bossStaggerBanner')).toBeVisible();
    await assertNoHorizontalOverflow(page, `Crypt Battle (${testInfo.project.name})`);

    const viewport = page.viewportSize();
    const isMobile = viewport.width < 960;

    if (isMobile) {
      // On Android 360x640 (Chromium with Fullscreen supported), verify all 6 header icons stay single-row
      const fsSupported = await page.evaluate(() => Boolean(document.fullscreenEnabled || document.webkitFullscreenEnabled));
      const expectedMinIcons = fsSupported ? 6 : 5;
      if (viewport.width === 360 && fsSupported) {
        await expect(page.locator('#btnFullscreen')).toBeVisible();
      }

      await assertMobileHeaderSingleRow(page, {
        expectedMinIcons,
        label: `Crypt Battle (${testInfo.project.name})`
      });

      const boardRectStaggered = await page.locator('#boardFrame').evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom, width: r.width, height: r.height };
      });

      if (viewport.width === 390 || viewport.width === 360) {
        expect(
          boardRectStaggered.width / viewport.width,
          `Crypt Battle board floor violated on ${testInfo.project.name}: ${boardRectStaggered.width}/${viewport.width}`
        ).toBeGreaterThanOrEqual(0.88);
      }

      if (viewport.width === 375 && viewport.height === 667) {
        expect(boardRectStaggered.top, 'Crypt Battle board top clipped on 375x667').toBeGreaterThanOrEqual(0);
        expect(boardRectStaggered.bottom, 'Crypt Battle board bottom clipped on 375x667').toBeLessThanOrEqual(viewport.height);
      }

      const staggerRect = await page.locator('#bossStaggerBanner').evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom };
      });
      expect(staggerRect.top, 'Boss Stagger banner overlapped #boardFrame').toBeGreaterThanOrEqual(boardRectStaggered.bottom - 1);

      // Also open Foresight while Stagger banner is already visible -> zero board top/width shift or overlap
      await waitForJudgeReady(page);
      await expect(page.locator('#btnForesight')).toBeEnabled();
      await page.locator('#btnForesight').click();
      await expect(page.locator('#foresightBanner')).toBeVisible();

      const boardRectBoth = await page.locator('#boardFrame').evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom, width: r.width };
      });
      const cryptForesightRect = await page.locator('#foresightBanner').evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom };
      });
      const cryptDockRect = await page.locator('.rail-center-slot').evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom };
      });
      const cryptFooterRect = await page.locator('#statusFooter').evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom };
      });
      expect(Math.abs(boardRectBoth.top - boardRectStaggered.top), 'Crypt Battle board top shifted on Foresight').toBeLessThanOrEqual(1);
      expect(Math.abs(boardRectBoth.width - boardRectStaggered.width), 'Crypt Battle board width shifted on Foresight').toBeLessThanOrEqual(1);
      expect(cryptFooterRect.top, 'Crypt Battle #statusFooter overlapped #boardFrame').toBeGreaterThanOrEqual(boardRectBoth.bottom - 1);
      expect(cryptDockRect.top, 'Crypt Battle banner dock overlapped #statusFooter').toBeGreaterThanOrEqual(cryptFooterRect.bottom - 1);
      expect(cryptForesightRect.top, 'Crypt Battle Foresight banner overlapped #boardFrame').toBeGreaterThanOrEqual(boardRectBoth.bottom - 1);
      expect(cryptDockRect.bottom, `Crypt Battle banner dock clipped on ${testInfo.project.name}`).toBeLessThanOrEqual(viewport.height + 1);
      expect(cryptFooterRect.bottom, `Crypt Battle #statusFooter sat too close to bottom edge on ${testInfo.project.name}`).toBeLessThanOrEqual(viewport.height - 50);
    }

    // Exit to Crypt Map and verify header stays at top & zero horizontal overflow on the Map too
    await page.locator('#btnCryptBackMap').click();
    await expect(page.locator('html')).toHaveAttribute('data-crypt-view', 'map');
    await expect(page.locator('#cryptShell')).toBeVisible();
    const mapOrder = await page.evaluate(() => ({
      headerBottom: document.querySelector('.hud-header').getBoundingClientRect().bottom,
      cryptTop: document.getElementById('cryptShell').getBoundingClientRect().top
    }));
    expect(mapOrder.headerBottom, 'Crypt Map .hud-header did not sit above #cryptShell').toBeLessThanOrEqual(mapOrder.cryptTop + 1);
    await assertNoHorizontalOverflow(page, `Crypt Map (${testInfo.project.name})`);

    await monitors.assertClean();
  });
});
