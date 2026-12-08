// The step indicator's steps (SPEC R-V1) and which one each app phase belongs to. Review (R-V7) is
// listed only for a set the patient chose to record, and only while that set has a video.

import type { PhaseState } from '../session/phase';

export const STEPS = ['Choose', 'Set up', 'Calibrate', 'Exercise', 'Summary', 'Review'] as const;
export type Step = (typeof STEPS)[number];
/** The steps of a set that is not recorded. */
export const BASE_STEPS: readonly Step[] = STEPS.filter((s) => s !== 'Review');

/** The steps shown: Review only when the set is being recorded or has a video to review. */
export function stepsOf(state: PhaseState): readonly Step[] {
  const recorded =
    state.phase === 'summary' || state.phase === 'review'
      ? state.finished.video !== null
      : 'selection' in state && state.selection.record === true;
  return recorded ? STEPS : BASE_STEPS;
}

/**
 * The step the patient is on, or null outside the set flow (loading, the config error, therapist
 * settings). The set-up guide is part of Set up. Once the set has started, a pause and its recovery
 * (framing, a sit-to-stand recalibration, the countdown) stay on Exercise.
 */
export function stepOf(state: PhaseState): Step | null {
  switch (state.phase) {
    case 'loading':
    case 'configError':
    case 'settings':
      return null;
    case 'select':
      return 'Choose';
    case 'summary':
      return 'Summary';
    case 'review':
      return 'Review';
    case 'countdown':
    case 'active':
    case 'trackingLost':
      return 'Exercise';
    case 'calibration':
      // An interrupted calibration before the set started shows as set-up again (AC 30).
      return state.started ? 'Exercise' : state.interrupted ? 'Set up' : 'Calibrate';
    case 'guide':
      return 'Set up';
    case 'permission':
    case 'cameraError':
    case 'framing':
      return state.started ? 'Exercise' : 'Set up';
  }
}
