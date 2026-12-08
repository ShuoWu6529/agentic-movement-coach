// SetRunner: the per-frame loop outside React (PLANS.md §6). FrameSource (+ watchdog) → SetSession →
// overlay drawing, cue display timing and the live store. React sees only phase changes, the finished
// set and the throttled live view.
//
// v2 (SPEC R-V4, R-V5): the set starts and resumes by itself, through the same `stepWithAutoAdvance`
// that replay uses, so the camera and a replay of its trace start and resume on the same frame by
// construction. There is no Start set or Resume action; End set (button or Escape) remains.
//
// v2 (SPEC R-V6): when the patient chose to record, the camera's video is recorded from the countdown
// that leads into the set until the set ends. If the countdown returns to set-up before the set has
// started (tracking lost), that recording is dropped and the next countdown starts a new one (owner,
// 2026-12-08). At the end the recorder is stopped before the camera, so its last data is kept. The
// recorder only watches the phases; it changes nothing in the set.
//
// v2 (SPEC R-V10): when the patient chose spoken cues, each frame's view and cue commit go to the
// speaker on the frame they happen (owner, 2026-12-08), and the end of the set is spoken. The speaker
// only reads; it changes nothing in the set.

import type { TargetsConfig } from '../../core/config/schema';
import type { PoseFrame } from '../../core/pose';
import { stepWithAutoAdvance, type AutoAdvance } from '../../core/session/replay';
import type { SetPhase } from '../../core/session/phases';
import type { CueCommit } from '../../core/rules/cueGate';
import { SetSession, type SetResult, type SetSnapshot } from '../../core/session/setSession';
import { TRACE_SCHEMA_VERSION, type PoseTrace, type TraceFrame } from '../../core/trace/schema';
import { startWatchdog, stallMsFor, type Watchdog } from '../../pose/watchdog';
import type { FrameSource } from '../../pose/types';
import type { RecordedVideo } from '../../pose/videoRecorder';
import { drawPose, type Ctx2d } from '../components/overlay';
import { LiveStore, type LiveView, type RecordingState } from './liveStore';
import type { Selection } from './phase';
import type { CueShown } from '../speech/cueSpeaker';

export interface RunnerCallbacks {
  onPhase(phase: Exclude<SetPhase, 'summary'>): void;
  /** Calibration was interrupted by unreliable tracking (true), or restarted once tracking was back (false). */
  onCalibrationInterrupted?(interrupted: boolean): void;
  /** `video` is the recorded video when the patient chose to record and it worked, else null. */
  onFinish(result: SetResult, trace: PoseTrace | null, video: RecordedVideo | null): void;
  /** A replay ran out of frames before the set started. */
  onSourceEnded?(): void;
}

/**
 * One frame of the skeleton overlay as it was drawn live: the smoothed landmarks and whether tracking
 * was reliable. Kept only for a recorded set, so Review draws what the patient saw (R-V7); the exported
 * pose trace keeps the raw landmarks, which replay needs.
 */
export interface OverlayFrame {
  t: number;
  lm: readonly number[] | null;
  ok: boolean;
}

/** The part of `VideoRecorder` the runner uses (a fake in tests). */
export interface RecorderLike {
  start(): void;
  stop(): Promise<RecordedVideo | null>;
  discard(): void;
  readonly active: boolean;
}

/** Turns recording on for this set: `create` makes a recorder on the camera's stream (R-V6). */
export interface RecordingOption {
  create(events: { onLimit(): void; onError(message: string): void }): RecorderLike;
}

/** Speaks the set as it is shown (R-V10): `CueSpeaker`, or a fake in tests. */
export interface SpeakerLike {
  update(view: LiveView, commit: CueShown | null): void;
  finish(reps: number, targetReps: number): void;
  stop(): void;
  /** When each cue's speech started, on the log clock (see `withSpokenAt`). */
  readonly spokenAt: ReadonlyMap<string, number>;
}

