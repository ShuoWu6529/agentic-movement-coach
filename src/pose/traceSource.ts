// TraceSource: plays a recorded pose trace (schema v1 or v2) through the same pipeline as the camera.
// Frames keep their recorded `t`. `speed` scales playback; Infinity plays every frame at once.

import type { PoseFrame } from '../core/pose';
import { traceFps, unsupportedTraceReason } from '../core/trace/info';
import type { PoseTrace } from '../core/trace/schema';
import type { FrameSource } from './types';

export { unsupportedTraceReason };

export function openTrace(trace: PoseTrace, opts: { speed?: number } = {}): FrameSource {
  const unsupported = unsupportedTraceReason(trace);
  if (unsupported) throw new Error(unsupported);
  const speed = opts.speed ?? 1;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running = false;
  return {
    info: {
      kind: 'trace',
      size: { width: trace.video.width, height: trace.video.height },
      camera: { w: trace.video.width, h: trace.video.height, fps: traceFps(trace) },
      model: { variant: 'full', delegate: trace.model.delegate },
      clock: () => 'trace',
    },
    video: null,
    mirrored: false,
    now: null,
    start(onFrame: (f: PoseFrame) => void, onEnd?: () => void) {
      running = true;
      const frames = trace.frames;
      const t0 = frames[0]?.t ?? 0;
      const wall0 = performance.now();
      let i = 0;
      const tick = () => {
        timer = null;
        const due = speed === Infinity ? Infinity : (performance.now() - wall0) * speed;
        while (running && i < frames.length && frames[i]!.t - t0 <= due) onFrame(frames[i++]!);
        if (!running) return;
        if (i < frames.length) timer = setTimeout(tick, 15);
        else onEnd?.();
      };
      tick();
    },
    stop() {
      running = false;
      if (timer !== null) clearTimeout(timer);
    },
  };
}
