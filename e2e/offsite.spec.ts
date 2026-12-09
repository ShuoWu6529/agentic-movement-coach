// MediaPipe's usage logger (C-2; PR #42 CI): Tasks Vision POSTs usage counters to
// https://odml.pa.googleapis.com/v1/log once a minute. The pose engine refuses it before the model
// loads (src/pose/offSiteGuard.ts), so with the model running for over a minute no request leaves
// the site and the content security policy has nothing to block.

import { expect, test } from '@playwright/test';

test.use({
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
  permissions: ['camera'],
});

test('with the model running past its one-minute logging interval, nothing is sent off the site (C-2)', async ({ page }) => {
  test.setTimeout(150_000);
  await page.addInitScript(() => {
    const w = window as unknown as { __csp: string[] };
    w.__csp = [];
    document.addEventListener('securitypolicyviolation', (e) => w.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  const offSite: string[] = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (!['localhost', '127.0.0.1'].includes(u.hostname) && !['blob:', 'data:'].includes(u.protocol)) offSite.push(r.url());
  });
  await page.goto('./#/exercises/kneeExtension');
  await page.getByRole('button', { name: 'Seated knee extension, left leg' }).click();
  await page.getByRole('button', { name: 'Start the camera' }).click();
  await expect(page.getByRole('heading', { name: 'Get into position' })).toBeVisible({ timeout: 60_000 });
  // The logger flushes every 60 s from when the model was created.
  await page.waitForTimeout(65_000);
  await expect(page.getByRole('heading', { name: 'Get into position' })).toBeVisible();
  expect(offSite).toEqual([]);
  expect(await page.evaluate(() => (window as unknown as { __csp: string[] }).__csp)).toEqual([]);
});
