// The set's step prompts: shown on the set screen and, when spoken cues are on, spoken (SPEC R-V10).
// One source for both, so speech says what the screen shows. `test/patientText.test.ts` checks them.

import type { CalibrationStage } from '../../core/exercises/exercise';
import type { BuiltExerciseId, Side } from '../../core/types';

/** The calibration panel's heading. */
export function calibrationHeading(exercise: BuiltExerciseId, stage: CalibrationStage | null): string {
  if (stage === 'standing') return 'Now change position and hold still';
  return exercise === 'shoulderRaise' ? 'Hold still for a moment' : 'Sit still for a moment';
}

/** What to do during calibration. */
export function calibrationPrompt(exercise: BuiltExerciseId, side: Side | null, stage: CalibrationStage | null): string {
  if (exercise === 'sitToStand') {
    return stage === 'standing'
      ? // The first hold may have been taken standing (the holds count in either order), and only
        // trunk joints are tracked, so the app can't tell which position is still to come.
        'Stand up and hold still while we note your standing position. If you were already standing, sit down and hold still instead.'
      : 'Sit upright with your feet on the floor while we note your seated position.';
  }
  if (exercise === 'shoulderRaise') {
    return 'Face the camera, upright, with both arms relaxed at your sides while we note your starting position.';
  }
  return `Rest your ${side ?? 'left'} foot on the floor with the knee bent while we note your starting position.`;
}

export const COUNTDOWN_HEADING = 'Get ready';

/** Sit-to-stand's countdown instruction. */
export const SIT_DOWN_TO_START = 'Sit down when you are ready. Counting starts once you are seated.';
