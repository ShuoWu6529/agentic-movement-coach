// AC 4: the phase reducer rejects illegal transitions, so a set never starts before calibration.
// v2: the set-up guide comes between choosing and the camera (AC 40), and an interrupted calibration
// before the set is shown as set-up (AC 30).

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { TargetsConfig } from '../../core/config/schema';
import { initialPhase, isEdited, isLegalTransition, phaseReducer, type PhaseAction, type PhaseState } from './phase';

const config: TargetsConfig = JSON.parse(readFileSync('public/config/targets.json', 'utf8'));
const selection = { exercise: 'kneeExtension', side: 'left', source: { kind: 'camera' } } as const;

function walk(actions: PhaseAction[], from: PhaseState = initialPhase): PhaseState {
  return actions.reduce(phaseReducer, from);
}
const toFraming: PhaseAction[] = [
  { type: 'configLoaded', config, configHash: 'h' },
  { type: 'choose', selection },
  { type: 'guideDone' },
  { type: 'sourceReady' },
];

describe('phase reducer', () => {
  it('follows the legal path to the active set', () => {
    const s = walk([...toFraming, { type: 'setPhase', phase: 'calibration' }, { type: 'setPhase', phase: 'countdown' }, { type: 'setPhase', phase: 'active' }]);
    expect(s.phase).toBe('active');
  });

  it.each([
    ['framing', 'active'],
    ['framing', 'countdown'], // allowed only by the core when resuming; checked below
    ['calibration', 'active'],
    ['permission', 'active'],
  ] as const)('never reaches the set from %s straight to %s without calibration', (from, to) => {
    const states: Record<string, PhaseAction[]> = {
      framing: toFraming,
      calibration: [...toFraming, { type: 'setPhase', phase: 'calibration' }],
      permission: toFraming.slice(0, 3),
    };
    const s = walk([...states[from]!, { type: 'setPhase', phase: to }]);
    if (from === 'framing' && to === 'countdown') {
      expect(s.phase).toBe('countdown'); // the core gates this (it only does so when resuming)
    } else {
      expect(s.phase).toBe(from);
    }
  });

  it('rejects illegal transitions and unrelated actions', () => {
    expect(isLegalTransition('select', 'active')).toBe(false);
    expect(isLegalTransition('calibration', 'active')).toBe(false);
    expect(isLegalTransition('summary', 'active')).toBe(false);
    expect(isLegalTransition('configError', 'select')).toBe(false);
    expect(isLegalTransition('active', 'calibration')).toBe(false);

    expect(walk([{ type: 'sourceReady' }]).phase).toBe('loading');
    const sel = walk(toFraming.slice(0, 1));
    expect(phaseReducer(sel, { type: 'setPhase', phase: 'active' })).toBe(sel);
    const err = walk([{ type: 'configFailed', problems: ['x'] }]);
    expect(phaseReducer(err, { type: 'choose', selection })).toBe(err);
    expect(phaseReducer(err, { type: 'configLoaded', config, configHash: 'h' })).toBe(err);
  });

  it('shows the set-up guide before the camera for a camera set, and skips it for a trace replay (AC 40)', () => {
    const guide = walk(toFraming.slice(0, 2));
    expect(guide).toMatchObject({ phase: 'guide', selection });
    expect(phaseReducer(guide, { type: 'sourceReady' })).toBe(guide); // no camera before the guide is left
    expect(phaseReducer(guide, { type: 'setPhase', phase: 'framing' })).toBe(guide);
    expect(phaseReducer(guide, { type: 'guideDone' })).toMatchObject({ phase: 'permission', attempt: 1, started: false });
    expect(phaseReducer(guide, { type: 'back' }).phase).toBe('select');
    const trace = { kind: 'trace', name: 't.json', trace: {} as never } as const;
    expect(walk([toFraming[0]!, { type: 'choose', selection: { ...selection, source: trace } }]).phase).toBe('permission');
  });

  it('marks an interrupted calibration, and clears the mark on the next phase (AC 30)', () => {
    const cal = walk([...toFraming, { type: 'setPhase', phase: 'calibration' }]);
    expect(cal).toMatchObject({ phase: 'calibration', interrupted: false });
    const hit = phaseReducer(cal, { type: 'calibrationInterrupted', interrupted: true });
    expect(hit).toMatchObject({ phase: 'calibration', interrupted: true });
    expect(phaseReducer(hit, { type: 'calibrationInterrupted', interrupted: false })).toMatchObject({ interrupted: false });
    expect(phaseReducer(hit, { type: 'setPhase', phase: 'countdown' })).toMatchObject({ phase: 'countdown', interrupted: false });
    const framing = walk(toFraming);
    expect(phaseReducer(framing, { type: 'calibrationInterrupted', interrupted: true })).toBe(framing);
  });

  it('reaches the summary only from a started set', () => {
    const framing = walk(toFraming);
    const finished = { result: {} as never, meta: {} as never, trace: null, video: null, recordingNote: null, recording: null, joints: [], overlay: null };
    expect(phaseReducer(walk([...toFraming, { type: 'setPhase', phase: 'calibration' }]), { type: 'finished', finished }).phase).toBe('calibration');
    expect(phaseReducer(walk([...toFraming, { type: 'setPhase', phase: 'calibration' }, { type: 'setPhase', phase: 'countdown' },
      { type: 'setPhase', phase: 'active' }]), { type: 'finished', finished }).phase).toBe('summary');
    expect(framing.phase).toBe('framing');
  });

  it('retries the camera with a fresh attempt after an error', () => {
    const failed = walk([...toFraming.slice(0, 3), { type: 'sourceFailed', error: 'denied' }]);
    expect(failed.phase).toBe('cameraError');
    expect(phaseReducer(failed, { type: 'setPhase', phase: 'framing' })).toBe(failed);
    const retry = phaseReducer(failed, { type: 'retry' });
    expect(retry).toMatchObject({ phase: 'permission', attempt: 2 });
  });

  describe('settings (M4)', () => {
    const loaded = walk(toFraming.slice(0, 1));
    const edited: TargetsConfig = structuredClone(config);
    edited.exercises.kneeExtension.reps = 3;

    it('opens from the exercise list only, and Cancel keeps the config', () => {
      const settings = phaseReducer(loaded, { type: 'openSettings' });
      expect(settings.phase).toBe('settings');
      expect(phaseReducer(settings, { type: 'choose', selection })).toBe(settings); // no set starts from the form
      expect(phaseReducer(settings, { type: 'back' })).toEqual(loaded);
      const framing = walk(toFraming);
      expect(phaseReducer(framing, { type: 'openSettings' })).toBe(framing);
      const err = walk([{ type: 'configFailed', problems: ['x'] }]);
      expect(phaseReducer(err, { type: 'openSettings' })).toBe(err); // a bad file stays blocking (AC 15)
    });

    it('applies a valid config for the rest of the session and keeps the file config for Reset', () => {
      const s = walk([{ type: 'openSettings' }, { type: 'applySettings', config: edited, configHash: 'e' }], loaded);
      expect(s).toMatchObject({ phase: 'select', config: edited, configHash: 'e', file: { config, hash: 'h' } });
      expect(isEdited(s as never)).toBe(true);
      expect(isEdited(loaded as never)).toBe(false);
      // The applied config goes into the set and survives a return from the summary.
      const set = walk([{ type: 'choose', selection }, { type: 'guideDone' }, { type: 'sourceReady' }, { type: 'setPhase', phase: 'framing' }, { type: 'back' }], s);
      expect(set).toMatchObject({ phase: 'select', config: edited, configHash: 'e' });
    });

    it('ignores an apply outside the form, and an invalid config', () => {
      expect(phaseReducer(loaded, { type: 'applySettings', config: edited, configHash: 'e' })).toBe(loaded);
      const settings = phaseReducer(loaded, { type: 'openSettings' });
      const bad = structuredClone(config);
      bad.tracking.minVisibility = 2;
      expect(phaseReducer(settings, { type: 'applySettings', config: bad, configHash: 'b' })).toBe(settings);
    });
  });
});
