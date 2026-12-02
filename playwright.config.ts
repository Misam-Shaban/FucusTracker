import { defineConfig, devices } from '@playwright/test';
import dotenv from 'dotenv';

// Same env the app uses (Clerk keys, DATABASE_URL). Never committed.
dotenv.config({ path: '.env.local', quiet: true });

const PORT = Number(process.env.E2E_PORT ?? 3000);
const BASE_URL = process.env.E2E_BASE_URL ?? `http://localhost:${PORT}`;

/**
 * E2E tests (see TESTING-GUIDE.md / test-cases.csv).
 *
 * - `setup` provisions three Clerk test users (admin / manager / employee) in the
 *   dev instance, mirrors them into the DB and saves a signed-in session per role
 *   to e2e/.auth/<role>.json.
 * - Tests run serially (1 worker): they share one dev database and the same
 *   e2e users, and each test resets those users' data first.
 */
export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // Generous: `next dev` compiles each route on first visit.
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  globalSetup: './e2e/clerk.global-setup.ts',
  use: {
    baseURL: BASE_URL,
    // The e2e users' DB timezone; keeps wall-clock times in the UI deterministic.
    timezoneId: 'Asia/Karachi',
    locale: 'en-US',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    navigationTimeout: 90_000,
  },
  projects: [
    { name: 'setup', testMatch: /global\.setup\.ts/, timeout: 300_000 },
    {
      name: 'chromium',
      dependencies: ['setup'],
      testIgnore: /global\.setup\.ts/,
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  // Production build by default: `next dev` compiles routes on demand and, on a
  // long serial run, can evict/corrupt chunks (404s, hung Server Actions).
  // E2E_DEV=1 runs against `next dev` instead (faster startup, flakier).
  webServer: {
    command: process.env.E2E_DEV ? `pnpm dev -p ${PORT}` : `pnpm build && pnpm start -p ${PORT}`,
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
