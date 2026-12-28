/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Tier 2 Playwright E2E Suite — Interactive First-Time Onboarding Tutorial (v3.2)
 *
 * Runs across Desktop (1280x800), iPhone (390x844), Small Android (360x640),
 * and Short Mobile (375x667):
 *  1. Virgin browser visit (empty localStorage) auto-opens `#tutorialModal` on the
 *     deliberate Welcome lead-in (zero console/CSP errors, zero horizontal OR vertical
 *     overflow/scrolling across all 4 viewports).
 *  2. Full interactive 4-step playthrough:
 *     - Step 1 (Welcome): clear tutorial framing -> click `Start Tutorial ›`.
 *     - Step 2 (Blunders & Hourglasses): animated crimson guide arrow `d1->d5` ->
 *       player deliberately plays `Qd5??` (wrong move nudges gently) -> authentic
 *       `YOU FELL` splash -> compact real Post-Mortem panel (`Show better move` /
 *       `Before` shows animated gold `a1->c1` guide, `Nxd5!` shows capture,
 *       `Rollback (1)` never clipped) -> Hourglass ticks `1->0`, animated gold
 *       `a1->c1` guide, drag-outside-modal does NOT close dialog, wrong move
 *       nudges gently -> play `Rc1` (`a1->c1`) -> saved (zero red target ring) + `Next ›`.
 *     - Step 3 (Stagger & Riposte): `Back` preserves completed Step 2 -> real
 *       `.stagger-banner` + animated gold capture guide `f3->e5` -> optional
 *       `Foresight` -> wrong move nudges -> drag `Nxe5` (`f3->e5`) -> `.riposte-banner`
 *       + `Next ›` enabled.
 *     - Step 4 (Finale): flat Vitality strip + parallel equal-weight `Enter The Crypt`
 *       & `Start in Trainer` launch buttons -> `Enter The Crypt` lands on Crypt Map
 *       Sector I (`hollow_pawn`).
 *  3. Reloading page does NOT re-open the tutorial.
 *  4. Returning/seeded players never auto-open; replay from `?` & Settings -> System,
 *     live `EN <-> PL` toggle (zero `Królowa` or raw i18n keys), `Skip`, `Escape`,
 *     and Step 4 `Start in Trainer` CTA.
 */

import { test, expect } from '@playwright/test';
import {
  APP_URL,
  algToSq,
  assertNoHorizontalOverflow,
  attachRuntimeMonitors,
  seedStorageOnce,
  waitForAppHydrated
} from '../helpers.mjs';

const RAW_I18N_KEY_RE = /\b(?:tutorial|help|crypt|header|settings)\.[a-zA-Z0-9_]+/;
const FORBIDDEN_PL_QUEEN_RE = /królow[aąeęo]/i;

async function playTutorialMove(page, fromAlg, toAlg) {
  const fromSq = algToSq(fromAlg);
  const toSq = algToSq(toAlg);
  await page.locator(`#tutorialBoardMount .sb-sq[data-sq="${fromSq}"]`).click();
  await page.locator(`#tutorialBoardMount .sb-sq[data-sq="${toSq}"]`).click();
}

