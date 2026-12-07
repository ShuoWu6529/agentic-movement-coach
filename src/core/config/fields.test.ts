// M4 (PLANS.md §8): the settings form is generated from the schema, and a form → JSON → load round
// trip returns the same values (AC 14). Form values the loader would refuse are refused at the named
// field (AC 15).

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkDraft, configFields, configJson, draftOf, type ConfigField } from './fields';
import { configHash } from './hash';
import { parseConfigText } from './load';
import type { TargetsConfig } from './schema';

const text = readFileSync('public/config/targets.json', 'utf8');
const config: TargetsConfig = JSON.parse(text);

function leafPaths(value: unknown, path: string[] = []): string[] {
  if (value !== null && typeof value === 'object') {
    return Object.entries(value).flatMap(([k, v]) => leafPaths(v, [...path, k]));
  }
  return [path.join('.')];
}

const fields = configFields(config);
const field = (key: string) => fields.find((f) => f.key === key)!;
const issuesOf = (edits: Record<string, string>) => {
  const r = checkDraft(fields, config, { ...draftOf(fields, config), ...edits });
  return r.ok ? [] : r.issues;
};

describe('settings form fields', () => {
  it('has exactly one field for every value in the config', () => {
    expect(fields.map((f) => f.key).sort()).toEqual(leafPaths(config).sort());
  });

  it('takes min, max, integer and unit from the schema', () => {
    expect(field('exercises.kneeExtension.reps')).toMatchObject({ kind: 'number', min: 1, max: 50, int: true, unit: 'reps' });
    expect(field('tracking.minVisibility')).toMatchObject({ kind: 'number', min: 0, max: 1, int: false, unit: 'score' });
    expect(field('exercises.sitToStand.riseMs.1')).toMatchObject({ kind: 'number', min: 100, max: 20000, unit: 'ms' });
    expect(field('cues.dwellMs.SR-LEAN')).toMatchObject({ kind: 'number', min: 0, max: 5000, int: true, unit: 'ms' });
    expect(field('exercises.shoulderRaise.resetElevationDeg')).toMatchObject({ min: 1, max: 180 });
    expect(field('configVersion')).toMatchObject({ kind: 'text', minLength: 1 });
    expect(field('schemaVersion')).toMatchObject({ kind: 'fixed', value: 4 });
    expect(field('smoothing.kind')).toMatchObject({ kind: 'fixed', value: 'ema' });
  });

  it('round-trips form → JSON → load with the same values and hash (AC 14)', async () => {
    const edits = {
      'exercises.kneeExtension.holdSeconds': '4.5',
      'exercises.kneeExtension.reps': '6',
      'exercises.sitToStand.riseMs.0': '1200',
      'exercises.sitToStand.lowerMs.1': '5000',
      'exercises.shoulderRaise.targetElevationDeg': '100',
      'cues.dwellMs.KE-RANGE-LOW': '250',
      configVersion: '0.4-dev-form',
    };
    const r = checkDraft(fields, config, { ...draftOf(fields, config), ...edits });
    if (!r.ok) throw new Error(JSON.stringify(r.issues));
    expect(r.config.exercises.kneeExtension).toMatchObject({ holdSeconds: 4.5, reps: 6 });
    expect(r.config.exercises.sitToStand.riseMs).toEqual([1200, 3000]);
    expect(r.config.cues.dwellMs['KE-RANGE-LOW']).toBe(250);

    const loaded = parseConfigText(configJson(r.config));
    if (!loaded.ok) throw new Error(loaded.problems.join('\n'));
    expect(loaded.config).toEqual(r.config);
    expect(await configHash(loaded.config)).toBe(await configHash(r.config));
    // Loading it back into the form shows the same text in every field.
    expect(draftOf(configFields(loaded.config), loaded.config)).toEqual({ ...draftOf(fields, config), ...edits });
  });

  it('leaves the config unchanged when nothing is edited', async () => {
    const r = checkDraft(fields, config, draftOf(fields, config));
    expect(r).toEqual({ ok: true, config });
    if (r.ok) expect(await configHash(r.config)).toBe(await configHash(config));
    expect(configJson(config)).toBe(`${JSON.stringify(JSON.parse(text), null, 2)}\n`);
  });

  it('refuses a blank or non-numeric value at that field, with one message each, and fills nothing in (AC 15)', () => {
    const issues = issuesOf({ 'exercises.kneeExtension.holdSeconds': '', 'tracking.minFps': '12 fps' });
    expect(issues).toEqual([
      { path: 'tracking.minFps', message: 'Enter a number' },
      { path: 'exercises.kneeExtension.holdSeconds', message: 'Enter a number' },
    ]);
  });

  it.each(['0x10', '0b1', 'Infinity', '1,5', '12 fps', '.', '1e', '--1'])('refuses %j, which is not a decimal number (AC 15)', (value) => {
    expect(issuesOf({ 'tracking.minFps': value })).toEqual([{ path: 'tracking.minFps', message: 'Enter a number' }]);
  });

  it.each([['.5', 0.5], ['+0.25', 0.25], ['1.', 1], [' 0.3 ', 0.3], ['1e-1', 0.1]])('reads %j as %d', (value, n) => {
    const r = checkDraft(fields, config, { ...draftOf(fields, config), 'tracking.minVisibility': value });
    expect(r.ok && r.config.tracking.minVisibility).toBe(n);
  });

  it.each([
    ['an out-of-range value', { 'tracking.minVisibility': '1.5' }, 'tracking.minVisibility'],
    ['a fraction in a whole-number field', { 'exercises.shoulderRaise.reps': '2.5' }, 'exercises.shoulderRaise.reps'],
    ['a knee start angle inside the target band', { 'exercises.kneeExtension.startFlexionDeg': '12' }, 'exercises.kneeExtension.startFlexionDeg'],
    ['a sit threshold at the stand threshold', { 'exercises.sitToStand.sitFrac': '0.85' }, 'exercises.sitToStand.sitFrac'],
    ['an inverted tempo range', { 'exercises.sitToStand.lowerMs.0': '5000' }, 'exercises.sitToStand.lowerMs'],
    ['a shoulder reset at the target', { 'exercises.shoulderRaise.resetElevationDeg': '80' }, 'exercises.shoulderRaise.resetElevationDeg'],
    ['an empty config version', { configVersion: '' }, 'configVersion'],
  ])('refuses %s at the named field (AC 15)', (_name, edits, path) => {
    const issues = issuesOf(edits);
    expect(issues.map((i) => i.path)).toEqual([path]);
  });

  it('keeps fixed values fixed, whatever the draft says', () => {
    const r = checkDraft(fields, config, { ...draftOf(fields, config), schemaVersion: '5', 'smoothing.kind': 'one-euro' });
    expect(r).toEqual({ ok: true, config });
  });

  it('lists record keys from the config being edited', () => {
    const dwell = fields.filter((f: ConfigField) => f.key.startsWith('cues.dwellMs.')).map((f) => f.path.at(-1));
    expect(dwell).toEqual(Object.keys(config.cues.dwellMs));
  });
});
