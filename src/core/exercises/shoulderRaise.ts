// Shoulder raise, lateral, one arm (R-EX3, AC 12, AC 13). Implements docs/definitions.md:
//
// - Elevation is the image-plane angle at the chosen shoulder between the upper arm and the trunk
//   midline (front camera). Trunk lean is the change in the trunk midline's sideways tilt from the
//   tilt recorded at calibration, in either direction, so a patient who sits a little tilted is not
//   cued for it.
// - An attempt starts when elevation rises above `resetElevationDeg` and ends when it falls back below
//   it. It counts as a repetition on the frame its elevation first reaches the target
//   (`targetElevationDeg` − `toleranceDeg`), once per attempt: an arm that hovers around the target, or
//   dips without going below the reset threshold, cannot count twice (AC 12). `SR-RANGE-GOOD` marks the
//   count, unless the attempt has already leaned beyond tolerance.
// - Issues: never reached the target → insufficient_range; lean beyond `leanToleranceDeg` on any frame
//   of the attempt → trunk_lean (AC 13).
//
// The engine only sees reliable frames. On tracking loss the caller calls `discard`, which drops the
// attempt in progress unless its repetition was already counted (completed repetitions are kept), and
// a new attempt can start only once the arm is back below the reset threshold.
//
// The last repetition counts while the arm is still rising, so the set stays open after it (no
// counting) until the arm comes back below the reset threshold: `follow` records the final attempt's
// true peak and any lean during it, instead of cutting it off at the counting frame (found in review, M3).

import { Calibration, type Baseline } from '../calibration';
import type { TargetsConfig } from '../config/schema';
import { shoulderElevation2d, shoulderElevation3d, trunkTilt2d } from '../geometry';
import type { PoseFrame } from '../pose';
import { requiredJoints } from '../reliability';
import type { CueCandidate } from '../rules/cueGate';
import type { IssueCategory } from '../rules/registry';
import { buildShoulderRaiseSummary, type ShoulderRaiseSummary } from '../summary';
import type { Side } from '../types';
import type { AttemptRecord, CalibrationStep, Exercise, ExerciseStep, LiveReadout, Measures } from './exercise';

type SrConfig = TargetsConfig['exercises']['shoulderRaise'];

export type ShoulderRaiseState = 'reset' | 'rest' | 'raising' | 'raised';

interface Attempt {
  index: number;
  tStart: number;
  peak: number;
  counted: boolean;
  leaned: boolean;
}

export interface ShoulderRaiseStep extends ExerciseStep {
  repCounted: boolean;
}

export class ShoulderRaiseEngine {
  private st: ShoulderRaiseState = 'reset';
  private attempt: Attempt | null = null;
  private nextIndex = 0;
  private repCount = 0;
  /** Live conditions for the cue gate. Range-low lasts until the next attempt; lean while it lasts. */
  private rangeLow: CueCandidate | null = null;
  private leanCue: CueCandidate | null = null;

  constructor(private readonly cfg: SrConfig) {}

  get state(): ShoulderRaiseState {
    return this.st;
  }

  get reps(): number {
    return this.repCount;
  }

  private get target(): number {
    return this.cfg.targetElevationDeg - this.cfg.toleranceDeg;
  }

  conditions(): CueCandidate[] {
    const out: CueCandidate[] = [];
    if (this.rangeLow) out.push(this.rangeLow);
    if (this.leanCue) out.push(this.leanCue);
    return out;
  }

