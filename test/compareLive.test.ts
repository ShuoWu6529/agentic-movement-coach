// The live-versus-replay comparison (scripts/lib/compare.mjs) and the .y4m helpers it relies on.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { extension, kneeTrace, SETTLE } from '../fixtures/synthetic/kneeTrace';
import { cycle, sitToStandTrace, STS_SETTLE } from '../fixtures/synthetic/sitToStandTrace';
import { compareLogs, compareReport, logFps } from '../scripts/lib/compare.mjs';
import { greyY4m, parseY4m, resampleIndices } from '../scripts/lib/y4m.mjs';
import { configHash } from '../src/core/config/hash';
import type { TargetsConfig } from '../src/core/config/schema';
import type { SessionLog } from '../src/core/log/schema';
import { replayToLog } from '../src/core/session/replayLog';
import type { PoseTrace } from '../src/core/trace/schema';

const config: TargetsConfig = JSON.parse(readFileSync('public/config/targets.json', 'utf8'));
const app = { version: '0.0.0', gitSha: 'abc123def456' };

async function logOf(trace: PoseTrace, exercise: 'kneeExtension' | 'sitToStand', side: 'left' | null): Promise<SessionLog> {
  const r = replayToLog(trace, { config, configHash: await configHash(config), exercise, side, app });
  if (!r.ok) throw new Error(r.reason);
  return r.log;
}

const knee = kneeTrace({ side: 'left', segments: [...SETTLE, ...extension(5, 3500), ...extension(25, 1500), ...extension(5, 3500), { ms: 1500, flexion: 90 }] });

describe('compareLogs', async () => {
  const base = await logOf(knee, 'kneeExtension', 'left');

  it('matches a log with itself, and reports each attempt pair', () => {
    const r = compareLogs(base, structuredClone(base));
    expect(r.ok).toBe(true);
    expect(r.reps).toEqual({ live: 2, replay: 2 });
    expect(r.rows.map((x: { ok: boolean }) => x.ok)).toEqual([true, true, true]);
    const md = compareReport(r, { clip: 'clip.webm', live: base, replay: base, toleranceDeg: 2 });
    expect(md).toContain('**MATCH**: repetitions live 2, replay 2; attempt peaks within 2°.');
    expect(md).toMatch(/\| 1 \| false \| \d+\.\d \| false \| \d+\.\d \| \+0\.0 \|/);
  });

  it('fails on a peak beyond the tolerance, a different count, or another config', () => {
    const live = structuredClone(base);
    const at = live.events.find((e) => e.type === 'attempt');
    if (at?.type === 'attempt') at.peak += 2.5;
    let r = compareLogs(live, base, { toleranceDeg: 2 });
    expect(r.ok).toBe(false);
    expect(r.problems.join()).toMatch(/attempt 0: peak .* \(-2\.5°, tolerance 2°\)/);
    expect(compareLogs(live, base, { toleranceDeg: 3 }).ok).toBe(true);

    const fewer = { ...structuredClone(base), frames: base.frames.map((f) => ({ ...f, rep: Math.min(f.rep, 1) })) };
    r = compareLogs(fewer, base);
    expect(r.problems).toContain('repetition count differs: live 1, replay 2');
    expect(compareLogs({ ...base, config: { ...base.config, hash: '0'.repeat(64) } }, base).problems).toContain('the two runs used different configs');
  });

  it('does not match two runs that both made no attempt (e.g. the wrong --side)', () => {
    const none = { ...structuredClone(base), events: base.events.filter((e) => e.type !== 'attempt'), frames: base.frames.map((f) => ({ ...f, rep: 0 })) };
    const r = compareLogs(none, structuredClone(none));
    expect(r.ok).toBe(false);
    expect(r.reps).toEqual({ live: 0, replay: 0 });
    expect(r.problems.join()).toMatch(/neither run made an attempt/);
    expect(compareReport(r, { clip: 'clip.webm', live: none, replay: none, toleranceDeg: 2 })).toContain('**NO MATCH**');
  });

  it('calls a live run below tracking.minFps inconclusive, even when it would match', () => {
    expect(logFps(base)).toBeGreaterThan(config.tracking.minFps);
    expect(compareLogs(base, base).verdict).toBe('match');
    // Every fourth frame of a 30 fps log is about 7.5 fps, below minFps (12).
    const slow = { ...structuredClone(base), frames: base.frames.filter((_, i) => i % 4 === 0) };
    const r = compareLogs(slow, base);
    expect(r).toMatchObject({ ok: false, verdict: 'inconclusive' });
    expect(r.inconclusive).toMatch(/median \d+\.\d fps, below tracking\.minFps \(12\)/);
    const md = compareReport(r, { clip: 'clip.webm', live: slow, replay: base, toleranceDeg: 2 });
    expect(md).toContain('**INCONCLUSIVE**');
    expect(md).toMatch(/Inconclusive: the live run processed a median/);
    // The replay's own frame rate does not matter.
    expect(compareLogs(base, slow).verdict).not.toBe('inconclusive');
  });

  it('pairs attempts in order and reports a missing one', () => {
    const live = { ...structuredClone(base), events: base.events.filter((e) => !(e.type === 'attempt' && e.index === 2)) };
    const r = compareLogs(live, base);
    expect(r.problems).toContain('attempt count differs: live 2, replay 3');
    expect(r.rows.at(-1)).toMatchObject({ live: null, ok: false });
  });

  it('judges no angle for sit-to-stand, whose peak is standing progress', async () => {
    const sts = await logOf(sitToStandTrace({ segments: [...STS_SETTLE, ...cycle(), { ms: 1500, p: 0 }] }), 'sitToStand', null);
    const live = structuredClone(sts);
    const at = live.events.find((e) => e.type === 'attempt');
    if (at?.type === 'attempt') at.peak += 0.2;
    const r = compareLogs(live, sts);
    expect(r.ok).toBe(true);
    expect(compareReport(r, { clip: 'c', live, replay: sts, toleranceDeg: 2 })).toContain('sit-to-stand has no angle');
  });

  it('reads the frame rate from frame times', () => {
    expect(Math.round(logFps(base))).toBe(30);
  });
});

