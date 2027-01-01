/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Tier 2 Playwright E2E Suite — Global Viewport, Header, Board Floor & Banner Non-Shift Invariants
 *
 * Runs across all 4 configured viewports:
 *   - desktop-1280x800
 *   - iphone-390x844
 *   - android-360x640 (7 header icons with Fullscreen visible in Crypt Battle)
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

    // Match view must NOT scroll vertically, and licenses + support links must stay visible at the bottom
    const trainerScroll = await page.evaluate(() => ({
      scrollHeight: document.documentElement.scrollHeight,
      clientHeight: document.documentElement.clientHeight,
      legalRect: document.querySelector('.legal-strip').getBoundingClientRect().toJSON()
    }));
    expect(
      trainerScroll.scrollHeight,
      `Trainer match scrolled vertically on ${testInfo.project.name}: ${trainerScroll.scrollHeight} > ${trainerScroll.clientHeight}`
    ).toBeLessThanOrEqual(trainerScroll.clientHeight + 1);
    expect(trainerScroll.legalRect.bottom, `Legal/support strip pushed below viewport on ${testInfo.project.name}`).toBeLessThanOrEqual(viewport.height + 1);
    await expect(page.locator('#legalCoffeeLink')).toBeVisible();

    // Verify inline Engine Status & Trainer Hourglass popovers (no Settings jump on first click)
    await page.locator('#engineStatusPill').click();
    await expect(page.locator('#engineStatusPopover')).toBeVisible();
    await expect(page.locator('#settingsModal')).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(page.locator('#engineStatusPopover')).toBeHidden();

    await page.locator('#flaskBadge').click();
    await expect(page.locator('#flaskInfoPopover')).toBeVisible();
    await expect(page.locator('#settingsModal')).toBeHidden();
    await page.locator('#btnCloseFlaskPopover').click();
    await expect(page.locator('#flaskInfoPopover')).toBeHidden();

    if (isMobile) {
      await assertMobileHeaderSingleRow(page, {
        expectedMinIcons: 4,
        label: `Trainer (${testInfo.project.name})`
      });

      // Verify every visible top-row header icon stays >= 34x34px with >= 5px gap on mobile
      const headerIconMetrics = await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('.hud-top-row .header-icons .icon-btn'))
          .filter((el) => {
            const s = getComputedStyle(el);
            const r = el.getBoundingClientRect();
            return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0;
          })
          .map((el) => {
            const r = el.getBoundingClientRect();
            return { id: el.id, width: r.width, height: r.height, left: r.left, right: r.right };
          });
        const gaps = [];
        for (let i = 1; i < btns.length; i++) {
          gaps.push(btns[i].left - btns[i - 1].right);
        }
        return { btns, gaps };
      });
      for (const b of headerIconMetrics.btns) {
        expect(b.width, `Header icon #${b.id} too small on ${testInfo.project.name}`).toBeGreaterThanOrEqual(33.5);
        expect(b.height, `Header icon #${b.id} too small on ${testInfo.project.name}`).toBeGreaterThanOrEqual(33.5);
      }
      for (const g of headerIconMetrics.gaps) {
        expect(g, `Header icon gap too tight on ${testInfo.project.name}`).toBeGreaterThanOrEqual(4.5);
      }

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
    } else {
      // Desktop 1280x720 with visible #coffeeBanner must NOT clip/overlap #boardFrame or push .legal-strip offscreen
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.evaluate(() => {
        document.getElementById('coffeeBanner')?.classList.remove('hidden');
      });
      await expect(page.locator('#coffeeBanner')).toBeVisible();
      const desktopCoffeeMetrics = await page.evaluate(() => ({
        scrollHeight: document.documentElement.scrollHeight,
        clientHeight: document.documentElement.clientHeight,
        boardRect: document.getElementById('boardFrame').getBoundingClientRect().toJSON(),
        coffeeRect: document.getElementById('coffeeBanner').getBoundingClientRect().toJSON(),
        legalRect: document.querySelector('.legal-strip').getBoundingClientRect().toJSON()
      }));
      expect(
        desktopCoffeeMetrics.scrollHeight,
        `Desktop 1280x720 scrolled vertically with #coffeeBanner visible`
      ).toBeLessThanOrEqual(desktopCoffeeMetrics.clientHeight + 1);
      expect(
        desktopCoffeeMetrics.boardRect.bottom,
        `#boardFrame overlapped #coffeeBanner on desktop 1280x720 (${desktopCoffeeMetrics.boardRect.bottom} > ${desktopCoffeeMetrics.coffeeRect.top})`
      ).toBeLessThanOrEqual(desktopCoffeeMetrics.coffeeRect.top + 1);
      expect(
        desktopCoffeeMetrics.legalRect.bottom,
        `.legal-strip clipped below 720px viewport with #coffeeBanner visible`
      ).toBeLessThanOrEqual(720 + 1);
      // Also check desktop 1366x768 and 1440x900 zero-overflow & board sizing
      for (const deskSize of [{ width: 1366, height: 768 }, { width: 1440, height: 900 }]) {
        await page.setViewportSize(deskSize);
        await assertNoHorizontalOverflow(page, `Desktop ${deskSize.width}x${deskSize.height}`);
        const dMetrics = await page.evaluate(() => ({
          scrollHeight: document.documentElement.scrollHeight,
          clientHeight: document.documentElement.clientHeight,
          boardW: document.getElementById('boardFrame').getBoundingClientRect().width
        }));
        expect(dMetrics.scrollHeight).toBeLessThanOrEqual(dMetrics.clientHeight + 1);
        expect(dMetrics.boardW, `Desktop board shrank unexpectedly at ${deskSize.width}x${deskSize.height}`).toBeGreaterThanOrEqual(480);
      }
      await page.setViewportSize(viewport);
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

    // Crypt Battle match view must NOT scroll vertically, and licenses + support links must stay visible at the bottom
    const battleScroll = await page.evaluate(() => ({
      scrollHeight: document.documentElement.scrollHeight,
      clientHeight: document.documentElement.clientHeight,
      legalRect: document.querySelector('.legal-strip').getBoundingClientRect().toJSON()
    }));
    expect(
      battleScroll.scrollHeight,
      `Crypt Battle scrolled vertically on ${testInfo.project.name}: ${battleScroll.scrollHeight} > ${battleScroll.clientHeight}`
    ).toBeLessThanOrEqual(battleScroll.clientHeight + 1);
    expect(battleScroll.legalRect.bottom, `Crypt Battle legal/support strip pushed below viewport on ${testInfo.project.name}`).toBeLessThanOrEqual(viewport.height + 1);
    await expect(page.locator('#legalCoffeeLink')).toBeVisible();

    // Verify Crypt Battle Vitality bar is a pure non-clickable Souls HP bar (no live eval toggle)
    await expect(page.locator('#vitalityHud')).not.toHaveAttribute('aria-pressed', /.+/);
    await page.locator('#vitalityHud').click();
    await expect(page.locator('#vitalityEval')).toBeHidden();

    // Verify Crypt Battle Hourglass badge opens #battleRelicPopover with Crypt-specific note
    await page.locator('#flaskBadge').click();
    await expect(page.locator('#battleRelicPopover')).toBeVisible();
    await expect(page.locator('#battleRelicPopoverNote')).toBeVisible();
    await page.locator('#btnCloseRelicPopover').click();
    await expect(page.locator('#battleRelicPopover')).toBeHidden();

    if (isMobile) {
      // On mobile <= 420px (#btnRestart in footer, #btnMute hidden -> 5 icons with Fullscreen, 4 without)
      const fsSupported = await page.evaluate(() => Boolean(document.fullscreenEnabled || document.webkitFullscreenEnabled));
      const expectedMinIcons = fsSupported ? 5 : 4;
      if (viewport.width === 360 && fsSupported) {
        await expect(page.locator('#btnFullscreen')).toBeVisible();
      }

      await assertMobileHeaderSingleRow(page, {
        expectedMinIcons,
        label: `Crypt Battle (${testInfo.project.name})`
      });

      const cryptHeaderMetrics = await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('.hud-top-row .header-icons .icon-btn'))
          .filter((el) => {
            const s = getComputedStyle(el);
            const r = el.getBoundingClientRect();
            return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0;
          })
          .map((el) => {
            const r = el.getBoundingClientRect();
            return { id: el.id, width: r.width, height: r.height, left: r.left, right: r.right };
          });
        const gaps = [];
        for (let i = 1; i < btns.length; i++) {
          gaps.push(btns[i].left - btns[i - 1].right);
        }
        return { btns, gaps };
      });
      for (const b of cryptHeaderMetrics.btns) {
        expect(b.width, `Crypt Battle icon #${b.id} too small on ${testInfo.project.name}`).toBeGreaterThanOrEqual(33.5);
        expect(b.height, `Crypt Battle icon #${b.id} too small on ${testInfo.project.name}`).toBeGreaterThanOrEqual(33.5);
      }
      for (const g of cryptHeaderMetrics.gaps) {
        expect(g, `Crypt Battle icon gap too tight on ${testInfo.project.name}`).toBeGreaterThanOrEqual(4.5);
      }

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

    // Exit to Crypt Map and verify header stays at top, slim Loadout Dock height & zero horizontal overflow
    await page.locator('#btnCryptBackMap').click();
    await expect(page.locator('html')).toHaveAttribute('data-crypt-view', 'map');
    await expect(page.locator('#cryptShell')).toBeVisible();
    const mapOrder = await page.evaluate(() => ({
      headerBottom: document.querySelector('.hud-header').getBoundingClientRect().bottom,
      cryptTop: document.getElementById('cryptShell').getBoundingClientRect().top,
      dockHeight: document.getElementById('cryptLoadoutBar').getBoundingClientRect().height
    }));
    expect(mapOrder.headerBottom, 'Crypt Map .hud-header did not sit above #cryptShell').toBeLessThanOrEqual(mapOrder.cryptTop + 1);
    expect(mapOrder.dockHeight, `Slim Loadout Dock too tall on ${testInfo.project.name}: ${mapOrder.dockHeight}px`).toBeLessThanOrEqual(52);
    await assertNoHorizontalOverflow(page, `Crypt Map (${testInfo.project.name})`);

    await monitors.assertClean();
  });

  test('Sectors I–IV Switcher, Completion Crest & Abyssal Fashion Souls: zero overflow across all viewports', async ({ page }, testInfo) => {
    const monitors = await attachRuntimeMonitors(page);
    const endgameFixture = loadFixtureJson('campaign-endgame.json');

    await seedStorageOnce(page, {
      chesscrypt_campaign_v1: endgameFixture.keys.chesscrypt_campaign_v1
    });

    await page.goto(APP_URL);
    await waitForAppHydrated(page);

    await expect(page.locator('html')).toHaveAttribute('data-board-theme', 'board_abyssal_amethyst');
    await expect(page.locator('html')).toHaveAttribute('data-piece-finish', 'pieces_sovereign_gilt');
    await expect(page.locator('html')).toHaveAttribute('data-crest-tier', 'abyssal');

    // Assert 4-sector switcher stays strictly single-row even at 360px mobile
    const pillRects = await page.locator('#cryptSectorSwitcher .crypt-sector-pill').evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom, width: r.width };
      })
    );
    expect(pillRects.length).toBe(4);
    const minTop = Math.min(...pillRects.map((r) => r.top));
    const maxTop = Math.max(...pillRects.map((r) => r.top));
    expect(maxTop - minTop, `Sector switcher wrapped onto multiple rows on ${testInfo.project.name}`).toBeLessThanOrEqual(2);

    // Switch through all 4 sectors and verify themes & zero horizontal overflow
    for (const secId of ['outer_nave', 'ossuary', 'sunken_vault', 'abyssal_sanctum']) {
      await page.locator(`#cryptSectorSwitcher [data-sector-id="${secId}"]`).click();
      await expect(page.locator('#cryptShell')).toHaveAttribute('data-sector-theme', secId);
      await assertNoHorizontalOverflow(page, `Sector ${secId} (${testInfo.project.name})`);
    }

    await expect(page.locator('#cryptSectorTeaser')).toHaveClass(/crypt-completion-crest/);
    await expect(page.locator('#cryptCampaignPips')).toHaveText('81 / 81');

    // Verify #settingsModal stays exact same height across all visible tabs on every viewport
    await page.locator('#btnSettings').click();
    await expect(page.locator('#settingsModal')).toBeVisible();
    const settingsTabRects = [];
    for (const tabId of ['#settingsTabAppearance', '#settingsTabAchievements', '#settingsTabSystem']) {
      await page.locator(tabId).click();
      const r = await page.locator('#settingsModal .modal-card').evaluate((el) => {
        const b = el.getBoundingClientRect();
        return { top: b.top, height: b.height };
      });
      settingsTabRects.push(r);
    }
    for (let i = 1; i < settingsTabRects.length; i++) {
      expect(Math.abs(settingsTabRects[i].height - settingsTabRects[0].height), `Settings modal height shifted on ${testInfo.project.name}`).toBeLessThanOrEqual(1);
      expect(Math.abs(settingsTabRects[i].top - settingsTabRects[0].top), `Settings modal top shifted on ${testInfo.project.name}`).toBeLessThanOrEqual(1);
    }
    await page.locator('#btnCloseSettings').click();

    // Switch to Trainer so Abyssal Amethyst + Sovereign Gilt + Abyssal Backlight render on live board cleanly
    await page.locator('#modeTabTrainer').click();
    await expect(page.locator('html')).toHaveAttribute('data-mode', 'trainer');
    await assertNoHorizontalOverflow(page, `Endgame Fashion Souls Trainer (${testInfo.project.name})`);

    await monitors.assertClean();
  });
});
