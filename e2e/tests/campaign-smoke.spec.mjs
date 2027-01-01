/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Tier 2 Playwright E2E Suite — All-27-Bosses Browser Smoke & Edge-Case Reload Suite
 *
 * Runs on Desktop (1280x800) and iPhone Mobile (390x844) against unmodified `chesscrypt/`:
 *  1. Loads `campaign-endgame.json`, visits all 4 Sectors and all 27 Boss Briefing Cards
 *     in BOTH `en` and `pl`, verifying copy integrity, loot card hygiene, and zero overflow.
 *  2. Launches & reloads high-risk curated `startFen` & Cursed Seal edge cases:
 *     - `drowned_endgame` (Sector III `startFen`, White-to-move) + reload + legal move
 *     - `void_gambit` (Sector IV `startFen`, Black-to-move) + reload
 *     - `drowned_endgame` + `veil_of_shadows` (forced Black on White-to-move `startFen`,
 *       Vitality bar hidden, boss Move 1 auto-fires, reload resumes cleanly with zero deadlock)
 *  3. Launches high-risk `iron_vow` (`abyssal_sovereign`, 0 Hourglasses, 0 Foresight)
 *     and Optional Mimic #2 (`drowned_doppelganger`) encounters cleanly.
 */

import { test, expect } from '@playwright/test';
import {
  APP_URL,
  algToSq,
  attachRuntimeMonitors,
  loadFixtureJson,
  playBoardMove,
  seedStorageOnce,
  waitForAppHydrated,
  waitForJudgeReady
} from '../helpers.mjs';
import { importChesscrypt } from '../../tests/chesscrypt/_esm-loader.mjs';

const { SECTOR_ORDER, SECTORS } = await importChesscrypt('data/sectors.js');
const { BOSSES } = await importChesscrypt('data/bosses.js');

const DROWNED_ENDGAME_FEN = BOSSES.drowned_endgame.startFen;
const VOID_GAMBIT_FEN = BOSSES.void_gambit.startFen;

const RAW_I18N_KEY_RE =
  /\b(?:crypt|boss|ui|settings|stage|turn|pm|help|footer|vitality|stagger|riposte|foresight|bossStyle)\.[a-zA-Z0-9_]+/;
const BROKEN_TOKEN_RE = /\b(?:undefined|NaN)\b/;
const FORBIDDEN_PL_QUEEN_RE = /królow[aąeęo]/i;

// Derived directly from production `data/sectors.js` + `data/bosses.js` (zero duplicated manifest)
const SECTORS_MANIFEST = SECTOR_ORDER.map((sectorId) => ({
  sectorId,
  bosses: SECTORS[sectorId].nodes.map((node) => {
    const slay = BOSSES[node.id]?.rewards?.slay || {};
    const hasLoot = Boolean(slay.flaskShard || slay.foresightShard || slay.relicId || slay.cosmeticId);
    return { id: node.id, hasLoot };
  })
}));

/**
 * Reconstruct canonical FEN piece placement (ranks 8 -> 1) directly from the live DOM board.
 * Orientation-independent because `board.js` always stamps `data-sq` in canonical 0..63 order.
 */
async function readBoardFenPlacement(page) {
  return page.evaluate(() => {
    const grid = new Array(64).fill(null);
    for (const sqEl of document.querySelectorAll('#boardMount .sb-sq[data-sq]')) {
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
  });
}

function countPlacementPieces(placement) {
  return (String(placement || '').match(/[prnbqkPRNBQK]/g) || []).length;
}

/**
 * Allow a +1px tolerance over `clientWidth` to absorb fractional DPR / SVG subpixel
 * rounding across the layered Crypt Map on mobile viewports.
 */
async function assertNoOverflowLoose(page, label) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth
  }));
  expect(
    metrics.scrollWidth,
    `Horizontal overflow (${label}): scrollWidth=${metrics.scrollWidth} > clientWidth=${metrics.clientWidth} + 1`
  ).toBeLessThanOrEqual(metrics.clientWidth + 1);
}

