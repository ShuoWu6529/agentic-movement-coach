// SetSession for shoulder raise on synthetic front-view traces (PLANS.md §8 M3): elevation shown
// continuously and one repetition per raise (AC 12), lean cues against a calibrated baseline that is
// already tilted (AC 13), targets from config (AC 14), and the M1 gating, randomized-cue and log
// checks re-run for this exercise (AC 16–18, AC 20, R-S1).

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { raise, shoulderRaiseTrace, SR_SETTLE, type SrSegment } from '../../../fixtures/synthetic/shoulderRaiseTrace';
import type { TargetsConfig } from '../config/schema';
import { buildSessionLog } from '../log/build';
import { logInvariantProblems } from '../log/invariants';
import { SessionLogSchema } from '../log/schema';
import { getRule } from '../rules/registry';
import type { ShoulderRaiseSummary } from '../summary';
import type { PoseTrace } from '../trace/schema';
import type { Side } from '../types';
import { replayTrace } from './replay';

const config: TargetsConfig = JSON.parse(readFileSync('public/config/targets.json', 'utf8'));

function withSr(patch: Partial<TargetsConfig['exercises']['shoulderRaise']>, base = config): TargetsConfig {
  const c = structuredClone(base);
  Object.assign(c.exercises.shoulderRaise, patch);
  return c;
}

const trace = (segments: SrSegment[], opts: { side?: Side; seed?: number; baseTiltDeg?: number } = {}) =>
  shoulderRaiseTrace({ side: opts.side ?? 'left', segments, seed: opts.seed, baseTiltDeg: opts.baseTiltDeg });

function run(t: PoseTrace, cfg = config, side: Side = 'left') {
  const { session, snapshots } = replayTrace(t, { config: cfg, exercise: 'shoulderRaise', side });
  const result = session.result();
  const log = result
    ? buildSessionLog(
        result,
        {
          app: { version: 'test', gitSha: 'test' },
          config: { hash: '0'.repeat(64), value: cfg },
          device: { userAgent: 'vitest', camera: { w: 640, h: 480, fps: 30 }, clock: 'trace' },
          model: { variant: 'full', delegate: 'CPU' },
        },
        '',
      )
    : null;
  return { session, snapshots, result, log: log!, summary: result?.summary as ShoulderRaiseSummary };
}

type Log = ReturnType<typeof run>['log'];
const cueEvents = (log: Log) => log.events.filter((e): e is Extract<typeof e, { type: 'cue' }> => e.type === 'cue');
const attempts = (log: Log) => log.events.filter((e): e is Extract<typeof e, { type: 'attempt' }> => e.type === 'attempt');
const phases = (log: Log) => log.events.filter((e) => e.type === 'phase').map((e) => (e as { phase: string }).phase);
const summaryT = (log: Log) => (log.events.find((e) => e.type === 'phase' && e.phase === 'summary') as { t: number }).t;
const advice = (log: Log, ruleId: string) => cueEvents(log).filter((c) => c.ruleId === ruleId).map((c) => c.attemptIndex);

