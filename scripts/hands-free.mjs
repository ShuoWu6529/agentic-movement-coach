#!/usr/bin/env node
// hands-free (PLANS.md §13.4 V2, SPEC E-V2, AC 30–32): plays a development clip into the production
// build through Chrome's fake camera and never touches it after choosing the exercise and "Start the
// camera": it records which steps the app goes through by itself, and downloads the session log if
// the set started. Variants of the same clip:
//   --crop-bottom F   zoom each frame so its bottom F of the height leaves the picture (the feet, AC 31);
//                     the set must stay in set-up and name what is out.
//   --blackout S:D    black frames from S s to S+D s of clip time (the camera covered, AC 32); the set
//                     must pause and resume by itself, keeping completed repetitions.
//
//   node scripts/hands-free.mjs CLIP --exercise kneeExtension|sitToStand|shoulderRaise [--side left|right]
//        [--out DIR] [--crop-bottom 0.15] [--blackout 28:2] [--expect start|no-start] [--reuse]
//
// `npm run build` first. The clip must be one v2 may use (PLANS.md §13.3: development takes and the
// team's own clips, never the test split); outputs go under data/ (C-4). --reuse keeps an earlier
// extract's trace.json and clip.y4m in OUT. Exit status 0 when the expectation holds, 1 otherwise.

/* global document -- used inside page.evaluate callbacks, which run in the browser */
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, rmSync, writeFileSync, writeSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import { extract } from './extract.mjs';
import { ROOT } from './lib/core.mjs';
import { forbiddenReason } from './lib/equivalence.mjs';
import { blackFrame, cropBottomFrame, y4mFrameBytes } from './lib/y4m.mjs';