/**
 * Play a guaranteed legal move for `color` via real board UI clicks (checking `.sb-hint`
 * legal targets rendered by `board.js`). Tries preferred safe UCI moves first so the
 * post-reload test never deadlocks regardless of what Move 1 Maia played.
 */
async function playFirstLegalBoardMove(page, color, preferredUcis = []) {
  for (const uci of preferredUcis) {
    const fromSq = algToSq(uci.slice(0, 2));
    const toSq = algToSq(uci.slice(2, 4));
    const pieceLoc = page.locator(`#boardMount .sb-sq[data-sq="${fromSq}"] .sb-piece[data-color="${color}"]`);
    if ((await pieceLoc.count()) === 0) continue;
    await page.locator(`#boardMount .sb-sq[data-sq="${fromSq}"]`).click();
    const targetHint = page.locator(`#boardMount .sb-sq[data-sq="${toSq}"] .sb-hint`);
    if ((await targetHint.count()) > 0) {
      await page.locator(`#boardMount .sb-sq[data-sq="${toSq}"]`).click();
      return uci;
    }
  }

  // Fallback: click pieces of `color` until any legal `.sb-hint` destination appears
  const pieceSquares = await page.evaluate((col) => {
    const out = [];
    for (const sqEl of document.querySelectorAll('#boardMount .sb-sq[data-sq]')) {
      if (sqEl.querySelector(`.sb-piece[data-color="${col}"]`)) {
        out.push(sqEl.dataset.sq);
      }
    }
    return out;
  }, color);

  for (const sq of pieceSquares) {
    await page.locator(`#boardMount .sb-sq[data-sq="${sq}"]`).click();
    const hintSq = page.locator('#boardMount .sb-sq:has(.sb-hint)').first();
    if ((await hintSq.count()) > 0) {
      await hintSq.click();
      return `${sq}->hint`;
    }
  }
  throw new Error(`No legal board move found for color="${color}"`);
}

async function bindCursedSealFromMap(page, sealId) {
  const modal = page.locator('#loadoutModal');
  if (!(await modal.isVisible())) {
    await page.locator('#btnCryptToggleRelics').click();
    await expect(modal).toBeVisible();
  }
  const sealOption = page.locator(`#cryptCursedTray [data-cursed-seal-id="${sealId}"]`);
  if ((await sealOption.count()) > 0) {
    await sealOption.click();
  }
  await expect(page.locator('#btnCryptCursedToggle')).toHaveAttribute('data-cursed-seal', sealId);
  await page.locator('#btnCloseLoadout').click();
  await expect(modal).toBeHidden();
  await expect(page.locator('#cryptLoadoutBar .crypt-cursed-dock-chip')).toHaveAttribute('data-cursed-seal', sealId);
}

async function unbindCursedSealFromMap(page) {
  const dockChip = page.locator('#cryptLoadoutBar .crypt-cursed-dock-chip');
  if ((await dockChip.count()) === 0) return;
  await dockChip.click();
  await expect(page.locator('#cryptDockRelicPopover')).toBeVisible();
  await page.locator('#cryptDockRelicPopover [data-dock-action="unbind-cursed"]').click();
  await expect(page.locator('#cryptDockRelicPopover')).toHaveCount(0);
  await expect(page.locator('#cryptLoadoutBar .crypt-cursed-dock-chip')).toHaveCount(0);
}

