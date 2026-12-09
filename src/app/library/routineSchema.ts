// Routines (SPEC R-W3, R-W5; PLANS.md §14.2): a name, 1–12 sets in order and a rest time between
// sets. A routine sets no targets: each set's repetitions, holds and tempo come from the config in use
// (R-W3). The same schema checks ready-made routines, routines saved on this computer (R-W9) and
// routine files the patient imports.

import { z } from 'zod';
import { BUILT_EXERCISE_IDS } from '../../core/types';

export const MAX_SETS = 12;
export const REST_CHOICES = [15, 30, 45, 60, 90, 120, 180] as const;
export const MAX_NAME = 60;

export const RoutineSetSchema = z
  .strictObject({
    exercise: z.enum(BUILT_EXERCISE_IDS),
    side: z.enum(['left', 'right']).nullable(),
  })
  .refine((s) => (s.exercise === 'sitToStand') === (s.side === null), {
    message: 'Sit-to-stand has no side; knee extension and shoulder raise need one',
    path: ['side'],
  });

export const RoutineSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/, 'Use lower-case letters, digits and dashes'),
  name: z.string().trim().min(1, 'Give the routine a name').max(MAX_NAME, `Use at most ${MAX_NAME} characters`),
  description: z.string().max(200).optional(),
  sets: z.array(RoutineSetSchema).min(1, 'Add at least one set').max(MAX_SETS, `A routine has at most ${MAX_SETS} sets`),
  restSeconds: z.literal(REST_CHOICES, { error: `Rest is one of ${REST_CHOICES.join(', ')} s` }),
});

export type RoutineSet = z.infer<typeof RoutineSetSchema>;
export type Routine = z.infer<typeof RoutineSchema>;

/** A routine as a file (Export and Import, R-W5). */
export const ROUTINE_FILE_FORMAT = 'movement-coach-routine';
export const RoutineFileSchema = z.strictObject({
  format: z.literal(ROUTINE_FILE_FORMAT),
  schemaVersion: z.literal(1),
  routine: RoutineSchema,
});
export type RoutineFile = z.infer<typeof RoutineFileSchema>;

/** Saved routines' ids start with `my-`, so they never collide with a ready-made routine's. */
export const SAVED_PREFIX = 'my-';

export function newRoutineId(): string {
  const random = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  return `${SAVED_PREFIX}${random.toLowerCase()}`;
}

/** The first problem zod found, as "sets.2.side: …" (the path, then the message). */
export function firstProblem(error: z.ZodError): string {
  const i = error.issues[0]!;
  return `${i.path.join('.') || '(file)'}: ${i.message}`;
}

/** Reads an imported routine file: the routine, or why the file was refused. */
export function parseRoutineFile(text: string): { ok: true; routine: Routine } | { ok: false; problem: string } {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, problem: 'The file is not valid JSON.' };
  }
  const r = RoutineFileSchema.safeParse(value);
  if (!r.success) return { ok: false, problem: `Not a routine file this app can read: ${firstProblem(r.error)}` };
  return { ok: true, routine: r.data.routine };
}

export function routineFile(routine: Routine): RoutineFile {
  return { format: ROUTINE_FILE_FORMAT, schemaVersion: 1, routine };
}
