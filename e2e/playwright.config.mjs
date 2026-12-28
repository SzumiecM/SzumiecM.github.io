/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Playwright E2E Configuration for Chess Crypt
 *
 * Exercises real unmodified `chesscrypt/` in headless Chromium across:
 *  - Desktop (1280x800)
 *  - iPhone (390x844)
 *  - Small Android (360x640, Fullscreen button visible = 6 header icons)
 *  - Short Mobile (375x667)
 */

import { defineConfig } from '@playwright/test';

const PORT = Number(process.env.PORT || 4173);
const BASE_URL = `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  timeout: 60_000,
  expect: {
    timeout: 15_000
  },
  reporter: process.env.CI
    ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]]
    : [['list']],
  use: {
    baseURL: BASE_URL,
    browserName: 'chromium',
    headless: true,
    acceptDownloads: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off'
  },
  webServer: {
    command: 'node static-server.mjs',
    url: `${BASE_URL}/chesscrypt/`,
    reuseExistingServer: !process.env.CI,
    timeout: 15_000
  },
  projects: [
    {
      name: 'desktop-1280x800',
      use: {
        viewport: { width: 1280, height: 800 },
        hasTouch: false,
        isMobile: false
      }
    },
    {
      name: 'iphone-390x844',
      use: {
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true
      }
    },
    {
      name: 'android-360x640',
      testMatch: /(?:layout-invariants|tutorial)\.spec\.mjs/,
      use: {
        viewport: { width: 360, height: 640 },
        hasTouch: true,
        isMobile: true
      }
    },
    {
      name: 'short-mobile-375x667',
      testMatch: /(?:layout-invariants|tutorial)\.spec\.mjs/,
      use: {
        viewport: { width: 375, height: 667 },
        hasTouch: true,
        isMobile: true
      }
    }
  ]
});