  /** `elevation` and `lean` in degrees; `lean` is already relative to the calibrated tilt. */
  step(t: number, elevation: number, lean: number): ShoulderRaiseStep {
    const result: ShoulderRaiseStep = { startedAttempt: null, ended: null, events: [], repCounted: false };
    const reset = this.cfg.resetElevationDeg;

    if (this.st === 'reset') {
      if (elevation < reset) this.st = 'rest';
      return result;
    }
    if (this.st === 'rest') {
      if (elevation <= reset) return result;
      this.attempt = { index: this.nextIndex++, tStart: t, peak: elevation, counted: false, leaned: false };
      this.rangeLow = null;
      this.leanCue = null;
      this.st = 'raising';
      result.startedAttempt = this.attempt.index;
    }

    const a = this.attempt!;
    a.peak = Math.max(a.peak, elevation);
    this.trackLean(lean);
    if (!a.counted && elevation >= this.target) {
      a.counted = true;
      this.repCount++;
      result.repCounted = true;
      // Positive feedback only for a raise without issues so far, as for sit-to-stand's tempo: "good
      // height" must not replace the lean cue while the patient is still leaning.
      if (!a.leaned) result.events.push({ ruleId: 'SR-RANGE-GOOD', attemptIndex: a.index });
      this.st = 'raised';
    }

    if (elevation < reset) {
      result.ended = this.close(t);
      this.st = 'rest';
    }
    return result;
  }

  /** True while an attempt is in progress (the arm has not yet come back below the reset threshold). */
  get attemptOpen(): boolean {
    return this.attempt !== null;
  }

  /**
   * After the last repetition, counting has stopped but the final attempt is followed to its end
   * (docs/definitions.md): its peak and lean are updated, and it is closed and returned on the frame
   * the arm comes back below the reset threshold. Never counts and never starts a new attempt.
   */
  follow(t: number, elevation: number, lean: number): AttemptRecord | null {
    const a = this.attempt;
    if (!a) return null;
    a.peak = Math.max(a.peak, elevation);
    this.trackLean(lean);
    if (elevation >= this.cfg.resetElevationDeg) return null;
    this.st = 'rest';
    return this.close(t);
  }

  private trackLean(lean: number): void {
    const a = this.attempt!;
    if (lean > this.cfg.leanToleranceDeg) {
      a.leaned = true;
      this.leanCue ??= { ruleId: 'SR-LEAN', attemptIndex: a.index };
    } else {
      this.leanCue = null;
    }
  }

  private close(t: number): AttemptRecord {
    const a = this.attempt!;
    this.attempt = null;
    this.leanCue = null;
    const issues: IssueCategory[] = [];
    if (!a.counted) {
      issues.push('insufficient_range');
      this.rangeLow = { ruleId: 'SR-RANGE-LOW', attemptIndex: a.index };
    }
    if (a.leaned) issues.push('trunk_lean');
    return { index: a.index, tStart: a.tStart, tEnd: t, counted: a.counted, peak: a.peak, issues };
  }

  /**
   * Tracking loss or end of set. An attempt whose repetition was already counted is closed and kept;
   * any other attempt in progress is discarded (docs/definitions.md). Live conditions are cleared,
   * and a new attempt can start only once the arm is back below the reset threshold.
   */
  discard(t: number): AttemptRecord | null {
    let kept: AttemptRecord | null = null;
    if (this.attempt?.counted) kept = this.close(t);
    this.attempt = null;
    this.rangeLow = null;
    this.leanCue = null;
    this.st = 'reset';
    return kept;
  }
}

const round1 = (v: number | null): number | null => (v === null ? null : Math.round(v * 10) / 10);

/** Shoulder raise as a SetSession exercise: front view, one arm, image-plane elevation primary. */
export class ShoulderRaiseExercise implements Exercise {
  readonly id = 'shoulderRaise' as const;
  readonly recalibrateOnResume = false;
  /** Front view: no framing side check (that check is for side-view exercises, PLANS.md §3). */
  readonly framingSide = null;
  readonly joints: readonly number[];
  private readonly engine: ShoulderRaiseEngine;
  private cal: Calibration;
  private best: number | null = null;

  constructor(
    private readonly config: TargetsConfig,
    readonly side: Side,
    private readonly video: { width: number; height: number },
  ) {
    this.joints = requiredJoints('shoulderRaise', side);
    this.engine = new ShoulderRaiseEngine(config.exercises.shoulderRaise);
    this.cal = new Calibration(config.calibration, this.joints);
  }

