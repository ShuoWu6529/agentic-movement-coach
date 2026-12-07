// AC 8 and AC 9 at the engine level, per docs/definitions.md. Default targets: band ≤ 15° (10 + 5),
// hold 3 s, attempt starts below 60°, reversal 10°, hold-break grace 300 ms.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { TargetsConfig } from '../config/schema';
import { KneeExtensionEngine } from './kneeExtension';

const config: TargetsConfig = JSON.parse(readFileSync('public/config/targets.json', 'utf8'));
const ke = config.exercises.kneeExtension;

/** Feeds (ms, flexion) pairs at 30 fps, linearly between knots. */
function run(engine: KneeExtensionEngine, knots: Array<[number, number]>) {
  const out = { reps: [] as number[], ended: [] as ReturnType<KneeExtensionEngine['step']>['ended'][] };
  for (let k = 1; k < knots.length; k++) {
    const [t0, f0] = knots[k - 1]!;
    const [t1, f1] = knots[k]!;
    for (let t = t0; t < t1; t += 1000 / 30) {
      const r = engine.step(t, f0 + ((f1 - f0) * (t - t0)) / (t1 - t0));
      if (r.repCounted) out.reps.push(t);
      if (r.ended) out.ended.push(r.ended);
    }
  }
  return out;
}

