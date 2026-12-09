// A .y4m written by the eval tools plays through Chrome's fake camera into the app (PLANS.md §8 M6): the
// path the live-versus-replay check (scripts/compare-live.mjs) uses. Synthetic grey frames, no person.

import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { greyY4m } from '../scripts/lib/y4m.mjs';

const dir = mkdtempSync(join(tmpdir(), 'fake-camera-'));
const level = 180;
const y4m = join(dir, 'fake-camera.y4m');
writeFileSync(y4m, greyY4m({ width: 320, height: 240, fps: 30, levels: Array(30).fill(level) }));
test.use({
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${y4m}`] },
  permissions: ['camera'],
});

test('plays into the app at its own brightness, and with no person the set cannot start', async ({ page }) => {
  await page.goto('./#/exercises/kneeExtension');
  await page.getByRole('button', { name: 'Seated knee extension, left leg' }).click();
  await page.getByRole('button', { name: 'Start the camera' }).click();
  await expect(page.getByRole('heading', { name: 'Get into position' })).toBeVisible({ timeout: 60_000 });
  const grey = await page.evaluate(async () => {
    const v = document.querySelector('video')!;
    await new Promise((r) => setTimeout(r, 300));
    const c = document.createElement('canvas');
    c.width = 16;
    c.height = 12;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(v, 0, 0, 16, 12);
    const d = ctx.getImageData(0, 0, 16, 12).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += d[i + 1]!;
    return { w: v.videoWidth, h: v.videoHeight, g: sum / (d.length / 4) };
  });
  expect(grey).toMatchObject({ w: 320, h: 240 });
  expect(Math.abs(grey.g - ((level - 16) * 255) / 219)).toBeLessThan(8);
  await expect(page.getByRole('status').first()).toContainText(/can't see you/i, { timeout: 15_000 });
  await expect(page.getByRole('heading', { name: 'Get into position' })).toBeVisible();
});
