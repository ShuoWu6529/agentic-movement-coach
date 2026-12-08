// SetRunner with a live clock: the watchdog's "no pose" frames are part of the exported trace, so a
// replay of the trace gives the same result as the live session (PR #8 review).

import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { extension, kneeTrace, SETTLE } from '../../../fixtures/synthetic/kneeTrace';
import { manualSource } from '../../../test/fakes';
import type { TargetsConfig } from '../../core/config/schema';
import { replayTrace } from '../../core/session/replay';
import type { SetResult } from '../../core/session/setSession';
import type { PoseTrace } from '../../core/trace/schema';
import { SetRunner } from './setRunner';

const config: TargetsConfig = JSON.parse(readFileSync('public/config/targets.json', 'utf8'));

afterEach(() => vi.useRealTimers());

describe('SetRunner with a stalled camera', () => {
  it('exports the watchdog frames, so replaying the trace matches the live count', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'performance', 'requestAnimationFrame'] });
    const src = manualSource();
    const t0 = performance.now();
    src.now = () => performance.now() - t0;
    let finished: { result: SetResult; trace: PoseTrace | null } | null = null;
    const runner = new SetRunner(config, { exercise: 'kneeExtension', side: 'left' }, src, {
      onPhase: () => {},
      onFinish: (result, trace) => (finished = { result, trace }),
    }, { start: true, resume: false });
    runner.start();

    let clock = 0;
    const play = (frames: PoseTrace['frames']) => {
      for (const f of frames) {
        vi.advanceTimersByTime(f.t - clock);
        clock = f.t;
        src.push(f);
      }
    };
    const shift = (tr: PoseTrace, by: number) => tr.frames.map((f) => ({ ...f, t: f.t + by }));

    // Settle, lift into the band and hold 1 s; then the camera stalls for 4 s mid-hold; then frames
    // resume with the knee still in the band for 2.5 s (enough to finish a 3 s hold if the gap were
    // read as continuous holding).
    const before = kneeTrace({ side: 'left', segments: [...SETTLE, { ms: 1200, from: 90, to: 5 }, { ms: 1000, flexion: 5 }] });
    play(before.frames);
    const stallStart = clock;
    vi.advanceTimersByTime(4000);
    clock += 4000;
    play(shift(kneeTrace({ side: 'left', segments: [{ ms: 2500, flexion: 5 }], seed: 9 }), clock + 1));
    runner.endSet();

    const live = finished!;
    expect(live.result.summary.reps).toBe(0);
    expect(live.result.summary.trackingLosses).toBe(1);

    const trace = live.trace!;
    const stalled = trace.frames.filter((f) => f.t > stallStart && f.t < stallStart + 4000);
    expect(stalled.length).toBeGreaterThan(10);
    expect(stalled.every((f) => f.lm === null && f.world === null)).toBe(true);

    const auto = { start: true, resume: false };
    const replayed = replayTrace(trace, { config, exercise: 'kneeExtension', side: 'left', auto }).session.result()!;
    expect(replayed.summary.reps).toBe(live.result.summary.reps);
    expect(replayed.summary.trackingLosses).toBe(1);

    // Without the watchdog frames, the gap would read as one continuous hold and count a rep.
    const withoutStall = { ...trace, frames: trace.frames.filter((f) => !(f.t > stallStart && f.t < stallStart + 4000)) };
    expect(replayTrace(withoutStall, { config, exercise: 'kneeExtension', side: 'left', auto }).session.result()!.summary.reps).toBe(1);
  });
});

