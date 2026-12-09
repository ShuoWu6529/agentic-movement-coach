// Routines in the built app (SPEC R-W3–R-W5, R-W9, AC 45, 50, 52; PLANS §14.4 W2 Playwright checks):
// build, reorder, duplicate, reload, export and import, a refused file, and what browser storage holds.
// A whole routine with finished sets runs in the component tests on synthetic traces; here the fake
// camera shows no person, so sets are skipped to reach the skipped and summary screens.

import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const KEY = 'amc.routines.v1';

test.use({
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
  permissions: ['camera'],
});

/**
 * axe in light and dark. Reduced motion turns the buttons' 120 ms colour transition off (global.css),
 * so axe reads the settled colours, not a mix half-way between the two schemes.
 */
async function axe(page: Page, what: string) {
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
    expect.soft(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`), `${what} ${scheme}`).toEqual([]);
  }
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
}
const stored = (page: Page) => page.evaluate(() => Object.fromEntries(Object.entries(localStorage)));
const h1 = (page: Page) => page.getByRole('heading', { level: 1 });

test('build, reorder, reload, duplicate, export and import routines; only the routines key is stored (AC 45, 50, 52)', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('./#/routines/new');
  await expect(h1(page)).toHaveText('Create a routine');
  await axe(page, 'builder');

  await page.getByLabel('Name').fill('Evening');
  for (const option of ['kneeExtension:right', 'shoulderRaise:left', 'sitToStand:']) {
    await page.getByLabel('Set to add').selectOption(option);
    await page.getByRole('button', { name: 'Add set' }).click();
  }
  await page.getByRole('button', { name: 'Move set 3, Sit-to-stand, up' }).click();
  await page.getByLabel('Rest between sets').selectOption('45');
  await axe(page, 'builder with sets');
  await page.getByRole('button', { name: 'Save routine' }).click();
  await expect(h1(page)).toHaveText('Evening');
  await axe(page, 'details');

  const id = new URL(page.url()).hash.replace('#/routines/', '');
  const expected = {
    id,
    name: 'Evening',
    sets: [
      { exercise: 'kneeExtension', side: 'right' },
      { exercise: 'sitToStand', side: null },
      { exercise: 'shoulderRaise', side: 'left' },
    ],
    restSeconds: 45,
  };
  expect(Object.keys(await stored(page))).toEqual([KEY]);
  expect(JSON.parse((await stored(page))[KEY]!)).toEqual({ schemaVersion: 1, items: [expected] });

  // Still there after a reload, on Home under Your routines.
  await page.reload();
  await expect(h1(page)).toHaveText('Evening');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Home' }).click();
  await expect(page.getByRole('heading', { name: 'Your routines' })).toBeVisible();
  await page.getByRole('link', { name: 'Open Evening' }).click();

  // Export, then import: the same routine, saved as a new one.
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export' }).click()]);
  expect(download.suggestedFilename()).toBe('routine-evening.json');
  const exported = readFileSync((await download.path())!, 'utf8');
  expect(JSON.parse(exported)).toEqual({ format: 'movement-coach-routine', schemaVersion: 1, routine: expected });

  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Routines' }).click();
  await axe(page, 'routines with your routines');
  const before = await stored(page);
  await page.getByLabel('Import a routine file').setInputFiles({ name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{"format":') });
  await expect(page.getByRole('alert')).toContainText('broken.json was not imported. The file is not valid JSON.');
  expect(await stored(page)).toEqual(before);
  await page.getByLabel('Import a routine file').setInputFiles({ name: 'routine-evening.json', mimeType: 'application/json', buffer: Buffer.from(exported) });
  await expect(h1(page)).toHaveText('Evening');
  const items = JSON.parse((await stored(page))[KEY]!).items;
  expect(items).toHaveLength(2);
  expect(items[1]).toEqual({ ...expected, id: expect.stringMatching(/^my-/) });
  expect(items[1].id).not.toBe(id);

  // Duplicate a ready-made routine: the copy opens in the builder.
  await page.goto('./#/routines/all-three');
  await page.getByRole('button', { name: 'Duplicate' }).click();
  await expect(h1(page)).toHaveText('Edit Copy of All three exercises');
  await page.getByRole('button', { name: 'Save routine' }).click();
  await expect(h1(page)).toHaveText('Copy of All three exercises');

  // Saved on this computer lists all three; Delete all empties browser storage.
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Saved on this computer' }).click();
  await expect(page.getByRole('list', { name: 'Saved routines' }).getByRole('listitem')).toHaveCount(3);
  await axe(page, 'saved');
  await page.getByRole('button', { name: 'Delete all' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete all' }).click();
  await expect(page.getByText('No routines are saved.')).toBeVisible();
  expect(await stored(page)).toEqual({});
});

test('a routine left set by set: the skipped screen, then the summary, and back to the routine (AC 44)', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('./#/routines/seated-knees');
  await page.getByRole('button', { name: 'Start routine' }).click();
  await expect(h1(page)).toHaveText('How to set up: Seated knee extension, left leg');
  await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Start the camera' }).click();
  await expect(page.getByRole('heading', { name: 'Get into position' })).toBeVisible({ timeout: 60_000 });
  await page.getByRole('button', { name: 'Skip this set' }).click();
  await expect(h1(page)).toHaveText('Set skipped');
  await expect(page.getByRole('heading', { name: 'Next: Seated knee extension, right leg' })).toBeVisible();
  await expect(page.getByRole('note', { name: 'Disclaimer' })).toBeVisible();
  await axe(page, 'set skipped');
  await page.getByRole('button', { name: 'End the routine' }).click();
  await expect(h1(page)).toHaveText('Routine summary');
  await expect(page.getByText('0 of 2 sets done.')).toBeVisible();
  await axe(page, 'routine summary');
  await page.getByRole('button', { name: 'Back to the routine' }).click();
  await expect(h1(page)).toHaveText('Seated knees');
  await expect(page).toHaveURL(/#\/routines\/seated-knees$/);

  // The browser's Back during a set leaves the whole routine, for the page it started from (R-W1).
  await page.getByRole('button', { name: 'Start routine' }).click();
  await page.getByRole('button', { name: 'Start the camera' }).click();
  await expect(page.getByRole('heading', { name: 'Get into position' })).toBeVisible({ timeout: 60_000 });
  await page.goBack();
  await expect(h1(page)).toHaveText('Seated knees');
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
});
