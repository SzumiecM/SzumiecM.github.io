/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Tier 2 Playwright E2E Suite — Opening Grimoire of Stances & Wards (v3.1)
 *
 * Runs on Desktop (1280x800) and Mobile (390x844):
 *  1. Opens Grimoire from Crypt Map header, Boss Briefing Card chip, and Battle toolbar;
 *     switches all 3 tabs, steps Prev/Next to final tabia (gold + red arrows visible),
 *     verifies EN <-> PL live refresh, zero horizontal overflow, and zero console errors.
 *  2. Opens Grimoire during an active Crypt battle and confirms `Spar This in Trainer`
 *     is cleanly disabled with the helper guard note (zero Crypt run forfeit/mutation).
 *  3. Clicks `Spar This in Trainer` on a White scroll (`italian_stance`) and a Black
 *     scroll (`caro_kann`), verifying Crypt Battle -> Map -> Spar HUD sync, exact
 *     `startFen` + orientation, reload persistence, gold plan & red trap Move-1 banner
 *     feedback, `#btnGrimoireSparExit`, top-bar `Restart Fight` reset, and Settings reset.
 */

import { test, expect } from '@playwright/test';
import {
  APP_URL,
  assertNoHorizontalOverflow,
  attachRuntimeMonitors,
  loadFixtureJson,
  playBoardMove,
  seedStorageOnce,
  waitForAppHydrated
} from '../helpers.mjs';
import { importChesscrypt } from '../../tests/chesscrypt/_esm-loader.mjs';

const { START_FEN } = await importChesscrypt('chess.js');
const { GRIMOIRE_SCROLLS } = await importChesscrypt('data/grimoire.js');

const RAW_I18N_KEY_RE = /\b(?:grimoire|crypt|header|settings)\.[a-zA-Z0-9_]+/;
const FORBIDDEN_PL_QUEEN_RE = /królow[aąeęo]/i;

async function readBoardFenPlacement(page, boardSelector = '#boardMount') {
  return page.evaluate((sel) => {
    const grid = new Array(64).fill(null);
    for (const sqEl of document.querySelectorAll(`${sel} .sb-sq[data-sq]`)) {
      const sq = Number(sqEl.dataset.sq);
      const pEl = sqEl.querySelector('.sb-piece');
      if (pEl && sq >= 0 && sq < 64) {
        const ch = pEl.dataset.type || '';
        grid[sq] = pEl.dataset.color === 'w' ? ch.toUpperCase() : ch.toLowerCase();
      }
    }
    const ranks = [];
    for (let r = 0; r < 8; r++) {
      let row = '';
      let empty = 0;
      for (let c = 0; c < 8; c++) {
        const sym = grid[r * 8 + c];
        if (sym) {
          if (empty > 0) {
            row += String(empty);
            empty = 0;
          }
          row += sym;
        } else {
          empty++;
        }
      }
      if (empty > 0) row += String(empty);
      ranks.push(row);
    }
    return ranks.join('/');
  }, boardSelector);
}

async function readBoardTopLeftSq(page, boardSelector = '#boardMount') {
  return page.locator(`${boardSelector} .sb-sq`).first().getAttribute('data-sq');
}

