import { defineConfig, devices } from '@playwright/test';

const authTest = Boolean(process.env.E2E_PATIENT_AUTH);
const port = authTest ? 3218 : 3000;

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  retries: 1,
  use: {
    baseURL: process.env.E2E_BASE_URL || `http://localhost:${port}`,
    trace: 'on-first-retry',
  },
  webServer: process.env.E2E_SKIP_SERVER
    ? undefined
    : {
        command: authTest ? 'pnpm exec next start -H localhost -p 3218' : 'pnpm start -H localhost',
        ...(authTest ? { url: 'http://localhost:3218/en/bookings' } : { port }),
        reuseExistingServer: !process.env.CI && !authTest,
        timeout: 60_000,
      },
  projects: [
    {
      name: 'Mobile Chrome',
      use: { ...devices['Pixel 5'] },
    },
    {
      name: 'Desktop Chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
