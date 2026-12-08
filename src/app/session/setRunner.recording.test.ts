// SetRunner and the optional video recording (SPEC R-V6; PLANS.md §13.4 V3): recording starts at the
// countdown that leads into the set, is dropped if that countdown returns to set-up (owner,
// 2026-12-08), keeps going through a pause, and is stopped before the camera when the set ends.

import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { kneeTrace, type Segment } from '../../../fixtures/synthetic/kneeTrace';
import { manualSource, recordingContext, type ManualSource } from '../../../test/fakes';
import { drawPose } from '../components/overlay';
import type { TargetsConfig } from '../../core/config/schema';
import type { PoseFrame } from '../../core/pose';
import type { SetPhase } from '../../core/session/phases';
import type { RecordedVideo } from '../../pose/videoRecorder';
import { SetRunner, type RecorderLike, type RecordingOption } from './setRunner';

const config: TargetsConfig = JSON.parse(readFileSync('public/config/targets.json', 'utf8'));

interface FakeRecorder extends RecorderLike {
  log: string[];
  events: { onLimit(): void; onError(message: string): void };
}

function recording(order: string[]): { option: RecordingOption; made: FakeRecorder[] } {
  const made: FakeRecorder[] = [];
  const option: RecordingOption = {
    create(events) {
      const n = made.length;
      let active = false;
      const r: FakeRecorder = {
        log: [],
        events,
        get active() {
          return active;
        },
        start() {
          active = true;
          r.log.push('start');
          order.push(`start ${n}`);
        },
        async stop() {
          active = false;
          r.log.push('stop');
          order.push(`stop ${n}`);
          await Promise.resolve();
          const video: RecordedVideo = { blob: new Blob(['v']), url: `blob:${n}`, mimeType: 'video/mp4', startT: 1, stopT: 2, stoppedAtLimit: false };
          return video;
        },
        discard() {
          active = false;
          r.log.push('discard');
          order.push(`discard ${n}`);
        },
      };
      made.push(r);
      return r;
    },
  };
  return { option, made };
}

function setup(option: RecordingOption | null, order: string[] = []) {
  const src: ManualSource = manualSource();
  const stop = src.stop;
  src.stop = () => {
    order.push('camera stop');
    stop();
  };
  const phases: SetPhase[] = [];
  const finished: Array<{ video: RecordedVideo | null; note: string | null }> = [];
  const runner: SetRunner = new SetRunner(
    config,
    { exercise: 'kneeExtension', side: 'left' },
    src,
    {
      onPhase: (p) => phases.push(p),
      onFinish: (_r, _t, video) => finished.push({ video, note: runner.recordingNote(video) }),
    },
    undefined,
    option,
  );
  runner.start();
  let lastT = 0;
  const feed = (segments: Segment[]) => {
    const frames = kneeTrace({ side: 'left', segments, seed: Math.round(lastT) + 1 }).frames.map((f): PoseFrame => ({ ...f, t: f.t + lastT + 1 }));
    src.pushAll(frames);
    lastT = frames.at(-1)!.t;
  };
  return { src, runner, phases, finished, feed, order };
}

/** From nothing in the picture to the countdown. */
function toCountdown(feed: (s: Segment[]) => void) {
  feed([{ ms: 300, noPose: true }]);
  feed([{ ms: 1200, flexion: 90 }, { ms: 2300, flexion: 90 }]);
}