test.describe('Opening Grimoire of Stances & Wards', () => {
  test('1. Map header, Briefing chip & Battle toolbar entry points, 3 tabs, Prev/Next arrows, EN/PL refresh & zero overflow', async ({ page }, testInfo) => {
    const monitors = await attachRuntimeMonitors(page);
    await seedStorageOnce(page, {
      chesscrypt_prefs_v1: {
        bossElo: 1000,
        sideMode: 'w',
        playerColor: 'w',
        deathMode: 'blunder',
        flaskCap: 3,
        locale: 'en'
      },
      chesscrypt_campaign_v1: {
        schemaVersion: 1,
        activeMode: 'crypt',
        lastSectorId: 'outer_nave',
        unlockedNodes: ['hollow_pawn', 'crypt_knight'],
        nodeMastery: {}
      }
    });

    await page.goto(APP_URL);
    await waitForAppHydrated(page);
    await expect(page.locator('html')).toHaveAttribute('data-mode', 'crypt');
    await expect(page.locator('#btnCryptMapGrimoire')).toHaveCount(0);
    await expect(page.locator('#btnGrimoire')).toBeVisible();

    // Open Grimoire from global top-bar toolbar while on Crypt Map
    await page.locator('#btnGrimoire').click();
    await expect(page.locator('#grimoireModal')).toBeVisible();
    await expect(page.locator('#grimoireUnlockedCount')).toHaveText('3/12');
    await expect(page.locator('#grimoireScrollName')).toHaveText('Italian Stance');
    await expect(page.locator('#grimoireBoardMount .sb-arrows g[data-arrow-kind="best"]')).toHaveCount(1);
    await expect(page.locator('#grimoireBoardMount .sb-arrows g[data-arrow-kind="punish"]')).toHaveCount(1);
    await expect(page.locator('#grimoireArrowLegend .grimoire-arrow-pill.is-plan')).toHaveText('Key Move: c3 · prepares d4');
    await expect(page.locator('#grimoireArrowLegend .grimoire-arrow-pill.is-trap')).toHaveText('Avoid: Ng5 · Qxg5 wins it');

    // Locked silhouettes in White tab show boss names and expose full hint via title tooltip
    const lockedChips = page.locator('#grimoireScrollStrip .grimoire-scroll-chip.is-locked');
    await expect(lockedChips).toHaveCount(3);
    await expect(page.locator('#grimoireScrollStrip')).toContainText('Relic Keeper');
    await expect(lockedChips.first()).toHaveAttribute('title', /Relic Keeper/);

    // Step Prev -> arrows hide, then Next -> final tabia step restores gold + red arrows
    const totalMoves = GRIMOIRE_SCROLLS.italian_stance.moves.length;
    await expect(page.locator('#grimoireViewer')).toHaveAttribute('data-step-index', String(totalMoves));
    await page.locator('#btnGrimoirePrev').click();
    await expect(page.locator('#grimoireViewer')).toHaveAttribute('data-step-index', String(totalMoves - 1));
    await expect(page.locator('#grimoireBoardMount .sb-arrows g')).toHaveCount(0);

    await page.locator('#btnGrimoireNext').click();
    await expect(page.locator('#grimoireViewer')).toHaveAttribute('data-step-index', String(totalMoves));
    await expect(page.locator('#grimoireBoardMount .sb-arrows g[data-arrow-kind="best"]')).toHaveCount(1);
    await expect(page.locator('#grimoireBoardMount .sb-arrows g[data-arrow-kind="punish"]')).toHaveCount(1);

    // Switch across all 3 category tabs (verifying roving keyboard ArrowRight preserves focus)
    await page.locator('#grimoireTabs [data-tab-id="white"]').focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#grimoireTabs [data-tab-id="black"]')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#grimoireTabs [data-tab-id="black"]')).toBeFocused();
    await expect(page.locator('#grimoireScrollName')).toHaveText('Caro-Kann Bulwark');
    expect(await readBoardTopLeftSq(page, '#grimoireBoardMount')).toBe('63');
    await expect(page.locator('#grimoireBoardMount .sb-arrows g[data-arrow-kind="best"]')).toHaveCount(1);
    await expect(page.locator('#grimoireBoardMount .sb-arrows g[data-arrow-kind="punish"]')).toHaveCount(1);

    await page.locator('#grimoireTabs [data-tab-id="wards"]').click();
    await expect(page.locator('#grimoireScrollName')).toHaveText('Early Queen Ward');
    expect(await readBoardTopLeftSq(page, '#grimoireBoardMount')).toBe('63');
    await expect(page.locator('#grimoireBoardMount .sb-arrows g[data-arrow-kind="best"]')).toHaveCount(1);
    await expect(page.locator('#grimoireBoardMount .sb-arrows g[data-arrow-kind="punish"]')).toHaveCount(1);
    await expect(page.locator('#grimoireArrowLegend .grimoire-arrow-pill.is-plan')).toHaveText('Key Move: Nf6 · blocks f7 mate');
    await expect(page.locator('#grimoireArrowLegend .grimoire-arrow-pill.is-trap')).toHaveText('Avoid: Bc5 · Qxf7# mate');

    // Check zero horizontal overflow inside modal, arrow legend pills & document
    const modalOverflow = await page.evaluate(() => {
      const body = document.querySelector('#grimoireModal .grimoire-modal-body');
      const legend = document.querySelector('#grimoireArrowLegend');
      const legendRect = legend ? legend.getBoundingClientRect() : null;
      const pillsOverflow = Array.from(document.querySelectorAll('#grimoireArrowLegend .grimoire-arrow-pill')).some((el) => {
        const r = el.getBoundingClientRect();
        return el.scrollWidth > el.clientWidth + 1 || (legendRect && r.right > legendRect.right + 1);
      });
      return {
        docScrollW: document.documentElement.scrollWidth,
        docClientW: document.documentElement.clientWidth,
        bodyScrollW: body ? body.scrollWidth : 0,
        bodyClientW: body ? body.clientWidth : 0,
        legendScrollW: legend ? legend.scrollWidth : 0,
        legendClientW: legend ? legend.clientWidth : 0,
        pillsOverflow
      };
    });
    expect(modalOverflow.docScrollW, `Document overflow with Grimoire open (${testInfo.project.name})`).toBeLessThanOrEqual(modalOverflow.docClientW);
    expect(modalOverflow.bodyScrollW, `Grimoire modal body overflow (${testInfo.project.name})`).toBeLessThanOrEqual(modalOverflow.bodyClientW + 1);
    expect(modalOverflow.legendScrollW, `Grimoire arrow legend overflow (${testInfo.project.name})`).toBeLessThanOrEqual(modalOverflow.legendClientW + 1);
    expect(modalOverflow.pillsOverflow, `Grimoire arrow pill overflow (${testInfo.project.name})`).toBe(false);

    await page.locator('#btnCloseGrimoire').click();
    await expect(page.locator('#grimoireModal')).toBeHidden();

    // Entry Point 2: Boss Briefing Card contextual chip opens directly to that scroll
    await page.locator('[data-node-id="crypt_knight"]').click();
    const chip = page.locator('#cryptBriefingCard .cb-grimoire-chip[data-scroll-id="ward_early_queen"]');
    await expect(chip).toBeVisible();
    await chip.click();
    await expect(page.locator('#grimoireModal')).toBeVisible();
    await expect(page.locator('#grimoireScrollName')).toHaveText('Early Queen Ward');
    await page.locator('#btnCloseGrimoireX').click();

    // Switch to Polish via Settings and confirm Grimoire refreshes in Polish cleanly
    await page.locator('#btnSettings').click();
    await page.locator('#languageControl [data-locale="pl"]').click();
    await page.locator('#btnCloseSettings').click();
    await expect(page.locator('#btnGrimoire')).toHaveAttribute('title', 'Grymuar Otwarć');

    // Entry Point 3: Battle toolbar icon in Trainer mode
    await page.locator('#modeTabTrainer').click();
    await expect(page.locator('#btnGrimoire')).toBeVisible();
    await page.locator('#btnGrimoire').click();
    await expect(page.locator('#grimoireModal')).toBeVisible();
    await expect(page.locator('#grimoireHeading')).toHaveText('Grymuar Postaw i Osłon');
    await expect(page.locator('#grimoireScrollName')).toHaveText('Osłona przed Hetmanem');
    await expect(page.locator('#grimoireArrowLegend .grimoire-arrow-pill.is-plan')).toHaveText('Kluczowy: Nf6 · blokuje mata f7');
    await expect(page.locator('#grimoireArrowLegend .grimoire-arrow-pill.is-trap')).toHaveText('Unikaj: Bc5 · Qxf7# to mat');
    await expect(page.locator('#btnGrimoireSpar')).toBeEnabled();

    const plLegendOverflow = await page.evaluate(() => {
      const body = document.querySelector('#grimoireModal .grimoire-modal-body');
      const legend = document.querySelector('#grimoireArrowLegend');
      return {
        bodyOverflow: body ? body.scrollWidth > body.clientWidth + 1 : false,
        legendOverflow: legend ? legend.scrollWidth > legend.clientWidth + 1 : false
      };
    });
    expect(plLegendOverflow.bodyOverflow, `PL Grimoire modal body overflow (${testInfo.project.name})`).toBe(false);
    expect(plLegendOverflow.legendOverflow, `PL Grimoire arrow legend overflow (${testInfo.project.name})`).toBe(false);

    const plText = await page.locator('#grimoireModal').innerText();
    expect(plText).not.toMatch(RAW_I18N_KEY_RE);
    expect(plText).not.toMatch(FORBIDDEN_PL_QUEEN_RE);

    await page.locator('#btnCloseGrimoire').click();
    await assertNoHorizontalOverflow(page, `Grimoire flow (${testInfo.project.name})`);
    await monitors.assertClean();
  });

  test('2. Active Crypt Battle: toolbar Grimoire opens read-only with Spar CTA disabled', async ({ page }, testInfo) => {
    const monitors = await attachRuntimeMonitors(page);
    const fixture = loadFixtureJson('mid-sector1-relics.json');
    const campaign = fixture.keys.chesscrypt_campaign_v1;

    await seedStorageOnce(page, {
      chesscrypt_campaign_v1: {
        ...campaign,
        activeMode: 'crypt',
        activeCryptRun: {
          nodeId: 'hollow_pawn',
          sectorId: 'outer_nave',
          startFen: START_FEN,
          moves: ['e2e4', 'e7e5'],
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
          moveEvalLog: [],
          deepLostStreak: 0,
          bleedOutContinued: false,
          ironcladUsed: false,
          relicsUsed: 0,
          loadout: ['hourglass', 'ironclad_seal', null],
          outcomeRecorded: false,
          pausedOnMap: false
        }
      }
    });

    await page.goto(APP_URL);
    await waitForAppHydrated(page);
    await expect(page.locator('html')).toHaveAttribute('data-mode', 'crypt');
    await expect(page.locator('html')).toHaveAttribute('data-crypt-view', 'battle');
    await expect(page.locator('#btnGrimoire')).toBeVisible();

    await page.locator('#btnGrimoire').click();
    await expect(page.locator('#grimoireModal')).toBeVisible();
    await expect(page.locator('#btnGrimoireSpar')).toBeDisabled();
    await expect(page.locator('#grimoireGuardNote')).toBeVisible();
    await expect(page.locator('#grimoireGuardNote')).toContainText('Finish or leave the Crypt fight');

    await page.locator('#btnCloseGrimoire').click();
    await expect(page.locator('#grimoireModal')).toBeHidden();

    // Crypt battle remains intact with NO-HIT preserved
    await expect(page.locator('html')).toHaveAttribute('data-crypt-view', 'battle');
    await expect(page.locator('#noHitBadge')).toBeVisible();
    await assertNoHorizontalOverflow(page, `Crypt Battle Grimoire (${testInfo.project.name})`);
    await monitors.assertClean();
  });

  test('3. Spar This in Trainer: White (italian_stance) & Black (caro_kann) load exact startFen, survive reload, and reset cleanly', async ({ page }, testInfo) => {
    const monitors = await attachRuntimeMonitors(page);
    await seedStorageOnce(page, {
      chesscrypt_prefs_v1: {
        bossElo: 1000,
        sideMode: 'w',
        playerColor: 'w',
        deathMode: 'blunder',
        flaskCap: 3,
        locale: 'en'
      },
      chesscrypt_campaign_v1: {
        schemaVersion: 1,
        activeMode: 'crypt',
        lastSectorId: 'outer_nave',
        unlockedNodes: ['hollow_pawn', 'crypt_knight'],
        nodeMastery: {}
      }
    });

    await page.goto(APP_URL);
    await waitForAppHydrated(page);

    // 0) Launch a Crypt Battle first, return to Map, then launch Spar in Trainer
    //    to verify Trainer HUD resets cleanly (e.g. #matchModeTag is visible with Souls)
    await page.locator('#cryptBriefingCard .cb-enter-btn').click();
    await expect(page.locator('html')).toHaveAttribute('data-crypt-view', 'battle');
    await page.locator('#btnCryptBackMap').click();
    await expect(page.locator('html')).toHaveAttribute('data-crypt-view', 'map');

    // 1) Spar White scroll (italian_stance) from Crypt Map via global top-bar Grimoire
    await page.locator('#btnGrimoire').click();
    await expect(page.locator('#grimoireScrollName')).toHaveText('Italian Stance');
    await expect(page.locator('#btnGrimoireSpar')).toBeEnabled();
    await page.locator('#btnGrimoireSpar').click();

    await expect(page.locator('#grimoireModal')).toBeHidden();
    await expect(page.locator('html')).toHaveAttribute('data-mode', 'trainer');
    await expect(page.locator('#matchModeTag')).toBeVisible();
    await expect(page.locator('#matchModeTag')).toContainText('Souls');

    const italianPlacement = GRIMOIRE_SCROLLS.italian_stance.startFen.split(' ')[0];
    expect(await readBoardFenPlacement(page)).toBe(italianPlacement);
    expect(await readBoardTopLeftSq(page)).toBe('0');

    // Compact Sparring Banner shows scroll name + goal text (zero board arrows) and re-opens Grimoire on that scroll
    await expect(page.locator('#grimoireSparBanner')).toBeVisible();
    await expect(page.locator('#grimoireSparName')).toHaveText('Italian Stance');
    await expect(page.locator('#grimoireSparGoal')).toHaveText(GRIMOIRE_SCROLLS.italian_stance.goal.en);
    await expect(page.locator('#boardMount .sb-arrows g')).toHaveCount(0);
    await page.locator('#btnGrimoireSparOpen').click();
    await expect(page.locator('#grimoireModal')).toBeVisible();
    await expect(page.locator('#grimoireScrollName')).toHaveText('Italian Stance');
    await page.locator('#btnCloseGrimoire').click();
    await expect(page.locator('#grimoireModal')).toBeHidden();

    // Verify persistence payload & reload survival
    const savedItalian = await page.evaluate(() => JSON.parse(localStorage.getItem('chesscrypt_active_run_v1') || 'null'));
    expect(savedItalian?.trainerStartFen).toBe(GRIMOIRE_SCROLLS.italian_stance.startFen);
    expect(savedItalian?.trainerScrollId).toBe('italian_stance');

    await page.reload();
    await waitForAppHydrated(page);
    await expect(page.locator('html')).toHaveAttribute('data-mode', 'trainer');
    expect(await readBoardFenPlacement(page)).toBe(italianPlacement);
    expect(await readBoardTopLeftSq(page)).toBe('0');
    await expect(page.locator('#grimoireSparBanner')).toBeVisible();
    await expect(page.locator('#grimoireSparName')).toHaveText('Italian Stance');

    // Playing the gold key move (c2 -> c3) transforms the in-dock sparring banner into a brief key-move feedback pill
    await playBoardMove(page, 'c2', 'c3');
    await expect(page.locator('#grimoireSparBanner')).toBeVisible();
    await expect(page.locator('#grimoireSparBanner')).toHaveClass(/is-feedback-plan/);
    await expect(page.locator('#grimoireSparGoal')).toContainText('Italian Stance: c3');

    // Top-bar Restart Fight reverts Trainer cleanly back to a normal standard match (START_FEN)
    await page.locator('#btnRestart').click();
    const startPlacement = START_FEN.split(' ')[0];
    expect(await readBoardFenPlacement(page)).toBe(startPlacement);
    await expect(page.locator('#grimoireSparBanner')).toBeHidden();
    expect(await page.evaluate(() => localStorage.getItem('chesscrypt_active_run_v1'))).toBeNull();

    // 2) Spar Black scroll (caro_kann) from Trainer toolbar Grimoire
    await page.locator('#btnGrimoire').click();
    await page.locator('#grimoireTabs [data-tab-id="black"]').click();
    await expect(page.locator('#grimoireScrollName')).toHaveText('Caro-Kann Bulwark');
    await page.locator('#btnGrimoireSpar').click();

    const caroPlacement = GRIMOIRE_SCROLLS.caro_kann.startFen.split(' ')[0];
    expect(await readBoardFenPlacement(page)).toBe(caroPlacement);
    expect(await readBoardTopLeftSq(page)).toBe('63');
    await expect(page.locator('#grimoireSparBanner')).toBeVisible();
    await expect(page.locator('#grimoireSparName')).toHaveText('Caro-Kann Bulwark');

    await page.reload();
    await waitForAppHydrated(page);
    expect(await readBoardFenPlacement(page)).toBe(caroPlacement);
    expect(await readBoardTopLeftSq(page)).toBe('63');
    await expect(page.locator('#grimoireSparBanner')).toBeVisible();

    // Clicking the dedicated Exit (✕) button on the Spar banner exits cleanly to START_FEN
    await page.locator('#btnGrimoireSparExit').click();
    expect(await readBoardFenPlacement(page)).toBe(startPlacement);
    await expect(page.locator('#grimoireSparBanner')).toBeHidden();
    expect(await page.evaluate(() => localStorage.getItem('chesscrypt_active_run_v1'))).toBeNull();

    // 3) Re-spar caro_kann, play the red trap move (e7 -> e6) for crimson feedback,
    //    then re-click the already-selected side in Settings to verify clean reset to START_FEN
    await page.locator('#btnGrimoire').click();
    await page.locator('#grimoireTabs [data-tab-id="black"]').click();
    await page.locator('#btnGrimoireSpar').click();
    expect(await readBoardFenPlacement(page)).toBe(caroPlacement);

    await playBoardMove(page, 'e7', 'e6');
    await expect(page.locator('#grimoireSparBanner')).toBeVisible();
    await expect(page.locator('#grimoireSparBanner')).toHaveClass(/is-feedback-trap/);
    await expect(page.locator('#grimoireSparGoal')).toContainText('Caro-Kann Bulwark: e6');

    await page.locator('#btnSettings').click();
    await page.locator('#sideModeControl [data-side="w"]').click();
    await page.locator('#btnCloseSettings').click();
    await expect(page.locator('#settingsModal')).toBeHidden();

    await expect.poll(() => readBoardFenPlacement(page)).toBe(startPlacement);
    await expect(page.locator('#grimoireSparBanner')).toBeHidden();
    await expect.poll(() =>
      page.evaluate(() => localStorage.getItem('chesscrypt_active_run_v1'))
    ).toBeNull();

    // Crypt progression only recorded the 1 voluntary Crypt launch attempt (zero mutation from sparring)
    const campaignAfter = await page.evaluate(() => JSON.parse(localStorage.getItem('chesscrypt_campaign_v1') || '{}'));
    expect(campaignAfter.nodeMastery?.hollow_pawn?.attempts).toBe(1);
    expect(campaignAfter.nodeMastery?.hollow_pawn?.slain).toBeFalsy();

    await assertNoHorizontalOverflow(page, `Grimoire Spar (${testInfo.project.name})`);
    await monitors.assertClean();
  });
});
