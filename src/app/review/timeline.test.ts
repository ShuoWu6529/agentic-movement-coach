// The review timeline from a session log (SPEC R-V7, AC 34; PLANS.md §13.4 V3 "Component"): every cue
// the log records as shown, every repetition and every pause is placed at its logged time, and no
// advice or positive cue falls inside a pause.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { extension, kneeTrace, SETTLE } from '../../../fixtures/synthetic/kneeTrace';
import { configHash } from '../../core/config/hash';
import type { TargetsConfig } from '../../core/config/schema';
import type { SessionLog } from '../../core/log/schema';
import { getRule } from '../../core/rules/registry';
import { replayToLog } from '../../core/session/replayLog';
import { buildTimeline, clock, feedbackInPauses, logTimeMs, videoTimeS } from './timeline';

const config: TargetsConfig = JSON.parse(readFileSync('public/config/targets.json', 'utf8'));

/** A knee set with a counted hold, a short extension (advice), a tracking loss mid-attempt and a resume. */
async function fixtureLog(): Promise<SessionLog> {
  const trace = kneeTrace({
    side: 'left',
    segments: [
      ...SETTLE,
      ...extension(5, 3500),
      ...extension(40, 1500),
      { ms: 800, from: 90, to: 30 },
      { ms: 900, noPose: true },
      { ms: 6000, flexion: 90 },
      ...extension(5, 3500),
      { ms: 400, flexion: 90 },
      { ms: 900, noPose: true },
    ],
  });
  const r = replayToLog(trace, { config, configHash: await configHash(config), exercise: 'kneeExtension', side: 'left', app: { version: 't', gitSha: 't' } });
  if (!r.ok) throw new Error(r.reason);
  return r.log;
}

describe('review timeline (R-V7, AC 34)', () => {
  it('maps log time to video time and back', () => {
    expect(videoTimeS(12_500, 2_500)).toBe(10);
    expect(logTimeMs(10, 2_500)).toBe(12_500);
    expect(videoTimeS(logTimeMs(3.21, 777), 777)).toBeCloseTo(3.21, 9);
    expect(clock(65.9)).toBe('1:05');
    expect(clock(-1)).toBe('0:00');
  });

  it('places every shown cue, repetition and pause at its logged time', async () => {
    const log = await fixtureLog();
    const tl = buildTimeline(log);

    const cues = log.events.filter((e) => e.type === 'cue');
    expect(cues.length).toBeGreaterThanOrEqual(2);
    const cueMarkers = tl.markers.filter((m) => m.kind !== 'rep');
    expect(cueMarkers.map((m) => [m.ruleId, m.t])).toEqual(cues.map((c) => [c.ruleId, c.shownAt]));
    for (const m of cueMarkers) {
      const rule = getRule(m.ruleId!)!;
      expect(m.text).toBe(rule.text);
      expect(m.kind).toBe(rule.kind);
    }
    expect(cueMarkers.some((m) => m.kind === 'advice')).toBe(true);
    expect(cueMarkers.some((m) => m.kind === 'positive')).toBe(true);

    // One marker per repetition, on the frame where the counter went up.
    const reps = tl.markers.filter((m) => m.kind === 'rep');
    const final = log.frames.at(-1)!.rep;
    expect(final).toBe(2);
    expect(reps.map((m) => m.rep)).toEqual([1, 2]);
    for (const m of reps) {
      const i = log.frames.findIndex((f) => f.t === m.t);
      expect(log.frames[i]!.rep).toBe(m.rep);
      expect(log.frames[i - 1]!.rep).toBe(m.rep! - 1);
    }

    // Two pauses: one resumed (ends when the set is active again, recovery inside it), one at the end.
    const lost = log.events.filter((e) => e.type === 'tracking_lost');
    expect(tl.pauses.map((p) => p.start)).toEqual(lost.map((e) => e.t));
    const [first, last] = tl.pauses;
    const resumed = log.events.find((e) => e.type === 'phase' && e.phase === 'active' && e.t > first!.start)!;
    expect(first).toMatchObject({ end: (resumed as { t: number }).t, endedSet: false });
    expect(first!.recoveredAt).toBeGreaterThan(first!.start);
    expect(first!.recoveredAt).toBeLessThan(first!.end);
    expect(last).toMatchObject({ endedSet: true, recoveredAt: null });
    expect(last!.end).toBe(tl.endT);

    // Status messages are not listed, and no feedback falls inside a pause.
    expect(tl.markers.every((m) => !m.ruleId?.startsWith('ST-'))).toBe(true);
    expect(feedbackInPauses(tl)).toEqual([]);
    // Markers are in time order.
    expect(tl.markers.map((m) => m.t)).toEqual([...tl.markers.map((m) => m.t)].sort((a, b) => a - b));
  });

  it('would show advice logged inside a pause, so the check is not vacuous', async () => {
    const log = structuredClone(await fixtureLog());
    const lost = log.events.find((e) => e.type === 'tracking_lost')!;
    log.events.push({ type: 'cue', ruleId: 'KE-RANGE-LOW', attemptIndex: null, onsetT: lost.t, confirmT: lost.t, shownAt: lost.t + 10 });
    expect(feedbackInPauses(buildTimeline(log)).map((m) => m.ruleId)).toEqual(['KE-RANGE-LOW']);
  });

  it('ends a pause at the summary when the set was ended during it', () => {
    const log = {
      frames: [{ t: 0, angles: {}, state: 'rest', trackingOk: true, conf: 1, cue: null, rep: 0 }, { t: 9000, angles: {}, state: 'rest', trackingOk: false, conf: 0, cue: null, rep: 0 }],
      events: [
        { type: 'tracking_lost', t: 1000, firstBadT: 500 },
        { type: 'tracking_recovered', t: 3000 },
        { type: 'phase', t: 3000, phase: 'framing' },
        { type: 'phase', t: 8000, phase: 'summary' },
      ],
    } as unknown as SessionLog;
    expect(buildTimeline(log).pauses).toEqual([{ start: 1000, end: 8000, recoveredAt: 3000, endedSet: true }]);
  });
});
