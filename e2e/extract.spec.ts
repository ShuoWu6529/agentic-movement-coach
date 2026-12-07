// extract in a real browser (PLANS.md §7, §8 M6), on synthetic videos with no people in them: it decodes
// every frame of a WebM and an H.264 MP4 in order, at the video's media time, with the app's brightness
// measure, writes the .y4m fake-camera file with its padding, keeps a real gap in the recording as it is,
// scales frames down with --fit, and refuses a file it cannot decode.

import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { expect, test } from '@playwright/test';
import { frameLevels, writeGreyVideo } from '../scripts/lib/test-video.mjs';
import { parseY4m, resampleIndices } from '../scripts/lib/y4m.mjs';
import { PoseTraceSchema } from '../src/core/trace/schema';

const run = promisify(execFile);
const dir = mkdtempSync(join(tmpdir(), 'eval-tools-'));

async function extract(video: string, ...args: string[]) {
  return run(process.execPath, ['scripts/extract.mjs', video, ...args], { encoding: 'utf8' });
}

for (const container of ['webm', 'mp4'] as const) {
  test(`extract decodes every frame of a ${container} in order, with brightness and media time`, async () => {
    const video = join(dir, `grey.${container}`);
    const n = 45;
    await writeGreyVideo(video, { frames: n, width: 320, height: 240, frameMs: 40, container });
    const out = join(dir, `trace-${container}.json`);
    const y4m = join(dir, `clip-${container}.y4m`);
    await extract(video, '--out', out, '--y4m', y4m, '--pad-start-ms', '400', '--pad-end-ms', '200');

    const trace = PoseTraceSchema.parse(JSON.parse(readFileSync(out, 'utf8')));
    expect(trace).toMatchObject({ schemaVersion: 2, model: { variant: 'full', delegate: 'CPU' }, video: { width: 320, height: 240 } });
    expect(trace.frames).toHaveLength(n);
    expect(trace.frames[0]!.t).toBe(0);
    // Each frame's brightness is its own grey level: none skipped, repeated or out of order.
    expect(trace.frames.map((f) => Math.round(('luma' in f && f.luma) || 0))).toEqual(frameLevels(n));
    expect(trace.frames.every((f) => f.lm === null)).toBe(true);

    const clip = parseY4m(readFileSync(y4m));
    expect(clip).toMatchObject({ width: 320, height: 240 });
    // Constant rate, frames placed by their own media times (MediaRecorder spaces them unevenly).
    const per = 1000 / clip.fps;
    const { indices } = resampleIndices(trace.frames.map((f) => f.t), per);
    const pads = [Math.round(400 / per), Math.round(200 / per)];
    expect(clip.frames).toHaveLength(pads[0]! + indices.length + pads[1]!);
    const ys = clip.frames.map((f) => f[0]!);
    const limited = (v: number) => Math.round(16 + (v * 219) / 255);
    const want = indices.map((i) => limited(frameLevels(n)[i]!));
    expect(ys.slice(pads[0], pads[0]! + indices.length).map((y, k) => Math.abs(y - want[k]!) <= 2)).toEqual(Array(indices.length).fill(true));
    expect(new Set(ys.slice(0, pads[0]))).toEqual(new Set([ys[pads[0]!]]));
  });
}

test('extract refuses a file the browser cannot decode, and writes nothing', async () => {
  const bad = join(dir, 'not-a-video.webm');
  writeFileSync(bad, 'definitely not a video');
  const out = join(dir, 'bad-trace.json');
  const err = await extract(bad, '--out', out).then(() => null, (e: { code: number; stderr: string }) => e);
  expect(err?.code).toBe(1);
  expect(err?.stderr).toMatch(/cannot decode/);
  expect(() => readFileSync(out)).toThrow();
});

test('extract keeps a real gap in the recording, without losing or repeating a frame', async () => {
  // 40 ms frames with a 250 ms pause after frame 20: the long interval is checked and kept.
  const video = join(dir, 'gap.webm');
  const n = 40;
  await writeGreyVideo(video, { frames: n, frameMs: Array.from({ length: n }, (_, i) => (i === 20 ? 250 : 40)) });
  const out = join(dir, 'trace-gap.json');
  const { stderr } = await extract(video, '--out', out);
  const trace = PoseTraceSchema.parse(JSON.parse(readFileSync(out, 'utf8')));
  expect(trace.frames.map((f) => Math.round(('luma' in f && f.luma) || 0))).toEqual(frameLevels(n));
  const gaps = trace.frames.slice(1).map((f, i) => f.t - trace.frames[i]!.t);
  expect(Math.max(...gaps)).toBeGreaterThan(200);
  expect(stderr).toMatch(/longer interval\(s\) checked and found in the recording/);
});

test('extract --fit scales frames down for the model and the .y4m', async () => {
  const video = join(dir, 'fit.webm');
  await writeGreyVideo(video, { frames: 12, width: 320, height: 240, frameMs: 40 });
  const out = join(dir, 'trace-fit.json');
  const y4m = join(dir, 'clip-fit.y4m');
  await extract(video, '--out', out, '--fit', '160x160', '--y4m', y4m, '--pad-start-ms', '0', '--pad-end-ms', '0');
  const trace = PoseTraceSchema.parse(JSON.parse(readFileSync(out, 'utf8')));
  expect(trace.video).toEqual({ width: 160, height: 120 });
  expect(trace.frames).toHaveLength(12);
  expect(parseY4m(readFileSync(y4m))).toMatchObject({ width: 160, height: 120 });
  const err = await extract(video, '--out', out, '--fit', 'big').then(() => null, (e: { code: number; stderr: string }) => e);
  expect(err?.code).toBe(2);
});
