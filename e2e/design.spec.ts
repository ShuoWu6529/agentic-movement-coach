// V1 design checks (SPEC R-V1, R-V2, AC 38; PLANS.md §13.4 V1) on the production build, under its
// content security policy. For every phase: axe finds no WCAG 2.2 A/AA violation (contrast included)
// in the light and dark schemes, the disclaimer is in view, every control can be reached with Tab and
// shows a visible focus ring that nothing covers, and a screenshot is saved at 1280×720 and 1920×1080
// for the owner's review (test-results/screenshots/, not compared pixel for pixel). At 1280×720 during
// the set, the repetition counter is at least 96 px tall and the cue text at least 32 px.
//
// v2 (V2): the set-up guide before the camera and as a dialog from set-up, and an interrupted
// calibration shown as set-up again (AC 30, 40).
//
// Chrome's fake camera shows a test pattern with no person, so it reaches the position check but not
// the set. The set's phases are reached by replaying a synthetic pose trace through the same screen,
// with a config whose timings (not targets) are stretched so each phase lasts long enough to check.

import { mkdirSync, readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { extension, kneeTrace, SETTLE } from '../fixtures/synthetic/kneeTrace';
import { raise, shoulderRaiseTrace, SR_SETTLE } from '../fixtures/synthetic/shoulderRaiseTrace';
import { cycle, sitToStandTrace, STS_RESUME, STS_SETTLE } from '../fixtures/synthetic/sitToStandTrace';
import { RULES } from '../src/core/rules/registry';
import type { PoseTrace } from '../src/core/trace/schema';

const SHOTS = 'test-results/screenshots';
mkdirSync(SHOTS, { recursive: true });

const VIEWS = [
  { name: '1280x720-light', width: 1280, height: 720, scheme: 'light' },
  { name: '1280x720-dark', width: 1280, height: 720, scheme: 'dark' },
  { name: '1920x1080-light', width: 1920, height: 1080, scheme: 'light' },
] as const;
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const fileConfig = JSON.parse(readFileSync('public/config/targets.json', 'utf8'));
/** Same targets; only timings stretched, so each phase stays on screen while it is checked. */
const slowConfig = {
  ...fileConfig,
  calibration: { ...fileConfig.calibration, durationMs: 10000 },
  countdownSeconds: 10,
  cues: { ...fileConfig.cues, displayMs: 12000 },
};

test.use({
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
  permissions: ['camera'],
});

/** Records content-security-policy violations, so a blocked request fails the test instead of passing silently. */
async function watchCsp(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __csp: string[] };
    w.__csp = [];
    document.addEventListener('securitypolicyviolation', (e) => w.__csp.push(`${e.violatedDirective} ${e.blockedURI} ${e.sourceFile}:${e.lineNumber}:${e.columnNumber}`));
  });
}
async function expectNoCspViolation(page: Page) {
  expect(await page.evaluate(() => (window as unknown as { __csp: string[] }).__csp)).toEqual([]);
}

/** Every Tab stop shows a visible focus ring and is not hidden under the sticky header (WCAG 2.4.7, 2.4.11). */
async function expectKeyboardFocusVisible(page: Page, phase: string) {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const seen: string[] = [];
  const problems: string[] = [];
  for (let i = 0; i < 80; i++) {
    await page.keyboard.press('Tab');
    const stop = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      // A visually hidden file input shows its ring on the label that wraps it (settings import).
      const shown = el instanceof HTMLInputElement && el.type === 'file' && getComputedStyle(el).opacity === '0' ? el.closest('label')! : el;
      const cs = getComputedStyle(shown);
      const ring = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2;
      const r = shown.getBoundingClientRect();
      const x = Math.min(Math.max(r.left + r.width / 2, 0), innerWidth - 1);
      const y = Math.min(Math.max(r.top + r.height / 2, 0), innerHeight - 1);
      const hit = document.elementFromPoint(x, y);
      const unobscured = r.bottom > 0 && r.top < innerHeight && !!hit && (shown.contains(hit) || hit.contains(shown));
      const name = `${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 40)}"`;
      return { key: `${name}@${Math.round(r.top + scrollY)},${Math.round(r.left)}`, name, ring, unobscured };
    });
    if (!stop || seen.includes(stop.key)) break;
    seen.push(stop.key);
    if (!stop.ring) problems.push(`${stop.name}: no visible focus ring`);
    if (!stop.unobscured) problems.push(`${stop.name}: focus hidden from view`);
  }
  expect.soft(problems, `${phase}: keyboard focus`).toEqual([]);
  return seen.length;
}

