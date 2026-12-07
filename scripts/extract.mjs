#!/usr/bin/env node
// extract (PLANS.md §7): turns a video into a pose trace (v2) with the app's own model file, VIDEO
// running mode and brightness measure, decoding in a Playwright browser one frame at a time. Frame `t`
// is the video's media time in ms, so session logs replayed from the trace line up with the labels.
// Fails, and writes nothing, if the browser skips a frame.
//
//   node scripts/extract.mjs VIDEO [--out trace.json] [--delegate cpu|gpu] [--fit WxH] [--channel chrome] [--headed]
//                            [--y4m clip.y4m [--pad-start-ms 10000] [--pad-end-ms 5000]]
//
// --fit scales frames down (never up) to fit WxH before the model and the .y4m see them; compare-live
// uses the camera size the app asks for. Without it the video's own size is used, as for evaluation.
//
// The model runs on the CPU delegate by default: headless browsers usually have only a software GPU
// (about 15× slower here), and CPU results do not depend on the graphics hardware. The trace records
// the delegate used; the live app uses the GPU where it can.
//
// Decoding (checked in M6 with Playwright's Chromium 159): WebM (VP8, VP9, AV1) and H.264 MP4 decode
// frame by frame; HEVC does not. Transcode anything else first (for example HEVC .mov from a phone):
//   ffmpeg -i in.mov -c:v libvpx-vp9 -crf 18 -b:v 0 -an out.webm
// `--channel chrome` uses an installed Google Chrome instead, which may decode more.
//
// --y4m also writes the decoded frames as a YUV4MPEG2 file for Chrome's fake camera, with the first and
// last frames held for the padding, for the live-versus-replay check (scripts/compare-live.mjs). The
// .y4m has a constant frame rate, so frames are placed by their own media times: a variable-frame-rate
// clip keeps its real timing, with frames held or left out as needed (reported).
//
// Everything runs on 127.0.0.1; the video and trace never leave this computer (C-2, C-4).

