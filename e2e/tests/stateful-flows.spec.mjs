/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Tier 2 Playwright E2E Suite — Stateful Integration Flows
 *
 * Covers:
 *  1. Trainer move -> reload (F5) -> restored cleanly
 *  2. Crypt Map OR-gates -> Hollow Pawn battle -> reload -> exit to Map (In Progress / Resume Fight) -> Trainer prefs untouched
 *  3. Seeded pre-checkmate Mirror Wraith -> mate move -> 3-pip update, toast, Cosmetic/Achievement unlock -> Settings Appearance + Achievements -> reload across Crypt & Trainer
 *  4. Save Backup: Export JSON -> reject malformed file -> import valid backup
 */

import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  APP_URL,
  FIXTURES_DIR,
  algToSq,
  assertNoHorizontalOverflow,
  attachRuntimeMonitors,
  loadFixtureJson,
  playBoardMove,
  seedStorageOnce,
  waitForAppHydrated,
  waitForJudgeReady
} from '../helpers.mjs';

test.describe('Chess Crypt Stateful Integration Flows', () => {
  test('1. Trainer: legal move persists cleanly across reload (F5)', async ({ page }) => {
    const monitors = await attachRuntimeMonitors(page);
    await seedStorageOnce(page, {
      chesscrypt_prefs_v1: {
        bossElo: 1000,
        sideMode: 'w',
        playerColor: 'w',
        deathMode: 'blunder',
        flaskCap: 3,
        locale: 'en'
      }
    });

    await page.goto(APP_URL);
    await waitForAppHydrated(page);
    await waitForJudgeReady(page);

    // Play 1. e4
    await expect(page.locator(`#boardMount .sb-sq[data-sq="${algToSq('e2')}"] .sb-piece[data-color="w"][data-type="p"]`)).toBeVisible();
    await playBoardMove(page, 'e2', 'e4');

    // Wait for Stockfish evaluation & active run persistence
    await page.waitForFunction(() => {
      const raw = localStorage.getItem('chesscrypt_active_run_v1');
      if (!raw) return false;
      try {
        const run = JSON.parse(raw);
        return Array.isArray(run.moves) && run.moves[0] === 'e2e4';
      } catch {
        return false;
      }
    }, { timeout: 25_000 });

    // Reload (F5) and assert e4 pawn is restored cleanly
    await page.reload();
    await waitForAppHydrated(page);

    await expect(page.locator(`#boardMount .sb-sq[data-sq="${algToSq('e4')}"] .sb-piece[data-color="w"][data-type="p"]`)).toBeVisible();
    await expect(page.locator(`#boardMount .sb-sq[data-sq="${algToSq('e2')}"] .sb-piece`)).toHaveCount(0);

    await assertNoHorizontalOverflow(page, 'Trainer reload');
    await monitors.assertClean();
  });

  test('2. Crypt Map & Battle: OR-gates, Hollow Pawn reload hydration, Resume Fight, and Trainer prefs isolation', async ({ page }) => {
    const monitors = await attachRuntimeMonitors(page);
    const sentinelPrefs = {
      bossElo: 1500,
      sideMode: 'w',
      playerColor: 'w',
      deathMode: 'checkmate',
      flaskCap: 3,
      foresightCap: 3,
      bossStagger: true,
      showThreat: true,
      locale: 'en'
    };

    await seedStorageOnce(page, {
      chesscrypt_prefs_v1: sentinelPrefs
    });

    await page.goto(APP_URL);
    await waitForAppHydrated(page);
    await waitForJudgeReady(page);

    const prefsBeforeCrypt = await page.evaluate(() => localStorage.getItem('chesscrypt_prefs_v1'));

    // Switch to The Crypt
    await page.locator('#modeTabCrypt').click();
    await expect(page.locator('html')).toHaveAttribute('data-mode', 'crypt');
    await expect(page.locator('#cryptShell')).toBeVisible();

    // Verify starting open vs locked OR-gate nodes
    await expect(page.locator('[data-node-id="hollow_pawn"]')).toHaveClass(/is-open/);
    await expect(page.locator('[data-node-id="crypt_knight"]')).toHaveClass(/is-open/);
    for (const lockedId of ['ashen_ambush', 'cathedral_bishop', 'iron_rook', 'choir_inquisitor', 'mirror_wraith']) {
      await expect(page.locator(`[data-node-id="${lockedId}"]`)).toHaveClass(/is-locked/);
    }

    // Locked OR-gate node cannot be entered
    await page.locator('[data-node-id="cathedral_bishop"]').click();
    await expect(page.locator('#cryptBriefingCard .cb-enter-btn')).toBeDisabled();

    // Enter Hollow Pawn fight
    await page.locator('[data-node-id="hollow_pawn"]').click();
    await page.locator('#btnCryptEnterFight').click();
    await expect(page.locator('html')).toHaveAttribute('data-crypt-view', 'battle');
    await expect(page.locator('#trainerStage')).toBeVisible();

    // Determine assigned color (Hollow Pawn is random side) and play a safe legal move
    const assignedColor = await page.evaluate(() => {
      const c = JSON.parse(localStorage.getItem('chesscrypt_campaign_v1') || '{}');
      return c?.activeCryptRun?.playerColor || 'w';
    });

    if (assignedColor === 'b') {
      // Wait for Hollow Pawn's Move 1 (from opening book) to land so it's Black's turn
      await page.waitForFunction(() => {
        const c = JSON.parse(localStorage.getItem('chesscrypt_campaign_v1') || '{}');
        return Array.isArray(c?.activeCryptRun?.moves) && c.activeCryptRun.moves.length >= 1;
      }, { timeout: 25_000 });
      await expect(page.locator('#turnStatus')).toContainText(/Your Turn/i);
      // 1... Nc6 (b8 -> c6) is 100% legal against any White opening move
      await playBoardMove(page, 'b8', 'c6');
    } else {
      await expect(page.locator('#turnStatus')).toContainText(/Your Turn/i);
      await playBoardMove(page, 'e2', 'e4');
    }

    const expectedMinPlies = assignedColor === 'b' ? 2 : 1;
    await page.waitForFunction((minPlies) => {
      const c = JSON.parse(localStorage.getItem('chesscrypt_campaign_v1') || '{}');
      return Array.isArray(c?.activeCryptRun?.moves) && c.activeCryptRun.moves.length >= minPlies;
    }, expectedMinPlies, { timeout: 25_000 });

    // Reload (F5) -> confirm boot.js synchronously pre-hydrated Crypt Battle BEFORE app.js ran
    await page.reload();
    const bootBattle = await page.evaluate(() => window.__bootPrehydration);
    expect(bootBattle, 'boot.js pre-hydration snapshot missing on Crypt Battle reload').not.toBeNull();
    expect(bootBattle.hydrating).toBe('true');
    expect(bootBattle.mode).toBe('crypt');
    expect(bootBattle.cryptView).toBe('battle');

    await expect(page.locator('html')).toHaveAttribute('data-mode', 'crypt');
    await expect(page.locator('html')).toHaveAttribute('data-crypt-view', 'battle');
    await waitForAppHydrated(page);
    await expect(page.locator('#trainerStage')).toBeVisible();

    // Exit to Crypt Map -> confirm In Progress, Resume Fight, & locked-in paused-run cb-rules-strip
    await page.locator('#btnCryptBackMap').click();
    await expect(page.locator('html')).toHaveAttribute('data-crypt-view', 'map');
    await expect(page.locator('[data-node-id="hollow_pawn"]')).toHaveClass(/is-active-run/);
    await expect(page.locator('#cryptBriefingCard .cb-status-pill')).toContainText(/In Progress/i);
    await expect(page.locator('#cryptBriefingCard .cb-enter-btn')).toContainText(/Resume Fight/i);
    await expect(page.locator('#cryptBriefingCard .cb-rules-strip')).toContainText(/1 Hourglass/i);

    // Unequip Hourglass on the map -> paused fight's cb-rules-strip must stay honest to locked loadout
    await page.locator('#cryptLoadoutBar .crypt-relic-slot.is-filled').first().click();
    await expect(page.locator('#cryptBriefingCard .cb-rules-strip')).toContainText(/1 Hourglass/i);

    // Switch back to Trainer -> assert chesscrypt_prefs_v1 completely untouched
    await page.locator('#modeTabTrainer').click();
    await expect(page.locator('html')).toHaveAttribute('data-mode', 'trainer');

    const prefsAfter = await page.evaluate(() => JSON.parse(localStorage.getItem('chesscrypt_prefs_v1') || '{}'));
    const prefsBeforeObj = JSON.parse(prefsBeforeCrypt || '{}');
    expect(prefsAfter.bossElo).toBe(prefsBeforeObj.bossElo);
    expect(prefsAfter.deathMode).toBe(prefsBeforeObj.deathMode);
    expect(prefsAfter.flaskCap).toBe(prefsBeforeObj.flaskCap);
    expect(prefsAfter.foresightCap).toBe(prefsBeforeObj.foresightCap);
    expect(prefsAfter.bossStagger).toBe(prefsBeforeObj.bossStagger);
    expect(prefsAfter.showThreat).toBe(prefsBeforeObj.showThreat);

    await assertNoHorizontalOverflow(page, 'Crypt -> Trainer isolation');
    await monitors.assertClean();
  });

  test('3. Late-sector checkmate, 3-pip & unlocks, Appearance slot picker, Achievements tab, and reload pre-hydration', async ({ page }) => {
    const monitors = await attachRuntimeMonitors(page);
    const fixture = loadFixtureJson('pre-mirror-wraith.json');
    const preMateCampaign = {
      ...fixture.keys.chesscrypt_campaign_v1,
      activeMode: 'crypt',
      activeCryptRun: {
        nodeId: 'mirror_wraith',
        sectorId: 'outer_nave',
        startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        // Scholar's Mate setup — White plays h5 -> f7 (Qxf7#) for immediate checkmate!
        moves: ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6'],
        playerColor: 'w',
        isShadowRematch: false,
        bossElo: 1200,
        bossStyle: 'schemer',
        cleanMoves: 3,
        noHitEligible: true,
        flasksLeft: 2,
        flasksSpent: 0,
        runFlaskCap: 2,
        foresightSpent: 0,
        foresightLeft: 1,
        foresightUnlockedFens: [],
        foresightActiveBanner: null,
        bossStaggerPly: null,
        bossStaggerPreWin: null,
        moveEvalLog: [],
        deepLostStreak: 0,
        bleedOutContinued: false,
        ironcladUsed: false,
        relicsUsed: 0,
        lastVitalityEval: { cp: 800, mate: 1 },
        loadout: ['hourglass', 'three_omens', 'seekers_lens'],
        outcomeRecorded: false,
        pausedOnMap: false
      }
    };

    await seedStorageOnce(page, {
      chesscrypt_campaign_v1: preMateCampaign
    });

    await page.goto(APP_URL);
    await waitForAppHydrated(page);
    await waitForJudgeReady(page);

    // Play mating move Qxf7# (h5 -> f7)
    await playBoardMove(page, 'h5', 'f7');

    // Verify Victory splash & unlock toast
    await expect(page.locator('#soulsOverlay')).toBeVisible();
    await expect(page.locator('#toastBanner')).toBeVisible();

    // Verify campaign persistence: 3-pip update (slain + pure), Cathedral Slate cosmetic, & Achievements
    const updatedCampaign = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('chesscrypt_campaign_v1') || '{}')
    );
    expect(updatedCampaign.nodeMastery.mirror_wraith.slain).toBe(true);
    expect(updatedCampaign.nodeMastery.mirror_wraith.pure).toBe(true);
    expect(updatedCampaign.nodeMastery.mirror_wraith.firstClearColor).toBe('w');
    expect(updatedCampaign.unlockedCosmetics).toContain('board_cathedral_slate');
    expect(updatedCampaign.unlockedCosmetics).toContain('pieces_ashen_iron');
    expect(updatedCampaign.unlockedBadges).toContain('mimic_defeated');
    expect(updatedCampaign.unlockedBadges).toContain('outer_nave_cleared');

    // Dismiss splash (respecting app.js's 320ms accidental-skip guard) and verify semantic #pmActions before returning to Map
    await expect(async () => {
      if (await page.locator('#soulsOverlay').isVisible()) {
        await page.locator('#soulsOverlay').click();
      }
      await expect(page.locator('#btnPmCryptMap')).toBeVisible({ timeout: 800 });
    }).toPass({ timeout: 8_000 });
    await expect(page.locator('#soulsOverlay')).toBeHidden();
    await expect(page.locator('#pmActions')).toHaveAttribute('data-btn-count', '3');
    await expect(page.locator('#pmActions')).toHaveClass(/has-crypt-map/);
    await page.locator('#btnPmCryptMap').click();
    await expect(page.locator('html')).toHaveAttribute('data-crypt-view', 'map');
    await expect(page.locator('[data-node-id="mirror_wraith"] .crypt-pip.pip-slain')).toHaveClass(/is-filled/);
    await expect(page.locator('[data-node-id="mirror_wraith"] .crypt-pip.pip-pure')).toHaveClass(/is-filled/);

    // Open tabbed #settingsModal -> check Achievements tab
    await page.locator('#btnSettings').click();
    await expect(page.locator('#settingsModal')).toBeVisible();

    await page.locator('#settingsTabAchievements').click();
    await expect(page.locator('#achievementsMount .ach-summary-count')).toHaveText('6/19');
    await expect(page.locator('#achievementsMount [data-badge-id="mimic_defeated"]')).toHaveClass(/is-earned/);
    await expect(page.locator('#achievementsMount [data-badge-id="outer_nave_cleared"]')).toHaveClass(/is-earned/);

    // Switch to Appearance tab -> equip board_cathedral_slate, pieces_ashen_iron, and gilded Board Backlight
    await page.locator('#settingsTabAppearance').click();

    await page.locator('#appearanceMount [data-appearance-slot="board"]').click();
    await expect(page.locator('#appearanceSubPopup')).toBeVisible();
    await page.locator('#appearanceSubPopupBody [data-cosmetic-id="board_cathedral_slate"]').click();
    await expect(page.locator('#appearanceSubPopupBody [data-cosmetic-id="board_cathedral_slate"]')).toHaveAttribute('aria-checked', 'true');
    await page.locator('#btnCloseAppearanceSubPopup').click();

    await page.locator('#appearanceMount [data-appearance-slot="pieces"]').click();
    await expect(page.locator('#appearanceSubPopup')).toBeVisible();
    await page.locator('#appearanceSubPopupBody [data-cosmetic-id="pieces_ashen_iron"]').click();
    await expect(page.locator('#appearanceSubPopupBody [data-cosmetic-id="pieces_ashen_iron"]')).toHaveAttribute('aria-checked', 'true');
    await page.locator('#btnCloseAppearanceSubPopup').click();

    await page.locator('#appearanceMount [data-appearance-slot="aura"]').click();
    await expect(page.locator('#appearanceSubPopup')).toBeVisible();
    await page.locator('#appearanceSubPopupBody [data-cosmetic-id="gilded"]').click();
    await expect(page.locator('#appearanceSubPopupBody [data-cosmetic-id="gilded"]')).toHaveAttribute('aria-checked', 'true');
    await page.locator('#btnCloseAppearanceSubPopup').click();

    await page.locator('#btnCloseSettings').click();

    // Confirm immediate <html> attributes
    await expect(page.locator('html')).toHaveAttribute('data-board-theme', 'board_cathedral_slate');
    await expect(page.locator('html')).toHaveAttribute('data-piece-finish', 'pieces_ashen_iron');
    await expect(page.locator('html')).toHaveAttribute('data-crest-tier', 'gilded');

    // Reload (F5) in Crypt mode -> confirm synchronous boot.js pre-hydration & persistence
    await page.reload();
    const bootCrypt = await page.evaluate(() => window.__bootPrehydration);
    expect(bootCrypt, 'boot.js pre-hydration snapshot missing on Crypt cosmetics reload').not.toBeNull();
    expect(bootCrypt.hydrating).toBe('true');
    expect(bootCrypt.mode).toBe('crypt');
    expect(bootCrypt.boardTheme).toBe('board_cathedral_slate');
    expect(bootCrypt.pieceFinish).toBe('pieces_ashen_iron');
    expect(bootCrypt.crestTier).toBe('gilded');

    await expect(page.locator('html')).toHaveAttribute('data-board-theme', 'board_cathedral_slate');
    await expect(page.locator('html')).toHaveAttribute('data-piece-finish', 'pieces_ashen_iron');
    await expect(page.locator('html')).toHaveAttribute('data-crest-tier', 'gilded');
    await waitForAppHydrated(page);

    // Switch to Trainer and reload -> confirm boot.js pre-hydration & persistence across both modes
    await page.locator('#modeTabTrainer').click();
    await expect(page.locator('html')).toHaveAttribute('data-mode', 'trainer');
    await page.reload();
    const bootTrainer = await page.evaluate(() => window.__bootPrehydration);
    expect(bootTrainer, 'boot.js pre-hydration snapshot missing on Trainer cosmetics reload').not.toBeNull();
    expect(bootTrainer.hydrating).toBe('true');
    expect(bootTrainer.mode).toBe('trainer');
    expect(bootTrainer.boardTheme).toBe('board_cathedral_slate');
    expect(bootTrainer.pieceFinish).toBe('pieces_ashen_iron');
    expect(bootTrainer.crestTier).toBe('gilded');

    await expect(page.locator('html')).toHaveAttribute('data-mode', 'trainer');
    await expect(page.locator('html')).toHaveAttribute('data-board-theme', 'board_cathedral_slate');
    await expect(page.locator('html')).toHaveAttribute('data-piece-finish', 'pieces_ashen_iron');
    await expect(page.locator('html')).toHaveAttribute('data-crest-tier', 'gilded');
    await waitForAppHydrated(page);

    await assertNoHorizontalOverflow(page, 'Post-cosmetics Trainer reload');
    await monitors.assertClean();
  });

  test('4. Save Backup: export JSON, reject malformed file preserving state, import valid fixture cleanly', async ({ page }) => {
    const monitors = await attachRuntimeMonitors(page);
    await seedStorageOnce(page, {
      chesscrypt_prefs_v1: {
        bossElo: 1200,
        sideMode: 'w',
        playerColor: 'w',
        locale: 'en'
      }
    });

    await page.goto(APP_URL);
    await waitForAppHydrated(page);

    // Open Settings -> System tab
    await page.locator('#btnSettings').click();
    await page.locator('#settingsTabSystem').click();

    // 1. Export JSON -> verify downloadable backup file
    const downloadPromise = page.waitForEvent('download');
    await page.locator('#btnExportSave').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^chesscrypt-save-\d{4}-\d{2}-\d{2}\.json$/);
    const dlPath = await download.path();
    const exportedJson = JSON.parse(readFileSync(dlPath, 'utf8'));
    expect(exportedJson.format).toBe('chesscrypt-save-backup');
    expect(exportedJson.schemaVersion).toBe(1);
    await expect(page.locator('#saveBackupStatus')).toHaveClass(/is-ok/);

    // 2. Reject malformed JSON -> shows error status & preserves existing storage untouched
    const beforeRaw = await page.evaluate(() => localStorage.getItem('chesscrypt_campaign_v1'));
    await page.locator('#inputImportSave').setInputFiles({
      name: 'corrupted.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{not valid json!!!')
    });
    await expect(page.locator('#saveBackupStatus')).toBeVisible();
    await expect(page.locator('#saveBackupStatus')).toHaveClass(/is-error/);
    const afterMalformedRaw = await page.evaluate(() => localStorage.getItem('chesscrypt_campaign_v1'));
    expect(afterMalformedRaw).toBe(beforeRaw);

    // 3. Import valid playtest fixture -> succeeds and updates campaign + cosmetics cleanly
    await page.locator('#inputImportSave').setInputFiles(
      resolve(FIXTURES_DIR, 'sector1-all-slain.json')
    );
    await expect(page.locator('#saveBackupStatus')).toHaveClass(/is-ok/);
    await expect(page.locator('html')).toHaveAttribute('data-board-theme', 'board_cathedral_slate');
    await expect(page.locator('html')).toHaveAttribute('data-piece-finish', 'pieces_ashen_iron');
    await expect(page.locator('html')).toHaveAttribute('data-crest-tier', 'gilded');

    const importedState = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('chesscrypt_campaign_v1') || '{}')
    );
    expect(importedState.nodeMastery.mirror_wraith.slain).toBe(true);
    expect(importedState.unlockedBadges).toContain('outer_nave_cleared');
    expect(importedState.flaskMaxCharges).toBe(2);

    // Existing Trainer prefs were preserved because fixture had null for Trainer keys
    const preservedPrefs = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('chesscrypt_prefs_v1') || '{}')
    );
    expect(preservedPrefs.bossElo).toBe(1200);

    await monitors.assertClean();
  });

  test('5. Endgame Campaign: Sectors I–IV switching, Sector IV Completion Crest (81 / 81), Phase 3B Fashion Souls & Abyssal backlight', async ({ page }) => {
    const monitors = await attachRuntimeMonitors(page);
    const endgameFixture = loadFixtureJson('campaign-endgame.json');

    await seedStorageOnce(page, {
      chesscrypt_campaign_v1: endgameFixture.keys.chesscrypt_campaign_v1
    });

    await page.goto(APP_URL);
    await waitForAppHydrated(page);

    // Boot pre-hydrates Abyssal Amethyst + Sovereign Gilt + Abyssal Backlight and opens Sector IV
    await expect(page.locator('html')).toHaveAttribute('data-mode', 'crypt');
    await expect(page.locator('html')).toHaveAttribute('data-board-theme', 'board_abyssal_amethyst');
    await expect(page.locator('html')).toHaveAttribute('data-piece-finish', 'pieces_sovereign_gilt');
    await expect(page.locator('html')).toHaveAttribute('data-crest-tier', 'abyssal');
    await expect(page.locator('#cryptShell')).toHaveAttribute('data-sector-theme', 'abyssal_sanctum');
    await expect(page.locator('#cryptSectorTeaser')).toHaveClass(/crypt-completion-crest/);
    await expect(page.locator('#cryptCampaignPips')).toHaveText('81 / 81');
    await expect(page.locator('.crypt-backdrop-art--abyssal_sanctum')).toBeVisible();

    // Switch through Sectors I -> II -> III -> IV via Sector Switcher and verify themes & nodes
    await page.locator('#cryptSectorSwitcher [data-sector-id="outer_nave"]').click();
    await expect(page.locator('#cryptShell')).toHaveAttribute('data-sector-theme', 'outer_nave');
    await expect(page.locator('[data-node-id="mirror_wraith"]')).toBeVisible();

    await page.locator('#cryptSectorSwitcher [data-sector-id="ossuary"]').click();
    await expect(page.locator('#cryptShell')).toHaveAttribute('data-sector-theme', 'ossuary');
    await expect(page.locator('.crypt-backdrop-art--ossuary')).toBeVisible();
    await expect(page.locator('[data-node-id="echo_of_bone"]')).toBeVisible();

    await page.locator('#cryptSectorSwitcher [data-sector-id="sunken_vault"]').click();
    await expect(page.locator('#cryptShell')).toHaveAttribute('data-sector-theme', 'sunken_vault');
    await expect(page.locator('.crypt-backdrop-art--sunken_vault')).toBeVisible();
    await expect(page.locator('[data-node-id="drowned_endgame"]')).toBeVisible();
    await expect(page.locator('[data-node-id="drowned_doppelganger"]')).toBeVisible();

    // Use unsealed teaser jump button to enter Sector IV
    await page.locator('#cryptSectorTeaser .crypt-teaser-jump-btn').click();
    await expect(page.locator('#cryptShell')).toHaveAttribute('data-sector-theme', 'abyssal_sanctum');
    await expect(page.locator('#cryptCampaignPips')).toHaveText('81 / 81');
    await expect(page.locator('[data-node-id="abyssal_sovereign"]')).toBeVisible();

    // Verify all 19 Achievements & quiet Cursed Victories counter
    await page.locator('#btnSettings').click();
    await page.locator('#settingsTabAchievements').click();
    await expect(page.locator('#achievementsMount .ach-summary-count')).toHaveText('19/19');
    await expect(page.locator('#achCursedWinsCount')).toHaveText('4');

    // Equip Sunken Verdigris + Verdigris Bronze + Abyssal Backlight -> reload -> confirm persistence
    await page.locator('#settingsTabAppearance').click();
    await page.locator('#appearanceMount [data-appearance-slot="board"]').click();
    await page.locator('#appearanceSubPopupBody [data-cosmetic-id="board_sunken_verdigris"]').click();
    await page.locator('#btnCloseAppearanceSubPopup').click();

    await page.locator('#appearanceMount [data-appearance-slot="pieces"]').click();
    await page.locator('#appearanceSubPopupBody [data-cosmetic-id="pieces_verdigris_bronze"]').click();
    await page.locator('#btnCloseAppearanceSubPopup').click();

    await page.locator('#appearanceMount [data-appearance-slot="aura"]').click();
    await expect(page.locator('#appearanceSubPopupBody [data-cosmetic-id="abyssal"]')).toHaveAttribute('aria-checked', 'true');
    await page.locator('#btnCloseAppearanceSubPopup').click();
    await page.locator('#btnCloseSettings').click();

    await page.reload();
    const bootSnap = await page.evaluate(() => window.__bootPrehydration);
    expect(bootSnap).not.toBeNull();
    expect(bootSnap.boardTheme).toBe('board_sunken_verdigris');
    expect(bootSnap.pieceFinish).toBe('pieces_verdigris_bronze');
    expect(bootSnap.crestTier).toBe('abyssal');
    await waitForAppHydrated(page);

    await assertNoHorizontalOverflow(page, 'Endgame Campaign reload');
    await monitors.assertClean();
  });
});