/** axe in each scheme, disclaimer in view, keyboard focus, and a screenshot per view. */
async function checkPhase(page: Page, phase: string, opts: { fullPage?: boolean; keyboard?: boolean } = {}) {
  for (const view of VIEWS) {
    await page.setViewportSize({ width: view.width, height: view.height });
    await page.emulateMedia({ colorScheme: view.scheme });
    // A resize clears the overlay canvas until the next frame draws it.
    await page.waitForTimeout(150);
    if (view.width === 1920) {
      // Layout only changes with width; axe ran on this scheme at 1280×720.
    } else {
      const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
      expect
        .soft(violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`), `${phase} ${view.name}: axe`)
        .toEqual([]);
    }
    await expect.soft(page.getByRole('note', { name: 'Disclaimer' }), `${phase} ${view.name}: disclaimer`).toBeInViewport();
    await page.screenshot({ path: `${SHOTS}/${phase}-${view.name}.png`, fullPage: opts.fullPage ?? false, animations: 'disabled' });
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.emulateMedia({ colorScheme: 'light' });
  if (opts.keyboard ?? true) await expectKeyboardFocusVisible(page, phase);
}

async function stubCamera(page: Page, mode: 'pending' | 'denied') {
  await page.addInitScript((m) => {
    navigator.mediaDevices.getUserMedia = () =>
      m === 'pending' ? new Promise(() => {}) : Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
  }, mode);
}

const visible = (l: Locator, timeout = 60_000) => expect(l).toBeVisible({ timeout });

test('screens before the set: loading, config error, library pages, settings (AC 38, 41, 42)', async ({ page }) => {
  test.setTimeout(180_000);
  await watchCsp(page);

  // Loading: hold the config response until the screen is checked.
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  await page.route('**/config/targets.json', async (r) => {
    await held;
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fileConfig) });
  });
  await page.goto('./');
  await visible(page.getByText('Loading exercise settings'));
  await checkPhase(page, '01-loading', { keyboard: false });
  release();

  // v3 library pages (SPEC R-W1, R-W2, AC 41, 42): each from the navigation or a card, by its address.
  const main = page.getByRole('navigation', { name: 'Main' });
  await visible(page.getByRole('heading', { level: 1, name: 'Start a session' }));
  await expect(main.locator('[aria-current="page"]')).toHaveText('Home');
  await expect(page.getByRole('navigation', { name: 'Steps' })).toHaveCount(0);
  await checkPhase(page, '03-home', { fullPage: true });
  for (const [go, heading, shot] of [
    [() => main.getByRole('link', { name: 'Routines' }).click(), 'Routines', '03a-routines'],
    [() => page.getByRole('link', { name: 'Open Knees and standing' }).click(), 'Knees and standing', '03b-routine'],
    [() => main.getByRole('link', { name: 'Exercises' }).click(), 'Exercises', '03c-exercises'],
    [() => page.getByRole('link', { name: 'Open Seated knee extension' }).click(), 'Seated knee extension', '03d-exercise'],
    [() => main.getByRole('link', { name: 'Research' }).click(), 'Research: replay a recorded pose trace', '03e-research'],
    [() => page.goto('./#/nowhere'), 'Page not found', '03f-not-found'],
    [() => page.goto('./#/routines/new'), 'Create a routine', '03g-routine-builder'],
    [() => main.getByRole('link', { name: 'Saved on this computer' }).click(), 'Saved on this computer', '03h-saved'],
  ] as const) {
    await go();
    await visible(page.getByRole('heading', { level: 1, name: heading }));
    await checkPhase(page, shot, { fullPage: true });
  }
  await page.goto('./#/');
  await visible(page.getByRole('heading', { level: 1, name: 'Start a session' }));

  await main.getByRole('link', { name: 'Therapist settings' }).click();
  await visible(page.getByRole('heading', { name: 'Therapist settings' }));
  await checkPhase(page, '04-settings', { fullPage: true });
  // A value out of range is named at its field and in a summary.
  await page.getByRole('group', { name: 'Seated knee extension' }).getByLabel('Hold time', { exact: true }).fill('999');
  await visible(page.getByRole('alert', { name: 'Settings problems' }));
  await checkPhase(page, '04-settings-problem', { keyboard: false });
  await expectNoCspViolation(page);

  // Config error.
  await page.unroute('**/config/targets.json');
  await page.route('**/config/targets.json', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...fileConfig, tracking: { ...fileConfig.tracking, minVisibility: 1.5 } }) }),
  );
  await page.reload();
  await visible(page.getByRole('alert'));
  await checkPhase(page, '02-config-error', { keyboard: false });
  await expectNoCspViolation(page);
});

test('a routine: builder with sets, a saved routine, a skipped set and the routine summary (AC 44, 45)', async ({ page }) => {
  test.setTimeout(180_000);
  await watchCsp(page);
  await page.goto('./#/routines/new');
  await page.getByLabel('Name').fill('Morning');
  for (const option of ['kneeExtension:left', 'kneeExtension:right', 'sitToStand:']) {
    await page.getByLabel('Set to add').selectOption(option);
    await page.getByRole('button', { name: 'Add set' }).click();
  }
  await checkPhase(page, '03i-routine-builder-sets', { fullPage: true });
  await page.getByRole('button', { name: 'Save routine' }).click();
  await visible(page.getByRole('heading', { level: 1, name: 'Morning' }));
  await checkPhase(page, '03j-your-routine', { fullPage: true });
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Home' }).click();
  await visible(page.getByRole('heading', { name: 'Your routines' }));
  await checkPhase(page, '03k-home-your-routines', { fullPage: true, keyboard: false });

  await page.goto('./#/routines/knees-and-standing');
  await page.getByRole('button', { name: 'Start routine' }).click();
  await page.getByRole('button', { name: 'Skip this set' }).click();
  await visible(page.getByRole('heading', { level: 1, name: 'Set skipped' }));
  await checkPhase(page, '15-routine-set-skipped');
  await page.getByRole('button', { name: 'End the routine' }).click();
  await visible(page.getByRole('heading', { level: 1, name: 'Routine summary' }));
  await checkPhase(page, '16-routine-summary', { fullPage: true });
  await expectNoCspViolation(page);
});

for (const mode of ['pending', 'denied'] as const) {
  test(mode === 'pending' ? 'camera starting (AC 38)' : 'camera access denied (AC 2, 38)', async ({ page }) => {
    await watchCsp(page);
    await stubCamera(page, mode);
    await page.goto('./#/exercises/kneeExtension');
    await page.getByRole('button', { name: 'Seated knee extension, left leg' }).click();
    await page.getByRole('button', { name: 'Start the camera' }).click();
    if (mode === 'pending') {
      await visible(page.getByRole('heading', { name: 'Starting the camera' }));
      await expect(page.locator('[aria-current="step"]')).toHaveText(/Set up/);
      await checkPhase(page, '05-camera-starting');
    } else {
      await expect(page.getByRole('alert')).toContainText('Camera access was denied');
      await checkPhase(page, '06-camera-error');
    }
    await expectNoCspViolation(page);
  });
}

test('the set-up guide for each exercise, before the camera starts (AC 38, 40)', async ({ page }) => {
  test.setTimeout(180_000);
  await watchCsp(page);
  await stubCamera(page, 'pending');
  for (const [button, shot, id] of [
    ['Seated knee extension, left leg', '04b-guide-knee-left', 'kneeExtension'],
    ['Seated knee extension, right leg', '04b-guide-knee-right', 'kneeExtension'],
    ['Start sit-to-stand', '04b-guide-sit-to-stand', 'sitToStand'],
    ['Shoulder raise, left arm', '04b-guide-shoulder-left', 'shoulderRaise'],
  ] as const) {
    await page.goto(`./#/exercises/${id}`);
    await page.getByRole('button', { name: button }).click();
    await visible(page.getByRole('heading', { name: /How to set up/ }));
    await expect(page.locator('[aria-current="step"]')).toHaveText(/Set up/);
    await checkPhase(page, shot, { fullPage: true, keyboard: button.startsWith('Seated knee extension, left') });
  }
  await expectNoCspViolation(page);
});

test('position check through the fake camera, with the model loaded under the CSP, and the guide reopened (AC 3, 38, 40)', async ({ page }) => {
  test.setTimeout(120_000);
  await watchCsp(page);
  await page.goto('./#/exercises/shoulderRaise');
  await page.getByRole('button', { name: 'Shoulder raise, right arm' }).click();
  await page.getByRole('button', { name: 'Start the camera' }).click();
  await visible(page.getByRole('heading', { name: 'Get into position' }));
  await expect(page.getByRole('status').first()).toContainText(/can't see you|dim/i, { timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'Start set' })).toHaveCount(0);
  await checkPhase(page, '07-framing-camera');
  // The live picture fits beside the panel at 1280×720, with nothing over it.
  const stage = await page.getByRole('img', { name: 'Skeleton overlay' }).boundingBox();
  expect(stage!.y + stage!.height).toBeLessThanOrEqual(720);

  // "How to set up" opens the guide over the set view; Escape closes it and the check goes on.
  await page.getByRole('button', { name: 'How to set up' }).click();
  await visible(page.getByRole('dialog', { name: 'How to set up' }));
  await expect(page.getByRole('button', { name: 'Close the guide' })).toBeFocused();
  await checkPhase(page, '07b-guide-dialog', { keyboard: false });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'How to set up' })).toBeFocused();
  await visible(page.getByRole('heading', { name: 'Get into position' }));
  await expectNoCspViolation(page);
});

