import { defineConfig, devices } from '@playwright/test';

const origin = 'http://127.0.0.1:4178';

export default defineConfig({
  testDir: './tests',
  outputDir: process.env.ALADIN_CHECKS_TEST_OUTPUT ?? 'test-results',
  workers: 1,
  reporter: 'line',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: origin,
    headless: true,
    launchOptions: {args: ['--mute-audio']},
    channel: 'chromium',
  },
  webServer: {
    command: 'bun run preview --port 4178 --strictPort',
    url: origin,
    reuseExistingServer: false,
  },
});