async function dragTutorialMove(page, fromAlg, toAlg) {
  const fromBox = await page.locator(`#tutorialBoardMount .sb-sq[data-sq="${algToSq(fromAlg)}"]`).boundingBox();
  const toBox = await page.locator(`#tutorialBoardMount .sb-sq[data-sq="${algToSq(toAlg)}"]`).boundingBox();
  await page.mouse.move(fromBox.x + fromBox.width / 2, fromBox.y + fromBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(toBox.x + toBox.width / 2, toBox.y + toBox.height / 2, { steps: 6 });
  await page.mouse.up();
}

async function assertDialogNoHorizontalOverflow(page, label = '') {
  await assertNoHorizontalOverflow(page, label);
  const modalOverflow = await page.evaluate(() => {
    const body = document.getElementById('tutorialBody');
    const card = document.querySelector('#tutorialModal .modal-card');
    return {
      bodyScrollW: body ? body.scrollWidth : 0,
      bodyClientW: body ? body.clientWidth : 0,
      bodyScrollH: body ? body.scrollHeight : 0,
      bodyClientH: body ? body.clientHeight : 0,
      cardRect: card ? card.getBoundingClientRect().toJSON() : null,
      vw: window.innerWidth,
      vh: window.innerHeight
    };
  });
  expect(
    modalOverflow.bodyScrollW,
    `Tutorial modal body horizontal overflow (${label}): ${modalOverflow.bodyScrollW} > ${modalOverflow.bodyClientW}`
  ).toBeLessThanOrEqual(modalOverflow.bodyClientW + 1);
  expect(
    modalOverflow.bodyScrollH,
    `Tutorial modal body vertical scroll (${label}): ${modalOverflow.bodyScrollH} > ${modalOverflow.bodyClientH}`
  ).toBeLessThanOrEqual(modalOverflow.bodyClientH + 2);
  if (modalOverflow.cardRect) {
    expect(
      modalOverflow.cardRect.right,
      `Tutorial modal card clipped past right viewport edge (${label}): ${modalOverflow.cardRect.right} > ${modalOverflow.vw}`
    ).toBeLessThanOrEqual(modalOverflow.vw + 1);
    expect(
      modalOverflow.cardRect.bottom,
      `Tutorial modal card clipped past bottom viewport edge (${label}): ${modalOverflow.cardRect.bottom} > ${modalOverflow.vh}`
    ).toBeLessThanOrEqual(modalOverflow.vh + 1);
  }
}

test.describe('Interactive First-Time Onboarding Tutorial (v3.2)', () => {
  test('1. Virgin visit opens Welcome lead-in, deliberate 4-step playthrough to Crypt Sector I, and no re-open on reload', async ({ page }, testInfo) => {
    const monitors = await attachRuntimeMonitors(page);

    // Ensure completely virgin localStorage on first navigation (cleared only once)
    await page.addInitScript(() => {
      if (sessionStorage.getItem('__e2e_virgin_cleared')) return;
      sessionStorage.setItem('__e2e_virgin_cleared', '1');
      localStorage.clear();
    });

    await page.goto(APP_URL);
    await waitForAppHydrated(page);

    const dialog = page.locator('#tutorialModal');
    const body = page.locator('#tutorialBody');

    // Step 1 (Welcome Lead-in): unmistakably framed as a tutorial
    await expect(dialog).toBeVisible();
    await expect(body).toHaveAttribute('data-step-index', '0');
    await expect(body).toHaveAttribute('data-step-id', 'welcome');
    await expect(page.locator('#tutorialStepCounter')).toContainText('Tutorial · 1 / 4');
    await expect(page.locator('#tutorialStaticStage .tutorial-welcome')).toBeVisible();
    await expect(page.locator('#btnTutorialNext')).toBeEnabled();
    await expect(page.locator('#btnTutorialNext')).toContainText('Start Tutorial');
    await assertDialogNoHorizontalOverflow(page, `Step 1 Welcome (${testInfo.project.name})`);

    // Deliberately start the interactive tutorial -> Step 2A (prompt_blunder)
    await page.locator('#btnTutorialNext').click();
    await expect(body).toHaveAttribute('data-step-index', '1');
    await expect(body).toHaveAttribute('data-step-phase', 'prompt_blunder');
    await expect(page.locator('#tutorialHourglassPill')).toHaveAttribute('data-charges', '1');
    await expect(page.locator('#tutorialBoardStage .tutorial-board-frame')).toHaveClass(/is-blunder-prompt/);
    await expect(page.locator('#tutorialGuideSvg')).toBeVisible();
    await expect(page.locator('#tutorialGuideSvg')).toHaveAttribute('data-guide-kind', 'crimson');
    await expect(page.locator('#tutorialGuideBeadLayer')).toBeVisible();
    await expect(page.locator('#tutorialGuideSvg .tg-origin-ring')).toHaveCount(1);
    await expect(page.locator('#tutorialInteractivePanel button')).toHaveCount(0);
    await expect(page.locator('#btnTutorialNext')).toBeDisabled();
    await assertDialogNoHorizontalOverflow(page, `Step 2A Prompt Blunder (${testInfo.project.name})`);

    // Board size floor & touch drag support (touch-action: none matches main game board)
    const boardBox = await page.locator('#tutorialBoardMount').boundingBox();
    expect(boardBox.width, `Tutorial board too small on ${testInfo.project.name}`).toBeGreaterThanOrEqual(270);
    await expect(page.locator('#tutorialBoardMount')).toHaveCSS('touch-action', 'none');

    // Non-blunder move (a2 -> a3) nudges player to play the demo blunder Qd5??
    await playTutorialMove(page, 'a2', 'a3');
    await expect(body).toHaveAttribute('data-step-phase', 'prompt_blunder');
    await expect(page.locator('#tutorialFeedback')).toHaveAttribute('data-tone', 'nudge');

    // Player deliberately plays Qd5?? (d1 -> d5) -> authentic YOU FELL blunder splash -> dismiss -> Post-Mortem
    await playTutorialMove(page, 'd1', 'd5');
    await expect(body).toHaveAttribute('data-step-phase', 'blunder_splash');
    await expect(page.locator('#tutorialBlunderSplash')).toBeVisible();
    await expect(page.locator('#tutorialSplashTitle')).toHaveText('YOU FELL');
    await page.locator('#tutorialBlunderSplash').click();
    await expect(page.locator('#tutorialBlunderSplash')).toBeHidden();

    await expect(body).toHaveAttribute('data-step-phase', 'blunder_shown');
    await expect(page.locator('#tutorialStatusPill')).toHaveAttribute('data-tone', 'crimson');
    await expect(page.locator('#tutorialStatusPill')).toContainText('YOU FELL');
    await expect(page.locator('#tutorialPmPanel')).toBeVisible();
    await expect(page.locator('#tutorialBoardStage .tutorial-board-frame')).not.toHaveClass(/is-interactive/);
    // Post-Mortem summary is non-interactive: static SoulsBoard punish arrow, NO pulsing guide overlay
    await expect(page.locator('#tutorialGuideSvg')).toBeHidden();
    await expect(page.locator('#tutorialGuideBeadLayer')).toBeHidden();
    await expect(page.locator('#tutorialBoardMount .sb-arrows g[data-arrow-kind="punish"]')).toHaveCount(1);
    await expect(page.locator('#btnTutorialPmBest')).toBeVisible();
    await expect(page.locator('#btnTutorialRewind')).toBeVisible();
    await expect(page.locator('#btnTutorialNext')).toBeDisabled();
    await assertDialogNoHorizontalOverflow(page, `Step 2C Post-Mortem (${testInfo.project.name})`);

    // Inspect the better move inside the real compact Post-Mortem panel (static gold arrow, NO pulsing guide)
    await page.locator('#btnTutorialPmBest').click();
    await expect(page.locator('#btnTutorialPmBefore')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#tutorialGuideSvg')).toBeHidden();
    await expect(page.locator('#tutorialBoardMount .sb-arrows g[data-arrow-kind="best"]')).toHaveCount(1);

    // Step forward to Nxd5! chip to see the capture, then Rollback (1)
    await page.locator('#btnTutorialPmPunish').click();
    await expect(page.locator('#btnTutorialPmPunish')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#tutorialGuideSvg')).toBeHidden();
    await expect(page.locator('#tutorialBoardMount .sb-arrows g')).toHaveCount(0);

    // Verify Rollback button is never clipped on mobile or desktop
    const rewindMetrics = await page.locator('#btnTutorialRewind').evaluate((el) => ({
      scrollW: el.scrollWidth,
      clientW: el.clientWidth,
      rectW: el.getBoundingClientRect().width
    }));
    expect(rewindMetrics.scrollW, 'Rollback button text clipped').toBeLessThanOrEqual(rewindMetrics.clientW + 1);
    expect(rewindMetrics.rectW, 'Rollback button squashed too narrow').toBeGreaterThanOrEqual(92);

    // Step 2C -> 2D: Click Rollback (1) -> animated gold guide arrow a1 -> c1
    await page.locator('#btnTutorialRewind').click();
    await expect(body).toHaveAttribute('data-step-phase', 'rewound');
    await expect(page.locator('#tutorialHourglassPill')).toHaveAttribute('data-charges', '0');
    await expect(page.locator('#tutorialBoardStage .tutorial-board-frame')).toHaveClass(/is-interactive/);
    await expect(page.locator('#tutorialInteractivePanel button')).toHaveCount(0);
    await expect(page.locator('#tutorialGuideSvg')).toBeVisible();
    await expect(page.locator('#tutorialGuideSvg')).toHaveAttribute('data-guide-kind', 'gold');
    await expect(page.locator('#btnTutorialNext')).toBeDisabled();
    await assertDialogNoHorizontalOverflow(page, `Step 2D Rewound (${testInfo.project.name})`);

    // Wrong legal move (a2 -> a3) triggers gentle nudge without locking board
    await playTutorialMove(page, 'a2', 'a3');
    await expect(body).toHaveAttribute('data-step-phase', 'rewound');
    await expect(page.locator('#tutorialFeedback')).toHaveAttribute('data-tone', 'nudge');
    await expect(page.locator('#btnTutorialNext')).toBeDisabled();

    // Dragging starting on the interactive board and releasing outside the modal must NOT close it
    const a1Box = await page.locator(`#tutorialBoardMount .sb-sq[data-sq="${algToSq('a1')}"]`).boundingBox();
    await page.mouse.move(a1Box.x + a1Box.width / 2, a1Box.y + a1Box.height / 2);
    await page.mouse.down();
    await page.mouse.move(2, 2);
    await page.mouse.up();
    await expect(dialog).toBeVisible();

    // Play the gold move Rc1 (a1 -> c1)
    await playTutorialMove(page, 'a1', 'c1');
    await expect(body).toHaveAttribute('data-step-phase', 'completed');
    await expect(page.locator('#tutorialFeedback')).toHaveAttribute('data-tone', 'success');
    await expect(page.locator('#tutorialGuideSvg')).toBeHidden();
    await expect(page.locator('#tutorialBoardMount .sb-hl-target')).toHaveCount(0);
    await expect(page.locator('#btnTutorialNext')).toBeEnabled();
    await assertDialogNoHorizontalOverflow(page, `Step 2E Saved (${testInfo.project.name})`);

    // Advance to Step 3 — Boss Stagger intro beat (beforeStaggerFen -> 700ms -> c6->e5 stagger)
    await page.locator('#btnTutorialNext').click();
    await expect(body).toHaveAttribute('data-step-index', '2');
    await expect(body).toHaveAttribute('data-step-phase', 'stagger_active');

    // Back navigation to Step 2 preserves completed state, then forward back to Step 3
    await page.locator('#btnTutorialBack').click();
    await expect(body).toHaveAttribute('data-step-index', '1');
    await expect(body).toHaveAttribute('data-step-phase', 'completed');
    await expect(page.locator('#btnTutorialNext')).toBeEnabled();
    await page.locator('#btnTutorialNext').click();
    await expect(body).toHaveAttribute('data-step-index', '2');
    await expect(body).toHaveAttribute('data-step-phase', 'stagger_active');

    await expect(page.locator('#tutorialStatusPill')).toHaveAttribute('data-tone', 'stagger');
    await expect(page.locator('#tutorialStaggerBanner')).toBeVisible();
    // Stagger must NOT disclose the specific hanging piece before Foresight is clicked
    const preForesightPanel = await page.locator('#tutorialInteractivePanel').innerText();
    expect(preForesightPanel).not.toMatch(/\be5\b|knight|skoczk/i);
    await expect(page.locator('#tutorialGuideSvg')).toBeVisible();
    await expect(page.locator('#tutorialGuideSvg')).toHaveAttribute('data-guide-kind', 'gold');
    await expect(page.locator('#tutorialGuideBeadLayer')).toBeVisible();
    await expect(page.locator('#tutorialGuideSvg .tg-target-ring.is-capture')).toHaveCount(1);
    await expect(page.locator('#btnTutorialNext')).toBeDisabled();

    // Click optional Foresight -> reveals principle callout (discloses e5 Knight) & keeps guide active
    await page.locator('#btnTutorialForesight').click();
    await expect(page.locator('#tutorialForesightPill')).toBeVisible();
    await expect(page.locator('#tutorialForesightPill')).toContainText('e5');
    await expect(page.locator('#tutorialGuideSvg')).toBeVisible();
    await assertDialogNoHorizontalOverflow(page, `Step 3A Foresight (${testInfo.project.name})`);

    // Wrong move (a2 -> a3) resets gently and shows nudge
    await playTutorialMove(page, 'a2', 'a3');
    await expect(body).toHaveAttribute('data-step-phase', 'stagger_active');
    await expect(page.locator('#tutorialFeedback')).toHaveAttribute('data-tone', 'nudge');

    // Drag winning Riposte Nxe5 (f3 -> e5) directly on the board
    await dragTutorialMove(page, 'f3', 'e5');
    await expect(body).toHaveAttribute('data-step-phase', 'riposte_landed');
    await expect(page.locator('#tutorialStatusPill')).toHaveAttribute('data-tone', 'riposte');
    await expect(page.locator('#tutorialGuideSvg')).toBeHidden();
    await expect(page.locator('#btnTutorialNext')).toBeEnabled();
    await assertDialogNoHorizontalOverflow(page, `Step 3B Riposte (${testInfo.project.name})`);

    // Advance to Step 4 — Vitality strip + direct Mode Launch buttons (zero fake cards)
    await page.locator('#btnTutorialNext').click();
    await expect(body).toHaveAttribute('data-step-index', '3');
    await expect(body).toHaveAttribute('data-step-id', 'choose_path');
    await expect(page.locator('#tutorialBoardStage')).toBeHidden();
    await expect(page.locator('#tutorialStaticStage .tutorial-vitality-strip')).toBeVisible();
    await expect(page.locator('#btnTutorialNext')).toBeHidden();
    await expect(page.locator('#btnTutorialStartTrainer')).toBeVisible();
    await expect(page.locator('#btnTutorialEnterCrypt')).toBeVisible();
    // Trainer must appear before (above on mobile / left on desktop) The Crypt
    const trainerOrderOk = await page.evaluate(() => {
      const tr = document.getElementById('btnTutorialStartTrainer')?.getBoundingClientRect();
      const cr = document.getElementById('btnTutorialEnterCrypt')?.getBoundingClientRect();
      return Boolean(tr && cr && (tr.top < cr.top || (Math.abs(tr.top - cr.top) <= 2 && tr.left < cr.left)));
    });
    expect(trainerOrderOk, 'Trainer button should precede Crypt button').toBe(true);
    await assertDialogNoHorizontalOverflow(page, `Step 4 Finale (${testInfo.project.name})`);

    // No dirty background Trainer run should have been saved while tutorial was open
    const activeRunBeforeCrypt = await page.evaluate(() => localStorage.getItem('chesscrypt_active_run_v1'));
    expect(activeRunBeforeCrypt).toBeNull();

    // Launch into The Crypt (Sector I focused on hollow_pawn)
    await page.locator('#btnTutorialEnterCrypt').click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('html')).toHaveAttribute('data-mode', 'crypt');
    await expect(page.locator('html')).toHaveAttribute('data-crypt-view', 'map');
    await expect(page.locator('#cryptShell .crypt-node.is-selected')).toHaveAttribute('data-node-id', 'hollow_pawn');

    // Verify tutorialSeen persisted in chesscrypt_prefs_v1
    const savedPrefs = await page.evaluate(() => JSON.parse(localStorage.getItem('chesscrypt_prefs_v1') || '{}'));
    expect(savedPrefs.tutorialSeen).toBe(true);

    // Reloading page must NOT re-open tutorial
    await page.reload();
    await waitForAppHydrated(page);
    await expect(dialog).toBeHidden();

    await monitors.assertClean();
  });

  test('2. Returning/seeded players never auto-open; replay from ? & Settings, live EN <-> PL toggle, Skip, Escape & Start in Trainer', async ({ page }, testInfo) => {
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

    const dialog = page.locator('#tutorialModal');
    // Seeded/returning player must NOT be ambushed by tutorial auto-open
    await expect(dialog).toBeHidden();

    // Open How to Play (?) -> click Replay Interactive Tutorial button
    await page.locator('#btnHelp').click();
    await expect(page.locator('#helpModal')).toBeVisible();
    await expect(page.locator('#btnHelpOpenTutorial')).toBeVisible();
    await page.locator('#btnHelpOpenTutorial').click();

    await expect(page.locator('#helpModal')).toBeHidden();
    await expect(dialog).toBeVisible();
    await expect(page.locator('#tutorialBody')).toHaveAttribute('data-step-index', '0');

    // Live EN -> PL toggle inside tutorial header refreshes copy cleanly on Welcome + Blunder step
    await page.locator('#tutorialLangControl .seg-btn[data-locale="pl"]').click();
    await expect(page.locator('#tutorialLangControl .seg-btn[data-locale="pl"]')).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('#tutorialStepCounter')).toContainText('Samouczek · 1 / 4');

    const plWelcomeText = await dialog.innerText();
    expect(plWelcomeText).not.toMatch(FORBIDDEN_PL_QUEEN_RE);
    expect(plWelcomeText).not.toMatch(RAW_I18N_KEY_RE);
    await assertDialogNoHorizontalOverflow(page, `PL Replay Welcome (${testInfo.project.name})`);

    // Start Tutorial -> Step 2 (play Qd5?? -> POLEGŁEŚ -> Rewind -> Rc1) in Polish
    await page.locator('#btnTutorialNext').click();
    const plPromptText = await dialog.innerText();
    expect(plPromptText).toMatch(/hetman/i);
    expect(plPromptText).not.toMatch(FORBIDDEN_PL_QUEEN_RE);
    expect(plPromptText).not.toMatch(RAW_I18N_KEY_RE);

    // Drag Qd5?? to also verify YOU FELL splash does not click-through dismiss on pointer release
    await dragTutorialMove(page, 'd1', 'd5');
    await expect(page.locator('#tutorialBlunderSplash')).toBeVisible();
    await expect(page.locator('#tutorialSplashTitle')).toHaveText('POLEGŁEŚ');
    await page.locator('#tutorialBlunderSplash').click();
    await expect(page.locator('#tutorialStatusPill')).toContainText('POLEGŁEŚ');
    await expect(page.locator('#tutorialPmPanel')).toBeVisible();
    await page.locator('#btnTutorialPmBest').click();
    const plPmText = await dialog.innerText();
    expect(plPmText).not.toMatch(FORBIDDEN_PL_QUEEN_RE);
    expect(plPmText).not.toMatch(RAW_I18N_KEY_RE);
    await page.locator('#btnTutorialRewind').click();
    await playTutorialMove(page, 'a1', 'c1');
    await page.locator('#btnTutorialNext').click();
    await page.locator('#btnTutorialForesight').click();

    const plStep3Text = await dialog.innerText();
    expect(plStep3Text).toContain('PRZEŁAMANIE');
    expect(plStep3Text).not.toMatch(FORBIDDEN_PL_QUEEN_RE);
    expect(plStep3Text).not.toMatch(RAW_I18N_KEY_RE);

    // Toggle back to EN mid-step without losing progress
    await page.locator('#tutorialLangControl .seg-btn[data-locale="en"]').click();
    await expect(page.locator('#tutorialStatusPill')).toContainText('STAGGERED');
    await expect(page.locator('#tutorialForesightPill')).toBeVisible();

    const enStep3Text = await dialog.innerText();
    expect(enStep3Text).not.toMatch(RAW_I18N_KEY_RE);

    // Skip closes cleanly and marks tutorialSeen = true
    await page.locator('#btnTutorialSkip').click();
    await expect(dialog).toBeHidden();

    // Verify replay entry point inside Settings -> System tab + Escape dismissal
    await page.locator('#btnSettings').click();
    await expect(page.locator('#settingsModal')).toBeVisible();
    await page.locator('#settingsTabs .settings-tab-btn[data-settings-tab="system"]').click();
    await expect(page.locator('#btnSettingsOpenTutorial')).toBeVisible();
    await page.locator('#btnSettingsOpenTutorial').click();
    await expect(page.locator('#settingsModal')).toBeHidden();
    await expect(dialog).toBeVisible();
    await expect(page.locator('#tutorialBody')).toHaveAttribute('data-step-index', '0');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    // Replay from Crypt map and verify Step 4 "Start in Trainer" CTA switches cleanly to Trainer
    await page.locator('#modeTabCrypt').click();
    await expect(page.locator('html')).toHaveAttribute('data-mode', 'crypt');
    await page.locator('#btnHelp').click();
    await page.locator('#btnHelpOpenTutorial').click();
    await page.locator('#btnTutorialNext').click();
    await playTutorialMove(page, 'd1', 'd5');
    await page.locator('#tutorialBlunderSplash').click();
    await page.locator('#btnTutorialRewind').click();
    await playTutorialMove(page, 'a1', 'c1');
    await page.locator('#btnTutorialNext').click();
    await expect(page.locator('#tutorialBody')).toHaveAttribute('data-step-phase', 'stagger_active');
    await playTutorialMove(page, 'f3', 'e5');
    await page.locator('#btnTutorialNext').click();
    await page.locator('#btnTutorialStartTrainer').click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('html')).toHaveAttribute('data-mode', 'trainer');

    const prefsAfterSkip = await page.evaluate(() => JSON.parse(localStorage.getItem('chesscrypt_prefs_v1') || '{}'));
    expect(prefsAfterSkip.tutorialSeen).toBe(true);

    await monitors.assertClean();
  });
});
