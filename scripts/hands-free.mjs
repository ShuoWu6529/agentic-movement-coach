#!/usr/bin/env node
// hands-free (PLANS.md §13.4 V2, SPEC E-V2, AC 30–32): plays a development clip into the production
// build through Chrome's fake camera and never touches it after choosing the exercise and "Start the
// camera": it records which steps the app goes through by itself, and downloads the session log if
// the set started. Variants of the same clip:
//   --crop-bottom F   zoom each frame so its bottom F of the height leaves the picture (the feet, AC 31);
//                     the set must stay in set-up and name what is out.
//   --blackout S:D    black frames from S s to S+D s of clip time (the camera covered, AC 32); the set
//                     must pause and resume by itself, keeping completed repetitions.
// v3 (PLANS.md §13.4 V3, AC 34–36, E-V3):
//   --record          ticks "Record video for review" before choosing (the only other click), and then
//                     checks: the recording indicator from the countdown to the end of the set; no
//                     network request from the first camera frame to the end of the review (only
//                     same-origin files before it); the log's recording block; Review plays, and its
//                     list holds every repetition, shown cue and pause at its logged time; axe on Review
//                     (light and dark, screenshots); "Download video" gives a file that plays in Chromium,
//                     as long as the set within 1 s; and the video's object URL is gone afterwards.
//   --after delete|leave|reload   how the video is removed at the end (default delete).
//   --frame-code      stamps each frame's number in a corner (alignment): at each cue and repetition the
//                     review's frame and the frame on screen live at that moment must be ≤ 3 frames apart.
// v4 (PLANS.md §13.4 V4, AC 39; owner, 2026-12-08: local, not CI):
//   --speak           replaces the page's speechSynthesis with a stub that has one on-device English voice
//                     (headless Chromium has none) and says each utterance for 65 ms a character, ticks
//                     "Speak cues aloud", and checks the spoken sequence against the session log: every
//                     cue shown, in order and in the registry's words, with its spokenAt; every repetition
//                     count; the calibration and countdown prompts; "can't see you well" at each pause; the
//                     end of the set; and no tip or positive cue heard while the set is paused.
//
//   node scripts/hands-free.mjs CLIP --exercise kneeExtension|sitToStand|shoulderRaise [--side left|right]
//        [--out DIR] [--crop-bottom 0.15] [--blackout 28:2] [--expect start|no-start] [--reuse]
//        [--record [--after delete|leave|reload] [--frame-code]] [--speak]
//
// `npm run build` first. The clip must be one v2 may use (PLANS.md §13.3: development takes and the
// team's own clips, never the test split); outputs go under data/ (C-4). --reuse keeps an earlier
// extract's trace.json and clip.y4m in OUT. Exit status 0 when the expectation holds, 1 otherwise.

/* global document, window -- used inside page.evaluate callbacks, which run in the browser */
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, rmSync, writeFileSync, writeSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import { extract } from './extract.mjs';
import { importTs, ROOT } from './lib/core.mjs';
import { forbiddenReason } from './lib/equivalence.mjs';
import AxeBuilder from '@axe-core/playwright';
import { blackFrame, cropBottomFrame, decodeFrameCode, FRAME_CODE, stampFrameCode, y4mFrameBytes } from './lib/y4m.mjs';

const BUTTON = {
  kneeExtension: (side) => `Seated knee extension, ${side} leg`,
  shoulderRaise: (side) => `Shoulder raise, ${side} arm`,
  sitToStand: () => /^Start sit-to-stand/,
};
const EXERCISE_NAME = { kneeExtension: 'Seated knee extension', shoulderRaise: 'Shoulder raise', sitToStand: 'Sit-to-stand' };
const CAMERA_FIT = { width: 1280, height: 720 };
const PAD_START_MS = 10_000;
const PAD_END_MS = 6_000;
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
/** Alignment limit: 3 frames at 30 fps (PLANS.md §13.4 V3). */
const MAX_FRAMES_OFF = 3;
const median = (xs) => {
  const a = [...xs].sort((p, q) => p - q);
  return a.length === 0 ? null : a.length % 2 ? a[(a.length - 1) / 2] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2;
};
const log = (m) => console.error(`hands-free: ${m}`);
/** The stub voice's speaking rate (about 15 characters a second, an ordinary speaking pace). */
const SPEECH_MS_PER_CHAR = 65;

/**
 * Runs in the page before the app (--speak): a speechSynthesis with one on-device English voice that
 * keeps each utterance with its page times (queued, started, ended or cancelled) in `window.__speech`.
 */
