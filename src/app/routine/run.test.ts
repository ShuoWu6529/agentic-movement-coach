// The routine runner (SPEC R-W4): sets in order, rest between them, skipping, ending, and whether the
// next set needs its set-up guide.

import { describe, expect, it } from 'vitest';
import type { FinishedSet } from '../session/phase';
import { readyMade } from '../library/readyMade';
import { needsGuide, recordingFull, ROUTINE_RECORDING_LIMIT_MS, runReducer, runVideos, sameSetUp, selectionFor, startRun, type RoutineRun } from './run';

const knees = readyMade('knees-and-standing')!;
const shoulders = readyMade('shoulders')!;
const choices = { record: false, speak: false };
const finished = (url: string | null = null, ms = 60_000): FinishedSet =>
  ({ video: url ? { url, startT: 0, stopT: ms, mimeType: 'video/mp4', blob: new Blob(), stoppedAtLimit: false } : null }) as unknown as FinishedSet;

const go = (run: RoutineRun | null, ...actions: Parameters<typeof runReducer>[1][]) => actions.reduce(runReducer, run);

describe('routine runner', () => {
  it('runs the sets in order, with a rest between them and the summary after the last', () => {
    let run = startRun(knees, { name: 'routine', id: knees.id }, choices);
    expect(run).toMatchObject({ index: 0, stage: 'set' });
    expect(selectionFor(run)).toMatchObject({ exercise: 'kneeExtension', side: 'left', routine: { name: 'Knees and standing', index: 1, count: 3 }, skipGuide: false });
    run = go(run, { type: 'finished', finished: finished() })!;
    expect(run).toMatchObject({ index: 1, stage: 'rest' });
    run = go(run, { type: 'next' })!;
    expect(selectionFor(run)).toMatchObject({ exercise: 'kneeExtension', side: 'right', routine: { index: 2, count: 3 }, skipGuide: false });
    run = go(run, { type: 'finished', finished: finished() }, { type: 'next' }, { type: 'finished', finished: finished() })!;
    expect(run.stage).toBe('summary');
    expect(run.outcomes.map((o) => o.status)).toEqual(['done', 'done', 'done']);
  });

  it('counts a set left before it finished as skipped, and can skip the next set or end the routine', () => {
    let run = go(startRun(knees, { name: 'home' }, choices), { type: 'left' })!;
    expect(run).toMatchObject({ index: 1, stage: 'rest' });
    run = go(run, { type: 'skipNext' })!;
    expect(run).toMatchObject({ index: 2, stage: 'rest' });
    run = go(run, { type: 'end' })!;
    expect(run.stage).toBe('summary');
    expect(run.outcomes.map((o) => o.status)).toEqual(['skipped', 'skipped', 'skipped']);
    // Ending mid-set skips that set and every one after it.
    const ended = go(startRun(knees, { name: 'home' }, choices), { type: 'finished', finished: finished() }, { type: 'next' }, { type: 'end' })!;
    expect(ended.outcomes.map((o) => o.status)).toEqual(['done', 'skipped', 'skipped']);
  });

  it('ignores actions that do not fit the stage', () => {
    const run = startRun(knees, { name: 'home' }, choices);
    expect(go(run, { type: 'next' })).toBe(run);
    expect(go(run, { type: 'skipNext' })).toBe(run);
    const rest = go(run, { type: 'finished', finished: finished() })!;
    expect(go(rest, { type: 'finished', finished: finished() })).toBe(rest);
    expect(go(rest, { type: 'left' })).toBe(rest);
    expect(go(null, { type: 'next' })).toBeNull();
    expect(go(rest, { type: 'clear' })).toBeNull();
  });

  it('skips the guide only when the camera is already set up for the next set', () => {
    expect(sameSetUp({ exercise: 'shoulderRaise', side: 'left' }, { exercise: 'shoulderRaise', side: 'right' })).toBe(true);
    expect(sameSetUp({ exercise: 'kneeExtension', side: 'left' }, { exercise: 'kneeExtension', side: 'right' })).toBe(false);
    expect(sameSetUp({ exercise: 'kneeExtension', side: 'left' }, { exercise: 'kneeExtension', side: 'left' })).toBe(true);
    expect(sameSetUp({ exercise: 'sitToStand', side: null }, { exercise: 'sitToStand', side: null })).toBe(true);
    expect(sameSetUp({ exercise: 'kneeExtension', side: 'right' }, { exercise: 'sitToStand', side: null })).toBe(false);

    let run = go(startRun(shoulders, { name: 'home' }, choices), { type: 'finished', finished: finished() })!;
    expect(needsGuide(run)).toBe(false);
    expect(selectionFor(run)).toMatchObject({ side: 'right', skipGuide: true });
    // When the first set never ran, the camera was never set up: the guide comes first.
    run = go(startRun(shoulders, { name: 'home' }, choices), { type: 'left' })!;
    expect(needsGuide(run)).toBe(true);
  });

  it('keeps every set video until the run is cleared, lets one be deleted, and stops recording at the limit', () => {
    const rec = { record: true, speak: false };
    let run = go(startRun(knees, { name: 'home' }, rec), { type: 'finished', finished: finished('blob:a') }, { type: 'next' }, { type: 'finished', finished: finished('blob:b') })!;
    expect(runVideos(run)).toEqual(['blob:a', 'blob:b']);
    run = go(run, { type: 'deleteVideo', index: 0 })!;
    expect(runVideos(run)).toEqual(['blob:b']);
    expect(runVideos(go(run, { type: 'clear' }))).toEqual([]);

    let full = go(startRun(knees, { name: 'home' }, rec), { type: 'finished', finished: finished('blob:a', ROUTINE_RECORDING_LIMIT_MS) })!;
    expect(recordingFull(full)).toBe(true);
    full = go(full, { type: 'next' })!;
    expect(selectionFor(full).record).toBe(false);
    expect(selectionFor(go(startRun(knees, { name: 'home' }, rec))!).record).toBe(true);
  });
});