const revoke = (video: RecordedVideo | null) => {
  if (video && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(video.url);
};

const nextFrame: (cb: () => void) => void =
  typeof requestAnimationFrame === 'function' ? (cb) => requestAnimationFrame(() => cb()) : (cb) => setTimeout(cb, 16);

export class SetRunner {
  readonly store = new LiveStore();
  private readonly session: SetSession;
  /** Joints the gate requires for this exercise, highlighted on the overlay. */
  readonly joints: readonly number[];
  private ctx: Ctx2d | null = null;
  private watchdog: Watchdog | null = null;
  private traceFrames: TraceFrame[] = [];
  private lastPhase: SetPhase = 'framing';
  private interrupted = false;
  private finished = false;
  private stopped = false;
  private setStarted = false;
  private recorder: RecorderLike | null = null;
  private recordingState: RecordingState = 'off';
  private recordingProblem: string | null = null;
  private overlay: OverlayFrame[] = [];

  constructor(
    private readonly config: TargetsConfig,
    selection: Pick<Selection, 'exercise' | 'side'>,
    private readonly source: FrameSource,
    private readonly cb: RunnerCallbacks,
    private readonly auto: AutoAdvance = { start: true, resume: true },
    private readonly recording: RecordingOption | null = null,
    private readonly speaker: SpeakerLike | null = null,
  ) {
    this.session = new SetSession({ config, exercise: selection.exercise, side: selection.side, video: source.info.size });
    this.joints = this.session.joints;
  }

  private canvas: HTMLCanvasElement | null = null;
  private started = false;

  attachCanvas(canvas: HTMLCanvasElement | null): void {
    if (canvas === this.canvas) return;
    this.canvas = canvas;
    if (!canvas) {
      this.ctx = null;
      return;
    }
    canvas.width = this.source.info.size.width;
    canvas.height = this.source.info.size.height;
    this.ctx = canvas.getContext('2d');
  }

  start(): void {
    if (this.started || this.stopped) return;
    this.started = true;
    if (this.source.now) {
      this.watchdog = startWatchdog({ stallMs: stallMsFor(this.config.tracking), inject: (f) => this.onFrame(f, false) });
    }
    this.source.start(
      (f) => this.onFrame(f, true),
      () => {
        if (this.finished || this.stopped) return;
        if (!this.session.endSet()) this.cb.onSourceEnded?.();
        else this.afterChange();
      },
    );
  }

  stop(): void {
    // Leaving before the set ended stops any speech; after the end, its message is left to finish.
    if (!this.finished) this.speaker?.stop();
    this.stopped = true;
    this.watchdog?.stop();
    // Leaving mid-set (Back, unmount) drops any recording in progress (R-V6).
    this.recorder?.discard();
    this.recorder = null;
    this.source.stop();
  }

  endSet(): void {
    if (this.session.endSet()) this.afterChange();
  }

  private onFrame(f: PoseFrame, real: boolean): void {
    if (this.finished || this.stopped) return;
    if (real) this.watchdog?.seen(f.t);
    const snap = stepWithAutoAdvance(this.session, f, this.auto);
    if (!snap) return;
    // The exported trace holds exactly the frames the session processed, including the watchdog's
    // "no pose" frames, so replaying it reproduces the live session's gating and counts.
    // The brightness goes with each frame (trace v2), so a replay refuses a dim room at framing too.
    if (this.source.info.kind === 'camera') {
      this.traceFrames.push({ t: f.t, lm: f.lm ? [...f.lm] : null, world: f.world ? [...f.world] : null, ...(f.luma !== undefined ? { luma: f.luma } : {}) });
    }
    if (this.ctx) drawPose(this.ctx, snap.lm, this.source.info.size, this.joints, snap.gate.ok);
    if (this.recording) this.overlay.push({ t: f.t, lm: snap.lm ? [...snap.lm] : null, ok: snap.gate.ok });
    const commit = snap.commit;
    const now = this.source.now;
    // Only a cue that is published to the display gets a display time (R-F11).
    if (commit && now && this.session.phase !== 'summary') nextFrame(() => this.session.markCueShown(commit.seq, now()));
    this.afterChange(snap, commit);
  }

  /** `commit`: the cue committed on the frame just processed (none when the set is ended by hand). */
  private afterChange(snap: SetSnapshot | null = this.session.snapshot, commit: CueCommit | null = null): void {
    const phase = this.session.phase;
    if (phase === 'summary') {
      if (this.finished) return;
      this.finished = true;
      const last = snap ?? this.session.snapshot;
      if (last) this.speaker?.finish(last.reps, last.targetReps);
      const result = this.session.result();
      const recorder = this.recorder;
      this.recorder = null;
      if (!recorder) {
        this.stop();
        if (result) this.cb.onFinish(result, this.trace(), null);
        return;
      }
      // Stop the recorder first and the camera after it, so the video keeps its last chunk. Frames
      // that arrive meanwhile are ignored (finished).
      this.watchdog?.stop();
      void recorder.stop().then(
        (video) => {
          if (this.stopped) return revoke(video);
          this.stop();
          if (result) this.cb.onFinish(result, this.trace(), video);
          else revoke(video);
        },
        () => {
          if (this.stopped) return;
          this.stop();
          if (result) this.cb.onFinish(result, this.trace(), null);
        },
      );
      return;
    }
    if (phase !== this.lastPhase) {
      this.lastPhase = phase;
      this.interrupted = false;
      this.onRecordingPhase(phase);
      this.cb.onPhase(phase);
    }
    const interrupted = phase === 'calibration' && snap?.phase === 'calibration' && snap.calibrationText !== null;
    if (phase === 'calibration' && snap?.phase === 'calibration' && interrupted !== this.interrupted) {
      this.interrupted = interrupted;
      this.cb.onCalibrationInterrupted?.(interrupted);
    }
    if (snap) {
      const view = this.view(snap, phase);
      this.store.publish(view);
      this.speaker?.update(view, commit ? { ruleId: commit.ruleId, confirmT: commit.confirmT } : null);
    }
  }

  /** When each cue's speech started (spoken cues only), for the session log's `spokenAt`. */
  spokenAt(): ReadonlyMap<string, number> | null {
    return this.speaker?.spokenAt ?? null;
  }

  /** The overlay as drawn live, frame by frame (recorded sets only). */
  overlayFrames(): OverlayFrame[] {
    return this.overlay;
  }

  /**
   * What to tell the patient about a recording they chose that did not give a full video: it failed,
   * or stopped at the 10-minute limit. Null when recording was not chosen or worked as expected.
   */
  recordingNote(video: RecordedVideo | null): string | null {
    if (!this.recording) return null;
    if (this.recordingState === 'failed') return `${this.recordingProblem ?? 'The video could not be recorded.'} This set has no video.`;
    if (this.recordingState === 'limit') return 'Recording stopped after 10 minutes, so the video shows the first 10 minutes of the set.';
    if (this.setStarted && !video) return 'The video could not be saved. This set has no video.';
    return null;
  }

  /** Starts, keeps or drops the recording as the set's phase changes (R-V6; owner, 2026-12-08). */
  private onRecordingPhase(phase: SetPhase): void {
    if (phase === 'active') this.setStarted = true;
    if (!this.recording || this.setStarted) return;
    if (phase === 'countdown' && !this.recorder && this.recordingState !== 'failed') {
      const recorder = this.recording.create({
        onLimit: () => this.setRecordingState('limit'),
        onError: (message) => {
          this.recordingProblem = message;
          this.setRecordingState('failed');
        },
      });
      this.recorder = recorder;
      this.recordingState = 'on';
      recorder.start(); // a recorder that cannot start reports it through onError, which sets 'failed'
    } else if (phase === 'framing' && this.recorder) {
      // Back to set-up before the set started: this recording is dropped; the next countdown starts anew.
      this.recorder.discard();
      this.recorder = null;
      this.recordingState = 'off';
    }
  }

  private setRecordingState(state: RecordingState): void {
    this.recordingState = state;
    if (state === 'failed' || state === 'limit') {
      if (state === 'failed') {
        this.recorder?.discard();
        this.recorder = null;
      }
      const snap = this.session.snapshot;
      if (snap && !this.finished) this.store.publish(this.view(snap, this.session.phase));
    }
  }

  private view(s: SetSnapshot, phase: SetPhase): LiveView {
    const same = s.phase === phase;
    return {
      phase,
      recording: this.recordingState,
      recordingProblem: this.recordingProblem,
      resuming: this.session.isResuming,
      trackingOk: s.gate.ok,
      framingText: same ? s.framingText : null,
      calibrationProgress: same ? s.calibrationProgress : 0,
      calibrationStage: same ? s.calibrationStage : null,
      calibrationText: same ? s.calibrationText : null,
      lostText: same ? s.lostText : null,
      countdownRemainingS: same ? s.countdownRemainingS : null,
      angle: same && s.angle !== null ? Math.round(s.angle) : null,
      reps: s.reps,
      targetReps: s.targetReps,
      holdRemainingS: same && s.holdRemainingMs !== null ? Math.ceil(s.holdRemainingMs / 100) / 10 : null,
      lastRiseS: same && s.lastRiseMs !== null ? Math.round(s.lastRiseMs / 100) / 10 : null,
      lastLowerS: same && s.lastLowerMs !== null ? Math.round(s.lastLowerMs / 100) / 10 : null,
      finishing: same && s.finishing,
      shown: same ? s.shown : null,
    };
  }

  private trace(): PoseTrace | null {
    if (this.source.info.kind !== 'camera' || this.traceFrames.length === 0) return null;
    return { schemaVersion: TRACE_SCHEMA_VERSION, model: this.source.info.model, video: this.source.info.size, frames: this.traceFrames };
  }
}