  get targetReps(): number {
    return this.config.exercises.shoulderRaise.reps;
  }
  get state(): string {
    return this.engine.state;
  }
  get reps(): number {
    return this.engine.reps;
  }
  get calibration(): Baseline | null {
    return this.cal.baseline;
  }

  measure(f: PoseFrame): Measures {
    const m = this.blank();
    if (!f.lm || !f.world) return m;
    const { width, height } = this.video;
    m.shoulderElevation = shoulderElevation2d(f.lm, this.side, width, height);
    m.shoulderElevation3d = shoulderElevation3d(f.world, this.side);
    m.trunkTilt = trunkTilt2d(f.lm, width, height);
    const base = this.cal.baseline?.baseline.trunkTilt;
    if (base !== undefined && m.trunkTilt !== null) m.trunkLean = Math.abs(m.trunkTilt - base);
    return m;
  }
  blank(): Measures {
    return { shoulderElevation: null, shoulderElevation3d: null, trunkTilt: null, trunkLean: null };
  }
  logged(m: Measures): Measures {
    return {
      shoulderElevation: round1(m.shoulderElevation ?? null),
      shoulderElevation3d: round1(m.shoulderElevation3d ?? null),
      trunkTilt: round1(m.trunkTilt ?? null),
      trunkLean: round1(m.trunkLean ?? null),
    };
  }

  beginCalibration(): void {
    this.cal = new Calibration(this.config.calibration, this.joints);
  }
  resetCalibration(): void {
    this.cal.reset();
  }
  calibrationStage(): 'seated' {
    return 'seated';
  }
  calibrate(f: PoseFrame, m: Measures): CalibrationStep {
    const elevation = m.shoulderElevation ?? null;
    const tilt = m.trunkTilt ?? null;
    if (elevation === null || tilt === null) {
      this.cal.reset();
      return { done: false, progress: 0, stage: 'seated' };
    }
    // The baseline is the resting tilt (the reference for lean) and the resting elevation (logged only).
    const s = this.cal.step(f, { trunkTilt: tilt, shoulderElevation: elevation });
    return { done: s.done, progress: s.progress, stage: 'seated' };
  }

  checkInSet(): null {
    return null;
  }
  input(m: Measures): number | null {
    // Both elevation and lean are needed; a frame missing either is handled as unreliable.
    if (m.trunkLean === null || m.trunkLean === undefined) return null;
    return m.shoulderElevation ?? null;
  }
  step(t: number, elevation: number, m: Measures): ExerciseStep {
    const r = this.engine.step(t, elevation, m.trunkLean!);
    this.best = this.best === null ? elevation : Math.max(this.best, elevation);
    return r;
  }
  finalAttemptOpen(): boolean {
    return this.engine.attemptOpen;
  }
  follow(t: number, elevation: number, m: Measures): AttemptRecord | null {
    // The best elevation includes the rest of the final raise, but not a raise after it ended.
    if (this.engine.attemptOpen) this.best = this.best === null ? elevation : Math.max(this.best, elevation);
    return this.engine.follow(t, elevation, m.trunkLean!);
  }
  conditions(): CueCandidate[] {
    return this.engine.conditions();
  }
  discard(t: number): AttemptRecord | null {
    return this.engine.discard(t);
  }
  live(elevation: number | null): LiveReadout {
    return { angle: elevation, holdRemainingMs: null, lastRiseMs: null, lastLowerMs: null };
  }
  summary(attempts: readonly AttemptRecord[], trackingLosses: number): ShoulderRaiseSummary {
    const sr = this.config.exercises.shoulderRaise;
    return buildShoulderRaiseSummary({
      side: this.side,
      targetReps: sr.reps,
      targetElevationDeg: sr.targetElevationDeg,
      attempts,
      bestElevation: round1(this.best),
      trackingLosses,
    });
  }
}
