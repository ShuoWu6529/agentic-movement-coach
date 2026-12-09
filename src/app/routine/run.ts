// Running a routine (SPEC R-W4; PLANS.md §14.3): its sets in order, each the v2 set flow, with a rest
// between sets and a routine summary at the end. This reducer sits above the app's phase machine: it
// says which set comes next and what the patient sees between sets; the phase machine runs each set
// exactly as it runs a single one. Pure, so the order of sets, skipping and ending are unit-tested.

import type { RoutineBlock } from '../../core/log/schema';
import type { Choices } from '../components/SetChoices';
import type { BrowseRoute } from '../router';
import type { FinishedSet, Selection } from '../session/phase';
import type { Routine, RoutineSet } from '../library/routineSchema';

export interface SetOutcome {
  status: 'done' | 'skipped';
  /** The finished set (summary, log, video) when it ran; null when it was skipped. */
  finished: FinishedSet | null;
}

export interface RoutineRun {
  routine: Routine;
  /** The page the routine was started from, where leaving it returns. */
  from: BrowseRoute;
  /** Record and speak, chosen once for every set (R-W4). */
  choices: Choices;
  /** The set running now (stage `set`), or the next one (stage `rest`). */
  index: number;
  /** One per set already done or skipped, in order. */
  outcomes: SetOutcome[];
  stage: 'set' | 'rest' | 'summary';
}

export type RunAction =
  | { type: 'start'; routine: Routine; from: BrowseRoute; choices: Choices }
  /** The set running now finished (its summary). */
  | { type: 'finished'; finished: FinishedSet }
  /** The set running now was left before it finished (Back): it counts as skipped. */
  | { type: 'left' }
  /** Rest is over (or skipped): the next set starts. */
  | { type: 'next' }
  /** Skip the next set without running it. */
  | { type: 'skipNext' }
  /** End the routine now: the remaining sets are skipped. */
  | { type: 'end' }
  /** The patient deleted the video of one set (R-V6). */
  | { type: 'deleteVideo'; index: number }
  /** The patient left the routine: nothing is kept. */
  | { type: 'clear' };

export function startRun(routine: Routine, from: BrowseRoute, choices: Choices): RoutineRun {
  return { routine, from, choices, index: 0, outcomes: [], stage: 'set' };
}

/** After set `index` is done or skipped: rest before the next one, or the summary after the last. */
function after(run: RoutineRun, outcome: SetOutcome): RoutineRun {
  const outcomes = [...run.outcomes, outcome];
  const index = run.index + 1;
  return { ...run, outcomes, index, stage: index < run.routine.sets.length ? 'rest' : 'summary' };
}

export function runReducer(run: RoutineRun | null, action: RunAction): RoutineRun | null {
  if (action.type === 'start') return startRun(action.routine, action.from, action.choices);
  if (action.type === 'clear') return null;
  if (!run) return run;
  switch (action.type) {
    case 'finished':
      return run.stage === 'set' ? after(run, { status: 'done', finished: action.finished }) : run;
    case 'left':
      return run.stage === 'set' ? after(run, { status: 'skipped', finished: null }) : run;
    case 'next':
      return run.stage === 'rest' ? { ...run, stage: 'set' } : run;
    case 'skipNext':
      return run.stage === 'rest' ? after(run, { status: 'skipped', finished: null }) : run;
    case 'end': {
      if (run.stage === 'summary') return run;
      const skipped = run.routine.sets.slice(run.outcomes.length).map((): SetOutcome => ({ status: 'skipped', finished: null }));
      return { ...run, outcomes: [...run.outcomes, ...skipped], index: run.routine.sets.length, stage: 'summary' };
    }
    case 'deleteVideo':
      return {
        ...run,
        outcomes: run.outcomes.map((o, i) => (i === action.index && o.finished ? { ...o, finished: { ...o.finished, video: null } } : o)),
      };
  }
}

/**
 * Two sets use the same camera set-up when the camera need not move and the patient need not turn:
 * the same exercise and, for knee extension (a side view), the same leg towards the camera. Shoulder
 * raise faces the camera with either arm, and sit-to-stand has no side.
 */
export function sameSetUp(a: RoutineSet, b: RoutineSet): boolean {
  return a.exercise === b.exercise && (a.exercise !== 'kneeExtension' || a.side === b.side);
}

/** The last set that actually ran, if any: the camera is still set up for it. */
export function lastRan(run: RoutineRun): RoutineSet | null {
  for (let i = run.outcomes.length - 1; i >= 0; i--) if (run.outcomes[i]!.status === 'done') return run.routine.sets[i]!;
  return null;
}

/** Whether the next set needs its set-up guide first (R-W4): yes unless the camera is set up for it already. */
export function needsGuide(run: RoutineRun): boolean {
  const next = run.routine.sets[run.index];
  const prev = lastRan(run);
  return !next || !prev || !sameSetUp(prev, next);
}

export function routineBlock(run: RoutineRun, index = run.index): RoutineBlock {
  return { name: run.routine.name, index: index + 1, count: run.routine.sets.length };
}

/**
 * A routine keeps each set's video in memory until the patient leaves its summary, so it stops
 * recording once its videos total this long (PLANS.md §14.3). An app limit for memory, like v2's
 * 10 minutes a set, not a movement threshold.
 */
export const ROUTINE_RECORDING_LIMIT_MS = 30 * 60 * 1000;

export function recordedMs(run: RoutineRun): number {
  return run.outcomes.reduce((ms, o) => ms + (o.finished?.video ? o.finished.video.stopT - o.finished.video.startT : 0), 0);
}

/** True when the patient chose recording but the routine's videos have reached the limit. */
export function recordingFull(run: RoutineRun): boolean {
  return run.choices.record && recordedMs(run) >= ROUTINE_RECORDING_LIMIT_MS;
}

/** The selection for set `run.index`, with the routine's choices and whether the guide is skipped. */
export function selectionFor(run: RoutineRun): Selection {
  const set = run.routine.sets[run.index]!;
  return {
    exercise: set.exercise,
    side: set.side,
    source: { kind: 'camera' },
    record: run.choices.record && !recordingFull(run),
    speak: run.choices.speak,
    routine: routineBlock(run),
    skipGuide: !needsGuide(run),
  };
}

/** Every video the run still holds, for the app's video keeper. */
export function runVideos(run: RoutineRun | null): string[] {
  return run ? run.outcomes.flatMap((o) => (o.finished?.video ? [o.finished.video.url] : [])) : [];
}