test.describe('All-27-Bosses Browser Smoke & High-Risk Edge Cases', () => {
  test('1. All 4 Sectors × 27 Boss Briefing Cards render cleanly in EN and PL with zero overflow', async ({ page }, testInfo) => {
    const monitors = await attachRuntimeMonitors(page);
    const endgameFixture = loadFixtureJson('campaign-endgame.json');

    await seedStorageOnce(page, {
      chesscrypt_campaign_v1: endgameFixture.keys.chesscrypt_campaign_v1,
      chesscrypt_prefs_v1: { locale: 'en' }
    });

    await page.goto(APP_URL);
    await waitForAppHydrated(page);
    await expect(page.locator('html')).toHaveAttribute('data-mode', 'crypt');
    await expect(page.locator('#cryptShell')).toBeVisible();

    const auditAll27Bosses = async (locale) => {
      let audited = 0;

      for (const sec of SECTORS_MANIFEST) {
        await page.locator(`#cryptSectorSwitcher [data-sector-id="${sec.sectorId}"]`).click();
        await expect(page.locator('#cryptShell')).toHaveAttribute('data-sector-theme', sec.sectorId);

        for (const boss of sec.bosses) {
          await page.locator(`[data-node-id="${boss.id}"]`).click();
          const card = page.locator('#cryptBriefingCard');
          await expect(card).toBeVisible();

          const snapshot = await card.evaluate((el) => {
            const name = el.querySelector('.cb-boss-name')?.textContent?.trim() || '';
            const title = el.querySelector('.cb-boss-title')?.textContent?.trim() || '';
            const lore = el.querySelector('.cb-lore')?.textContent?.trim() || '';
            const rewardsListCount = el.querySelectorAll('.cb-rewards-list').length;
            const rewardItems = Array.from(el.querySelectorAll('.cb-rewards-list .cb-reward-item')).map((li) => ({
              name: li.querySelector('.cb-reward-name')?.textContent?.trim() || '',
              desc: li.querySelector('.cb-reward-desc')?.textContent?.trim() || ''
            }));
            return {
              name,
              title,
              lore,
              rewardsListCount,
              rewardItems,
              fullText: el.textContent || ''
            };
          });

          const tag = `${testInfo.project.name} [${locale}] ${sec.sectorId}/${boss.id}`;
          expect(snapshot.name.length, `${tag}: empty boss name`).toBeGreaterThan(0);
          expect(snapshot.title.length, `${tag}: empty boss title`).toBeGreaterThan(0);
          expect(snapshot.lore.length, `${tag}: empty boss intro line`).toBeGreaterThan(2);
          expect(RAW_I18N_KEY_RE.test(snapshot.fullText), `${tag}: raw i18n key leaked in briefing: ${snapshot.fullText}`).toBe(false);
          expect(BROKEN_TOKEN_RE.test(snapshot.fullText), `${tag}: undefined/NaN leaked in briefing: ${snapshot.fullText}`).toBe(false);

          if (locale === 'pl') {
            expect(FORBIDDEN_PL_QUEEN_RE.test(snapshot.fullText), `${tag}: forbidden "Królowa" in PL briefing`).toBe(false);
          }

          if (boss.hasLoot) {
            expect(snapshot.rewardsListCount, `${tag}: expected populated loot section`).toBe(1);
            expect(snapshot.rewardItems.length, `${tag}: expected >= 1 loot item`).toBeGreaterThanOrEqual(1);
            for (const item of snapshot.rewardItems) {
              expect(item.name.length, `${tag}: empty loot item name`).toBeGreaterThan(0);
              expect(item.desc.length, `${tag}: empty loot item desc`).toBeGreaterThan(0);
            }
          } else {
            expect(snapshot.rewardsListCount, `${tag}: opener with {} rewards must omit loot section`).toBe(0);
          }

          await assertNoOverflowLoose(page, tag);
          audited++;
        }
      }

      expect(audited, `[${locale}] must audit all 27 bosses`).toBe(27);
    };

    // Pass 1: English (en)
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await auditAll27Bosses('en');

    // Switch live to Polish (pl) via Settings -> Appearance -> Language
    await page.locator('#btnSettings').click();
    await expect(page.locator('#settingsModal')).toBeVisible();
    await page.locator('#settingsTabAppearance').click();
    await page.locator('#languageControl [data-locale="pl"]').click();
    await page.locator('#btnCloseSettings').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'pl');

    // Pass 2: Polish (pl)
    await auditAll27Bosses('pl');

    await monitors.assertClean();
  });

  test('2. High-risk startFen Side Crypts & veil_of_shadows forced-Black launch and survive reload cleanly', async ({ page }) => {
    test.setTimeout(90_000);
    const monitors = await attachRuntimeMonitors(page);
    const endgameFixture = loadFixtureJson('campaign-endgame.json');

    await seedStorageOnce(page, {
      chesscrypt_campaign_v1: endgameFixture.keys.chesscrypt_campaign_v1,
      chesscrypt_prefs_v1: { locale: 'en' }
    });

    await page.goto(APP_URL);
    await waitForAppHydrated(page);
    // Deferred engine boot (F4): landing on Crypt Map keeps engines in calm Standby (no WASM boot yet)
    await expect(page.locator('#engineDot')).toHaveClass(/standby/);

    // -----------------------------------------------------------------------
    // Edge Case #1: `drowned_endgame` (Sector III `startFen`, White-to-move)
    // -----------------------------------------------------------------------
    await page.locator('#cryptSectorSwitcher [data-sector-id="sunken_vault"]').click();
    await page.locator('[data-node-id="drowned_endgame"]').click();
    await page.locator('#cryptBriefingCard .cb-side-segmented button:has(.side-dot-white)').click();
    await page.locator('#btnCryptEnterFight').click();

    await expect(page.locator('html')).toHaveAttribute('data-mode', 'crypt');
    await expect(page.locator('html')).toHaveAttribute('data-crypt-view', 'battle');
    await expect(page.locator('#trainerStage')).toBeVisible();
    await expect(page.locator('#turnStatus')).toContainText(/Your Turn/i);
    await expect(page.locator('#vitalityHud')).toBeVisible();

    const drownedRun = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('chesscrypt_campaign_v1') || '{}').activeCryptRun
    );
    expect(drownedRun?.nodeId).toBe('drowned_endgame');
    expect(drownedRun?.startFen).toBe(DROWNED_ENDGAME_FEN);
    expect(drownedRun?.playerColor).toBe('w');
    expect(await readBoardFenPlacement(page)).toBe(DROWNED_ENDGAME_FEN.split(' ')[0]);

    // Reload mid-battle -> assert clean resumption into battle view (not Map/Trainer) & zero deadlock
    await page.reload();
    const bootDrowned = await page.evaluate(() => window.__bootPrehydration);
    expect(bootDrowned?.mode).toBe('crypt');
    expect(bootDrowned?.cryptView).toBe('battle');
    await waitForAppHydrated(page);
    await expect(page.locator('html')).toHaveAttribute('data-mode', 'crypt');
    await expect(page.locator('html')).toHaveAttribute('data-crypt-view', 'battle');
    await expect(page.locator('#trainerStage')).toBeVisible();
    expect(await readBoardFenPlacement(page)).toBe(DROWNED_ENDGAME_FEN.split(' ')[0]);
    await expect(page.locator('#turnStatus')).toContainText(/Your Turn/i);

    // Play a legal move (Kf1-e2) to prove board interaction is live after reload
    await waitForJudgeReady(page);
    await playBoardMove(page, 'f1', 'e2');
    await page.waitForFunction(() => {
      const c = JSON.parse(localStorage.getItem('chesscrypt_campaign_v1') || '{}');
      return Array.isArray(c?.activeCryptRun?.moves) && c.activeCryptRun.moves[0] === 'f1e2';
    }, { timeout: 25_000 });

    // -----------------------------------------------------------------------
    // Edge Case #2: `void_gambit` (Sector IV `startFen`, Black-to-move)
    // -----------------------------------------------------------------------
    await page.locator('#btnCryptBackMap').click();
    await expect(page.locator('html')).toHaveAttribute('data-crypt-view', 'map');
    await page.locator('#cryptSectorSwitcher [data-sector-id="abyssal_sanctum"]').click();
    await page.locator('[data-node-id="void_gambit"]').click();
    await page.locator('#cryptBriefingCard .cb-side-segmented button:has(.side-dot-black)').click();
    await page.locator('#btnCryptEnterFight').click();

    await expect(page.locator('html')).toHaveAttribute('data-crypt-view', 'battle');
    await expect(page.locator('#trainerStage')).toBeVisible();
    await expect(page.locator('#turnStatus')).toContainText(/Your Turn/i);

    const voidRun = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('chesscrypt_campaign_v1') || '{}').activeCryptRun
    );
    expect(voidRun?.nodeId).toBe('void_gambit');
    expect(voidRun?.startFen).toBe(VOID_GAMBIT_FEN);
    expect(voidRun?.playerColor).toBe('b');
    expect(await readBoardFenPlacement(page)).toBe(VOID_GAMBIT_FEN.split(' ')[0]);

    // Reload mid-battle -> assert exact Black-to-move `startFen` resumes cleanly into battle view
    await page.reload();
    const bootVoid = await page.evaluate(() => window.__bootPrehydration);
    expect(bootVoid?.mode).toBe('crypt');
    expect(bootVoid?.cryptView).toBe('battle');
    await waitForAppHydrated(page);
    await expect(page.locator('html')).toHaveAttribute('data-mode', 'crypt');
    await expect(page.locator('html')).toHaveAttribute('data-crypt-view', 'battle');
    await expect(page.locator('#trainerStage')).toBeVisible();
    expect(await readBoardFenPlacement(page)).toBe(VOID_GAMBIT_FEN.split(' ')[0]);
    await expect(page.locator('#turnStatus')).toContainText(/Your Turn/i);

    // Play a legal Black move (a7-a6) after reload to prove Black-to-move input is live
    await waitForJudgeReady(page);
    await playBoardMove(page, 'a7', 'a6');
    await page.waitForFunction(() => {
      const c = JSON.parse(localStorage.getItem('chesscrypt_campaign_v1') || '{}');
      return c?.activeCryptRun?.nodeId === 'void_gambit' &&
        Array.isArray(c?.activeCryptRun?.moves) &&
        c.activeCryptRun.moves[0] === 'a7a6';
    }, { timeout: 25_000 });

    // -----------------------------------------------------------------------
    // Edge Case #3: `drowned_endgame` + `veil_of_shadows` (forced Black on
    // White-to-move `startFen` + Vitality bar hidden + reload resume)
    // -----------------------------------------------------------------------
    await page.locator('#btnCryptBackMap').click();
    await expect(page.locator('html')).toHaveAttribute('data-crypt-view', 'map');
    await page.locator('#cryptSectorSwitcher [data-sector-id="sunken_vault"]').click();
    await bindCursedSealFromMap(page, 'veil_of_shadows');

    await page.locator('[data-node-id="drowned_endgame"]').click();
    await page.locator('#btnCryptEnterFight').click();

    await expect(page.locator('html')).toHaveAttribute('data-crypt-view', 'battle');
    await expect(page.locator('#trainerStage')).toBeVisible();
    await expect(page.locator('#vitalityHud')).toBeHidden();
    await expect(page.locator('#btnForesight')).toBeHidden();

    // Boss (White) must automatically fire Move 1 on the White-to-move `startFen`
    await page.waitForFunction((expectedFen) => {
      const c = JSON.parse(localStorage.getItem('chesscrypt_campaign_v1') || '{}');
      const run = c?.activeCryptRun;
      return (
        run?.nodeId === 'drowned_endgame' &&
        run?.cursedSeal === 'veil_of_shadows' &&
        run?.playerColor === 'b' &&
        run?.startFen === expectedFen &&
        Array.isArray(run?.moves) &&
        run.moves.length >= 1
      );
    }, DROWNED_ENDGAME_FEN, { timeout: 30_000 });

    await expect(page.locator('#turnStatus')).toContainText(/Your Turn/i);
    await expect(page.locator('#vitalityHud')).toBeHidden();
    const placementAfterBossMove = await readBoardFenPlacement(page);
    const pieceCount = countPlacementPieces(placementAfterBossMove);
    expect(pieceCount, 'Board must remain the drowned_endgame position (15–16 pieces), not START_FEN').toBeGreaterThanOrEqual(15);
    expect(pieceCount, 'Board must remain the drowned_endgame position (15–16 pieces), not START_FEN').toBeLessThanOrEqual(16);

    // Reload mid-battle -> assert battle resumes cleanly with Vitality hidden & zero deadlock
    await page.reload();
    const bootVeil = await page.evaluate(() => window.__bootPrehydration);
    expect(bootVeil?.mode).toBe('crypt');
    expect(bootVeil?.cryptView).toBe('battle');
    await waitForAppHydrated(page);
    await expect(page.locator('html')).toHaveAttribute('data-mode', 'crypt');
    await expect(page.locator('html')).toHaveAttribute('data-crypt-view', 'battle');
    await expect(page.locator('#trainerStage')).toBeVisible();
    await expect(page.locator('#vitalityHud')).toBeHidden();
    await expect(page.locator('#btnForesight')).toBeHidden();
    await expect(page.locator('#turnStatus')).toContainText(/Your Turn/i);
    expect(await readBoardFenPlacement(page)).toBe(placementAfterBossMove);

    // Play a legal Black move after reload (handles any White Move 1 incl. Rd8+) to prove zero deadlock
    await waitForJudgeReady(page);
    const movesBeforeBlackReply = await page.evaluate(() => {
      const c = JSON.parse(localStorage.getItem('chesscrypt_campaign_v1') || '{}');
      return Array.isArray(c?.activeCryptRun?.moves) ? c.activeCryptRun.moves.length : 0;
    });
    await playFirstLegalBoardMove(page, 'b', ['c8d8', 'f8e7', 'h7h6', 'a7a6']);
    await page.waitForFunction((prevLen) => {
      const c = JSON.parse(localStorage.getItem('chesscrypt_campaign_v1') || '{}');
      return Array.isArray(c?.activeCryptRun?.moves) && c.activeCryptRun.moves.length > prevLen;
    }, movesBeforeBlackReply, { timeout: 25_000 });

    await assertNoOverflowLoose(page, 'startFen + veil_of_shadows reload');
    await monitors.assertClean();
  });

  test('3. High-risk Iron Vow (abyssal_sovereign) & Optional Mimic #2 (drowned_doppelganger) launch cleanly', async ({ page }) => {
    test.setTimeout(90_000);
    const monitors = await attachRuntimeMonitors(page);
    const endgameFixture = loadFixtureJson('campaign-endgame.json');

    await seedStorageOnce(page, {
      chesscrypt_campaign_v1: endgameFixture.keys.chesscrypt_campaign_v1,
      chesscrypt_prefs_v1: { locale: 'en' }
    });

    await page.goto(APP_URL);
    await waitForAppHydrated(page);
    // Deferred engine boot (F4): landing on Crypt Map keeps engines in calm Standby (no WASM boot yet)
    await expect(page.locator('#engineDot')).toHaveClass(/standby/);

    // -----------------------------------------------------------------------
    // Edge Case #4: `abyssal_sovereign` + `iron_vow` (0 Hourglasses, 0 Foresight)
    // -----------------------------------------------------------------------
    await expect(page.locator('#cryptShell')).toHaveAttribute('data-sector-theme', 'abyssal_sanctum');
    await bindCursedSealFromMap(page, 'iron_vow');

    await page.locator('[data-node-id="abyssal_sovereign"]').click();
    await page.locator('#cryptBriefingCard .cb-side-segmented button:has(.side-dot-white)').click();
    await page.locator('#btnCryptEnterFight').click();

    await expect(page.locator('html')).toHaveAttribute('data-crypt-view', 'battle');
    await expect(page.locator('#trainerStage')).toBeVisible();
    await expect(page.locator('#bossTitle')).toContainText(/Abyssal Sovereign/i);
    await expect(page.locator('#flaskBadge')).toBeHidden();
    await expect(page.locator('#btnForesight')).toBeHidden();
    await expect(page.locator('#btnUndo')).toBeDisabled();
    await expect(page.locator('#vitalityHud')).toBeVisible();
    await expect(page.locator('#turnStatus')).toContainText(/Your Turn/i);

    const ironRun = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('chesscrypt_campaign_v1') || '{}').activeCryptRun
    );
    expect(ironRun?.nodeId).toBe('abyssal_sovereign');
    expect(ironRun?.cursedSeal).toBe('iron_vow');
    expect(ironRun?.runFlaskCap).toBe(0);
    expect(ironRun?.runForesightCap).toBe(0);
    expect(ironRun?.flasksLeft).toBe(0);
    expect(ironRun?.foresightLeft).toBe(0);

    // Reload -> assert Iron Vow battle resumes cleanly with 0 Hourglasses, 0 Foresight & Undo disabled
    await page.reload();
    await waitForAppHydrated(page);
    await expect(page.locator('html')).toHaveAttribute('data-crypt-view', 'battle');
    await expect(page.locator('#flaskBadge')).toBeHidden();
    await expect(page.locator('#btnForesight')).toBeHidden();
    await expect(page.locator('#btnUndo')).toBeDisabled();

    // -----------------------------------------------------------------------
    // Edge Case #5: `drowned_doppelganger` (Optional Mimic #2 in Sector III)
    // -----------------------------------------------------------------------
    await page.locator('#btnCryptBackMap').click();
    await expect(page.locator('html')).toHaveAttribute('data-crypt-view', 'map');
    await unbindCursedSealFromMap(page);

    await page.locator('#cryptSectorSwitcher [data-sector-id="sunken_vault"]').click();
    await page.locator('[data-node-id="drowned_doppelganger"]').click();
    await expect(page.locator('#cryptBriefingCard .cb-mimic-callout')).toBeVisible();
    await expect(page.locator('#cryptBriefingCard .cb-mimic-callout-text')).not.toBeEmpty();

    await page.locator('#cryptBriefingCard .cb-side-segmented button:has(.side-dot-white)').click();
    await page.locator('#btnCryptEnterFight').click();

    await expect(page.locator('html')).toHaveAttribute('data-crypt-view', 'battle');
    await expect(page.locator('#trainerStage')).toBeVisible();
    await expect(page.locator('#bossTitle')).toContainText(/Drowned Doppelgänger/i);
    await expect(page.locator('#flaskBadge')).toBeVisible();
    await expect(page.locator('#flaskCount')).toHaveText('4');
    await expect(page.locator('#btnForesight')).toBeVisible();
    await expect(page.locator('#btnForesightLabel')).toContainText('3');
    await expect(page.locator('#vitalityHud')).toBeVisible();
    await expect(page.locator('#turnStatus')).toContainText(/Your Turn/i);

    // Play 1. e4 cleanly against Mimic #2
    await waitForJudgeReady(page);
    await playBoardMove(page, 'e2', 'e4');
    await page.waitForFunction(() => {
      const c = JSON.parse(localStorage.getItem('chesscrypt_campaign_v1') || '{}');
      return c?.activeCryptRun?.nodeId === 'drowned_doppelganger' &&
        Array.isArray(c?.activeCryptRun?.moves) &&
        c.activeCryptRun.moves[0] === 'e2e4';
    }, { timeout: 25_000 });

    await assertNoOverflowLoose(page, 'Iron Vow + Drowned Doppelganger');
    await monitors.assertClean();
  });
});