test('every phase of a set, replayed: framing to summary (AC 5, 6, 16, 38)', async ({ page }) => {
  test.setTimeout(300_000);
  await watchCsp(page);
  await page.route('**/config/targets.json', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slowConfig) }));
  const trace = kneeTrace({
    side: 'left',
    segments: [
      { ms: 10_000, noPose: true }, // framing: can't see you
      { ms: 1_500, flexion: 90 }, // framing passes and calibration starts by itself
      { ms: 9_000, noPose: true }, // calibration interrupted: back to set-up (AC 30)
      { ms: 23_000, flexion: 90 }, // calibration restarts, 10 s calibration, 10 s countdown, then the set
      { ms: 6_000, flexion: 90 }, // active, no cue yet
      ...extension(25, 1500), // short of the target: advice cue
      { ms: 9_000, flexion: 90 },
      ...extension(5, 3500), // a counted hold: positive cue
      { ms: 9_000, flexion: 90 },
      { ms: 14_000, noPose: true }, // tracking lost
      { ms: 40_000, flexion: 90 }, // recovers, resumes and runs until End set
    ],
  });
  await page.goto('./#/research');
  await page.getByLabel('Pose trace file (.json)').setInputFiles({ name: 'design.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(trace)) });
  await page.getByRole('button', { name: 'Replay trace' }).click();

  const current = page.locator('[aria-current="step"]');
  await visible(page.getByRole('heading', { name: 'Get into position' }));
  await expect(page.getByRole('status').first()).toContainText(/can't see you/i, { timeout: 10_000 });
  await expect(current).toHaveText(/Set up/);
  await checkPhase(page, '08-framing');

  await visible(page.getByText('The still hold starts again by itself'), 30_000);
  await expect(page.getByRole('heading', { name: 'Get into position' })).toBeVisible();
  await expect(current).toHaveText(/Set up/);
  await checkPhase(page, '08b-calibration-interrupted');

  await visible(page.getByRole('heading', { name: 'Sit still for a moment' }), 30_000);
  await expect(current).toHaveText(/Calibrate/);
  await checkPhase(page, '09-calibration');

  await visible(page.getByLabel('Countdown'), 30_000);
  await expect(current).toHaveText(/Exercise/);
  await checkPhase(page, '10-countdown');

  const feedback = page.getByRole('status', { name: 'Feedback' });
  await visible(feedback, 30_000);
  await checkPhase(page, '11-active');
  // R-V2, AC 38: at 1280×720 the counter is at least 96 px tall and the cue at least 32 px, both in view.
  const counter = page.getByLabel('Repetitions', { exact: true });
  const size = await counter.evaluate((el) => ({ font: parseFloat(getComputedStyle(el).fontSize), height: el.getBoundingClientRect().height }));
  expect(size.font).toBeGreaterThanOrEqual(96);
  expect(size.height).toBeGreaterThanOrEqual(96);
  expect(await feedback.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(32);
  await expect(counter).toBeInViewport();
  await expect(feedback).toBeInViewport();
  await expect(page.getByLabel('Hold timer')).toBeInViewport();

  await expect(feedback).toContainText(/straighten/i, { timeout: 30_000 });
  // With an advice cue on screen, the whole panel still fits at 1280×720 (every cue and phase of
  // every exercise: 'the set panel fits at 1280×720' below).
  await expect(page.getByRole('button', { name: 'End set' })).toBeInViewport({ ratio: 1 });
  await checkPhase(page, '12-active-advice', { keyboard: false });
  await expect(feedback).toContainText(/steady hold/i, { timeout: 30_000 });
  await expect(counter).toHaveText('1');
  await checkPhase(page, '13-active-positive', { keyboard: false });

  await expect(page.getByRole('alert')).toContainText("Can't see you well", { timeout: 30_000 });
  await expect(page.getByRole('status', { name: 'Feedback' })).toHaveCount(0);
  await expect(current).toHaveText(/Exercise/);
  await checkPhase(page, '14-tracking-lost');
  const lost = await page.getByRole('alert').evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(lost).toBeGreaterThanOrEqual(28);

  // Recovered and resumed by itself, through the position check (the fit tests below see that state);
  // then End set from the keyboard (Escape).
  await visible(page.getByRole('status', { name: 'Feedback' }), 60_000);
  await page.keyboard.press('Escape');
  await visible(page.getByRole('heading', { name: 'Set summary' }));
  await expect(current).toHaveText(/Summary/);
  await checkPhase(page, '15-summary', { fullPage: true });
  await page.getByText('Research export').click();
  await checkPhase(page, '15-summary-export-open', { fullPage: true, keyboard: false });
  await expectNoCspViolation(page);
});

// R-V2, AC 38: the whole set panel (counter, readouts, "Set complete.", cue, buttons) fits at 1280×720
// in every phase of every exercise, with no scrolling. The replay is sampled until the summary; on
// every sample that shows a cue, each of that exercise's cue texts is put in its place in turn and the
// panel measured, so the longest cue is checked in every state, including "Set complete.". Repetition
// targets are lowered (timings and thresholds are not) so each set reaches "Set complete." quickly.
// `setComplete`: whether the set shows "Set complete." with a cue before the summary. A knee extension
// set ends on the frame that counts its last repetition (the attempt has ended), so it never does here.
const FIT_SETS: Array<{
  exercise: 'kneeExtension' | 'sitToStand' | 'shoulderRaise';
  side?: 'left' | 'right';
  reps: number;
  setComplete: boolean;
  trace: () => PoseTrace;
}> = [
  {
    exercise: 'kneeExtension',
    side: 'left',
    reps: 3,
    setComplete: false,
    trace: () =>
      kneeTrace({
        side: 'left',
        seed: 3,
        segments: [
          ...SETTLE,
          ...extension(5, 3500),
          ...extension(25, 1500),
          ...extension(5, 1500),
          { ms: 1500, noPose: true },
          { ms: 10_000, flexion: 90 }, // recovery, position check, calibration and countdown
          ...extension(5, 3500),
          ...extension(5, 3500),
          { ms: 3000, flexion: 90 },
        ],
      }),
  },
  {
    exercise: 'sitToStand',
    reps: 5,
    setComplete: true,
    trace: () =>
      sitToStandTrace({
        seed: 5,
        segments: [
          ...STS_SETTLE,
          ...cycle(),
          { ms: 1500, noPose: true },
          ...STS_RESUME,
          ...cycle({ up: 1000 }),
          ...cycle({ peak: 0.6 }),
          ...cycle({ down: 1500 }),
          ...cycle({ up: 6000 }),
          ...cycle({ down: 8000 }),
          { ms: 3000, p: 0 },
        ],
      }),
  },
  {
    exercise: 'shoulderRaise',
    side: 'right',
    reps: 3,
    setComplete: true,
    trace: () =>
      shoulderRaiseTrace({
        side: 'right',
        seed: 11,
        segments: [
          ...SR_SETTLE,
          ...raise(95),
          ...raise(60),
          { ms: 1000, from: 5, to: 80 },
          { ms: 1000, lowVisibility: true, elevation: 80 },
          { ms: 1000, from: 80, to: 5 },
          { ms: 8000, elevation: 5 }, // recovery, position check, calibration and countdown
          ...raise(95),
          ...raise(95, { lean: 15 }), // the last repetition, with an advice cue during "Set complete."
          { ms: 3000, elevation: 5 },
        ],
      }),
  },
];

for (const set of FIT_SETS) {
  test(`the set panel fits at 1280×720: ${set.exercise}, every phase and cue (R-V2, AC 38)`, async ({ page }) => {
    test.setTimeout(240_000);
    const config = structuredClone(fileConfig);
    config.exercises[set.exercise].reps = set.reps;
    await page.route('**/config/targets.json', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(config) }));
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('./#/research');
    await page.getByLabel('Pose trace file (.json)').setInputFiles({ name: 'fit.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(set.trace())) });
    await page.getByLabel('Exercise', { exact: true }).selectOption(set.exercise);
    if (set.side) await page.getByLabel(set.exercise === 'shoulderRaise' ? 'Arm' : 'Leg', { exact: true }).selectOption(set.side);
    await page.getByRole('button', { name: 'Replay trace' }).click();
    await visible(page.getByRole('heading', { name: 'Get into position' }));

    // Every rule of an exercise is advice or positive; status rules belong to no exercise.
    const texts = RULES.filter((r) => r.exercise === set.exercise).map((r) => r.text);
    const states = new Set<string>();
    const overflows: string[] = [];
    while (!(await page.getByRole('heading', { name: 'Set summary' }).count())) {
      // One synchronous evaluate: the app cannot render between swapping a cue text in and restoring it.
      const s = await page.evaluate((cueTexts) => {
        const panel = document.querySelector('section[aria-label="Exercise set"]')?.lastElementChild;
        if (!panel) return null;
        const heading = panel.querySelector('h1')?.textContent;
        const state = document.querySelector('[role="alert"]')
          ? 'tracking lost'
          : document.querySelector('[aria-label="Countdown"]')
            ? 'countdown'
            : (heading ?? 'active') + (/Set complete/.test(panel.textContent ?? '') ? ', set complete' : '');
        const bottom = () => panel.getBoundingClientRect().bottom;
        let worst = bottom();
        let worstText = '';
        let probed = false;
        const cue = document.querySelector('[aria-label="Feedback"]');
        const node = cue?.firstChild;
        if (cue?.parentElement?.dataset.kind !== 'none' && node?.nodeType === Node.TEXT_NODE) {
          const shown = node.nodeValue;
          probed = true;
          for (const t of cueTexts) {
            node.nodeValue = t;
            if (bottom() > worst) [worst, worstText] = [bottom(), t];
          }
          node.nodeValue = shown;
        }
        return { state: probed ? `${state} (cue probed)` : state, worst, worstText, height: innerHeight };
      }, texts);
      if (s) {
        states.add(s.state);
        if (s.worst > s.height) overflows.push(`${s.state}: panel bottom ${Math.round(s.worst)} > ${s.height}${s.worstText ? ` with "${s.worstText}"` : ''}`);
      }
      await page.waitForTimeout(100);
    }
    const seen = [...states].join(' | ');
    expect([...new Set(overflows)], seen).toEqual([]);
    const wanted = [/^Get into position/, /still/i, /^countdown$/, /^active \(cue probed\)$/, /^tracking lost$/, /^Get back into position$/];
    if (set.setComplete) wanted.push(/set complete \(cue probed\)$/);
    for (const want of wanted) {
      expect([...states].some((s) => want.test(s)), `${String(want)} in: ${seen}`).toBe(true);
    }
  });
}

test('keyboard alone: open settings and cancel, open an exercise, read the guide, start the camera and go back (AC 38, 41)', async ({ page }) => {
  await stubCamera(page, 'pending');
  await page.goto('./');
  await visible(page.getByRole('heading', { level: 1, name: 'Start a session' }));

  /** Tabs until the focused element's name (its label, else its text) matches. */
  const tabTo = async (name: string) => {
    for (let i = 0; i < 60; i++) {
      await page.keyboard.press('Tab');
      const focused = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        return (el?.getAttribute('aria-label') ?? el?.textContent ?? '').trim();
      });
      if (focused === name) return;
    }
    throw new Error(`Tab never reached ${name}`);
  };

  await tabTo('Therapist settings');
  await page.keyboard.press('Enter');
  await visible(page.getByRole('heading', { level: 1, name: 'Therapist settings' }));
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await tabTo('Cancel');
  await page.keyboard.press('Enter');
  await visible(page.getByRole('heading', { level: 1, name: 'Start a session' }));

  await tabTo('Open Seated knee extension');
  await page.keyboard.press('Enter');
  await visible(page.getByRole('heading', { level: 1, name: 'Seated knee extension' }));
  await tabTo('Seated knee extension, right leg');
  await page.keyboard.press('Enter');
  await visible(page.getByRole('heading', { name: /How to set up/ }));
  await tabTo('Start the camera');
  await page.keyboard.press('Enter');
  await visible(page.getByRole('heading', { name: 'Starting the camera' }));
  await tabTo('Back to exercises');
  await page.keyboard.press('Enter');
  await visible(page.getByRole('heading', { level: 1, name: 'Seated knee extension' }));
  await expect(page).toHaveURL(/#\/exercises\/kneeExtension$/);
});

test('the built page carries the content security policy', async ({ page }) => {
  await page.goto('./');
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("connect-src 'self'");
  expect(csp).not.toMatch(/'unsafe-inline'|'unsafe-eval'|\*/);
});
