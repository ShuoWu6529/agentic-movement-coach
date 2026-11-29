// App phase machine (PLANS.md §6): loading → select → permission → framing → calibration → countdown →
// active ⇄ trackingLost → summary, plus the blocking config-error and camera-error states, and the
// settings form (M4), reached from select and back.
// Set phases come from the core session; this reducer accepts only legal transitions (AC 4) and
// ignores anything else, so a set can never start before calibration completes.

import { checkConfig } from '../../core/config/load';
import type { TargetsConfig } from '../../core/config/schema';
import type { SessionMeta } from '../../core/log/build';
import { SET_TRANSITIONS, type SetPhase } from '../../core/session/phases';
import type { SetResult } from '../../core/session/setSession';
import type { PoseTrace } from '../../core/trace/schema';
import type { BuiltExerciseId, Side } from '../../core/types';
import type { CameraErrorKind } from '../../pose/cameraErrors';

export interface Selection {
  exercise: BuiltExerciseId;
  /** Anatomical side: the leg for knee extension, the arm for shoulder raise; null for sit-to-stand. */
  side: Side | null;
  source: { kind: 'camera' } | { kind: 'trace'; name: string; trace: PoseTrace };
}

export interface FinishedSet {
  result: SetResult;
  meta: SessionMeta;
  /** Pose trace recorded from the camera, for research export; null for a replay. */
  trace: PoseTrace | null;
}

type LiveSetPhase = Exclude<SetPhase, 'summary'>;
export type AppPhase = 'loading' | 'configError' | 'select' | 'settings' | 'permission' | 'cameraError' | SetPhase;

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
}

export type PhaseState =
  | { phase: 'loading' }
  | { phase: 'configError'; problems: string[] }
  | ({ phase: 'select' } & Ready)
  | ({ phase: 'settings' } & Ready)
  | ({ phase: 'permission' } & InSession)
  | ({ phase: 'cameraError'; error: CameraErrorKind } & InSession)
  | ({ phase: LiveSetPhase } & InSession)
  | ({ phase: 'summary'; finished: FinishedSet } & InSession);

export type PhaseAction =
  | { type: 'configLoaded'; config: TargetsConfig; configHash: string }
  | { type: 'configFailed'; problems: string[] }
  | { type: 'openSettings' }
  | { type: 'applySettings'; config: TargetsConfig; configHash: string }
  | { type: 'choose'; selection: Selection }
  | { type: 'sourceReady' }
  | { type: 'sourceFailed'; error: CameraErrorKind }
  | { type: 'retry' }
  | { type: 'setPhase'; phase: LiveSetPhase }
  | { type: 'finished'; finished: FinishedSet }
  | { type: 'back' };

const APP_TRANSITIONS: Readonly<Record<AppPhase, readonly AppPhase[]>> = {
  loading: ['select', 'configError'],
  configError: [],
  select: ['permission', 'settings'],
  settings: ['select'],
  permission: ['framing', 'cameraError', 'select'],
  cameraError: ['permission', 'select'],
  framing: [...SET_TRANSITIONS.framing, 'select'],
  calibration: [...SET_TRANSITIONS.calibration, 'select'],
  countdown: [...SET_TRANSITIONS.countdown, 'select'],
  active: SET_TRANSITIONS.active,
  trackingLost: SET_TRANSITIONS.trackingLost,
  summary: ['select'],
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
      return { phase: 'permission', ...ready(state), selection: action.selection, attempt: 1, started: false };
    case 'sourceReady':
      return state.phase === 'permission' ? { ...state, phase: 'framing' } : state;
    case 'sourceFailed':
      return state.phase === 'permission' ? { ...state, phase: 'cameraError', error: action.error } : state;
    case 'retry':
      if (state.phase !== 'cameraError') return state;
      return { phase: 'permission', ...ready(state), selection: state.selection, attempt: state.attempt + 1, started: false };
    case 'setPhase':
      if (!('selection' in state) || state.phase === 'summary' || !can(action.phase)) return state;
      if (state.phase === 'permission' || state.phase === 'cameraError') return state;
      return {
        phase: action.phase, ...ready(state), selection: state.selection,
        attempt: state.attempt, started: state.started || action.phase === 'active',
      };
    case 'finished':
      if (!('selection' in state) || !state.started || !can('summary')) return state;
      return {
        phase: 'summary', ...ready(state), selection: state.selection,
        attempt: state.attempt, started: true, finished: action.finished,
      };
    case 'back':
      if (!('config' in state) || !can('select')) return state;
      return { phase: 'select', ...ready(state) };
  }
}