describe('y4m', () => {
  it('writes and reads back solid grey frames', () => {
    const y = parseY4m(greyY4m({ width: 5, height: 3, fps: 25, levels: [16, 128, 235] }));
    expect(y).toMatchObject({ width: 5, height: 3, fps: 25 });
    expect(y.header).toBe('YUV4MPEG2 W5 H3 F25:1 Ip A1:1 C420jpeg');
    expect(y.frames.map((f: Buffer) => [f.length, f[0], f[14], f[15]])).toEqual([[27, 16, 16, 128], [27, 128, 128, 128], [27, 235, 235, 128]]);
  });
});

describe('resampleIndices (constant-rate .y4m from frame times, PR #24 review)', () => {
  it('maps an evenly spaced clip one to one', () => {
    const times = Array.from({ length: 10 }, (_, i) => 1000 + i * 33.3);
    expect(resampleIndices(times, 33.3)).toEqual({ indices: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], held: 0, skipped: 0 });
  });

  it('holds frames where the clip slows to 15 fps, so the movement keeps its real duration', () => {
    // 30 fps for 4 frames, then 15 fps for 4 frames, then 30 fps again.
    const times = [0, 33, 67, 100, 167, 233, 300, 367, 400, 433];
    const { indices, held, skipped } = resampleIndices(times, 33.3);
    expect(indices).toEqual([0, 1, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 8, 9]);
    expect(indices.length * 33.3).toBeCloseTo(433 + 33.3, 0); // the same span as the trace
    expect({ held, skipped }).toEqual({ held: 4, skipped: 0 });
  });

  it('leaves out frames of a faster burst instead of slowing the clip down', () => {
    const times = [0, 33, 50, 67, 100, 133];
    const { indices, skipped } = resampleIndices(times, 33.3);
    expect(indices).toEqual([0, 1, 3, 4, 5]);
    expect(skipped).toBe(1);
  });
});
