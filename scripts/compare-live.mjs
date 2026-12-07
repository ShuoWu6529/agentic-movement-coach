#!/usr/bin/env node
// The live-versus-replay check (PLANS.md §8 M6). Runs one set of a clip twice and compares them:
//  1. extract turns the clip into a pose trace and a .y4m file (first and last frames held as padding);
//  2. replay turns the trace into a session log, as the evaluation does;
//  3. the production build (`npm run build` first) runs live in Chromium with the .y4m as its fake
//     camera: Start set and Resume are pressed as soon as they are enabled, End set when the clip is over,
//     and the session log is downloaded;
//  4. the two logs must have the same repetition count and attempt peaks within --tolerance-deg.
//
//   node scripts/compare-live.mjs CLIP --exercise kneeExtension|sitToStand|shoulderRaise [--side left|right]
//        [--out DIR] [--tolerance-deg 2] [--gpu] [--channel chrome] [--headed] [--keep-y4m]
//
// The clip should open with the person still in the calibration pose for about 10 s, and must be a
// recording the owner may use (a team member, SPEC O-5); keep it and the outputs under data/ (C-4).
// Writes trace.json, replay-log.json, live-log.json and report.md to --out (default: compare-live/
// next to the clip). Exit status 0 on a match, 3 when the live run was too slow to judge (median frame
// rate below tracking.minFps: inconclusive), 1 otherwise.
//
// The live app runs the model on its CPU delegate by default (its research switch ?delegate=cpu), the
// same one extract uses; --gpu lets it try the GPU first as patients' browsers do (only useful with a
// hardware GPU, e.g. --channel chrome --headed).

import { existsSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import { extract } from './extract.mjs';
import { compareLogs, compareReport } from './lib/compare.mjs';
import { ROOT } from './lib/core.mjs';
import { loadReplay } from './replay.mjs';

const BUTTON = {
  kneeExtension: (side) => `Seated knee extension, ${side} leg`,
  shoulderRaise: (side) => `Shoulder raise, ${side} arm`,
  sitToStand: () => /^Sit-to-stand/,
};

/**
 * The camera size the app asks for (src/pose/camera.ts: ideal 1280 × 720). The fake-camera clip and the
 * replayed trace are made at this size: when Chrome has to scale fake-camera frames, the model in a
 * headless browser (software WebGL) reads them with the wrong geometry (skeleton shrunk and shifted,
 * found 2026-12-06), and at the same size both runs see the same pixels.
 */
const CAMERA_FIT = { width: 1280, height: 720 };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (m) => console.error(`compare-live: ${m}`);

export async function liveRun({ y4m, exercise, side, durationMs, gpu, channel, headed, outFile }) {
  if (!existsSync(join(ROOT, 'dist/index.html'))) throw new Error('no production build: run `npm run build` first');
  const server = await preview({ root: ROOT, configFile: false, base: './', logLevel: 'error', preview: { host: '127.0.0.1', port: 0, strictPort: false } });
  // The model needs WebGL even on its CPU delegate (to read video frames), so WebGL stays on. Without --gpu
  // the app is opened with its research switch ?delegate=cpu (src/app/deps.ts), the delegate extract uses:
  // a headless browser has only a software GPU, too slow for a live set.
  const url = server.resolvedUrls.local[0] + (gpu ? '' : '?delegate=cpu');
  const args = ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${y4m}`];
  const browser = await chromium.launch({ channel, headless: !headed, args });
  try {
    const context = await browser.newContext({ permissions: ['camera'], acceptDownloads: true });
    const page = await context.newPage();
    page.on('console', (m) => /XNNPACK delegate/.test(m.text()) && log('the live model runs on the CPU delegate'));
    page.on('crash', () => log('the page crashed'));
    await page.goto(url);
    // The fake camera starts the clip when the camera opens, just after this click.
    await page.getByRole('button', { name: BUTTON[exercise](side) }).click();
    const opened = Date.now();
    await page.getByRole('heading', { name: 'Check your position' }).waitFor({ timeout: 60_000 });
    log('camera open, model loaded; running the set live');
    const deadline = opened + durationMs;
    const summary = page.getByRole('heading', { name: 'Set summary' });
    let said = '';
    while (Date.now() < deadline && !(await summary.isVisible())) {
      // What the app tells the patient (position check, calibration, pauses), whenever it changes.
      const now = (await page.getByRole('status').allTextContents().catch(() => [])).join(' | ').replace(/\s+/g, ' ').trim();
      if (now && now !== said) {
        said = now;
        log(`app at ${((Date.now() - opened) / 1000).toFixed(1)} s: ${now.slice(0, 160)}`);
      }
      for (const name of ['Start set', 'Resume']) {
        const b = page.getByRole('button', { name, exact: true });
        if ((await b.count()) && (await b.isEnabled())) {
          await b.click();
          log(`pressed ${name} at ${((Date.now() - opened) / 1000).toFixed(1)} s`);
        }
      }
      await sleep(100);
    }
    if (!(await summary.isVisible())) {
      const end = page.getByRole('button', { name: 'End set', exact: true });
      if (!(await end.count())) throw new Error('the live set never started (framing or calibration did not pass on the fake camera)');
      await end.click();
      log(`pressed End set at ${((Date.now() - opened) / 1000).toFixed(1)} s`);
    }
    await summary.waitFor({ timeout: 30_000 });
    await page.getByText('Research export').click();
    const downloading = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download session log' }).click();
    await (await downloading).saveAs(outFile);
  } finally {
    await browser.close();
    await new Promise((r) => server.httpServer.close(r));
  }
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      exercise: { type: 'string' },
      side: { type: 'string' },
      out: { type: 'string' },
      'tolerance-deg': { type: 'string', default: '2' },
      'pad-start-ms': { type: 'string', default: '10000' },
      'pad-end-ms': { type: 'string', default: '6000' },
      gpu: { type: 'boolean', default: false },
      channel: { type: 'string' },
      headed: { type: 'boolean', default: false },
      'keep-y4m': { type: 'boolean', default: false },
    },
  });
  const [clip] = positionals;
  const { exercise, side } = values;
  if (!clip || !BUTTON[exercise] || (exercise !== 'sitToStand' && side !== 'left' && side !== 'right')) {
    console.error('usage: compare-live CLIP --exercise kneeExtension|sitToStand|shoulderRaise [--side left|right] [--out DIR] [--tolerance-deg 2] [--gpu] [--channel chrome] [--headed] [--keep-y4m]');
    process.exit(2);
  }
  const out = resolve(values.out ?? join(dirname(resolve(clip)), 'compare-live'));
  mkdirSync(out, { recursive: true });
  const y4m = join(out, 'clip.y4m');
  const padStartMs = Number(values['pad-start-ms']);
  const padEndMs = Number(values['pad-end-ms']);
  const toleranceDeg = Number(values['tolerance-deg']);

  log('extracting the clip (trace and fake-camera file)');
  const { trace, summary } = await extract(clip, { y4mPath: y4m, fit: CAMERA_FIT, padStartMs, padEndMs, channel: values.channel, log });
  writeFileSync(join(out, 'trace.json'), JSON.stringify(trace));
  log(`${summary.frames} frames, a pose in ${summary.poses}; fake-camera file ${summary.y4m.frames} frames at ${summary.y4m.fps} fps, ${(statSync(y4m).size / 1e6).toFixed(0)} MB`);

  const replayFile = await loadReplay({ configPath: join(ROOT, 'public/config/targets.json') });
  const replayed = replayFile(join(out, 'trace.json'), { exercise, side: side ?? null });
  if (!replayed.ok) throw new Error(`replay: ${replayed.reason}`);
  writeFileSync(join(out, 'replay-log.json'), replayed.text);

  const liveFile = join(out, 'live-log.json');
  // End the live set in the middle of the end padding, before the fake camera loops the clip.
  await liveRun({ y4m, exercise, side, durationMs: padStartMs + summary.duration + padEndMs / 2, gpu: values.gpu, channel: values.channel, headed: values.headed, outFile: liveFile });
  if (!values['keep-y4m']) rmSync(y4m, { force: true });

  const live = JSON.parse(await (await import('node:fs/promises')).readFile(liveFile, 'utf8'));
  const result = compareLogs(live, replayed.log, { toleranceDeg });
  const report = compareReport(result, { clip, live, replay: replayed.log, toleranceDeg });
  writeFileSync(join(out, 'report.md'), report);
  process.stdout.write(report);
  log(`wrote ${out}`);
  process.exit(result.verdict === 'match' ? 0 : result.verdict === 'inconclusive' ? 3 : 1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main().catch((e) => {
  log(e.message);
  process.exit(1);
});