describe('SetRunner recording (R-V6)', () => {
  it('records nothing when recording was not chosen (AC 33)', async () => {
    const { runner, finished, feed } = setup(null);
    toCountdown(feed);
    feed([{ ms: 3100, flexion: 90 }]);
    runner.endSet();
    await vi.waitFor(() => expect(finished).toHaveLength(1));
    expect(finished[0]).toEqual({ video: null, note: null });
    expect(runner.store.getSnapshot()?.recording ?? 'off').toBe('off');
  });

  it('starts at the countdown, not before, and stops before the camera when the set ends', async () => {
    const order: string[] = [];
    const { option, made } = recording(order);
    const { runner, phases, finished, feed, src } = setup(option, order);
    feed([{ ms: 300, noPose: true }]);
    feed([{ ms: 1200, flexion: 90 }]);
    expect(phases).toContain('calibration');
    expect(made).toHaveLength(0);
    feed([{ ms: 2300, flexion: 90 }]);
    expect(phases.at(-1)).toBe('countdown');
    expect(made).toHaveLength(1);
    expect(runner.store.getSnapshot()?.recording).toBe('on');
    feed([{ ms: 3100, flexion: 90 }]);
    expect(phases.at(-1)).toBe('active');
    // A pause keeps the same recording.
    feed([{ ms: 700, noPose: true }]);
    expect(phases.at(-1)).toBe('trackingLost');
    feed([{ ms: 1100, flexion: 90 }, { ms: 1100, flexion: 90 }, { ms: 3100, flexion: 90 }]);
    expect(phases.at(-1)).toBe('active');
    expect(made).toHaveLength(1);
    expect(made[0]!.log).toEqual(['start']);

    runner.endSet();
    expect(src.stopped).toBe(false); // the camera waits for the recorder
    await vi.waitFor(() => expect(finished).toHaveLength(1));
    expect(order).toEqual(['start 0', 'stop 0', 'camera stop']);
    expect(finished[0]!.video?.url).toBe('blob:0');
    expect(finished[0]!.note).toBeNull();
  });

  it('keeps the overlay exactly as drawn live (smoothed), not the raw trace, for Review', async () => {
    const { option } = recording([]);
    const { runner, feed, finished, src } = setup(option);
    const live = recordingContext();
    runner.attachCanvas({ width: 0, height: 0, getContext: () => live } as unknown as HTMLCanvasElement);
    toCountdown(feed);
    feed([{ ms: 3100, flexion: 90 }, { ms: 1200, from: 90, to: 20 }]);
    const drawnLive = live.calls.slice(live.calls.map((c) => c.op).lastIndexOf('clearRect'));
    const overlay = runner.overlayFrames();
    const last = overlay.at(-1)!;
    const again = recordingContext();
    drawPose(again, last.lm, src.info.size, runner.joints, last.ok);
    expect(again.calls).toEqual(drawnLive);
    runner.endSet();
    await vi.waitFor(() => expect(finished).toHaveLength(1));
    // The raw trace frame differs: the overlay is the smoothed one the patient saw.
    expect(overlay.length).toBeGreaterThan(0);
    const raw = (runner as unknown as { traceFrames: { t: number; lm: number[] | null }[] }).traceFrames.find((f) => f.t === last.t)!;
    expect(raw.lm).not.toEqual(last.lm);
  });

  it('keeps no overlay copy when not recording', () => {
    const { runner, feed } = setup(null);
    toCountdown(feed);
    expect(runner.overlayFrames()).toEqual([]);
  });

  it('drops a recording whose countdown went back to set-up, and starts a new one at the next countdown', async () => {
    const { option, made } = recording([]);
    const { runner, phases, finished, feed } = setup(option);
    toCountdown(feed);
    expect(made).toHaveLength(1);
    feed([{ ms: 100, noPose: true }]);
    expect(phases.at(-1)).toBe('framing');
    expect(made[0]!.log).toEqual(['start', 'discard']);
    expect(runner.store.getSnapshot()?.recording).toBe('off');
    feed([{ ms: 1100, flexion: 90 }, { ms: 2100, flexion: 90 }]);
    expect(phases.at(-1)).toBe('countdown');
    expect(made).toHaveLength(2);
    feed([{ ms: 3100, flexion: 90 }]);
    runner.endSet();
    await vi.waitFor(() => expect(finished).toHaveLength(1));
    expect(made[1]!.log).toEqual(['start', 'stop']);
    expect(finished[0]!.video?.url).toBe('blob:1');
  });

  it('drops the recording when the set is left before it ends', () => {
    const { option, made } = recording([]);
    const { runner, feed, finished } = setup(option);
    toCountdown(feed);
    feed([{ ms: 3100, flexion: 90 }]);
    runner.stop();
    expect(made[0]!.log).toEqual(['start', 'discard']);
    expect(finished).toHaveLength(0);
  });

  it('goes on without a video when recording fails, and says so', async () => {
    const { option, made } = recording([]);
    const { runner, feed, finished } = setup(option);
    toCountdown(feed);
    made[0]!.events.onError('The video recording stopped because of an error.');
    expect(runner.store.getSnapshot()?.recording).toBe('failed');
    expect(made[0]!.log).toEqual(['start', 'discard']);
    feed([{ ms: 3100, flexion: 90 }]);
    runner.endSet();
    await vi.waitFor(() => expect(finished).toHaveLength(1));
    expect(finished[0]!.video).toBeNull();
    expect(finished[0]!.note).toMatch(/stopped because of an error\. This set has no video\./);
  });

  it('shows when recording stopped at the limit, and keeps the video', async () => {
    const { option, made } = recording([]);
    const { runner, feed, finished } = setup(option);
    toCountdown(feed);
    feed([{ ms: 3100, flexion: 90 }]);
    made[0]!.events.onLimit();
    expect(runner.store.getSnapshot()?.recording).toBe('limit');
    runner.endSet();
    await vi.waitFor(() => expect(finished).toHaveLength(1));
    expect(finished[0]!.video).not.toBeNull();
    expect(finished[0]!.note).toMatch(/first 10 minutes/);
  });
});