function installSpeechStub(msPerChar) {
  const voice = { name: 'Stub on-device voice', lang: 'en-US', localService: true, default: true, voiceURI: 'stub' };
  const log = (window.__speech = []);
  let current = null;
  class Utterance {
    constructor(text) {
      Object.assign(this, { text, voice: null, lang: '', onstart: null, onend: null, onerror: null });
    }
  }
  const synth = Object.assign(new EventTarget(), {
    getVoices: () => [voice],
    speak(u) {
      const rec = { text: u.text, voice: u.voice?.name ?? null, queued: performance.now(), start: null, end: null, how: null };
      log.push(rec);
      current = { u, rec };
      setTimeout(() => {
        if (current?.u !== u) return;
        rec.start = performance.now();
        u.onstart?.({});
        setTimeout(() => {
          if (current?.u !== u) return;
          current = null;
          Object.assign(rec, { end: performance.now(), how: 'end' });
          u.onend?.({});
        }, u.text.length * msPerChar);
      }, 0);
    },
    cancel() {
      if (!current) return;
      const { u, rec } = current;
      current = null;
      Object.assign(rec, { end: performance.now(), how: 'cancel' });
      u.onerror?.({});
    },
  });
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
  Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: Utterance, configurable: true });
}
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

async function liveRun({ y4m, exercise, side, durationMs, outFile, record = null, speak = false }) {
  if (!existsSync(join(ROOT, 'dist/index.html'))) throw new Error('no production build: run `npm run build` first');
  const server = await preview({ root: ROOT, configFile: false, base: './', logLevel: 'error', preview: { host: '127.0.0.1', port: 0, strictPort: false } });
  const url = `${server.resolvedUrls.local[0]}?delegate=cpu`;
  const args = ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${y4m}`];
  const browser = await chromium.launch({ headless: true, args });
  const timeline = [];
  let gotLog = false;
  let recorded = null;
  let speech = null;
  const requests = [];
  try {
    const context = await browser.newContext({ permissions: ['camera'], acceptDownloads: true, viewport: { width: 1280, height: 720 } });
    if (speak) await context.addInitScript(installSpeechStub, SPEECH_MS_PER_CHAR);
    const page = await context.newPage();
    page.on('crash', () => log('the page crashed'));
    const pageStart = Date.now();
    page.on('request', (r) => requests.push({ t: Date.now() - pageStart, url: r.url(), type: r.resourceType() }));
    page.on('websocket', (w) => requests.push({ t: Date.now() - pageStart, url: w.url(), type: 'websocket' }));
    // The exercise's own page (v3, SPEC R-W1); its address is the only navigation.
    await page.goto(`${url}#/exercises/${exercise}`);
    // The only clicks: the record choice (--record), the exercise, and "Start the camera" on the guide.
    if (record) await page.getByRole('checkbox', { name: 'Record video for review' }).check();
    if (speak) await page.getByRole('checkbox', { name: 'Speak cues aloud' }).check();
    await page.getByRole('button', { name: BUTTON[exercise](side) }).click();
    await page.getByRole('button', { name: 'Start the camera' }).click();
    const opened = Date.now();
    let firstFrameAt = null;
    let observing = false;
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
        const rec = document.querySelector('[aria-label="Video recording"]')?.textContent ?? '';
        const setView = Boolean(document.querySelector('section[aria-label="Exercise set"] video'));
        return { step, heading, status, reps, buttons, rec, setView };
      });
      if (now.setView && firstFrameAt === null) firstFrameAt = Date.now() - pageStart;
      if (record?.frameCode && now.setView && !observing) observing = await observeFrameCodes(page);
      const key = `${now.step} | ${now.heading} | ${now.status} | reps ${now.reps} | rec ${now.rec}`;
      if (key !== last) {
        last = key;
        const t = (Date.now() - opened) / 1000;
        timeline.push({ t, ...now });
        log(`${t.toFixed(1)} s: [${now.step}] ${now.heading}: ${now.status.slice(0, 120)}${now.reps ? ` (reps ${now.reps})` : ''}${now.rec ? ` {${now.rec}}` : ''}`);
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
      if (speak) speech = await page.evaluate(() => window.__speech ?? []);
      if (record) recorded = await reviewChecks(page, context, { record, outFile, requests, firstFrameAt, pageStart, exercise });
    }
  } finally {
    await browser.close();
    await new Promise((r) => server.httpServer.close(r));
  }
  return { timeline, gotLog, recorded, requests, speech };
}

/**
 * Reads the frame number (--frame-code) of every frame the preview shows, with its capture time, into
 * `window.__codes`. The app's own frame callback sees the same capture times, which put each code on the
 * log clock. Only the corner with the code is read, so the cost per frame is small.
 */
