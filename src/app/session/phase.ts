// App phase machine (PLANS.md §6): loading → select → guide → permission → framing → calibration →
// countdown → active ⇄ trackingLost → summary ⇄ review (v2: only for a recorded set, R-V7), plus the blocking config-error and camera-error states,
// and the settings form (M4), reached from select and back. The set-up guide (v2, SPEC R-V11) comes
// before the camera starts; a trace replay (research) has no camera and skips it.
// Set phases come from the core session; this reducer accepts only legal transitions (AC 4) and
// ignores anything else, so a set can never start before calibration completes.

import { checkConfig } from '../../core/config/load';
import type { TargetsConfig } from '../../core/config/schema';
import type { SessionMeta } from '../../core/log/build';
import type { Recording, RoutineBlock } from '../../core/log/schema';
import { SET_TRANSITIONS, type SetPhase } from '../../core/session/phases';
import type { SetResult } from '../../core/session/setSession';
import type { PoseTrace } from '../../core/trace/schema';
import type { BuiltExerciseId, Side } from '../../core/types';
import type { CameraErrorKind } from '../../pose/cameraErrors';
import type { RecordedVideo } from '../../pose/videoRecorder';
import type { OverlayFrame } from './setRunner';

export interface Selection {
  exercise: BuiltExerciseId;
  /** Anatomical side: the leg for knee extension, the arm for shoulder raise; null for sit-to-stand. */
  side: Side | null;
  source: { kind: 'camera' } | { kind: 'trace'; name: string; trace: PoseTrace };
  /** "Record video for review" (R-V6): off unless the patient turned it on for this set; camera only. */
  record?: boolean;
  /** "Speak cues aloud" (R-V10): off unless the patient turned it on for this set; camera only. */
  speak?: boolean;
  /** v3 (R-W4, R-W10): the routine this set belongs to, for its log's `routine` block. */
  routine?: RoutineBlock;
  /**
   * v3 (R-W4): go straight to the camera, without the set-up guide, because the set before it in the
   * routine used the same camera set-up.
   */
  skipGuide?: boolean;
}

export interface FinishedSet {
  result: SetResult;
  meta: SessionMeta;
  /** Pose trace recorded from the camera, for research export; null for a replay. */
  trace: PoseTrace | null;
  /** The recorded video (R-V6), kept in memory only; null when not recorded, failed or deleted. */
  video: RecordedVideo | null;
  /**
   * The session log's `recording` block (R-V8) when video was recorded. Kept after the video is deleted,
   * since the log still describes a recorded set.
   */
  recording: Recording | null;
  /** Joints the gate required, highlighted on the review's overlay as they were live. */
  joints: readonly number[];
  /** The skeleton overlay as drawn live (smoothed), for Review; null when there is no video. */
  overlay: OverlayFrame[] | null;
  /** Why there is no video although recording was chosen (failed), or that it stopped at the limit. */
  recordingNote: string | null;
  /**
   * When each cue's speech started, on the log clock (spoken cues, R-V10), for the log's `spokenAt`.
   * Still filled in after the set ends, so the log is built from it when it is downloaded.
   */
  spokenAt?: ReadonlyMap<string, number> | null;
  /** v3 (R-W10): the routine the set belonged to, for the log's `routine` block; null for a single set. */
  routine?: RoutineBlock | null;
}

type LiveSetPhase = Exclude<SetPhase, 'summary'>;
export type AppPhase = 'loading' | 'configError' | 'select' | 'settings' | 'guide' | 'permission' | 'cameraError' | SetPhase | 'review';

interface Ready {
  /** The config sets use: the file's, or one applied from the settings form (valid either way). */
  config: TargetsConfig;
  configHash: string;
  /** The config loaded from `targets.json`, for the form's Reset. Form edits last until reload (PLANS.md §5). */
  file: { config: TargetsConfig; hash: string };
}
interface InSession extends Ready {
  selection: Selection;
  /** Bumped on each camera attempt, so a retry starts a fresh source. */
  attempt: number;
  /** True once the set has been active; only a started set can finish (a summary needs a set). */
  started: boolean;
  /**
   * Calibration before the set started was interrupted by unreliable tracking: the screen and the step
   * indicator show set-up again, with what to fix, until calibration restarts by itself (AC 30).
   */
  interrupted: boolean;
}

export type PhaseState =
  | { phase: 'loading' }
  | { phase: 'configError'; problems: string[] }
  | ({ phase: 'select' } & Ready)
  | ({ phase: 'settings' } & Ready)
  | ({ phase: 'guide'; selection: Selection } & Ready)
  | ({ phase: 'permission' } & InSession)
  | ({ phase: 'cameraError'; error: CameraErrorKind } & InSession)
  | ({ phase: LiveSetPhase } & InSession)
  | ({ phase: 'summary'; finished: FinishedSet } & InSession)
  | ({ phase: 'review'; finished: FinishedSet & { video: RecordedVideo } } & InSession);