describe('shoulder raise set on synthetic traces', () => {
  it.each(['left', 'right'] as const)(
    'walks framing → calibration → countdown → active and counts each raise to the target once, %s arm (AC 12)',
    (side) => {
      const { log, snapshots, summary, result } = run(trace([...SR_SETTLE, ...raise(95), ...raise(95), ...raise(95)], { side }), config, side);
      expect(phases(log)).toEqual(['framing', 'calibration', 'countdown', 'active', 'summary']);
      expect(result!.calibration.baseline).toEqual({ trunkTilt: expect.any(Number), shoulderElevation: expect.any(Number) });
      expect(result!.calibration.baseline.shoulderElevation).toBeCloseTo(5, 0);
      expect(summary.reps).toBe(3);
      const steps = snapshots.map((s) => s.reps).filter((r, i, a) => i === 0 || r !== a[i - 1]);
      expect(steps).toEqual([0, 1, 2, 3]);
      expect(attempts(log).map((a) => a.counted)).toEqual([true, true, true]);
      expect(log).toMatchObject({ exercise: 'shoulderRaise', side });
      expect(Math.abs(summary.bestElevation! - 95)).toBeLessThan(2); // image jitter
      expect(summary.wentWell.join(' ')).toMatch(/3 raises reached the target height with your body upright/);
    },
  );

  it('shows the elevation continuously during the set (AC 12)', () => {
    const { snapshots } = run(trace([...SR_SETTLE, { ms: 3000, from: 5, to: 120 }, { ms: 3000, from: 120, to: 5 }, { ms: 500, elevation: 5 }]));
    const active = snapshots.filter((s) => s.phase === 'active');
    expect(active.every((s) => s.angle !== null)).toBe(true);
    const angles = active.map((s) => s.angle!);
    expect(Math.max(...angles)).toBeGreaterThan(115);
    // Rises through the ramp in small steps: no frame jumps more than a few degrees.
    for (let i = 1; i < 80; i++) expect(Math.abs(angles[i]! - angles[i - 1]!)).toBeLessThan(5);
    expect(new Set(angles.slice(0, 80).map(Math.round)).size).toBeGreaterThan(60);
  });

  it('does not count, and cues insufficient range, for a raise short of the target', () => {
    const { log, summary } = run(trace([...SR_SETTLE, ...raise(60), ...raise(95), ...raise(70)]));
    expect(summary.reps).toBe(1);
    expect(attempts(log).map((a) => [a.counted, a.issues])).toEqual([
      [false, ['insufficient_range']], [true, []], [false, ['insufficient_range']],
    ]);
    expect(advice(log, 'SR-RANGE-LOW')).toEqual([0, 2]);
    // The positive cue fires for the counted raise only.
    expect(advice(log, 'SR-RANGE-GOOD')).toEqual([1]);
    expect(summary.adjust.join(' ')).toMatch(/2 raises stopped short of the target height/);
    for (const c of cueEvents(log)) {
      const cat = getRule(c.ruleId)?.category ?? null;
      expect(cat).toBe(c.ruleId === 'SR-RANGE-LOW' ? 'insufficient_range' : null);
    }
  });

  it('cues a sideways lean beyond tolerance and not one within it, against a baseline that is already tilted (AC 13)', () => {
    // Sits tilted 6° at calibration. A further 8° (14° in the picture) is within the 10° tolerance;
    // a further 13° (19°) is beyond it; leaning 8° the other way (−2°) is within it.
    const t = trace([...SR_SETTLE, ...raise(95, { lean: 8 }), ...raise(95, { lean: 13 }), ...raise(95, { lean: -8 }), ...raise(95, { lean: -13 })],
      { baseTiltDeg: 6 });
    const { log, result, summary } = run(t, withSr({ reps: 10 }));
    expect(result!.calibration.baseline.trunkTilt).toBeCloseTo(6, 0);
    expect(advice(log, 'SR-LEAN')).toEqual([1, 3]);
    expect(attempts(log).map((a) => a.issues)).toEqual([[], ['trunk_lean'], [], ['trunk_lean']]);
    // Elevation is measured against the trunk, so leaning does not change the count.
    expect(summary.reps).toBe(4);
    expect(summary.adjust.join(' ')).toMatch(/During 2 raises your upper body tilted to the side/);
    // The same 14° in the picture without the calibrated tilt is a 14° lean, beyond tolerance.
    const untilted = run(trace([...SR_SETTLE, ...raise(95, { lean: 14 })]), withSr({ reps: 10 }));
    expect(advice(untilted.log, 'SR-LEAN')).toEqual([0]);
    const rule = getRule('SR-LEAN')!;
    expect(rule).toMatchObject({ kind: 'advice', category: 'trunk_lean' });
  });

  it('shows the lean cue while the patient is leaning, after its dwell, and logs its timing (AC 13, 21)', () => {
    const { log } = run(trace([...SR_SETTLE, ...raise(95, { lean: 15, holdMs: 1500 }), { ms: 2000, elevation: 5 }]), withSr({ reps: 5 }));
    const cue = cueEvents(log).find((c) => c.ruleId === 'SR-LEAN')!;
    expect(cue.confirmT - cue.onsetT).toBeGreaterThanOrEqual(config.cues.dwellMs['SR-LEAN']!);
    expect(cue.confirmT - cue.onsetT).toBeLessThan(config.cues.dwellMs['SR-LEAN']! + 40);
    expect(log.frames.find((f) => f.t === cue.confirmT)).toMatchObject({ cue: 'SR-LEAN', trackingOk: true });
    const lean = log.frames.find((f) => f.t === cue.onsetT)!.angles.trunkLean!;
    expect(lean).toBeGreaterThan(config.exercises.shoulderRaise.leanToleranceDeg);
  });

  it('shows the final raise’s lean cue before the summary', () => {
    const { log, summary, snapshots } = run(trace([...SR_SETTLE, ...raise(95), { ms: 1200, from: 5, to: 95, lean: 15 }, { ms: 3000, elevation: 95, lean: 15 },
      { ms: 1200, from: 95, to: 5 }, { ms: 3000, elevation: 5 }]), withSr({ reps: 2 }));
    expect(summary.reps).toBe(2);
    expect(advice(log, 'SR-LEAN')).toEqual([1]);
    expect(snapshots.some((s) => s.finishing)).toBe(true);
    // The set ends once the arm is down (the cue has long been shown), not when the trace runs out.
    const lowered = log.frames.find((f) => f.t > cueEvents(log)[1]!.confirmT && f.angles.shoulderElevation! < config.exercises.shoulderRaise.resetElevationDeg)!;
    expect(summaryT(log)).toBe(lowered.t);
    expect(attempts(log).at(-1)).toMatchObject({ index: 1, counted: true, issues: ['trunk_lean'], t: lowered.t });
    expect(logInvariantProblems(log)).toEqual([]);
  });

  it('gives no lean cue when a brief lean on the final raise ends before its dwell (review, PR #16)', () => {
    // The lean (shorter than the 300 ms dwell) overlaps the frame that counts the last repetition.
    // Counting stops there, but the lean condition must still clear when the patient straightens.
    const t = trace([...SR_SETTLE, ...raise(95), { ms: 1000, from: 5, to: 78 }, { ms: 150, from: 78, to: 90, lean: 15 },
      { ms: 3000, elevation: 95 }, { ms: 1200, from: 95, to: 5 }, { ms: 3000, elevation: 5 }]);
    const { log, summary } = run(t, withSr({ reps: 2 }));
    expect(summary.reps).toBe(2);
    expect(advice(log, 'SR-LEAN')).toEqual([]);
    expect(attempts(log).at(-1)!.issues).toEqual(['trunk_lean']); // the lean still marks the attempt
    // With no cue left to show, the set ends on the frame the arm comes back below the reset threshold.
    const lowered = log.frames.find((f) => f.t > 7000 + 4000 && f.angles.shoulderElevation! < config.exercises.shoulderRaise.resetElevationDeg)!;
    expect(summaryT(log)).toBe(lowered.t);
    expect(logInvariantProblems(log)).toEqual([]);
  });

  it('follows the final raise to its end, so its peak is the highest elevation reached (review, M3)', () => {
    // The last repetition counts at 80° on the way up; the arm goes on to 120° and the set stays open,
    // without counting, until it comes back below the reset threshold.
    const { log, summary, snapshots } = run(trace([...SR_SETTLE, ...raise(95), ...raise(120, { holdMs: 1500 }), { ms: 3000, elevation: 5 }]),
      withSr({ reps: 2 }));
    expect(summary.reps).toBe(2);
    const last = attempts(log).at(-1)!;
    expect(last).toMatchObject({ index: 1, counted: true, issues: [] });
    expect(Math.abs(last.peak - 120)).toBeLessThan(2);
    expect(Math.abs(summary.peaksDeg.at(-1)! - 120)).toBeLessThan(2);
    expect(Math.abs(summary.bestElevation! - 120)).toBeLessThan(2);
    // From the count to the end: counter held at 2, elevation still shown, "Set complete" up, no new attempt.
    const countT = log.frames.find((f) => f.rep === 2)!.t;
    const end = summaryT(log);
    const window = snapshots.filter((s) => s.t >= countT && s.t < end);
    expect(window.length).toBeGreaterThan(60);
    expect(window.every((s) => s.reps === 2 && s.finishing && s.angle !== null)).toBe(true);
    expect(Math.max(...window.map((s) => s.angle!))).toBeGreaterThan(115);
    // The set ends on the first frame below the reset threshold, which is when the attempt ends.
    const lowered = log.frames.find((f) => f.t > countT && f.angles.shoulderElevation! < config.exercises.shoulderRaise.resetElevationDeg)!;
    expect(end).toBe(lowered.t);
    expect(last.t).toBe(lowered.t);
    expect(log.frames.at(-1)).toMatchObject({ t: end, cue: null, rep: 2 });
    expect(attempts(log)).toHaveLength(2);
    expect(logInvariantProblems(log)).toEqual([]);
  });

  it('cues a lean that starts after the final count, while the final raise is still up', () => {
    const { log, summary } = run(trace([...SR_SETTLE, ...raise(95), { ms: 1200, from: 5, to: 95 }, { ms: 1500, elevation: 95, lean: 15 },
      { ms: 1200, from: 95, to: 5 }, { ms: 4000, elevation: 5 }]), withSr({ reps: 2 }));
    expect(summary.reps).toBe(2);
    expect(advice(log, 'SR-LEAN')).toEqual([1]);
    const cue = cueEvents(log).find((c) => c.ruleId === 'SR-LEAN')!;
    expect(log.frames.find((f) => f.t === cue.confirmT)).toMatchObject({ trackingOk: true, rep: 2, cue: 'SR-LEAN' });
    expect(attempts(log).at(-1)!.issues).toEqual(['trunk_lean']);
    // The arm comes down while the cue is still on screen: the set ends when it has been shown for displayMs.
    expect(summaryT(log) - cue.confirmT).toBeGreaterThanOrEqual(config.cues.displayMs);
    expect(summaryT(log) - cue.confirmT).toBeLessThan(config.cues.displayMs + 100);
    expect(logInvariantProblems(log)).toEqual([]);
  });

  it('ends the set at once on an unreliable frame after the final count, keeping that repetition', () => {
    const { log, summary, snapshots } = run(trace([...SR_SETTLE, ...raise(95), { ms: 1200, from: 5, to: 110 }, { ms: 500, elevation: 110 },
      { ms: 600, noPose: true }, { ms: 3000, elevation: 110 }]), withSr({ reps: 2 }));
    expect(summary.reps).toBe(2);
    const firstBad = log.frames.find((f) => !f.trackingOk && f.rep === 2)!;
    expect(summaryT(log)).toBe(firstBad.t);
    expect(log.events.some((e) => e.type === 'tracking_lost')).toBe(false);
    const last = attempts(log).at(-1)!;
    expect(last).toMatchObject({ index: 1, counted: true, t: firstBad.t });
    expect(Math.abs(last.peak - 110)).toBeLessThan(2); // the peak reached before tracking was lost
    expect(snapshots.at(-1)).toMatchObject({ phase: 'summary', shown: null });
    expect(logInvariantProblems(log)).toEqual([]);
  });

  it('ends the set when the patient presses End set with the final raise still up', () => {
    const { session, snapshots } = replayTrace(trace([...SR_SETTLE, ...raise(95), { ms: 1200, from: 5, to: 100 }, { ms: 2000, elevation: 100 }]),
      { config: withSr({ reps: 2 }), exercise: 'shoulderRaise', side: 'left', endAtTraceEnd: false });
    expect(session.phase).toBe('active');
    expect(snapshots.at(-1)!.finishing).toBe(true);
    expect(session.endSet()).toBe(true);
    const summary = session.result()!.summary as ShoulderRaiseSummary;
    expect(summary.reps).toBe(2);
    expect(Math.abs(summary.peaksDeg.at(-1)! - 100)).toBeLessThan(2);
  });

  it('changes the count and the cues with the config, not the code (AC 14)', () => {
    const t = trace([...SR_SETTLE, ...raise(75), ...raise(95), ...raise(95, { lean: 7 })]);
    expect(run(t).summary.reps).toBe(2);
    expect(run(t, withSr({ targetElevationDeg: 80 })).summary.reps).toBe(3);
    expect(run(t, withSr({ reps: 1 })).summary.reps).toBe(1);
    expect(advice(run(t).log, 'SR-LEAN')).toEqual([]);
    expect(advice(run(t, withSr({ leanToleranceDeg: 5 })).log, 'SR-LEAN')).toEqual([2]);
  });

  it('pauses within unreliableAfterMs, discards the raise in progress and keeps completed reps (AC 16, 17)', () => {
    const { log, summary } = run(trace([...SR_SETTLE, ...raise(95),
      { ms: 900, from: 5, to: 60 }, { ms: 1500, noPose: true }, // covered mid-raise
      { ms: 1200, elevation: 5 }, { ms: 1100, elevation: 5 }, { ms: 3100, elevation: 5 }, ...raise(95)]));
    const lost = log.events.find((e) => e.type === 'tracking_lost')!;
    expect(lost.type === 'tracking_lost' && lost.t - lost.firstBadT).toBeGreaterThanOrEqual(config.tracking.unreliableAfterMs);
    expect(lost.type === 'tracking_lost' && lost.t - lost.firstBadT).toBeLessThanOrEqual(config.tracking.unreliableAfterMs + 40);
    // Resume runs the short framing check and the countdown; shoulder raise does not recalibrate.
    expect(phases(log)).toEqual(['framing', 'calibration', 'countdown', 'active', 'trackingLost', 'framing', 'countdown', 'active', 'summary']);
    expect(summary.reps).toBe(2);
    expect(attempts(log).map((a) => a.index)).toEqual([0, 2]); // attempt 1 was discarded
    expect(summary.trackingLosses).toBe(1);
  });

  it('does not count a raise made while tracking was lost, or one still up after Resume (AC 17)', () => {
    // The elbow goes out of view, the arm is raised and kept up through Resume and the countdown.
    const { log, summary } = run(trace([...SR_SETTLE, { ms: 1500, lowVisibility: true, elevation: 95 },
      { ms: 1200, elevation: 95 }, { ms: 4500, elevation: 95 }, { ms: 1200, from: 95, to: 5 }, ...raise(95)]));
    expect(summary.reps).toBe(1);
    expect(attempts(log)).toHaveLength(1);
    const lostAt = log.events.find((e) => e.type === 'tracking_lost')!.t;
    expect(log.frames.filter((f) => f.t >= lostAt && !f.trackingOk).every((f) => f.rep === 0)).toBe(true);
  });

  it('names the elbow when the raised arm leaves the picture', () => {
    const { snapshots } = run(trace([{ ms: 2000, lowVisibility: true, elevation: 5 }]));
    expect(snapshots.at(-1)!.framingText).toMatch(/left elbow/);
  });

  it('never shows a movement cue on a frame whose gate failed, including during the debounce (R-S1, AC 16, 18)', () => {
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let k = 0; k < 20; k++) {
      const segs: SrSegment[] = [...SR_SETTLE];
      for (let n = 0; n < 6; n++) {
        const peak = rand() < 0.3 ? 40 + rand() * 40 : 85 + rand() * 50;
        const lean = rand() < 0.4 ? (rand() - 0.5) * 36 : 0;
        segs.push({ ms: 400 + rand() * 2000, from: 5, to: peak, lean });
        if (rand() < 0.35) segs.push({ ms: 50 + rand() * 900, noPose: true });
        else segs.push({ ms: 200 + rand() * 1500, elevation: peak, lean });
        if (rand() < 0.25) segs.push({ ms: 50 + rand() * 600, lowVisibility: true, elevation: peak });
        segs.push({ ms: 400 + rand() * 2000, from: peak, to: 5, lean }, { ms: 200 + rand() * 2000, elevation: 5 });
      }
      const cfg = k % 3 === 0 ? withSr({ reps: 3 }) : config;
      const { log, snapshots } = run(trace(segs, { seed: k + 1, side: k % 2 ? 'right' : 'left' }), cfg, k % 2 ? 'right' : 'left');
      for (const s of snapshots) {
        if (!s.gate.ok && s.shown !== null) expect(getRule(s.shown)?.kind).toBe('status');
        if (!s.gate.ok) expect(s.angle).toBeNull();
      }
      expect(logInvariantProblems(log)).toEqual([]);
      expect(log.frames.filter((f) => !f.trackingOk).every((f) => f.angles.shoulderElevation === null && f.angles.trunkLean === null)).toBe(true);
    }
  });

  it('writes a log that validates against the schema, with elevation, lean and cue timing (AC 20, 21)', () => {
    const { log } = run(trace([...SR_SETTLE, ...raise(95), ...raise(60), ...raise(95, { lean: 14 }), { ms: 800, noPose: true },
      { ms: 1200, elevation: 5 }, { ms: 4300, elevation: 5 }, ...raise(95)]));
    const parsed = SessionLogSchema.safeParse(log);
    expect(parsed.success, JSON.stringify(parsed.error?.issues.slice(0, 3))).toBe(true);
    expect(logInvariantProblems(log)).toEqual([]);
    for (const f of log.frames) expect(Object.keys(f.angles).sort()).toEqual(['shoulderElevation', 'shoulderElevation3d', 'trunkLean', 'trunkTilt']);
    const active = log.frames.filter((f) => f.trackingOk && ['rest', 'raising', 'raised'].includes(f.state));
    expect(active.every((f) => f.angles.trunkLean !== null)).toBe(true);
    expect(cueEvents(log).map((c) => c.ruleId)).toEqual(expect.arrayContaining(['SR-RANGE-GOOD', 'SR-RANGE-LOW', 'SR-LEAN']));
    for (const c of cueEvents(log)) expect(log.frames.find((f) => f.t === c.confirmT)?.cue).toBe(c.ruleId);
    expect(attempts(log).every((a) => a.holdMs === undefined && a.riseMs === undefined)).toBe(true);
  });
});