async function observeFrameCodes(page) {
  return page.evaluate((layout) => {
    const v = document.querySelector('section[aria-label="Exercise set"] video');
    if (!v || !v.videoWidth) return false;
    const w = layout.bits * layout.block + layout.margin;
    const h = layout.block + layout.margin;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    window.__codes = [];
    const read = (now, meta) => {
      const sx = v.videoWidth - w;
      ctx.drawImage(v, sx, 0, w, h, 0, 0, w, h);
      const d = ctx.getImageData(0, 0, w, h).data;
      const means = [];
      for (let i = 0; i < layout.bits; i++) {
        const x0 = i * layout.block;
        let sum = 0;
        let n = 0;
        for (let y = layout.margin + 8; y < layout.margin + layout.block - 8; y += 2) {
          for (let x = x0 + 8; x < x0 + layout.block - 8; x += 2) {
            const k = (y * w + x) * 4;
            sum += 0.2126 * d[k] + 0.7152 * d[k + 1] + 0.0722 * d[k + 2];
            n++;
          }
        }
        means.push(sum / n);
      }
      window.__codes.push({ ct: meta.captureTime ?? now, means });
      if (v.isConnected) v.requestVideoFrameCallback(read);
    };
    v.requestVideoFrameCallback(read);
    return true;
  }, FRAME_CODE);
}

/** Block means of the frame the review's video shows now (same corner as the live reading). */
async function reviewFrameMeans(page) {
  return page.evaluate((layout) => {
    const v = document.querySelector('video[aria-label="Video of your set"]');
    const w = layout.bits * layout.block + layout.margin;
    const h = layout.block + layout.margin;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(v, v.videoWidth - w, 0, w, h, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h).data;
    const means = [];
    for (let i = 0; i < layout.bits; i++) {
      const x0 = i * layout.block;
      let sum = 0;
      let n = 0;
      for (let y = layout.margin + 8; y < layout.margin + layout.block - 8; y += 2) {
        for (let x = x0 + 8; x < x0 + layout.block - 8; x += 2) {
          const k = (y * w + x) * 4;
          sum += 0.2126 * d[k] + 0.7152 * d[k + 1] + 0.0722 * d[k + 2];
          n++;
        }
      }
      means.push(sum / n);
    }
    return means;
  }, FRAME_CODE);
}

/** Seeks the review's video to `s` seconds and waits until that frame is shown. */
async function seekReview(page, s) {
  await page.evaluate(
    (to) =>
      new Promise((resolve) => {
        const v = document.querySelector('video[aria-label="Video of your set"]');
        v.pause();
        const done = () => v.requestVideoFrameCallback(() => resolve());
        v.addEventListener('seeked', done, { once: true });
        v.currentTime = to;
        setTimeout(resolve, 3000);
      }),
    s,
  );
}