export type PhaseAction =
  | { type: 'configLoaded'; config: TargetsConfig; configHash: string }
  | { type: 'configFailed'; problems: string[] }
  | { type: 'openSettings' }
  | { type: 'applySettings'; config: TargetsConfig; configHash: string }
  | { type: 'choose'; selection: Selection }
  /** Leave the set-up guide for the camera. */
  | { type: 'guideDone' }
  | { type: 'sourceReady' }
  | { type: 'sourceFailed'; error: CameraErrorKind }
  | { type: 'retry' }
  | { type: 'setPhase'; phase: LiveSetPhase }
  | { type: 'calibrationInterrupted'; interrupted: boolean }
  | { type: 'finished'; finished: FinishedSet }
  /** Summary → Review, for a set with a video (R-V7). */
  | { type: 'openReview' }
  /** Review → Summary. */
  | { type: 'closeReview' }
  /** Delete the video (R-V6): back to the summary, without it. */
  | { type: 'deleteVideo' }
  | { type: 'back' };

const APP_TRANSITIONS: Readonly<Record<AppPhase, readonly AppPhase[]>> = {
  loading: ['select', 'configError'],
  configError: [],
  select: ['guide', 'permission', 'settings'],
  settings: ['select'],
  guide: ['permission', 'select'],
  permission: ['framing', 'cameraError', 'select'],
  cameraError: ['permission', 'select'],
  framing: [...SET_TRANSITIONS.framing, 'select'],
  calibration: [...SET_TRANSITIONS.calibration, 'select'],
  countdown: [...SET_TRANSITIONS.countdown, 'select'],
  active: SET_TRANSITIONS.active,
  trackingLost: SET_TRANSITIONS.trackingLost,
  summary: ['select', 'review'],
  review: ['summary', 'select'],
};

export function isLegalTransition(from: AppPhase, to: AppPhase): boolean {
  return APP_TRANSITIONS[from].includes(to);
}

export const initialPhase: PhaseState = { phase: 'loading' };

const ready = (s: Ready): Ready => ({ config: s.config, configHash: s.configHash, file: s.file });

/** True when sets use values applied from the settings form rather than the file's. */
export const isEdited = (s: Ready): boolean => s.configHash !== s.file.hash;

export function phaseReducer(state: PhaseState, action: PhaseAction): PhaseState {
  const can = (to: AppPhase) => isLegalTransition(state.phase, to);
  switch (action.type) {
    case 'configLoaded':
      if (!can('select')) return state;
      return { phase: 'select', config: action.config, configHash: action.configHash, file: { config: action.config, hash: action.configHash } };
    case 'configFailed':
      return can('configError') ? { phase: 'configError', problems: action.problems } : state;
    case 'openSettings':
      return state.phase === 'select' ? { phase: 'settings', ...ready(state) } : state;
    case 'applySettings':
      // Re-checked here, so no path can hand a set a config the loader would refuse (AC 15).
      if (state.phase !== 'settings' || !checkConfig(action.config).ok) return state;
      return { phase: 'select', config: action.config, configHash: action.configHash, file: state.file };
    case 'choose':
      if (state.phase !== 'select') return state;
      if (action.selection.source.kind === 'camera' && !action.selection.skipGuide) return { phase: 'guide', ...ready(state), selection: action.selection };
      return { phase: 'permission', ...ready(state), selection: action.selection, attempt: 1, started: false, interrupted: false };
    case 'guideDone':
      if (state.phase !== 'guide') return state;
      return { phase: 'permission', ...ready(state), selection: state.selection, attempt: 1, started: false, interrupted: false };
    case 'sourceReady':
      return state.phase === 'permission' ? { ...state, phase: 'framing' } : state;
    case 'sourceFailed':
      return state.phase === 'permission' ? { ...state, phase: 'cameraError', error: action.error } : state;
    case 'retry':
      if (state.phase !== 'cameraError') return state;
      return { phase: 'permission', ...ready(state), selection: state.selection, attempt: state.attempt + 1, started: false, interrupted: false };
    case 'setPhase':
      if (!('attempt' in state) || state.phase === 'summary' || !can(action.phase)) return state;
      if (state.phase === 'permission' || state.phase === 'cameraError') return state;
      return {
        phase: action.phase, ...ready(state), selection: state.selection,
        attempt: state.attempt, started: state.started || action.phase === 'active', interrupted: false,
      };
    case 'calibrationInterrupted':
      if (state.phase !== 'calibration' || state.interrupted === action.interrupted) return state;
      return { ...state, interrupted: action.interrupted };
    case 'finished':
      if (!('attempt' in state) || !state.started || !can('summary')) return state;
      return {
        phase: 'summary', ...ready(state), selection: state.selection,
        attempt: state.attempt, started: true, interrupted: false, finished: action.finished,
      };
    case 'openReview':
      if (state.phase !== 'summary' || !state.finished.video) return state;
      return { ...state, phase: 'review', finished: { ...state.finished, video: state.finished.video } };
    case 'closeReview':
      return state.phase === 'review' ? { ...state, phase: 'summary' } : state;
    case 'deleteVideo':
      if (state.phase !== 'summary' && state.phase !== 'review') return state;
      return { ...state, phase: 'summary', finished: { ...state.finished, video: null } };
    case 'back':
      if (!('config' in state) || !can('select')) return state;
      return { phase: 'select', ...ready(state) };
  }
}
