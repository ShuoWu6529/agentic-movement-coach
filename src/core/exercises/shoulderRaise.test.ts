// Shoulder raise engine (AC 12, AC 13, AC 14), on elevation and lean series.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { TargetsConfig } from '../config/schema';
import { ShoulderRaiseEngine, type ShoulderRaiseStep } from './shoulderRaise';

const config: TargetsConfig = JSON.parse(readFileSync('public/config/targets.json', 'utf8'));
const sr = config.exercises.shoulderRaise; // target 90, tolerance 10, reset 30, lean tolerance 10

type Seg = { ms: number; e: number; lean?: number } | { ms: number; from: number; to: number; lean?: number };

/** Elevation and lean samples at 30 fps from holds and linear ramps. */
function samples(segs: Seg[], fps = 30): Array<[number, number, number]> {
  const out: Array<[number, number, number]> = [];
  let start = 0;
  for (const s of segs) {
    const n = Math.round((s.ms * fps) / 1000);
    for (let i = 0; i < n; i++) {
      const k = i / n;
      out.push([start + (i * 1000) / fps, 'e' in s ? s.e : s.from + (s.to - s.from) * k, s.lean ?? 0]);
    }
    start += s.ms;
  }
  return out;
}

function run(segs: Seg[], cfg = sr) {
  const e = new ShoulderRaiseEngine(cfg);
  const steps: Array<ShoulderRaiseStep & { t: number; reps: number; conditions: string[] }> = [];
  for (const [t, el, lean] of samples(segs)) {
    const r = e.step(t, el, lean);
    steps.push({ ...r, t, reps: e.reps, conditions: e.conditions().map((c) => `${c.ruleId}#${c.attemptIndex}`) });
  }
  const ended = steps.flatMap((s) => (s.ended ? [s.ended] : []));
  return { e, steps, ended };
}

const rest = (ms = 800): Seg => ({ ms, e: 5 });
const raise = (peak: number, lean = 0): Seg[] => [
  { ms: 1200, from: 5, to: peak, lean }, { ms: 500, e: peak, lean }, { ms: 1200, from: peak, to: 5, lean }, rest(),
];

