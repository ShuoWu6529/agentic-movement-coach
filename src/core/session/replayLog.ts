// A pose trace replayed into a session log, for the offline `replay` script (PLANS.md §7). Pure and
// deterministic: the same trace, config and app info always give the same log, so a test video's log
// can be rebuilt byte for byte. Start and Resume are pressed as soon as they are offered, as in the
// app's trace replay.

import type { TargetsConfig } from '../config/schema';
import { buildSessionLog } from '../log/build';
import type { SessionLog } from '../log/schema';
import { traceFps, unsupportedTraceReason } from '../trace/info';
import type { PoseTrace } from '../trace/schema';
import type { BuiltExerciseId, Side } from '../types';
import { replayTrace } from './replay';

/** `device.userAgent` of a replayed log. Fixed, so the log does not depend on the machine that ran it. */
export const REPLAY_USER_AGENT = 'agentic-movement-coach replay';

export interface ReplayLogOptions {
  config: TargetsConfig;
  /** `configHash(config)`, computed by the caller (hashing is async). */
  configHash: string;
  exercise: BuiltExerciseId;
  side: Side | null;
  app: { version: string; gitSha: string };
  observerNote?: string;
}

/**
 * A failure is either bad input (`invalid`: a trace or exercise the replay cannot use), which must stop
 * an evaluation, or a valid trace on which the set did not start (`notStarted`), a legitimate result
 * that scoring counts (no repetitions, every labeled issue missed).
 */
export type ReplayLogResult = { ok: true; log: SessionLog } | { ok: false; kind: 'invalid' | 'notStarted'; reason: string };

export function replayToLog(trace: PoseTrace, opts: ReplayLogOptions): ReplayLogResult {
  const unsupported = unsupportedTraceReason(trace);
  if (unsupported) return { ok: false, kind: 'invalid', reason: unsupported };
  if (opts.exercise === 'sitToStand' && opts.side !== null) return { ok: false, kind: 'invalid', reason: 'Sit-to-stand has no side.' };
  if (opts.exercise !== 'sitToStand' && opts.side === null) return { ok: false, kind: 'invalid', reason: `${opts.exercise} needs a side (left or right).` };

  const { session } = replayTrace(trace, { config: opts.config, exercise: opts.exercise, side: opts.side });
  const result = session.result();
  if (!result) return { ok: false, kind: 'notStarted', reason: 'The set did not start: the framing check or calibration did not complete on this trace.' };
  const log = buildSessionLog(
    result,
    {
      app: opts.app,
      config: { hash: opts.configHash, value: opts.config },
      device: {
        userAgent: REPLAY_USER_AGENT,
        camera: { w: trace.video.width, h: trace.video.height, fps: traceFps(trace) },
        clock: 'trace',
      },
      model: { variant: 'full', delegate: trace.model.delegate },
    },
    opts.observerNote ?? '',
  );
  return { ok: true, log };
}