describe('knee extension engine', () => {
  it('counts a repetition when the hold completes, before the leg comes down (AC 8)', () => {
    const e = new KneeExtensionEngine(ke);
    const r = run(e, [[0, 90], [1000, 90], [2000, 8], [5500, 8], [6500, 90], [7000, 90]]);
    expect(r.reps).toHaveLength(1);
    expect(r.reps[0]).toBeGreaterThanOrEqual(2000 + 3000 - 200); // band entered just before 2 s
    expect(r.reps[0]).toBeLessThan(5500);
    expect(r.ended).toEqual([expect.objectContaining({ index: 0, counted: true, issues: [], holdMs: 3000 })]);
    expect(e.reps).toBe(1);
  });

  it('reports the frame on which each attempt starts', () => {
    const e = new KneeExtensionEngine(ke);
    expect(e.step(-ke.graceMs, 90).startedAttempt).toBeNull();
    expect(e.step(0, 90).startedAttempt).toBeNull(); // reset → rest, after the grace period
    expect(e.state).toBe('rest');
    expect(e.step(33, 70).startedAttempt).toBeNull(); // still above startFlexionDeg
    expect(e.step(66, ke.startFlexionDeg - 1).startedAttempt).toBe(0);
    expect(e.step(100, 40).startedAttempt).toBeNull(); // same attempt continues
    e.step(133, 90); // back to rest…
    expect(e.step(133 + ke.graceMs, 90).ended).toEqual(expect.objectContaining({ index: 0 })); // …for the grace period: attempt 0 ends
    expect(e.step(166 + ke.graceMs, ke.startFlexionDeg - 1).startedAttempt).toBe(1);
  });

  it('shows the hold counting down while the knee stays in the band', () => {
    const e = new KneeExtensionEngine(ke);
    run(e, [[0, 90], [1000, 90], [2000, 8], [3000, 8]]);
    const remaining = e.holdRemainingMs()!;
    expect(remaining).toBeGreaterThan(1000);
    expect(remaining).toBeLessThan(3000);
  });

  it('resets the timer on a hold break and logs hold_break if no hold completes', () => {
    const e = new KneeExtensionEngine(ke);
    const r = run(e, [[0, 90], [1000, 90], [2000, 8], [3500, 8], [3700, 20], [4000, 20], [5000, 90], [5500, 90]]);
    expect(r.reps).toHaveLength(0);
    expect(r.ended).toEqual([expect.objectContaining({ counted: false, issues: ['hold_break'] })]);
    expect(r.ended[0]!.holdMs).toBeGreaterThan(1300);
    expect(r.ended[0]!.holdMs).toBeLessThan(3000);
  });

  it('keeps the hold running through an excursion shorter than the grace period', () => {
    // A 200 ms jump to 45° mid-hold, as when the pose model misplaces the ankle for a few frames. It
    // would also be a reversal (45 − 8 ≥ 10), but inside the grace period the attempt does not end.
    expect(ke.graceMs).toBeGreaterThan(200);
    const e = new KneeExtensionEngine(ke);
    const states: string[] = [];
    const conditions: unknown[] = [];
    for (let t = 0; t < 7000; t += 1000 / 30) {
      const flexion = t < 1000 ? 90 : t < 3000 ? 8 : t < 3200 ? 45 : t < 5500 ? 8 : 90;
      e.step(t, flexion);
      if (t >= 3000 && t < 3200) {
        states.push(e.state);
        conditions.push(...e.conditions());
      }
    }
    expect(states.every((s) => s === 'holding')).toBe(true);
    expect(conditions).toEqual([]);
    expect(e.reps).toBe(1);
  });

  it('breaks the hold once the excursion outlasts the grace period, at the end of the grace period', () => {
    const e = new KneeExtensionEngine(ke);
    let breakAt: number | null = null;
    const ended: unknown[] = [];
    for (let t = 0; t < 8000; t += 1000 / 30) {
      const flexion = t < 1000 ? 90 : t < 3000 ? 8 : t < 4000 ? 20 : 90;
      const r = e.step(t, flexion);
      const hb = e.conditions().find((c) => c.ruleId === 'KE-HOLD-BREAK');
      if (breakAt === null && hb) {
        breakAt = t;
        expect(hb.since).toBeGreaterThanOrEqual(3000); // the frame the knee left the band
        expect(hb.since).toBeLessThan(3000 + 1000 / 30);
      }
      if (r.ended) ended.push(r.ended);
    }
    expect(breakAt).toBeGreaterThanOrEqual(3000 + ke.graceMs);
    expect(breakAt).toBeLessThan(3000 + ke.graceMs + 1000 / 30 + 1);
    expect(e.reps).toBe(0);
    expect(ended).toEqual([expect.objectContaining({ counted: false, issues: ['hold_break'] })]);
  });

  it('does not end an attempt on a reversal shorter than the grace period', () => {
    // On the way up, one bad frame jumps 25° from the best so far, then the knee reaches the band and
    // holds (the M7 development take lost a repetition to this before the grace period covered endings).
    const e = new KneeExtensionEngine(ke);
    const ended: unknown[] = [];
    for (let t = 0; t < 8000; t += 1000 / 30) {
      const flexion = t < 1000 ? 90 : t < 1500 ? 20 : t < 1600 ? 45 : t < 6000 ? 8 : 90;
      const r = e.step(t, flexion);
      if (r.ended) ended.push(r.ended);
    }
    expect(e.reps).toBe(1);
    expect(ended).toEqual([expect.objectContaining({ index: 0, counted: true })]);
  });

  it('ends an attempt once a reversal outlasts the grace period', () => {
    const e = new KneeExtensionEngine(ke);
    const ended: Array<{ t: number; r: unknown }> = [];
    for (let t = 0; t < 4000; t += 1000 / 30) {
      const r = e.step(t, t < 1000 ? 90 : t < 2000 ? 25 : 40);
      if (r.ended) ended.push({ t, r: r.ended });
    }
    expect(ended).toHaveLength(1);
    expect(ended[0]!.t).toBeGreaterThanOrEqual(2000 + ke.graceMs);
    expect(ended[0]!.r).toEqual(expect.objectContaining({ issues: ['insufficient_range'] }));
    // The range cue's condition began where the reversal began, not where the grace period ran out.
    expect(e.conditions()).toEqual([expect.objectContaining({ ruleId: 'KE-RANGE-LOW', since: expect.closeTo(2000, -2) })]);
  });

  it('starts no hold for a touch of the band shorter than the grace period', () => {
    // Rising slowly, the knee touches the band for two frames and then reaches it for good: no hold
    // break, and the hold time counts from the first frame of the run that lasted.
    const e = new KneeExtensionEngine(ke);
    let sawBreak = false;
    let countedAt: number | null = null;
    for (let t = 0; t < 8000; t += 1000 / 30) {
      const flexion = t < 1000 ? 90 : t < 1500 ? 25 : t < 1560 ? 14 : t < 2000 ? 22 : t < 6000 ? 5 : 90;
      const r = e.step(t, flexion);
      if (e.conditions().some((c) => c.ruleId === 'KE-HOLD-BREAK')) sawBreak = true;
      if (r.repCounted) countedAt = t;
    }
    expect(sawBreak).toBe(false);
    expect(countedAt).toBeGreaterThanOrEqual(2000 + ke.holdSeconds * 1000);
    expect(countedAt).toBeLessThan(2000 + ke.holdSeconds * 1000 + 50);
  });

  it('needs the knee back at rest for the grace period before a new attempt can start after a reversal', () => {
    // The attempt ends by reversal while the leg comes down; one frame above startFlexionDeg on the way
    // down does not count as rest, so the rest of the descent starts no new attempt.
    const e = new KneeExtensionEngine(ke);
    const started: number[] = [];
    for (let t = 0; t < 6000; t += 1000 / 30) {
      const flexion = t < 1000 ? 90 : t < 2000 ? 25 : t < 2500 ? 45 : t < 2534 ? 62 : t < 3000 ? 55 : 90;
      const r = e.step(t, flexion);
      if (r.startedAttempt !== null) started.push(r.startedAttempt);
    }
    expect(started).toEqual([0]);
  });

  it('completes the hold only on a frame inside the band', () => {
    // The hold time runs out during an excursion; the repetition counts on the next in-band frame.
    const e = new KneeExtensionEngine(ke);
    const r = run(e, [[0, 90], [1000, 90], [1001, 8], [3950, 8], [3951, 30], [4150, 30], [4151, 8], [5000, 8], [6000, 90]]);
    expect(r.reps).toHaveLength(1);
    expect(r.reps[0]).toBeGreaterThanOrEqual(4150);
  });

  it('with no grace period, any frame outside the band breaks the hold', () => {
    const e = new KneeExtensionEngine({ ...ke, graceMs: 0 });
    for (let t = 0; t < 7000; t += 1000 / 30) {
      e.step(t, t < 1000 ? 90 : t < 3000 ? 8 : t < 3100 ? 20 : t < 5500 ? 8 : 90);
      if (t >= 3000 && t < 3100) expect(e.conditions()).toEqual([expect.objectContaining({ ruleId: 'KE-HOLD-BREAK', attemptIndex: 0 })]);
    }
    expect(e.reps).toBe(0);
  });

  it('logs insufficient_range when the band is never reached', () => {
    const e = new KneeExtensionEngine(ke);
    const r = run(e, [[0, 90], [1000, 90], [2000, 25], [4000, 25], [5000, 90], [5500, 90]]);
    expect(r.reps).toHaveLength(0);
    expect(r.ended).toEqual([expect.objectContaining({ counted: false, issues: ['insufficient_range'], peak: expect.closeTo(25, 0) })]);
    expect(e.conditions()).toEqual([{ ruleId: 'KE-RANGE-LOW', attemptIndex: 0, since: expect.closeTo(4167, -2) }]); // where the 10° reversal began
  });

  it('treats the band edge as reached: flexion at target + tolerance counts (AC 9)', () => {
    const band = ke.targetFlexionAtMostDeg + ke.toleranceDeg;
    const e = new KneeExtensionEngine(ke);
    const r = run(e, [[0, 90], [1000, 90], [2000, band], [5500, band], [6500, 90], [7000, 90]]);
    expect(r.reps).toHaveLength(1);
    expect(e.conditions()).toEqual([]);
  });

  it('does not end the attempt when the knee settles back inside the band after over-reaching', () => {
    // Best 0°, then 12°: a 12° rise but still in the band, so the hold keeps running.
    const e = new KneeExtensionEngine(ke);
    const r = run(e, [[0, 90], [1000, 90], [1800, 0], [2000, 0], [2300, 12], [5500, 12], [6500, 90], [7000, 90]]);
    expect(r.reps).toHaveLength(1);
    expect(r.ended).toHaveLength(1);
  });

  it('ends an attempt on reversal and needs a return to rest before the next one starts', () => {
    const e = new KneeExtensionEngine(ke);
    // Reverses from 25° to 40° (≥ 10° rise), dips again to 25° without returning above 60°.
    const r = run(e, [[0, 90], [1000, 90], [2000, 25], [2500, 40], [3000, 25], [3500, 40], [4500, 90], [5000, 90]]);
    expect(r.ended).toHaveLength(1);
  });

  it('discards an uncounted attempt on tracking loss but keeps a counted one', () => {
    const e = new KneeExtensionEngine(ke);
    run(e, [[0, 90], [1000, 90], [2000, 8], [3000, 8]]); // mid-hold
    expect(e.discard(3000)).toBeNull();
    expect(e.reps).toBe(0);
    expect(e.state).toBe('reset');

    const e2 = new KneeExtensionEngine(ke);
    run(e2, [[0, 90], [1000, 90], [2000, 8], [5500, 8]]); // hold done, leg still up
    expect(e2.discard(5500)).toEqual(expect.objectContaining({ counted: true }));
    expect(e2.reps).toBe(1);
  });

  it('cannot start an attempt from an extended knee after a reset', () => {
    const e = new KneeExtensionEngine(ke);
    const r = run(e, [[0, 8], [4000, 8]]);
    expect(r.reps).toHaveLength(0);
    expect(e.state).toBe('reset');
  });
});
