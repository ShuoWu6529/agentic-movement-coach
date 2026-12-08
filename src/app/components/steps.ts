// The step indicator's steps (SPEC R-V1) and which one each app phase belongs to. Review (R-V7) joins
// the list in V3, and only for a set that was recorded, so it is not shown before it exists.

import type { PhaseState } from '../session/phase';

export const STEPS = ['Choose', 'Set up', 'Calibrate', 'Exercise', 'Summary'] as const;
export type Step = (typeof STEPS)[number];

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
