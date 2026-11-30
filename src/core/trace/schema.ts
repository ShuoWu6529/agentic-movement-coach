// Pose trace (PLANS.md §5): recorded landmark sequences for TraceSource, tests, fixtures and replay.
// Drafted from the M0.5 spike's v0 format. Landmarks are flat arrays to keep traces compact.
// v2 (M6): frames may carry `luma`, the measured mean brightness, so a replayed session refuses a dim
// room at framing as the live app does (M5 open point 2). v1 traces (M1–M5) are still read; their
// frames have no brightness and are judged by the gate alone.

import { z } from 'zod';

export const NUM_LANDMARKS = 33;
/** Values per image landmark in `lm`: x, y (normalized 0..1), z, visibility, presence. */
export const LM_STRIDE = 5;
/** Values per world landmark in `world`: x, y, z in metres, hip-centred. */
export const WORLD_STRIDE = 3;

const flat = (n: number) => z.array(z.number()).length(n);

const frameFields = {
  /** ms from trace start, frame capture time (or media time for video replay). */
  t: z.number().nonnegative(),
  lm: flat(NUM_LANDMARKS * LM_STRIDE).nullable(),
  world: flat(NUM_LANDMARKS * WORLD_STRIDE).nullable(),
};

// A frame has a whole pose or none (PLANS.md §5): never image landmarks without world landmarks, or the reverse.
const wholePose = <T extends z.ZodType<{ lm: unknown; world: unknown }>>(schema: T) =>
  schema.refine((f) => (f.lm === null) === (f.world === null), {
    path: ['world'],
    message: 'lm and world must both be set or both be null',
  });

export const TraceFrameV1Schema = wholePose(z.strictObject(frameFields));
export const TraceFrameSchema = wholePose(
  z.strictObject({
    ...frameFields,
    /** Mean frame brightness, 0–255, where it was measured (live camera, extract). Absent otherwise. */
    luma: z.number().min(0).max(255).optional(),
  }),
);

// Each frame is a distinct capture, so t strictly increases. Replay and tempo depend on it.
const framesOf = <F extends z.ZodType<{ t: number }>>(frame: F) =>
  z.array(frame).superRefine((frames, ctx) => {
    for (let i = 1; i < frames.length; i++) {
      if (frames[i]!.t <= frames[i - 1]!.t) {
        ctx.addIssue({ code: 'custom', path: [i, 't'], message: 'Must be greater than the previous frame t' });
      }
    }
  });

const header = {
  model: z.strictObject({
    variant: z.enum(['full', 'lite']),
    delegate: z.enum(['GPU', 'CPU']),
  }),
  video: z.strictObject({ width: z.number().int().positive(), height: z.number().int().positive() }),
};

export const PoseTraceV1Schema = z.strictObject({ schemaVersion: z.literal(1), ...header, frames: framesOf(TraceFrameV1Schema) });
export const PoseTraceV2Schema = z.strictObject({ schemaVersion: z.literal(2), ...header, frames: framesOf(TraceFrameSchema) });
export const TRACE_SCHEMA_VERSION = 2;

/** Reads v2 traces and the v1 traces recorded before M6. New traces are written as v2. */
export const PoseTraceSchema = z.discriminatedUnion('schemaVersion', [PoseTraceV2Schema, PoseTraceV1Schema]);

export type TraceFrame = z.infer<typeof TraceFrameSchema>;
export type PoseTrace = z.infer<typeof PoseTraceSchema>;