describe('shoulder raise engine', () => {
  it('counts one repetition per raise, on the frame the target is reached (AC 12)', () => {
    const { e, steps, ended } = run([rest(), ...raise(95), ...raise(95), ...raise(95)]);
    expect(e.reps).toBe(3);
    const counts = steps.map((s) => s.reps).filter((r, i, a) => i === 0 || r !== a[i - 1]);
    expect(counts).toEqual([0, 1, 2, 3]);
    // The counter rises while the arm is still going up, at target − tolerance (80°).
    for (const s of steps.filter((x) => x.repCounted)) {
      expect(s.events).toEqual([{ ruleId: 'SR-RANGE-GOOD', attemptIndex: expect.any(Number) }]);
      expect(s.ended).toBeNull();
    }
    expect(ended.map((a) => [a.counted, a.issues])).toEqual([[true, []], [true, []], [true, []]]);
    expect(ended[0]!.peak).toBeCloseTo(95, 0);
  });

  it('counts at target − tolerance, not below it', () => {
    expect(run([rest(), ...raise(80.5)]).e.reps).toBe(1);
    const short = run([rest(), ...raise(79)]);
    expect(short.e.reps).toBe(0);
    expect(short.ended[0]!.issues).toEqual(['insufficient_range']);
  });

  it('does not double-count an arm hovering around the target or dipping above the reset threshold (AC 12)', () => {
    const hover: Seg[] = [{ ms: 1000, from: 5, to: 85 }];
    for (let k = 0; k < 6; k++) hover.push({ ms: 300, from: 85, to: 72 }, { ms: 300, from: 72, to: 92 });
    hover.push({ ms: 600, from: 92, to: 35 }, { ms: 600, from: 35, to: 95 }, { ms: 1000, from: 95, to: 5 }, rest());
    const { e, ended } = run([rest(), ...hover]);
    expect(e.reps).toBe(1);
    expect(ended).toHaveLength(1);
    // Going below the reset threshold ends the attempt; the next raise counts again.
    expect(run([rest(), ...hover, ...raise(95)]).e.reps).toBe(2);
  });

  it('flags a raise that falls short once it ends, until the next attempt starts', () => {
    const { steps, ended } = run([rest(), ...raise(60), rest(1000), ...raise(95)]);
    expect(ended.map((a) => a.counted)).toEqual([false, true]);
    const endT = steps.find((s) => s.ended && !s.ended.counted)!.t;
    // No range cue while the arm is still rising (it might yet reach the target).
    expect(steps.filter((s) => s.t < endT).some((s) => s.conditions.some((c) => c.startsWith('SR-RANGE-LOW')))).toBe(false);
    expect(steps.find((s) => s.t === endT)!.conditions).toEqual(['SR-RANGE-LOW#0']);
    const nextStart = steps.find((s) => s.startedAttempt === 1)!;
    expect(nextStart.conditions).toEqual([]);
  });

  it('holds the lean condition while the lean is beyond tolerance, within the attempt only (AC 13)', () => {
    const segs: Seg[] = [
      rest(), { ms: 1000, from: 5, to: 60 }, { ms: 600, e: 70, lean: 12 }, { ms: 600, e: 85, lean: 4 },
      { ms: 1000, from: 85, to: 5 }, { ms: 600, e: 5, lean: 15 }, // leaning with the arm down: not an attempt
    ];
    const { steps, ended } = run(segs);
    const leaning = steps.filter((s) => s.conditions.includes('SR-LEAN#0'));
    expect(leaning.length).toBeGreaterThan(0);
    expect(leaning.every((s) => s.t >= 1800 && s.t < 2400)).toBe(true);
    expect(steps.filter((s) => s.t >= 3400).every((s) => s.conditions.length === 0)).toBe(true);
    expect(ended[0]!.issues).toEqual(['trunk_lean']);
    expect(ended[0]!.counted).toBe(true);
    // The raise leaned before it reached the target, so its count has no positive feedback.
    expect(steps.find((s) => s.repCounted)!.events).toEqual([]);
  });

  it('gives no lean condition or issue for a lean at or within tolerance (AC 13)', () => {
    const { steps, ended } = run([rest(), ...raise(95, sr.leanToleranceDeg), ...raise(95, 6)]);
    expect(steps.every((s) => !s.conditions.some((c) => c.startsWith('SR-LEAN')))).toBe(true);
    expect(ended.map((a) => a.issues)).toEqual([[], []]);
  });

  it('keeps a counted attempt and drops one in progress on discard; restarts only below reset', () => {
    const e = new ShoulderRaiseEngine(sr);
    for (const [t, el] of samples([rest(), { ms: 1200, from: 5, to: 95 }])) e.step(t, el, 0);
    expect(e.reps).toBe(1);
    const kept = e.discard(2000);
    expect(kept).toMatchObject({ counted: true, tEnd: 2000 });
    // Back with the arm still up: no new attempt until it has been below the reset threshold.
    expect(e.step(2100, 95, 0).startedAttempt).toBeNull();
    expect(e.step(2133, 20, 0).startedAttempt).toBeNull();
    expect(e.step(2166, 40, 0).startedAttempt).toBe(1);
    expect(e.discard(2200)).toBeNull(); // not counted yet: discarded
    expect(e.reps).toBe(1);
  });

  it('follows the final attempt to its end without counting or starting another (review, M3)', () => {
    const e = new ShoulderRaiseEngine(sr);
    for (const [t, el] of samples([rest(), { ms: 1200, from: 5, to: 85 }])) e.step(t, el, 0);
    expect(e.reps).toBe(1);
    expect(e.attemptOpen).toBe(true);
    // The arm goes on to 120°, leans, dips and rises again: same attempt, peak updated, no second count.
    expect(e.follow(1300, 120, 0)).toBeNull();
    expect(e.follow(1333, 110, 15)).toBeNull();
    expect(e.conditions()).toEqual([{ ruleId: 'SR-LEAN', attemptIndex: 0 }]);
    expect(e.follow(1366, 100, 0)).toBeNull();
    expect(e.conditions()).toEqual([]);
    expect(e.follow(1400, 50, 0)).toBeNull();
    expect(e.follow(1433, 95, 0)).toBeNull();
    expect(e.reps).toBe(1);
    // Closed on the first frame below the reset threshold, with the true peak and the lean.
    const ended = e.follow(1466, 20, 0);
    expect(ended).toMatchObject({ index: 0, counted: true, tEnd: 1466, issues: ['trunk_lean'] });
    expect(ended!.peak).toBe(120);
    expect(e.attemptOpen).toBe(false);
    expect(e.conditions()).toEqual([]);
    // After it ends, follow never starts a new attempt.
    expect(e.follow(1500, 95, 0)).toBeNull();
    expect(e.attemptOpen).toBe(false);
    expect(e.reps).toBe(1);
  });

  it('follows the configured targets (AC 14)', () => {
    const segs = [rest(), ...raise(75), ...raise(95)];
    expect(run(segs).e.reps).toBe(1);
    expect(run(segs, { ...sr, targetElevationDeg: 80 }).e.reps).toBe(2);
    expect(run([rest(), ...raise(95, 8)], { ...sr, leanToleranceDeg: 5 }).ended[0]!.issues).toEqual(['trunk_lean']);
  });
});
