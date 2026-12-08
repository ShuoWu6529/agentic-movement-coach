// Ready-made routines (SPEC R-W3, O-17): they group the built-in exercises, set no targets of their
// own, never repeat an exercise, and their duration estimate follows the config in use.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BUILT_EXERCISE_IDS } from '../../core/types';
import { READY_MADE, readyMade, routineMinutes } from './readyMade';

const config = JSON.parse(readFileSync('public/config/targets.json', 'utf8'));

describe('ready-made routines', () => {
  it('have unique ids and 1–12 sets of built-in exercises, with a side exactly where the exercise has one', () => {
    expect(new Set(READY_MADE.map((r) => r.id)).size).toBe(READY_MADE.length);
    for (const r of READY_MADE) {
      expect(r.sets.length).toBeGreaterThanOrEqual(1);
      expect(r.sets.length).toBeLessThanOrEqual(12);
      expect([15, 30, 45, 60, 90, 120, 180]).toContain(r.restSeconds);
      for (const s of r.sets) {
        expect(BUILT_EXERCISE_IDS).toContain(s.exercise);
        expect(s.side === null).toBe(s.exercise === 'sitToStand');
      }
    }
  });

  it('never repeat a set, so none suggests doing an exercise more than once (R-S2)', () => {
    for (const r of READY_MADE) {
      const keys = r.sets.map((s) => `${s.exercise}:${s.side}`);
      expect(new Set(keys).size, r.id).toBe(keys.length);
    }
  });

  it('carry no targets: only exercises, sides and the rest between sets', () => {
    for (const r of READY_MADE) {
      expect(Object.keys(r).sort()).toEqual(['description', 'id', 'name', 'restSeconds', 'sets']);
      for (const s of r.sets) expect(Object.keys(s).sort()).toEqual(['exercise', 'side']);
    }
  });

  it('estimate their length from the config in use', () => {
    const r = readyMade('seated-knees')!;
    const base = routineMinutes(r, config);
    const more = structuredClone(config);
    more.exercises.kneeExtension.reps = 30;
    expect(routineMinutes(r, more)).toBeGreaterThan(base);
    expect(readyMade('nope')).toBeUndefined();
  });
});
