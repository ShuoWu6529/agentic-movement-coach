// Playwright (PLANS.md §1, §8 M1, M5) against the production build (`npm run build` first), served by
// `vite preview`: at the root, and under a subpath (SUBPATH_URL) to check that every asset URL is
// relative to the page (`base: './'`, O-12).

import { defineConfig, devices } from '@playwright/test';

const PORT = 4179;
const SUBPATH_PORT = 4180;
export const SUBPATH = '/coach/pilot/';

export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: { baseURL: `http://localhost:${PORT}/`, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: `npx vite preview --port ${PORT} --strictPort`,
      url: `http://localhost:${PORT}/`,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `npx vite preview --port ${SUBPATH_PORT} --strictPort --base ${SUBPATH}`,
      url: `http://localhost:${SUBPATH_PORT}${SUBPATH}`,
      reuseExistingServer: !process.env.CI,
    },
  ],
});