describe('SetRunner trace export', () => {
  it('writes trace v2 with each frame\'s brightness, so a replay is refused in a dim room as the live set was', () => {
    const src = manualSource();
    let finished: { result: SetResult; trace: PoseTrace | null } | null = null;
    const runner = new SetRunner(config, { exercise: 'kneeExtension', side: 'left' }, src, {
      onPhase: () => {},
      onFinish: (result, trace) => (finished = { result, trace }),
    }, { start: true, resume: false });
    runner.start();
    // The first 3 s are dim (below framing.minLuma), then the light comes on and one repetition follows.
    const base = kneeTrace({ side: 'left', segments: [{ ms: 3000, flexion: 90 }, ...SETTLE, ...extension(5, 3500), { ms: 1500, flexion: 90 }] });
    const dimUntil = 3000;
    for (const f of base.frames) src.push({ ...f, luma: f.t < dimUntil ? 15 : 120 });
    runner.endSet();

    const live = finished!;
    expect(live.result.summary.reps).toBe(1);
    const trace = live.trace!;
    expect(trace.schemaVersion).toBe(2);
    expect(trace.frames.every((f) => 'luma' in f && typeof f.luma === 'number')).toBe(true);

    const auto = { start: true, resume: false };
    const calibrationAt = (r: SetResult) => {
      const e = r.events.find((ev) => ev.type === 'phase' && ev.phase === 'calibration');
      return e?.type === 'phase' ? e.t : Infinity;
    };
    const replayed = replayTrace(trace, { config, exercise: 'kneeExtension', side: 'left', auto }).session.result()!;
    expect(replayed.events).toEqual(live.result.events);
    expect(calibrationAt(live.result)).toBeGreaterThanOrEqual(dimUntil);

    // Without brightness (a v1 trace), the gate alone passes framing in the dark and the set starts earlier.
    const v1: PoseTrace = { ...trace, schemaVersion: 1, frames: trace.frames.map(({ t, lm, world }) => ({ t, lm, world })) };
    const blind = replayTrace(v1, { config, exercise: 'kneeExtension', side: 'left', auto }).session.result()!;
    expect(calibrationAt(blind)).toBeLessThan(dimUntil);
  });
});

describe('SetRunner hands-free (SPEC R-V4, R-V5, AC 30, 32)', () => {
  it('starts and resumes a camera set by itself, on the same frames as a replay of its trace', () => {
    const src = manualSource();
    const phases: string[] = [];
    let finished: { result: SetResult; trace: PoseTrace | null } | null = null;
    // No auto argument: the live default is hands-free.
    const runner = new SetRunner(config, { exercise: 'kneeExtension', side: 'left' }, src, {
      onPhase: (p) => phases.push(p),
      onFinish: (result, trace) => (finished = { result, trace }),
    });
    runner.start();
    // One repetition, the camera covered mid-attempt, then back for a second repetition.
    const t = kneeTrace({
      side: 'left',
      segments: [...SETTLE, ...extension(5, 3500), { ms: 1200, from: 90, to: 5 }, { ms: 800, noPose: true, flexion: 5 },
        { ms: 1200, from: 5, to: 90 }, { ms: 5500, flexion: 90 }, ...extension(5, 3500)],
    });
    for (const f of t.frames) src.push(f);
    runner.endSet();

    expect(phases).toEqual(['calibration', 'countdown', 'active', 'trackingLost', 'framing', 'countdown', 'active']);
    const live = finished!;
    expect(live.result.summary.reps).toBe(2); // the attempt in progress when tracking was lost is discarded
    expect(live.result.events.filter((e) => e.type === 'attempt').map((e) => e.type === 'attempt' && e.counted)).toEqual([true, true]);
    const replayed = replayTrace(live.trace!, { config, exercise: 'kneeExtension', side: 'left' }).session.result()!;
    expect(replayed.events).toEqual(live.result.events);
  });

  it('reports an interrupted calibration and its restart, for the set-up screen (AC 30)', () => {
    const src = manualSource();
    const interrupted: boolean[] = [];
    const runner = new SetRunner(config, { exercise: 'kneeExtension', side: 'left' }, src, {
      onPhase: () => {},
      onCalibrationInterrupted: (b) => interrupted.push(b),
      onFinish: () => {},
    });
    runner.start();
    const t = kneeTrace({ side: 'left', segments: [{ ms: 1500, flexion: 90 }, { ms: 300, noPose: true }, { ms: 3000, flexion: 90 }] });
    for (const f of t.frames) src.push(f);
    expect(interrupted).toEqual([true, false]);
  });
});
