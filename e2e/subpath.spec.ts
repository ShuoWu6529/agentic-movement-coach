// M5 browser check (PLANS.md §8 M5, O-12, AC 28): the production build served from a subpath, as on a
// static host, loads its config, model and wasm relative to the page and reaches the framing check.

import { expect, test } from '@playwright/test';
import { SUBPATH } from '../playwright.config';

const ORIGIN = 'http://localhost:4180';

test.use({
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
  permissions: ['camera'],
});

test('runs from a subpath with every request under it and none to another host (O-12, C-2)', async ({ page }) => {
  const outside: string[] = [];
  const failed: string[] = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.protocol === 'blob:' || u.protocol === 'data:') return;
    if (u.origin !== ORIGIN || !u.pathname.startsWith(SUBPATH)) outside.push(r.url());
  });
  page.on('response', (r) => {
    if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`);
  });

  await page.goto(`${ORIGIN}${SUBPATH}`);
  await expect(page.getByRole('note', { name: 'Disclaimer' })).toContainText('not clinically validated');
  // Library links are hash addresses, so they stay under the subpath.
  await page.getByRole('link', { name: 'Open Shoulder raise' }).click();
  await expect(page).toHaveURL(`${ORIGIN}${SUBPATH}#/exercises/shoulderRaise`);
  await page.getByRole('button', { name: 'Shoulder raise, left arm' }).click();
  await page.getByRole('button', { name: 'Start the camera' }).click();
  await expect(page.getByRole('heading', { name: 'Get into position' })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole('status').first()).toContainText(/can't see you|dim/i, { timeout: 15_000 });

  expect(outside).toEqual([]);
  expect(failed).toEqual([]);
});
