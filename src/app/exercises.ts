import type { TargetsConfig } from '../core/config/schema';
import { BUILT_EXERCISE_IDS, type BuiltExerciseId, type ExerciseId, type Side } from '../core/types';

export interface ExerciseInfo {
  name: string;
  /** Where the camera goes, for the set's choice and the guide. */
  camera: string;
  /** What the exercise is, in one sentence, for its card (R-W2). */
  summary: string;
  /** The camera view, short, for cards. */
  view: string;
  /** What a side means for this exercise, or null when it has no side. */
  sideNoun: 'leg' | 'arm' | null;
}

export const EXERCISE_INFO: Record<ExerciseId, ExerciseInfo> = {
  kneeExtension: {
    name: 'Seated knee extension',
    camera: 'Camera to your side, one leg per set.',
    summary: 'Sit on a chair, straighten one knee and hold it, then lower it.',
    view: 'Camera to your side',
    sideNoun: 'leg',
  },
  sitToStand: {
    name: 'Sit-to-stand',
    camera: 'Camera in front of you, turned about 45° to one side.',
    summary: 'Stand up from a chair and sit back down.',
    view: 'Camera in front, turned about 45°',
    sideNoun: null,
  },
  shoulderRaise: {
    name: 'Shoulder raise',
    camera: 'Camera facing you, with room to raise your arm out to the side. One arm per set.',
    summary: 'Raise one arm out to the side and lower it again.',
    view: 'Camera facing you',
    sideNoun: 'arm',
  },
};

/** "left leg", "right arm", or null for an exercise with no side. */
export function sideLabel(exercise: ExerciseId, side: Side | null): string | null {
  const noun = EXERCISE_INFO[exercise].sideNoun;
  return noun && side ? `${side} ${noun}` : null;
}

/** "Seated knee extension, left leg": the name of one set, as the start buttons have always been named. */
export function setName(exercise: ExerciseId, side: Side | null): string {
  const s = sideLabel(exercise, side);
  return s ? `${EXERCISE_INFO[exercise].name}, ${s}` : EXERCISE_INFO[exercise].name;
}

/** What one set asks for, from the config in use (never a target of its own, R-W3). */
export function targetsText(exercise: ExerciseId, config: TargetsConfig): string {
  const e = config.exercises[exercise];
  const reps = `${e.reps} ${e.reps === 1 ? 'repetition' : 'repetitions'} per set`;
  if (exercise === 'kneeExtension') return `${reps}, each held for ${config.exercises.kneeExtension.holdSeconds} s`;
  return reps;
}

export const isBuiltExercise = (id: string): id is BuiltExerciseId => (BUILT_EXERCISE_IDS as readonly string[]).includes(id);
