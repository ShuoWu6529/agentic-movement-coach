// Ready-made routines (SPEC R-W3, O-17; PLANS.md §14.2). They group the built-in exercises and set no
// targets: repetitions, holds and tempo come from the config in use. No routine repeats an exercise,
// and the text describes; it recommends nothing and claims no benefit (R-S2). Kept in code so the
// patient-text check reads it.

import type { TargetsConfig } from '../../core/config/schema';
import type { BuiltExerciseId, Side } from '../../core/types';

export interface RoutineSet {
  exercise: BuiltExerciseId;
  side: Side | null;
}

export interface Routine {
  id: string;
  name: string;
  description: string;
  sets: RoutineSet[];
  /** Rest between sets, in seconds. */
  restSeconds: number;
}

export const CARE_PLAN_NOTE = 'Do only the exercises in your care plan.';

export const READY_MADE: readonly Routine[] = [
  {
    id: 'seated-knees',
    name: 'Seated knees',
    description: 'Knee extension on the left leg, then the right, seated on a chair.',
    sets: [
      { exercise: 'kneeExtension', side: 'left' },
      { exercise: 'kneeExtension', side: 'right' },
    ],
    restSeconds: 30,
  },
  {
    id: 'knees-and-standing',
    name: 'Knees and standing',
    description: 'Knee extension on each leg, then sit-to-stand from the same chair.',
    sets: [
      { exercise: 'kneeExtension', side: 'left' },
      { exercise: 'kneeExtension', side: 'right' },
      { exercise: 'sitToStand', side: null },
    ],
    restSeconds: 60,
  },
  {
    id: 'shoulders',
    name: 'Shoulders',
    description: 'Shoulder raise with the left arm, then the right, with the camera facing you.',
    sets: [
      { exercise: 'shoulderRaise', side: 'left' },
      { exercise: 'shoulderRaise', side: 'right' },
    ],
    restSeconds: 30,
  },
  {
    id: 'all-three',
    name: 'All three exercises',
    description: 'Each exercise once: both knees, sit-to-stand, then both shoulders.',
    sets: [
      { exercise: 'kneeExtension', side: 'left' },
      { exercise: 'kneeExtension', side: 'right' },
      { exercise: 'sitToStand', side: null },
      { exercise: 'shoulderRaise', side: 'left' },
      { exercise: 'shoulderRaise', side: 'right' },
    ],
    restSeconds: 60,
  },
];

export function readyMade(id: string): Routine | undefined {
  return READY_MADE.find((r) => r.id === id);
}

/** Time allowed for getting into position and the still hold, per set, in the duration estimate. */
const SETUP_SECONDS = 30;

/**
 * A rough length of one set, in seconds, for cards only ("about"). Display estimate, not a threshold:
 * the repetitions and hold come from the config, and a repetition's own time is a nominal guess.
 */
export function setSeconds(exercise: BuiltExerciseId, config: TargetsConfig): number {
  const e = config.exercises;
  switch (exercise) {
    case 'kneeExtension':
      return SETUP_SECONDS + e.kneeExtension.reps * (e.kneeExtension.holdSeconds + 4);
    case 'sitToStand': {
      const mid = (r: readonly number[]) => (r[0]! + r[1]!) / 2000;
      return SETUP_SECONDS + e.sitToStand.reps * (mid(e.sitToStand.riseMs) + mid(e.sitToStand.lowerMs) + 2);
    }
    case 'shoulderRaise':
      return SETUP_SECONDS + e.shoulderRaise.reps * 4;
  }
}

/** Whole minutes, at least 1, for "about N min". */
export function routineMinutes(routine: Routine, config: TargetsConfig): number {
  const sets = routine.sets.reduce((s, set) => s + setSeconds(set.exercise, config), 0);
  const rests = Math.max(0, routine.sets.length - 1) * routine.restSeconds;
  return Math.max(1, Math.round((sets + rests) / 60));
}

export const minutesText = (minutes: number): string => `about ${minutes} min`;