/** The V3 checks once a recorded set has reached its summary (AC 34–36). */
async function reviewChecks(page, context, { record, outFile, requests, firstFrameAt, pageStart, exercise }) {
  const r = { problems: [], notes: [] };
  const sessionLog = JSON.parse(readFileSync(outFile, 'utf8'));
  r.log = { schemaVersion: sessionLog.schemaVersion, recording: sessionLog.recording ?? null, bytes: readFileSync(outFile).length };
  if (sessionLog.schemaVersion !== 3 || !sessionLog.recording) r.problems.push('the session log has no recording block (log v3)');
  if (readFileSync(outFile, 'utf8').includes('blob:')) r.problems.push('the session log mentions a blob URL');
  const startT = sessionLog.recording?.startT ?? 0;
  const ev = sessionLog.events;
  const endT = ev.find((e) => e.type === 'phase' && e.phase === 'summary')?.t ?? sessionLog.frames.at(-1).t;

  // Live frame codes, placed on the log clock: the offset that puts the most capture times on log frames.
  let codes = null;
  if (record.frameCode) {
    const raw = await page.evaluate(() => window.__codes ?? []);
    const frameTs = new Set(sessionLog.frames.map((f) => Math.round(f.t * 10)));
    const counts = new Map();
    for (const c of raw.slice(0, 400)) {
      for (const f of sessionLog.frames.slice(0, 400)) {
        const o = Math.round((c.ct - f.t) * 10);
        counts.set(o, (counts.get(o) ?? 0) + 1);
      }
    }
    const [origin10, hits] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0] ?? [0, 0];
    const onLog = raw.filter((c) => frameTs.has(Math.round(c.ct * 10) - origin10)).length;
    codes = raw.map((c) => ({ t: c.ct - origin10 / 10, code: decodeFrameCode(c.means) }));
    r.notes.push(`Frame codes read live: ${raw.length} (${codes.filter((c) => c.code !== null).length} readable); clock offset found on ${hits} frame pairs, ${onLog} of them on log frames.`);
  }

  await page.getByRole('button', { name: 'Review the video' }).click();
  await page.getByRole('heading', { name: 'Review your set' }).waitFor();
  await page.waitForFunction(() => (document.querySelector('video[aria-label="Video of your set"]')?.readyState ?? 0) >= 2, null, { timeout: 20_000 });
  const media = await page.evaluate(() => {
    const v = document.querySelector('video[aria-label="Video of your set"]');
    return { src: v.src, duration: v.duration, width: v.videoWidth, height: v.videoHeight };
  });
  r.video = media;
  if (!media.src.startsWith('blob:')) r.problems.push(`the review's video is not an in-memory blob URL (${media.src})`);

  // Review plays.
  await page.getByRole('button', { name: 'Play the video' }).click();
  await sleep(1500);
  const played = await page.evaluate(() => {
    const v = document.querySelector('video[aria-label="Video of your set"]');
    return { t: v.currentTime, paused: v.paused };
  });
  if (!(played.t > 0.5 && !played.paused)) r.problems.push(`Review did not play (time ${played.t}, paused ${played.paused})`);
  await page.getByRole('button', { name: 'Pause the video' }).click();

  // The list against the log (AC 34): every repetition, every shown cue and every pause, each within
  // 100 ms of its logged time on the video, and no tip or positive cue inside a pause.
  const items = await page.evaluate(() =>
    [...document.querySelectorAll('ol[aria-label="Events in the set"] button')].map((b) => ({ kind: b.dataset.kind, s: Number(b.dataset.s), rule: b.dataset.rule ?? null, text: b.textContent })),
  );
  r.items = items;
  const at = (t) => (t - startT) / 1000;
  const repTimes = [];
  let rep = 0;
  for (const f of sessionLog.frames) while (f.rep > rep) repTimes.push({ rep: ++rep, t: f.t });
  const cues = ev.filter((e) => e.type === 'cue');
  const lost = ev.filter((e) => e.type === 'tracking_lost');
  const match = (want, got, what) => {
    const left = [...got];
    for (const w of want) {
      const i = left.findIndex((g) => g.kind === w.kind && (w.rule === undefined || g.rule === w.rule) && Math.abs(g.s - w.s) <= 0.1);
      if (i < 0) r.problems.push(`${what} at ${w.s.toFixed(2)} s (${w.rule ?? w.kind}) is not listed within 100 ms`);
      else left.splice(i, 1);
    }
    return left;
  };
  let extra = match(repTimes.map((x) => ({ kind: 'rep', s: at(x.t) })), items.filter((i) => i.kind === 'rep'), 'repetition');
  extra = extra.concat(match(cues.map((c) => ({ kind: /-GOOD$|-DONE$/.test(c.ruleId) ? 'positive' : 'advice', rule: c.ruleId, s: at(c.shownAt) })), items.filter((i) => i.kind === 'advice' || i.kind === 'positive'), 'cue'));
  extra = extra.concat(match(lost.map((e) => ({ kind: 'pause', s: at(e.t) })), items.filter((i) => i.kind === 'pause'), 'tracking loss'));
  for (const x of extra) r.problems.push(`listed but not in the log: ${x.kind} at ${x.s} s`);
  const pauses = lost.map((e) => {
    const end = ev.find((x) => x.t > e.t && x.type === 'phase' && (x.phase === 'active' || x.phase === 'summary'))?.t ?? endT;
    return [at(e.t), at(end)];
  });
  for (const i of items) if ((i.kind === 'advice' || i.kind === 'positive') && pauses.some(([a, b]) => i.s >= a && i.s <= b)) r.problems.push(`a cue is listed inside a pause at ${i.s} s`);
  r.notes.push(`Review lists ${items.filter((i) => i.kind === 'rep').length} repetitions, ${items.filter((i) => i.kind === 'advice').length} tips, ${items.filter((i) => i.kind === 'positive').length} going-well cues and ${items.filter((i) => i.kind === 'pause').length} pauses; the log has ${repTimes.length}, ${cues.length} cues and ${lost.length} tracking losses.`);

  // Alignment (--frame-code): the review's frame at each event against the frame on screen live then.
  if (codes) {
    const offsets = [];
    for (const i of items.filter((x) => x.kind !== 'pause')) {
      const t = startT + i.s * 1000;
      let live = null;
      for (const c of codes) {
        if (c.t <= t) live = c;
        else break;
      }
      await seekReview(page, i.s);
      const shown = decodeFrameCode(await reviewFrameMeans(page));
      if (live?.code == null || shown === null) {
        r.notes.push(`${i.kind} at ${i.s.toFixed(2)} s: frame code unreadable (live ${live?.code ?? '?'}, review ${shown ?? '?'})`);
        continue;
      }
      offsets.push({ kind: i.kind, s: i.s, live: live.code, review: shown, off: shown - live.code });
    }
    r.alignment = offsets;
    const worst = offsets.reduce((m, o) => Math.max(m, Math.abs(o.off)), 0);
    r.notes.push(`Alignment over ${offsets.length} events: review frame − live frame ${offsets.map((o) => o.off).join(', ')}; median ${median(offsets.map((o) => o.off))}, worst ${worst} frames.`);
    if (offsets.length === 0) r.problems.push('no frame code could be compared');
    if (worst > MAX_FRAMES_OFF) r.problems.push(`alignment off by ${worst} frames (limit ${MAX_FRAMES_OFF})`);
  }

  // axe on Review, light and dark (AC 38), with screenshots for the owner.
  for (const scheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: scheme });
    await seekReview(page, Math.min(5, (media.duration || 10) / 2));
    const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
    for (const v of violations) r.problems.push(`axe (${scheme}): ${v.id} on ${v.nodes.length} element(s)`);
    await page.screenshot({ path: join(dirname(outFile), `review-${scheme}.png`), animations: 'disabled' });
  }
  await page.emulateMedia({ colorScheme: 'light' });

  // Network (AC 35): nothing at all from the first camera frame to here; before it, same-origin files.
  const origin = new URL(page.url()).origin;
  const nowT = Date.now() - pageStart;
  const before = requests.filter((q) => q.t < (firstFrameAt ?? 0));
  const during = requests.filter((q) => q.t >= (firstFrameAt ?? 0) && q.t <= nowT);
  const offSite = before.filter((q) => !q.url.startsWith(origin) && !q.url.startsWith('blob:') && !q.url.startsWith('data:'));
  const network = during.filter((q) => !q.url.startsWith('blob:'));
  r.notes.push(`Requests before the first camera frame: ${before.length}, all same-origin: ${offSite.length === 0 ? 'yes' : 'no'}. From the first frame to the end of the review: ${network.length} network requests, ${during.length - network.length} reads of the in-memory blob URL.`);
  for (const q of offSite) r.problems.push(`off-site request before the set: ${q.url}`);
  for (const q of network) r.problems.push(`request during the set or review: ${q.type} ${q.url}`);

  // Download (AC 36): the file plays in Chromium and is as long as the set, within 1 s.
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download video' }).click();
  const download = await downloading;
  const videoFile = join(dirname(outFile), download.suggestedFilename());
  await download.saveAs(videoFile);
  // Opened straight from disk, as a person opening the downloaded file would.
  const check = await context.newPage();
  await check.goto(pathToFileURL(videoFile).href);
  const file = await check.evaluate(
    () =>
      new Promise((resolve) => {
        const v = document.querySelector('video');
        if (!v) return resolve({ error: 'no video element' });
        const go = async () => {
          const atLoad = v.duration;
          try {
            v.muted = true;
            await v.play();
            await new Promise((res) => setTimeout(res, 600));
            const time = v.currentTime;
            v.pause();
            // A fragmented MP4 states no overall duration; seeking to the end makes the player find it.
            await new Promise((res) => {
              v.addEventListener('seeked', res, { once: true });
              v.currentTime = 1e9;
              setTimeout(res, 5000);
            });
            resolve({ durationAtLoad: atLoad, duration: v.duration, width: v.videoWidth, time, error: null });
          } catch (e) {
            resolve({ durationAtLoad: atLoad, duration: v.duration, width: v.videoWidth, time: v.currentTime, error: String(e) });
          }
        };
        if (v.readyState >= 2) void go();
        else {
          v.addEventListener('loadeddata', () => void go(), { once: true });
          v.addEventListener('error', () => resolve({ error: `media error ${v.error?.code}` }), { once: true });
        }
      }),
  );
  await check.close();
  const setS = (endT - startT) / 1000;
  r.download = { file: relative(ROOT, videoFile), bytes: readFileSync(videoFile).length, ...file, setS };
  r.notes.push(`Downloaded ${download.suggestedFilename()} (${(r.download.bytes / 1e6).toFixed(1)} MB), opened from disk: plays in Chromium ${file.error ? `no (${file.error})` : `yes (${file.width} px wide)`}; duration ${file.duration?.toFixed?.(2)} s (${file.durationAtLoad?.toFixed?.(2)} s stated on opening), set from recording start to the end ${setS.toFixed(2)} s.`);
  if (file.error || !(file.time > 0)) r.problems.push('the downloaded video does not play');
  if (!(Math.abs(file.duration - setS) <= 1)) r.problems.push(`the downloaded video lasts ${file.duration} s, the set ${setS.toFixed(2)} s`);

  // Removal (AC 35): after deleting, leaving the review or reloading, the object URL loads nothing.
  // A fresh video element on the page (the policy allows blob: media, not blob: fetches).
  const loads = () =>
    page.evaluate(
      (u) =>
        new Promise((resolve) => {
          const v = document.createElement('video');
          v.muted = true;
          v.onloadedmetadata = () => resolve(true);
          v.onerror = () => resolve(false);
          setTimeout(() => resolve(false), 5000);
          v.src = u;
        }),
      media.src,
    );
  if (!(await loads())) r.problems.push('the video URL did not load before removal');
  let dialog = null;
  if (record.after === 'delete') {
    await page.getByRole('button', { name: 'Delete video' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete video', exact: true }).click();
    await page.getByRole('heading', { name: 'Set summary' }).waitFor();
  } else if (record.after === 'leave') {
    await page.getByRole('button', { name: 'Back to exercises' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete video and leave' }).click();
    await page.getByRole('heading', { level: 1, name: EXERCISE_NAME[exercise] }).waitFor();
  } else {
    page.on('dialog', (d) => {
      dialog = d.type();
      void d.accept();
    });
    await page.reload();
    // A reload on a set's address shows the page the set was started from (v3, AC 41).
    await page.getByRole('heading', { level: 1, name: EXERCISE_NAME[exercise] }).waitFor();
  }
  const gone = !(await loads());
  r.notes.push(`After ${record.after === 'delete' ? 'Delete video' : record.after === 'leave' ? 'leaving the review for the exercises' : `a reload${dialog ? ` (the page asked first: ${dialog} dialog)` : ' (no leave dialog seen)'}`}, the video URL loads: ${gone ? 'no' : 'yes'}.`);
  if (!gone) r.problems.push(`the video URL still loads after ${record.after}`);
  if (record.after === 'reload' && dialog !== 'beforeunload') r.problems.push('reloading with a video did not ask first');
  return r;
}

/**
 * The V4 checks (--speak, AC 39): the spoken sequence against the session log. Page times are put on the
 * log clock by the cues' spokenAt (the app takes it from the same start event the stub timestamps).
 */
async function speechChecks(sessionLog, speech, { exercise, side }) {
  const r = { problems: [], notes: [] };
  const { RULES } = await importTs('src/core/rules/registry.ts');
  const { spoken } = await importTs('src/app/speech/cueSpeaker.ts');
  const text = Object.fromEntries(RULES.map((x) => [x.ruleId, x.text]));
  const movement = RULES.filter((x) => x.kind !== 'status').map((x) => x.text);
  const isMovement = (s) => movement.some((m) => s.includes(m));
  const ev = sessionLog.events;
  const cues = ev.filter((e) => e.type === 'cue');
  const said = speech.map((x) => x.text);
  r.spoken = speech;

  const voices = [...new Set(speech.map((x) => x.voice))];
  if (voices.length !== 1 || voices[0] !== 'Stub on-device voice') r.problems.push(`spoken with ${JSON.stringify(voices)}, not only the on-device voice`);

  // Every cue shown, in order, in the registry's words, with spokenAt.
  const cueSpeech = speech.filter((x) => isMovement(x.text));
  if (cueSpeech.length !== cues.length) r.problems.push(`${cueSpeech.length} cue utterances for ${cues.length} cues shown`);
  cues.forEach((c, i) => {
    const u = cueSpeech[i];
    if (!u || !u.text.startsWith(text[c.ruleId])) r.problems.push(`cue ${i + 1} (${c.ruleId}) is not spoken in its place in the registry's words (heard: ${u?.text ?? 'nothing'})`);
    if (typeof c.spokenAt !== 'number') r.problems.push(`cue ${i + 1} (${c.ruleId}) has no spokenAt in the log`);
  });
  const offsets = cues.map((c, i) => (typeof c.spokenAt === 'number' && cueSpeech[i]?.start != null ? cueSpeech[i].start - c.spokenAt : null)).filter((x) => x !== null);
  const origin = median(offsets);
  const delays = cues.filter((c) => typeof c.spokenAt === 'number').map((c) => c.spokenAt - c.shownAt);
  r.notes.push(`${cues.length} cues shown, ${cueSpeech.length} cue utterances, ${cues.filter((c) => typeof c.spokenAt === 'number').length} with spokenAt; spoken after shown: median ${median(delays)?.toFixed(1)} ms, worst ${delays.length ? Math.max(...delays).toFixed(1) : '–'} ms (stub voice, not an AC 21 result).`);

  // Every repetition count, in order.
  const reps = sessionLog.frames.at(-1)?.rep ?? 0;
  const counts = said.flatMap((s) => [...s.matchAll(/\b(\d+) of (\d+)\./g)].map((m) => Number(m[1])));
  const want = Array.from({ length: reps }, (_, i) => i + 1);
  if (JSON.stringify(counts) !== JSON.stringify(want)) r.problems.push(`counts spoken ${JSON.stringify(counts)}, repetitions ${JSON.stringify(want)}`);

  // Prompts, pauses, the end.
  const calibration = ['seated', 'standing', null].map((st) => spoken.calibration(exercise, side ?? null, st));
  if (!said.some((s) => calibration.includes(s))) r.problems.push('no calibration prompt spoken');
  if (!said.some((s) => s.startsWith('Get ready.'))) r.problems.push('no countdown prompt spoken');
  const lost = ev.filter((e) => e.type === 'tracking_lost');
  const lostSaid = said.filter((s) => s.startsWith(text['ST-TRACKING-LOST'])).length;
  if (lostSaid < lost.length) r.problems.push(`"can't see you well" spoken ${lostSaid} times for ${lost.length} pauses`);
  if (!said.at(-1)?.endsWith('Your summary is on the screen.')) r.problems.push(`the last thing spoken is not the end of the set: ${said.at(-1)}`);

  // Safety (R-S1): no tip or positive cue heard while paused; one being said at a pause stops first.
  if (origin === null) {
    r.notes.push('No cue was spoken, so page times could not be put on the log clock; the pause check did not run.');
  } else {
    const endT = ev.find((e) => e.type === 'phase' && e.phase === 'summary')?.t ?? Infinity;
    const pauses = lost.map((e) => [e.t, ev.find((x) => x.t > e.t && x.type === 'phase' && (x.phase === 'framing' || x.phase === 'active'))?.t ?? endT]);
    const unreliable = sessionLog.frames.filter((f) => !f.trackingOk && !['framing', 'calibration', 'countdown'].includes(f.state));
    let cutAt = [];
    for (const u of cueSpeech.filter((x) => x.start != null)) {
      const a = u.start - origin;
      const b = (u.end ?? Infinity) - origin;
      for (const [p, q] of pauses) if (a < q && b > p) r.problems.push(`"${u.text}" heard from ${a.toFixed(0)} to ${b.toFixed(0)} ms, inside the pause ${p.toFixed(0)}–${q.toFixed(0)} ms`);
      const bad = unreliable.find((f) => f.t >= a && f.t <= b);
      if (bad) cutAt.push({ text: u.text, how: u.how, afterBadFrameMs: b - bad.t });
    }
    r.cutOff = cutAt;
    r.notes.push(`Cue speech under way at an unreliable frame: ${cutAt.length}${cutAt.length ? ` (${cutAt.map((c) => `${c.how} ${c.afterBadFrameMs.toFixed(0)} ms after the frame's capture`).join('; ')})` : ''}. Pauses: ${pauses.length}.`);
    for (const c of cutAt) if (c.how !== 'cancel') r.problems.push(`"${c.text}" was not stopped at an unreliable frame`);
  }
  r.notes.push(`Spoken, in order: ${said.map((s) => JSON.stringify(s)).join(', ')}.`);
  return r;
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
      record: { type: 'boolean', default: false },
      after: { type: 'string', default: 'delete' },
      'frame-code': { type: 'boolean', default: false },
      speak: { type: 'boolean', default: false },
    },
  });
  const [clip] = positionals;
  const { exercise, side } = values;
  const badRecord = !['delete', 'leave', 'reload'].includes(values.after) || (values['frame-code'] && !values.record);
  if (!clip || !BUTTON[exercise] || (exercise !== 'sitToStand' && side !== 'left' && side !== 'right') || !['start', 'no-start'].includes(values.expect) || badRecord) {
    console.error('usage: hands-free CLIP --exercise kneeExtension|sitToStand|shoulderRaise [--side left|right] [--out DIR] [--crop-bottom F] [--blackout S:D] [--expect start|no-start] [--reuse] [--record [--after delete|leave|reload] [--frame-code]] [--speak]');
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
  const frameCode = values['frame-code'];
  const record = values.record ? { after: values.after, frameCode } : null;
  const speak = values.speak;
  const suffix = `${crop ? `-crop${crop}` : ''}${blackout ? `-blackout${blackout.join('-')}` : ''}${record ? `-record-${record.after}` : ''}${frameCode ? '-framecode' : ''}${speak ? '-speak' : ''}`;
  if (crop || blackout || frameCode) {
    played = join(out, `clip${suffix}.y4m`);
    let black = null;
    const info = transformY4m(y4m, played, (frame, i, { width, height, fps }) => {
      const t = i / fps - PAD_START_MS / 1000; // clip time of this frame
      if (blackout && t >= blackout[0] && t < blackout[0] + blackout[1]) return (black ??= blackFrame(width, height));
      const f = crop ? cropBottomFrame(frame, width, height, crop) : frame;
      return frameCode ? stampFrameCode(f, width, height, i) : f;
    });
    log(`variant written: ${relative(process.cwd(), played)} (${info.width}×${info.height})`);
  }

  const logFile = join(out, `live-log${suffix}.json`);
  rmSync(logFile, { force: true });
  const { timeline, gotLog, recorded, speech } = await liveRun({ y4m: played, exercise, side, durationMs: PAD_START_MS + durationS * 1000 + PAD_END_MS / 2, outFile: logFile, record, speak });
  if (played !== y4m) rmSync(played, { force: true });

  const steps = [...new Set(timeline.map((s) => s.step))];
  const startButtons = timeline.some((s) => s.buttons.some((b) => /^(Start set|Resume)$/.test(b ?? '')));
  const lines = [`# hands-free: ${relative(ROOT, resolve(clip))} (${exercise}${side ? ` ${side}` : ''})${crop ? `, bottom ${crop * 100}% cut` : ''}${blackout ? `, camera black ${blackout[0]}–${blackout[0] + blackout[1]} s` : ''}${record ? `, recording on (then ${record.after})` : ', recording off'}${frameCode ? ', frame numbers stamped' : ''}${speak ? ', spoken cues on (stub voice)' : ''}`, ''];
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

    // Cue delay (E-V3): onset to shown and confirmation to shown, on this run's live log.
    const cues = ev.filter((e) => e.type === 'cue');
    const fromOnset = median(cues.map((c) => c.shownAt - c.onsetT));
    const fromConfirm = median(cues.map((c) => c.shownAt - c.confirmT));
    const active = sessionLog.frames.filter((f) => f.state !== 'framing' && f.state !== 'calibration' && f.state !== 'countdown');
    const fps = active.length > 1 ? ((active.length - 1) * 1000) / (active.at(-1).t - active[0].t) : null;
    lines.push(`Cue delay over ${cues.length} cues: median ${fromOnset?.toFixed(1)} ms from onset, ${fromConfirm?.toFixed(1)} ms from confirmation; frames in the set ${fps?.toFixed(1)} per second.`);

    // Recording indicator (AC 34): on in every sample from the countdown that led into the set to the summary.
    // The countdown before the set is on the Exercise step; walk back from the first set sample over it.
    const firstActive = timeline.findIndex((s) => s.step === 'Exercise' && s.heading !== 'Get ready');
    let from = firstActive;
    while (from > 0 && timeline[from - 1].heading === 'Get ready') from--;
    if (record) {
      const span = from >= 0 ? timeline.slice(from) : [];
      const off = span.filter((s) => s.rec !== 'Recording');
      lines.push(`Recording indicator: shown in ${span.length - off.length} of ${span.length} samples from the countdown into the set to the end${off.length ? `; missing at ${off.map((s) => `${s.t.toFixed(1)} s`).join(', ')}` : ''}; shown before that countdown: ${timeline.slice(0, Math.max(0, from)).some((s) => s.rec) ? 'yes' : 'no'}.`);
      ok &&= span.length > 0 && off.length === 0;
    } else {
      const shown = timeline.some((s) => s.rec);
      lines.push(`Recording indicator ever shown: ${shown ? 'yes' : 'no'}; session log recording block: ${sessionLog.recording ? 'yes' : 'no'}.`);
      ok &&= !shown && !sessionLog.recording;
    }
    if (recorded) {
      lines.push('', '## Recording and review', '', `Log: schemaVersion ${recorded.log.schemaVersion}, recording ${JSON.stringify(recorded.log.recording)}, ${(recorded.log.bytes / 1e6).toFixed(2)} MB.`);
      lines.push(...recorded.notes.map((n) => `- ${n}`));
      if (recorded.problems.length) lines.push('', 'Problems:', ...recorded.problems.map((p) => `- ${p}`));
      ok &&= recorded.problems.length === 0;
      writeFileSync(join(out, `review${suffix}.json`), JSON.stringify(recorded, null, 1));
    }
    if (speak) {
      const checked = await speechChecks(sessionLog, speech ?? [], { exercise, side });
      lines.push('', '## Spoken cues', '');
      lines.push(...checked.notes.map((n) => `- ${n}`));
      if (checked.problems.length) lines.push('', 'Problems:', ...checked.problems.map((p) => `- ${p}`));
      ok &&= checked.problems.length === 0;
      writeFileSync(join(out, `speech${suffix}.json`), JSON.stringify(checked, null, 1));
    }
  } else {
    const lastSeen = timeline.at(-1);
    lines.push(`The set never started (no session log). Last message: ${lastSeen ? `"${lastSeen.status}"` : 'none'}.`);
    const messages = [...new Set(timeline.map((s) => s.status))].filter(Boolean);
    lines.push('', 'Messages shown:', ...messages.map((m) => `- ${m}`));
    ok &&= values.expect === 'no-start' && !steps.includes('Calibrate') && !steps.includes('Exercise');
  }
  lines.push('', `Expected: ${values.expect === 'start' ? 'the set starts' : 'the set does not start'}${blackout ? ' and resumes by itself' : ''}. **${ok ? 'PASS' : 'FAIL'}**`);
  const report = `${lines.join('\n')}\n`;
  const reportFile = join(out, `report${suffix}.md`);
  writeFileSync(reportFile, report);
  writeFileSync(reportFile.replace(/\.md$/, '-timeline.json'), JSON.stringify(timeline, null, 1));
  process.stdout.write(report);
  process.exit(ok ? 0 : 1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main().catch((e) => {
  log(e.message);
  process.exit(1);
});