const BUTTON = {
  kneeExtension: (side) => `Seated knee extension, ${side} leg`,
  shoulderRaise: (side) => `Shoulder raise, ${side} arm`,
  sitToStand: () => /^Start sit-to-stand/,
};
const CAMERA_FIT = { width: 1280, height: 720 };
const PAD_START_MS = 10_000;
const PAD_END_MS = 6_000;
const log = (m) => console.error(`hands-free: ${m}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Copies a y4m file frame by frame, replacing each frame with `fn(frame, index)`. Returns the header. */
function transformY4m(src, dst, fn) {
  const fd = openSync(src, 'r');
  const head = Buffer.alloc(256);
  readSync(fd, head, 0, 256, 0);
  const nl = head.indexOf(0x0a);
  const header = head.subarray(0, nl).toString('latin1');
  const field = (k) => header.split(' ').find((p) => p.startsWith(k))?.slice(1);
  const width = Number(field('W'));
  const height = Number(field('H'));
  const [num, den] = field('F').split(':').map(Number);
  const bytes = y4mFrameBytes(width, height);
  const out = openSync(dst, 'w');
  const buf = Buffer.alloc(6 + bytes);
  try {
    writeSync(out, head.subarray(0, nl + 1));
    let pos = nl + 1;
    for (let i = 0; ; i++) {
      const n = readSync(fd, buf, 0, 6 + bytes, pos);
      if (n === 0) break;
      if (n !== 6 + bytes) throw new Error(`short frame ${i}`);
      pos += n;
      writeSync(out, buf.subarray(0, 6));
      writeSync(out, fn(buf.subarray(6), i, { width, height, fps: num / den }));
    }
  } finally {
    closeSync(fd);
    closeSync(out);
  }
  return { width, height, fps: num / den };
}

async function liveRun({ y4m, exercise, side, durationMs, outFile }) {
  if (!existsSync(join(ROOT, 'dist/index.html'))) throw new Error('no production build: run `npm run build` first');
  const server = await preview({ root: ROOT, configFile: false, base: './', logLevel: 'error', preview: { host: '127.0.0.1', port: 0, strictPort: false } });
  const url = `${server.resolvedUrls.local[0]}?delegate=cpu`;
  const args = ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${y4m}`];
  const browser = await chromium.launch({ headless: true, args });
  const timeline = [];
  let gotLog = false;
  try {
    const context = await browser.newContext({ permissions: ['camera'], acceptDownloads: true, viewport: { width: 1280, height: 720 } });
    const page = await context.newPage();
    page.on('crash', () => log('the page crashed'));
    await page.goto(url);
    // The only two clicks: the exercise, and "Start the camera" on the set-up guide.
    await page.getByRole('button', { name: BUTTON[exercise](side) }).click();
    await page.getByRole('button', { name: 'Start the camera' }).click();
    const opened = Date.now();
    const summary = page.getByRole('heading', { name: 'Set summary' });
    let last = '';
    while (Date.now() < opened + durationMs && !(await summary.isVisible())) {
      const now = await page.evaluate(() => {
        const step = document.querySelector('[aria-current="step"] span:nth-child(2)')?.textContent ?? '';
        const panel = document.querySelector('section[aria-label="Exercise set"]')?.lastElementChild;
        const heading = panel?.querySelector('h1')?.textContent ?? document.querySelector('main h1')?.textContent ?? '';
        const status = [...(panel?.querySelectorAll('[role="status"],[role="alert"]') ?? [])].map((e) => e.textContent?.trim()).filter(Boolean).join(' | ');
        const reps = document.querySelector('output[aria-label="Repetitions"]')?.textContent ?? '';
        const buttons = [...document.querySelectorAll('main button')].map((b) => b.textContent?.trim());
        return { step, heading, status, reps, buttons };
      });
      const key = `${now.step} | ${now.heading} | ${now.status} | reps ${now.reps}`;
      if (key !== last) {
        last = key;
        const t = (Date.now() - opened) / 1000;
        timeline.push({ t, ...now });
        log(`${t.toFixed(1)} s: [${now.step}] ${now.heading}: ${now.status.slice(0, 120)}${now.reps ? ` (reps ${now.reps})` : ''}`);
      }
      await sleep(100);
    }
    if (!(await summary.isVisible())) {
      // Escape ends a started set (R-V4); before the set starts it does nothing.
      await page.keyboard.press('Escape');
      await sleep(500);
    }
    if (await summary.isVisible()) {
      await page.getByText('Research export').click();
      const downloading = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Download session log' }).click();
      await (await downloading).saveAs(outFile);
      gotLog = true;
    }
  } finally {
    await browser.close();
    await new Promise((r) => server.httpServer.close(r));
  }
  return { timeline, gotLog };
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      exercise: { type: 'string' },
      side: { type: 'string' },
      out: { type: 'string' },
      'crop-bottom': { type: 'string' },
      blackout: { type: 'string' },
      expect: { type: 'string', default: 'start' },
      reuse: { type: 'boolean', default: false },
    },
  });
  const [clip] = positionals;
  const { exercise, side } = values;
  if (!clip || !BUTTON[exercise] || (exercise !== 'sitToStand' && side !== 'left' && side !== 'right') || !['start', 'no-start'].includes(values.expect)) {
    console.error('usage: hands-free CLIP --exercise kneeExtension|sitToStand|shoulderRaise [--side left|right] [--out DIR] [--crop-bottom F] [--blackout S:D] [--expect start|no-start] [--reuse]');
    process.exit(2);
  }
  const dataRel = relative(join(ROOT, 'data'), resolve(clip));
  if (!dataRel.startsWith('..') && forbiddenReason(dataRel)) throw new Error(forbiddenReason(dataRel));
  const out = resolve(values.out ?? join(dirname(resolve(clip)), 'hands-free'));
  mkdirSync(out, { recursive: true });
  const y4m = join(out, 'clip.y4m');
  const tracePath = join(out, 'trace.json');
  if (!(values.reuse && existsSync(y4m) && existsSync(tracePath))) {
    log('extracting the clip (trace and fake-camera file)');
    const { trace } = await extract(clip, { y4mPath: y4m, fit: CAMERA_FIT, padStartMs: PAD_START_MS, padEndMs: PAD_END_MS, log });
    writeFileSync(tracePath, JSON.stringify(trace));
  }
  const durationS = JSON.parse(readFileSync(tracePath, 'utf8')).frames.at(-1).t / 1000;

  let played = y4m;
  const crop = values['crop-bottom'] ? Number(values['crop-bottom']) : 0;
  const blackout = values.blackout ? values.blackout.split(':').map(Number) : null;
  if (crop || blackout) {
    played = join(out, `clip${crop ? `-crop${crop}` : ''}${blackout ? `-blackout${blackout.join('-')}` : ''}.y4m`);
    let black = null;
    const info = transformY4m(y4m, played, (frame, i, { width, height, fps }) => {
      const t = i / fps - PAD_START_MS / 1000; // clip time of this frame
      if (blackout && t >= blackout[0] && t < blackout[0] + blackout[1]) return (black ??= blackFrame(width, height));
      return crop ? cropBottomFrame(frame, width, height, crop) : frame;
    });
    log(`variant written: ${relative(process.cwd(), played)} (${info.width}×${info.height})`);
  }

  const logFile = join(out, `live-log${crop ? `-crop${crop}` : ''}${blackout ? `-blackout${blackout.join('-')}` : ''}.json`);
  rmSync(logFile, { force: true });
  const { timeline, gotLog } = await liveRun({ y4m: played, exercise, side, durationMs: PAD_START_MS + durationS * 1000 + PAD_END_MS / 2, outFile: logFile });
  if (played !== y4m) rmSync(played, { force: true });

  const steps = [...new Set(timeline.map((s) => s.step))];
  const startButtons = timeline.some((s) => s.buttons.some((b) => /^(Start set|Resume)$/.test(b ?? '')));
  const lines = [`# hands-free: ${relative(ROOT, resolve(clip))} (${exercise}${side ? ` ${side}` : ''})${crop ? `, bottom ${crop * 100}% cut` : ''}${blackout ? `, camera black ${blackout[0]}–${blackout[0] + blackout[1]} s` : ''}`, ''];
  lines.push(`Steps seen, in order: ${steps.join(' → ')}. Start set or Resume button ever shown: ${startButtons ? 'yes' : 'no'}.`, '');
  let ok = !startButtons;
  if (gotLog) {
    const sessionLog = JSON.parse(readFileSync(logFile, 'utf8'));
    const ev = sessionLog.events;
    const phases = ev.filter((e) => e.type === 'phase' || e.type === 'tracking_lost').map((e) => `${(e.t / 1000).toFixed(1)} s ${e.phase ?? 'tracking lost'}`);
    const attempts = ev.filter((e) => e.type === 'attempt');
    const lost = ev.find((e) => e.type === 'tracking_lost');
    const resumedAt = lost ? ev.find((e) => e.type === 'phase' && e.phase === 'active' && e.t > lost.t) : null;
    lines.push(`Session log (live clock, ms from the camera opening): ${phases.join(', ')}.`);
    lines.push(`Repetitions ${sessionLog.frames.at(-1)?.rep ?? 0}; attempts ${attempts.map((a) => `${a.counted ? 'counted' : 'not counted'} at ${(a.t / 1000).toFixed(1)} s`).join(', ') || 'none'}.`);
    if (lost) {
      const repsAtLoss = sessionLog.frames.find((f) => f.t >= lost.firstBadT)?.rep;
      const between = sessionLog.frames.filter((f) => f.t >= lost.firstBadT && (!resumedAt || f.t <= resumedAt.t)).map((f) => f.rep);
      lines.push(`Tracking lost at ${(lost.t / 1000).toFixed(1)} s with ${repsAtLoss} repetitions; resumed by itself: ${resumedAt ? `yes, at ${(resumedAt.t / 1000).toFixed(1)} s` : 'no'}; repetitions while paused: ${[...new Set(between)].join(', ')}.`);
      if (blackout) ok &&= Boolean(resumedAt) && new Set(between).size === 1;
    } else if (blackout) {
      lines.push('No tracking loss was logged.');
      ok = false;
    }
    ok &&= values.expect === 'start' && phases.some((p) => p.endsWith('active'));
  } else {
    const lastSeen = timeline.at(-1);
    lines.push(`The set never started (no session log). Last message: ${lastSeen ? `"${lastSeen.status}"` : 'none'}.`);
    const messages = [...new Set(timeline.map((s) => s.status))].filter(Boolean);
    lines.push('', 'Messages shown:', ...messages.map((m) => `- ${m}`));
    ok &&= values.expect === 'no-start' && !steps.includes('Calibrate') && !steps.includes('Exercise');
  }
  lines.push('', `Expected: ${values.expect === 'start' ? 'the set starts' : 'the set does not start'}${blackout ? ' and resumes by itself' : ''}. **${ok ? 'PASS' : 'FAIL'}**`);
  const report = `${lines.join('\n')}\n`;
  const reportFile = join(out, `report${crop ? `-crop${crop}` : ''}${blackout ? `-blackout${blackout.join('-')}` : ''}.md`);
  writeFileSync(reportFile, report);
  writeFileSync(reportFile.replace(/\.md$/, '-timeline.json'), JSON.stringify(timeline, null, 1));
  process.stdout.write(report);
  process.exit(ok ? 0 : 1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main().catch((e) => {
  log(e.message);
  process.exit(1);
});
