// Live readout store (PLANS.md §2 principle 6). The frame loop runs outside React; only discrete
// changes (phase, rep, cue, messages) and a throttled angle/timer readout reach React.

import { useSyncExternalStore } from 'react';
import type { CalibrationStage } from '../../core/exercises/exercise';
import type { SetPhase } from '../../core/session/phases';
import type { RuleId } from '../../core/rules/registry';

/**
 * The optional video recording (R-V6): off (not chosen, or not started yet), on, stopped at the
 * 10-minute limit, or failed (the set goes on without a video).
 */
export type RecordingState = 'off' | 'on' | 'limit' | 'failed';

export interface LiveView {
  phase: SetPhase;
  recording: RecordingState;
  /** Why recording failed, when it did. */
  recordingProblem: string | null;
  resuming: boolean;
  trackingOk: boolean;
  framingText: string | null;
  calibrationProgress: number;
  calibrationStage: CalibrationStage | null;
  /** What to fix when tracking fails during calibration. */
  calibrationText: string | null;
  /** While paused: what to fix, when the pause has a specific cause (the body-size guard). */
  lostText: string | null;
  countdownRemainingS: number | null;
  /** Whole degrees of the primary angle (knee flexion, shoulder elevation); null while tracking is unreliable. */
  angle: number | null;
  reps: number;
  targetReps: number;
  /** Tenths of a second left on the hold timer; null when no hold runs. */
  holdRemainingS: number | null;
  /** Rise and lower time of the last sit-to-stand repetition, tenths of a second; null when unreliable. */
  lastRiseS: number | null;
  lastLowerS: number | null;
  shown: RuleId | null;
  /** The last repetition is done and its final cue is on screen. */
  finishing: boolean;
}

const THROTTLE_MS = 100;

function sameDiscrete(a: LiveView, b: LiveView): boolean {
  return (
    a.phase === b.phase && a.resuming === b.resuming && a.trackingOk === b.trackingOk && a.framingText === b.framingText &&
    a.countdownRemainingS === b.countdownRemainingS && a.reps === b.reps &&
    a.shown === b.shown && (a.holdRemainingS === null) === (b.holdRemainingS === null) &&
    (a.angle === null) === (b.angle === null) && a.calibrationStage === b.calibrationStage &&
    a.calibrationText === b.calibrationText && a.lastRiseS === b.lastRiseS && a.lastLowerS === b.lastLowerS &&
    a.finishing === b.finishing && a.lostText === b.lostText && a.recording === b.recording
  );
}

export class LiveStore {
  private view: LiveView | null = null;
  private lastEmit = -Infinity;
  private listeners = new Set<() => void>();

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getSnapshot = (): LiveView | null => this.view;

  publish(next: LiveView, wallNow = performance.now()): void {
    const prev = this.view;
    if (prev && sameDiscrete(prev, next) && wallNow - this.lastEmit < THROTTLE_MS) return;
    this.view = next;
    this.lastEmit = wallNow;
    for (const fn of this.listeners) fn();
  }
}

export function useLiveView(store: LiveStore): LiveView | null {
  return useSyncExternalStore(store.subscribe, store.getSnapshot);
}