/* global window -- used inside page.evaluate and page.waitForFunction callbacks, which run in the browser */
import { createWriteStream, existsSync, mkdtempSync, openSync, readSync, closeSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { ROOT } from './lib/core.mjs';
import { resampleIndices, y4mHeader } from './lib/y4m.mjs';

const USAGE = 'usage: extract VIDEO [--out FILE] [--delegate cpu|gpu] [--fit WxH] [--channel chrome] [--headed] [--y4m FILE [--pad-start-ms N] [--pad-end-ms N]]';
const MODEL = join(ROOT, 'public/models/pose_landmarker_full.task');
const WASM = join(ROOT, 'public/wasm');

const round = (v, digits) => Math.round(v * 10 ** digits) / 10 ** digits;

function medianInterval(frames) {
  const d = frames.slice(1).map((f, i) => f.t - frames[i].t).sort((a, b) => a - b);
  return d[Math.floor(d.length / 2)] ?? 1000 / 30;
}

/**
 * Extracts a pose trace from `video`. Returns { trace, summary }. With `y4mPath`, also writes the
 * decoded frames there. Throws on a decoding problem or a skipped frame.
 */
export async function extract(video, { channel, headed = false, delegate = 'CPU', fit, y4mPath, padStartMs = 10_000, padEndMs = 5_000, log = () => {} } = {}) {
  if (!existsSync(MODEL) || !existsSync(WASM)) throw new Error('the pose model or wasm is missing: run `npm run fetch-models` first');
  const abs = resolve(video);
  if (!existsSync(abs)) throw new Error(`no such video: ${video}`);

  const server = await createServer({
    root: ROOT,
    configFile: false,
    logLevel: 'error',
    cacheDir: join(ROOT, 'node_modules/.vite-extract'),
    server: { host: '127.0.0.1', port: 0, strictPort: false, fs: { allow: [ROOT, dirname(abs)] }, forwardConsole: false },
    optimizeDeps: { include: ['@mediapipe/tasks-vision'] },
  });
  await server.listen();
  const base = server.resolvedUrls.local[0];
  const browser = await chromium.launch({ channel, headless: !headed, args: ['--autoplay-policy=no-user-gesture-required'] });
  const tmp = y4mPath ? mkdtempSync(join(tmpdir(), 'extract-')) : null;
  const raw = tmp ? join(tmp, 'frames.i420') : null;
  const rawOut = raw ? createWriteStream(raw) : null;
  const frames = [];
  const started = Date.now();
  try {
    const page = await browser.newPage();
    page.on('pageerror', (e) => log(`page error: ${e.message}`));
    page.on('console', (m) => m.text().startsWith('extract: ') && log(m.text().slice(9)));
    await page.exposeFunction('__extractFrame', (f) => {
      frames.push({
        t: round(f.t, 3),
        lm: f.lm ? f.lm.map((v) => round(v, 5)) : null,
        world: f.world ? f.world.map((v) => round(v, 5)) : null,
        ...(f.luma !== undefined ? { luma: round(f.luma, 1) } : {}),
      });
      if (frames.length % 300 === 0) log(`${frames.length} frames, ${(f.t / 1000).toFixed(1)} s`);
    });
    await page.exposeFunction('__extractI420', (b64) => new Promise((ok) => rawOut.write(Buffer.from(b64, 'base64'), ok)));
    await page.goto(`${base}scripts/extract/index.html`);
    await page.waitForFunction(() => typeof window.runExtract === 'function');
    const summary = await page.evaluate((opts) => window.runExtract(opts), { url: `/@fs${abs}`, y4m: Boolean(y4mPath), delegate, fit });
    if (summary.skipped > 0) {
      throw new Error(`the browser skipped ${summary.skipped} frame(s) while decoding; no trace written. Try again, or with --headed or --channel chrome.`);
    }
    if (frames.length === 0) throw new Error('no frames were decoded');
    let y4m = null;
    const trace = {
      schemaVersion: 2,
      model: { variant: 'full', delegate: summary.delegate },
      video: { width: summary.width, height: summary.height },
      frames,
    };
    if (y4mPath) {
      await new Promise((ok) => rawOut.end(ok));
      y4m = writeY4m(raw, y4mPath, { width: summary.width, height: summary.height, frameMs: medianInterval(frames), times: frames.map((f) => f.t), padStartMs, padEndMs });
      if (y4m.held || y4m.skipped) {
        log(`variable frame rate: the fake-camera clip runs at ${y4m.fps} fps by the frames' own times, with ${y4m.held} frame(s) held and ${y4m.skipped} not shown`);
      }
    }
    const poses = frames.filter((f) => f.lm).length;
    return {
      trace,
      summary: { ...summary, poses, fps: round(1000 / medianInterval(frames), 2), seconds: round((Date.now() - started) / 1000, 1), y4m },
    };
  } finally {
    rawOut?.destroy();
    if (tmp) rmSync(tmp, { recursive: true, force: true });
    await browser.close();
    await server.close();
  }
}

/**
 * Writes the decoded frames as a constant-rate .y4m at the median frame interval. Frames are placed by
 * their own media times (resampleIndices), so a variable-frame-rate clip plays at its real speed on the
 * fake camera, as its trace does in replay. The first and last frames are held for the padding.
 */
function writeY4m(raw, out, { width, height, frameMs, times, padStartMs, padEndMs }) {
  const frameBytes = width * height + 2 * Math.ceil(width / 2) * Math.ceil(height / 2);
  if (statSync(raw).size !== frameBytes * times.length) throw new Error('internal: the decoded frames do not add up');
  const { indices, held, skipped } = resampleIndices(times, frameMs);
  const padStart = Math.round(padStartMs / frameMs);
  const padEnd = Math.round(padEndMs / frameMs);
  const fps1000 = Math.round(1000_000 / frameMs);
  const fd = openSync(raw, 'r');
  const outFd = openSync(out, 'w');
  const buf = Buffer.alloc(frameBytes);
  const marker = Buffer.from('FRAME\n');
  const put = (b) => writeFileSync(outFd, b);
  try {
    put(y4mHeader({ width, height, fpsNum: fps1000, fpsDen: 1000 }));
    const frameAt = (i) => {
      readSync(fd, buf, 0, frameBytes, i * frameBytes);
      return buf;
    };
    frameAt(indices[0]);
    for (let i = 0; i < padStart; i++) put(Buffer.concat([marker, buf]));
    for (const i of indices) put(Buffer.concat([marker, frameAt(i)]));
    for (let i = 0; i < padEnd; i++) put(Buffer.concat([marker, buf]));
  } finally {
    closeSync(fd);
    closeSync(outFd);
  }
  return { frames: padStart + indices.length + padEnd, fps: round(fps1000 / 1000, 2), held, skipped };
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: 'string' },
      channel: { type: 'string' },
      headed: { type: 'boolean', default: false },
      delegate: { type: 'string', default: 'cpu' },
      fit: { type: 'string' },
      y4m: { type: 'string' },
      'pad-start-ms': { type: 'string', default: '10000' },
      'pad-end-ms': { type: 'string', default: '5000' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help || positionals.length !== 1) {
    console.log(USAGE);
    process.exit(values.help ? 0 : 2);
  }
  const video = positionals[0];
  const out = resolve(values.out ?? join(dirname(resolve(video)), 'trace.json'));
  let fit;
  if (values.fit) {
    const m = /^(\d+)x(\d+)$/.exec(values.fit);
    if (!m) {
      console.error('extract: --fit must look like 1280x720');
      process.exit(2);
    }
    fit = { width: Number(m[1]), height: Number(m[2]) };
  }
  const delegate = values.delegate.toUpperCase();
  if (delegate !== 'CPU' && delegate !== 'GPU') {
    console.error('extract: --delegate must be cpu or gpu');
    process.exit(2);
  }
  try {
    const { trace, summary } = await extract(video, {
      channel: values.channel,
      headed: values.headed,
      delegate,
      fit,
      y4mPath: values.y4m ? resolve(values.y4m) : undefined,
      padStartMs: Number(values['pad-start-ms']),
      padEndMs: Number(values['pad-end-ms']),
      log: (m) => console.error(`extract: ${m}`),
    });
    writeFileSync(out, JSON.stringify(trace));
    console.error(
      `extract: ${summary.frames} frames (${summary.fps} fps, ${(summary.duration / 1000).toFixed(1)} s, ${summary.width}×${summary.height}), ` +
        `a pose in ${summary.poses}, model on ${summary.delegate}, ${summary.seconds} s; wrote ${out}` + (values.y4m ? ` and ${resolve(values.y4m)}` : ''),
    );
  } catch (e) {
    console.error(`extract: ${e.message}`);
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main();
}
