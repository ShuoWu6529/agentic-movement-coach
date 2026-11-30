// Facts about a pose trace that the app's trace replay and the offline `replay` script both need.

import type { PoseTrace } from './schema';

/** Median frame rate of a trace, rounded, for the log's `device.camera.fps`; 0 with fewer than two frames. */
export function traceFps(trace: PoseTrace): number {
  const d = trace.frames.slice(1).map((f, i) => f.t - trace.frames[i]!.t).sort((a, b) => a - b);
  const m = d[Math.floor(d.length / 2)];
  return m ? Math.round(1000 / m) : 0;
}

/** v1 replays only traces from the "full" model, the only one the gate was measured on (SPEC R-F1, O-6). */
export function unsupportedTraceReason(trace: PoseTrace): string | null {
  return trace.model.variant === 'full'
    ? null
    : `This trace was recorded with the "${trace.model.variant}" model. v1 supports the "full" model only.`;
}
