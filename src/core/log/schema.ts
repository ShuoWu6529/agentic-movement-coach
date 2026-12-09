// Session log v2 and v3 (R-F10, R-F11, PLANS.md §5). Shared with the Python scoring script, which
// validates against a JSON Schema generated from this one (M6). No breaking changes after M7 starts.
// v2 (M1): attempt events carry `tStart`, so scoring can align app attempts with labeled attempts by
// time overlap; `device.clock` gains 'trace' for sessions replayed from a pose trace. No v1 logs
// were ever recorded, so there is no migration.
// v3 (v2 app, SPEC R-V8, R-V10; PLANS.md §13.1): an optional `recording` block (when the patient
// recorded video: when recording started on the log clock, and the video format) and an optional
// `spokenAt` on cue events (spoken cues, V4). Nothing is removed or renamed, and frame rows, the other
// events, rule IDs and the delay timestamps are unchanged, so v2 logs still validate as v2.
// v4 (v3 app, SPEC R-W10; PLANS.md §14.1): an optional `routine` block when the set was one of a
// routine's (its name, which set and how many). Nothing else changes, so v2 and v3 logs still validate.
// The app writes v4.

import { z } from 'zod';
import { TargetsConfigSchema, TargetsConfigV1Schema, TargetsConfigV2Schema, TargetsConfigV3Schema } from '../config/schema';
import { EXERCISE_IDS } from '../types';

export const FrameRowSchema = z.strictObject({
  /** ms from session start, frame capture time. */
  t: z.number().nonnegative(),
  /** Open-keyed, e.g. { kneeFlexion: 41.2 }; null when not computable this frame. */
  angles: z.record(z.string(), z.number().nullable()),
  /** Exercise engine state. */
  state: z.string(),
  /** Per-frame gate result. */
  trackingOk: z.boolean(),
  /** Lowest score over required joints. */
  conf: z.number(),
  /** Rule ID shown this frame. */
  cue: z.string().nullable(),
  /** Repetitions counted so far. */
  rep: z.number().int().nonnegative(),
});

const CueEventSchema = z.strictObject({
  type: z.literal('cue'),
  ruleId: z.string(),
  attemptIndex: z.number().int().nonnegative().nullable(),
  onsetT: z.number(),
  confirmT: z.number(),
  shownAt: z.number(),
});

const OTHER_EVENTS = [
  z.strictObject({ type: z.literal('phase'), t: z.number(), phase: z.string() }),
  z.strictObject({
    type: z.literal('attempt'),
    /** When the attempt ended. */
    t: z.number(),
    /** When the attempt started. */
    tStart: z.number(),
    index: z.number().int().nonnegative(),
    counted: z.boolean(),
    peak: z.number(),
    holdMs: z.number().optional(),
    riseMs: z.number().optional(),
    lowerMs: z.number().optional(),
    issues: z.array(z.string()),
  }),
  z.strictObject({ type: z.literal('tracking_lost'), t: z.number(), firstBadT: z.number() }),
  z.strictObject({ type: z.literal('tracking_recovered'), t: z.number() }),
] as const;

export const LogEventV2Schema = z.discriminatedUnion('type', [...OTHER_EVENTS, CueEventSchema]);

/** v3: a cue event may say when its speech started (log clock, ms; spoken cues, R-V10). */
export const LogEventSchema = z.discriminatedUnion('type', [
  ...OTHER_EVENTS,
  CueEventSchema.extend({ spokenAt: z.number().optional() }),
]);

/**
 * v3 (R-V8): present when video was recorded. `startT` is when recording started, on the log clock
 * (ms from session start, like frame `t`), so an event at log time `t` is at `(t − startT) / 1000` s of
 * the video. `mimeType` is the format the recorder produced. The video itself is never in the log.
 */
export const RecordingSchema = z.strictObject({
  startT: z.number().nonnegative(),
  mimeType: z.string().min(1),
});

/**
 * v4 (R-W10): present when the set was run as part of a routine. `index` is the set's place in the
 * routine, from 1; `count` how many sets the routine has. A log invariant checks index ≤ count.
 */
export const RoutineBlockSchema = z.strictObject({
  name: z.string().min(1).max(80),
  index: z.number().int().min(1),
  count: z.number().int().min(1).max(12),
});

const SessionLogV2Shape = z.strictObject({
  schemaVersion: z.literal(2),
  app: z.strictObject({ version: z.string(), gitSha: z.string() }),
  // The effective config, validated against the config version it declares: v4 now, v3 in logs recorded
  // from the M2 manual checks until M7, v2 and v1 earlier in M2 and in M1 (the log's own fields did not
  // change, so the log stays v2).
  config: z.strictObject({
    hash: z.string().regex(/^[0-9a-f]{64}$/),
    value: z.discriminatedUnion('schemaVersion', [TargetsConfigSchema, TargetsConfigV3Schema, TargetsConfigV2Schema, TargetsConfigV1Schema]),
  }),
  exercise: z.enum(EXERCISE_IDS),
  /** Anatomical side, not mirrored. */
  side: z.enum(['left', 'right']).optional(),
  device: z.strictObject({
    userAgent: z.string(),
    camera: z.strictObject({ w: z.number(), h: z.number(), fps: z.number() }),
    /** Where frame `t` came from: rVFC captureTime, the callback time, or a replayed pose trace. */
    clock: z.enum(['captureTime', 'callback', 'trace']),
  }),
  model: z.strictObject({ variant: z.enum(['full', 'lite']), delegate: z.enum(['GPU', 'CPU']) }),
  calibration: z.strictObject({ t: z.number(), baseline: z.record(z.string(), z.number()) }),
  frames: z.array(FrameRowSchema),
  events: z.array(LogEventV2Schema),
  observerNote: z.string(),
});

export const SessionLogV2Schema = SessionLogV2Shape;

export const SessionLogV3Schema = SessionLogV2Shape.extend({
  schemaVersion: z.literal(3),
  events: z.array(LogEventSchema),
  recording: RecordingSchema.optional(),
});

export const SessionLogV4Schema = SessionLogV3Schema.extend({
  schemaVersion: z.literal(4),
  routine: RoutineBlockSchema.optional(),
});

/** Any log the tools accept: v4 (written now), v3 (v2 app) or v2 (M1 to v2's V2). */
export const SessionLogSchema = z.discriminatedUnion('schemaVersion', [SessionLogV4Schema, SessionLogV3Schema, SessionLogV2Schema]);

export const SESSION_LOG_SCHEMA_VERSION = 4;

export type FrameRow = z.infer<typeof FrameRowSchema>;
export type LogEvent = z.infer<typeof LogEventSchema>;
export type Recording = z.infer<typeof RecordingSchema>;
export type RoutineBlock = z.infer<typeof RoutineBlockSchema>;
export type SessionLogV3 = z.infer<typeof SessionLogV3Schema>;
export type SessionLogV4 = z.infer<typeof SessionLogV4Schema>;
/** A parsed log of any version. Each version's fields are a superset of the one before, so one shape covers all. */
export type SessionLog = Omit<SessionLogV4, 'schemaVersion'> & { schemaVersion: 2 | 3 | 4 };
