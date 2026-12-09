// M5 browser checks (PLANS.md §8 M5) on the production build: a bad config blocks every set (AC 7, 15),
// tracking loss pauses the set and keeps only completed repetitions (AC 16–18), and settings edited in
// the form change a set and export a file that loads back (AC 14).

import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { extension, kneeTrace, SETTLE } from '../fixtures/synthetic/kneeTrace';
import { parseConfigText } from '../src/core/config/load';
import { logInvariantProblems } from '../src/core/log/invariants';
import { SessionLogSchema, type SessionLog } from '../src/core/log/schema';
import type { PoseTrace } from '../src/core/trace/schema';

const fileText = readFileSync('public/config/targets.json', 'utf8');
const fileConfig = JSON.parse(fileText);
const EXERCISES = [/seated knee extension/i, /sit-to-stand/i, /shoulder raise/i];

async function replay(page: Page, trace: PoseTrace) {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Research' }).click();
  await page.getByLabel('Pose trace file (.json)').setInputFiles({
    name: 'synthetic.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(trace)),
  });
  await page.getByRole('button', { name: 'Replay trace' }).click();
}

async function downloadLog(page: Page, path: string): Promise<SessionLog> {
  await page.getByText('Research export').click();
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download session log' }).click();
  await (await downloading).saveAs(path);
  const parsed = SessionLogSchema.safeParse(JSON.parse(await readFile(path, 'utf8')));
  expect(parsed.success, JSON.stringify(parsed.error?.issues.slice(0, 3))).toBe(true);
  expect(logInvariantProblems(parsed.data!)).toEqual([]);
  return parsed.data!;
}

test.describe('a config the loader refuses (AC 15)', () => {
  for (const [name, body] of [
    ['an out-of-range value', JSON.stringify({ ...fileConfig, tracking: { ...fileConfig.tracking, minVisibility: 1.5 } })],
    ['broken JSON', fileText.slice(0, 40)],
  ] as const) {
    test(`shows the config error and no way to start, for ${name}`, async ({ page }) => {
      await page.route('**/config/targets.json', (r) => r.fulfill({ status: 200, contentType: 'application/json', body }));
      // Even on an exercise's own page (SPEC R-W1).
      await page.goto('./#/exercises/kneeExtension');
      const alert = page.getByRole('alert');
      await expect(alert).toContainText('could not be loaded');
      await expect(alert).toContainText(name === 'broken JSON' ? /not valid JSON/i : 'tracking.minVisibility');
      await expect(page.getByRole('note', { name: 'Disclaimer' })).toContainText('not clinically validated');
      for (const ex of EXERCISES) await expect(page.getByRole('button', { name: ex })).toHaveCount(0);
      await expect(page.getByRole('button', { name: /therapist settings|replay trace|start set/i })).toHaveCount(0);
    });
  }
});

test('pauses on tracking loss, shows no movement cue while paused, and keeps only completed repetitions (AC 16–18)', async ({ page }, info) => {
  // One counted hold; a second hold covered 1.5 s in (discarded); recovery, the automatic resume and countdown; another counted hold.
  const trace = kneeTrace({
    side: 'left',
    segments: [
      ...SETTLE,
      ...extension(5, 3500),
      { ms: 1200, from: 90, to: 5 },
      { ms: 1500, flexion: 5 },
      { ms: 1500, noPose: true },
      { ms: 6000, flexion: 90 },
      ...extension(5, 3500),
      { ms: 1500, flexion: 90 },
    ],
  });
  await page.goto('./');
  await replay(page, trace);

  const lost = page.getByRole('alert');
  await expect(lost).toContainText("Can't see you well", { timeout: 60_000 });
  await expect(page.getByRole('status', { name: 'Feedback' })).toHaveCount(0);
  await expect(page.getByLabel('Repetitions', { exact: true })).toHaveText('1');
  await expect(page.getByRole('note', { name: 'Disclaimer' })).toBeVisible();

  await expect(page.getByRole('heading', { name: 'Set summary' })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByLabel('Repetitions completed')).toContainText('2 /');

  const log = await downloadLog(page, info.outputPath('log.json'));
  const losses = log.events.filter((e) => e.type === 'tracking_lost');
  expect(losses).toHaveLength(1);
  expect(losses[0]!.t - losses[0]!.firstBadT).toBeLessThanOrEqual(1000);
  const attempts = log.events.filter((e) => e.type === 'attempt');
  expect(attempts.map((a) => a.counted)).toEqual([true, true]);
  // No repetition is counted on an unreliable frame, or between the loss and the restart of the set.
  const restart = log.events.find((e): e is Extract<typeof e, { type: 'phase' }> => e.type === 'phase' && e.phase === 'active' && e.t > losses[0]!.t);
  if (!restart) throw new Error('the set did not restart after the automatic resume');
  const between = log.frames.filter((f) => f.t >= losses[0]!.firstBadT && f.t <= restart.t);
  expect(new Set(between.map((f) => f.rep))).toEqual(new Set([1]));
  expect(log.frames.filter((f) => !f.trackingOk).every((f) => f.cue === null || f.cue.startsWith('ST-'))).toBe(true);
});

test('settings from the form change the set, and the exported file loads back with the same values (AC 14)', async ({ page }, info) => {
  await page.goto('./');
  await page.getByRole('link', { name: 'Therapist settings' }).click();
  const knee = page.getByRole('group', { name: 'Seated knee extension' });
  await knee.getByLabel('Hold time', { exact: true }).fill('1.5');
  await knee.getByLabel('Repetitions per set', { exact: true }).fill('2');

  const exporting = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export JSON' }).click();
  const exported = await exporting;
  expect(exported.suggestedFilename()).toBe('targets.json');
  const path = info.outputPath('targets.json');
  await exported.saveAs(path);
  const text = await readFile(path, 'utf8');
  const loaded = parseConfigText(text);
  if (!loaded.ok) throw new Error(loaded.problems.join('\n'));
  expect(loaded.config).toEqual({ ...fileConfig, exercises: { ...fileConfig.exercises, kneeExtension: { ...fileConfig.exercises.kneeExtension, holdSeconds: 1.5, reps: 2 } } });

  await page.getByRole('button', { name: 'Use these settings' }).click();
  await expect(page.getByRole('status')).toContainText(/using settings changed on the settings page/i);
  // Two 2-second holds: with the file's 3 s hold neither would count.
  await replay(page, kneeTrace({ side: 'left', segments: [...SETTLE, ...extension(5, 2000), ...extension(5, 2000), { ms: 1500, flexion: 90 }] }));
  await expect(page.getByRole('heading', { name: 'Set summary' })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByLabel('Repetitions completed')).toContainText('2 / 2');
  const log = await downloadLog(page, info.outputPath('log.json'));
  expect(log.config.value.exercises.kneeExtension).toMatchObject({ holdSeconds: 1.5, reps: 2 });

  // Served as config/targets.json, the exported file loads with the same values, as the file's own.
  await page.route('**/config/targets.json', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: text }));
  await page.reload();
  // A reload on the set's address shows the page it was started from (v3, AC 41): Research.
  await expect(page.getByRole('heading', { level: 1, name: 'Research: replay a recorded pose trace' })).toBeVisible();
  await expect(page.getByRole('status')).toHaveCount(0);
  await page.getByRole('link', { name: 'Therapist settings' }).click();
  await expect(knee.getByLabel('Hold time', { exact: true })).toHaveValue('1.5');
  await expect(knee.getByLabel('Repetitions per set', { exact: true })).toHaveValue('2');
});
