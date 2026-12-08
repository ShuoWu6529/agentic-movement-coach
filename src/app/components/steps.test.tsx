// Step indicator (SPEC R-V1, PLANS.md §13.4 V1): each phase maps to its step, a paused set stays on
// Exercise, and the header marks the current step for assistive technology.

import { readFileSync } from 'node:fs';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { TargetsConfig } from '../../core/config/schema';
import { initialPhase, phaseReducer, type PhaseAction, type PhaseState } from '../session/phase';
import { AppHeader } from './AppHeader';
import { BASE_STEPS, STEPS, stepOf, stepsOf } from './steps';

const config = JSON.parse(readFileSync('public/config/targets.json', 'utf8')) as TargetsConfig;

const run = (...actions: PhaseAction[]): PhaseState => actions.reduce(phaseReducer, initialPhase);
const loaded: PhaseAction = { type: 'configLoaded', config, configHash: 'h' };
const choose: PhaseAction = { type: 'choose', selection: { exercise: 'kneeExtension', side: 'left', source: { kind: 'camera' } } };
const guideDone: PhaseAction = { type: 'guideDone' };
const to = (phase: 'framing' | 'calibration' | 'countdown' | 'active' | 'trackingLost'): PhaseAction => ({ type: 'setPhase', phase });

describe('stepOf', () => {
  it('maps each phase before the set to its step', () => {
    expect(stepOf(initialPhase)).toBeNull();
    expect(stepOf(run({ type: 'configFailed', problems: ['x'] }))).toBeNull();
    expect(stepOf(run(loaded))).toBe('Choose');
    expect(stepOf(run(loaded, { type: 'openSettings' }))).toBeNull();
    expect(stepOf(run(loaded, choose))).toBe('Set up'); // the set-up guide (R-V11)
    expect(stepOf(run(loaded, choose, guideDone))).toBe('Set up');
    expect(stepOf(run(loaded, choose, guideDone, { type: 'sourceFailed', error: 'denied' }))).toBe('Set up');
    expect(stepOf(run(loaded, choose, guideDone, { type: 'sourceReady' }))).toBe('Set up');
    expect(stepOf(run(loaded, choose, guideDone, { type: 'sourceReady' }, to('calibration')))).toBe('Calibrate');
    expect(stepOf(run(loaded, choose, guideDone, { type: 'sourceReady' }, to('calibration'), to('countdown')))).toBe('Exercise');
  });

  it('shows an interrupted calibration before the set as Set up again (AC 30)', () => {
    const cal = run(loaded, choose, guideDone, { type: 'sourceReady' }, to('calibration'));
    expect(stepOf(phaseReducer(cal, { type: 'calibrationInterrupted', interrupted: true }))).toBe('Set up');
  });

  it('keeps a started set on Exercise through a pause, its framing check and recalibration', () => {
    const active = run(loaded, choose, guideDone, { type: 'sourceReady' }, to('calibration'), to('countdown'), to('active'));
    expect(stepOf(active)).toBe('Exercise');
    const lost = phaseReducer(active, to('trackingLost'));
    expect(stepOf(lost)).toBe('Exercise');
    const reframing = phaseReducer(lost, to('framing'));
    expect(reframing.phase).toBe('framing');
    expect(stepOf(reframing)).toBe('Exercise');
    expect(stepOf(phaseReducer(reframing, to('calibration')))).toBe('Exercise');
  });

  it('lists Review only for a set the patient chose to record, while it has a video (R-V7)', () => {
    expect(STEPS).toEqual(['Choose', 'Set up', 'Calibrate', 'Exercise', 'Summary', 'Review']);
    expect(BASE_STEPS).toEqual(['Choose', 'Set up', 'Calibrate', 'Exercise', 'Summary']);
    const recordChoice: PhaseAction = { type: 'choose', selection: { exercise: 'kneeExtension', side: 'left', source: { kind: 'camera' }, record: true } };
    expect(stepsOf(run(loaded))).toEqual(BASE_STEPS);
    expect(stepsOf(run(loaded, choose, guideDone))).toEqual(BASE_STEPS);
    expect(stepsOf(run(loaded, recordChoice))).toEqual(STEPS);
    expect(stepsOf(run(loaded, recordChoice, guideDone, { type: 'sourceReady' }, to('calibration')))).toEqual(STEPS);
    const video = { blob: new Blob(), url: 'blob:v', mimeType: 'video/mp4', startT: 0, stopT: 1, stoppedAtLimit: false };
    const finished = (v: typeof video | null) => ({ result: {} as never, meta: {} as never, trace: null, video: v, recording: null, recordingNote: null, joints: [], overlay: null });
    const active = [loaded, recordChoice, guideDone, { type: 'sourceReady' } as PhaseAction, to('calibration'), to('countdown'), to('active')];
    const summary = run(...active, { type: 'finished', finished: finished(video) });
    expect(stepOf(summary)).toBe('Summary');
    expect(stepsOf(summary)).toEqual(STEPS);
    const review = phaseReducer(summary, { type: 'openReview' });
    expect(stepOf(review)).toBe('Review');
    expect(stepsOf(review)).toEqual(STEPS);
    // Deleted, or never recorded (failed): no Review step, and Review cannot open.
    expect(stepsOf(phaseReducer(review, { type: 'deleteVideo' }))).toEqual(BASE_STEPS);
    const failed = run(...active, { type: 'finished', finished: finished(null) });
    expect(stepsOf(failed)).toEqual(BASE_STEPS);
    expect(phaseReducer(failed, { type: 'openReview' })).toBe(failed);
  });
});

describe('AppHeader', () => {
  it('shows the app name and marks the current step, with earlier steps done', () => {
    render(<AppHeader step="Calibrate" />);
    expect(screen.getByText('Movement Coach')).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Steps' });
    const items = within(nav).getAllByRole('listitem');
    expect(items).toHaveLength(5);
    expect(items[2]).toHaveAttribute('aria-current', 'step');
    expect(items.filter((i) => i.hasAttribute('aria-current'))).toHaveLength(1);
    expect(items[0]).toHaveTextContent('(done)');
    expect(items[1]).toHaveTextContent('(done)');
    expect(items[3]).not.toHaveTextContent('(done)');
  });

  it('marks no step outside the set flow', () => {
    render(<AppHeader step={null} />);
    expect(screen.getAllByRole('listitem').some((i) => i.hasAttribute('aria-current'))).toBe(false);
  });
});
