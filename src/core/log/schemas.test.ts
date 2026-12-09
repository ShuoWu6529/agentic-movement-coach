import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { configHash } from '../config/hash';
import { LM_STRIDE, NUM_LANDMARKS, PoseTraceSchema, WORLD_STRIDE } from '../trace/schema';
import { logInvariantProblems } from './invariants';
import { SessionLogSchema, type SessionLog } from './schema';

const config = JSON.parse(readFileSync('public/config/targets.json', 'utf8'));

async function minimalLog() {
  return {
    schemaVersion: 2,
    app: { version: '0.0.0', gitSha: 'abc1234' },
    config: { hash: await configHash(config), value: config },
    exercise: 'kneeExtension',
    side: 'left',
    device: { userAgent: 'test', camera: { w: 640, h: 480, fps: 30 }, clock: 'captureTime' },
    model: { variant: 'full', delegate: 'GPU' },
    calibration: { t: 0, baseline: { kneeFlexion: 85 } },
    frames: [
      { t: 0, angles: { kneeFlexion: 84.9 }, state: 'rest', trackingOk: true, conf: 0.93, cue: null, rep: 0 },
      { t: 33, angles: { kneeFlexion: null }, state: 'rest', trackingOk: false, conf: 0.1, cue: null, rep: 0 },
    ],
    events: [
      { type: 'phase', t: 0, phase: 'active' },
      { type: 'attempt', t: 20, tStart: 5, index: 0, counted: false, peak: 22, holdMs: 0, issues: ['insufficient_range'] },
      { type: 'cue', ruleId: 'KE-RANGE-LOW', attemptIndex: 0, onsetT: 10, confirmT: 15, shownAt: 18 },
      { type: 'tracking_lost', t: 33, firstBadT: 33 },
      { type: 'tracking_recovered', t: 66 },
    ],
    observerNote: '',
  };
}

describe('session log schema v2', () => {
  it('accepts a minimal log with every event type', async () => {
    expect(SessionLogSchema.safeParse(await minimalLog()).success).toBe(true);
  });

  it('still accepts logs recorded with config v1 (M1), v2 (early M2) and v3 (M2 to M7)', async () => {
    const log = await minimalLog();
    const withConfig = (value: unknown) => SessionLogSchema.safeParse({ ...log, config: { ...log.config, value } }).success;
    const v3 = structuredClone(config);
    v3.schemaVersion = 3;
    delete v3.exercises.kneeExtension.graceMs;
    const v2 = structuredClone(v3);
    v2.schemaVersion = 2;
    delete v2.exercises.sitToStand.maxScaleChange;
    const v1 = structuredClone(v2);
    v1.schemaVersion = 1;
    delete v1.exercises.sitToStand.minStandRise;
    expect(withConfig(v3)).toBe(true);
    expect(withConfig(v2)).toBe(true);
    expect(withConfig(v1)).toBe(true);
    // Each version is checked against its own shape: an older version with newer fields, or the
    // current version without them, is rejected, and so is an unknown version.
    expect(withConfig({ ...v1, exercises: config.exercises })).toBe(false);
    expect(withConfig({ ...v2, exercises: config.exercises })).toBe(false);
    expect(withConfig({ ...v3, exercises: config.exercises })).toBe(false);
    expect(withConfig({ ...config, exercises: v3.exercises })).toBe(false);
    expect(withConfig({ ...config, schemaVersion: 5 })).toBe(false);
  });

  it('rejects an unknown schemaVersion and a missing observer note', async () => {
    const log = await minimalLog();
    expect(SessionLogSchema.safeParse({ ...log, schemaVersion: 1 }).success).toBe(false);
    expect(SessionLogSchema.safeParse({ ...log, schemaVersion: 5 }).success).toBe(false);
    const noNote: Partial<typeof log> = { ...log };
    delete noNote.observerNote;
    expect(SessionLogSchema.safeParse(noNote).success).toBe(false);
  });
});

describe('session log schema v3 (v2 app, R-V8)', () => {
  async function v3(extra: Record<string, unknown> = {}) {
    return { ...(await minimalLog()), schemaVersion: 3, ...extra };
  }

  it('accepts a v3 log with and without a recording block', async () => {
    expect(SessionLogSchema.safeParse(await v3()).success).toBe(true);
    expect(SessionLogSchema.safeParse(await v3({ recording: { startT: 4200.5, mimeType: 'video/mp4;codecs=vp9' } })).success).toBe(true);
  });

  it('accepts spokenAt on a v3 cue event only', async () => {
    const log = await v3();
    const spoken = log.events.map((e) => (e.type === 'cue' ? { ...e, spokenAt: 40 } : e));
    expect(SessionLogSchema.safeParse({ ...log, events: spoken }).success).toBe(true);
    expect(SessionLogSchema.safeParse({ ...log, schemaVersion: 2, events: spoken }).success).toBe(false);
  });

  it('keeps v2 strict: a v2 log cannot carry a recording block', async () => {
    const log = await minimalLog();
    expect(SessionLogSchema.safeParse({ ...log, recording: { startT: 0, mimeType: 'video/webm' } }).success).toBe(false);
  });

  it('rejects a malformed recording block', async () => {
    for (const recording of [{ startT: -1, mimeType: 'video/mp4' }, { startT: 0, mimeType: '' }, { startT: 0 }, { startT: 0, mimeType: 'video/mp4', blob: 'x' }]) {
      expect(SessionLogSchema.safeParse(await v3({ recording })).success).toBe(false);
    }
  });

  it('gives the same invariant results for the same log as v2 and as v3', async () => {
    const two = (await minimalLog()) as unknown as SessionLog;
    const three = { ...two, schemaVersion: 3, recording: { startT: 0, mimeType: 'video/mp4' } } as SessionLog;
    expect(logInvariantProblems(three)).toEqual(logInvariantProblems(two));
  });
});

describe('session log schema v4 (v3 app, R-W10)', () => {
  async function v4(extra: Record<string, unknown> = {}) {
    return { ...(await minimalLog()), schemaVersion: 4, ...extra };
  }

  it('accepts a v4 log with and without a routine block, and keeps v3 fields', async () => {
    expect(SessionLogSchema.safeParse(await v4()).success).toBe(true);
    expect(SessionLogSchema.safeParse(await v4({ routine: { name: 'Seated knees', index: 2, count: 2 } })).success).toBe(true);
    expect(SessionLogSchema.safeParse(await v4({ recording: { startT: 1, mimeType: 'video/mp4' }, routine: { name: 'x', index: 1, count: 1 } })).success).toBe(true);
  });

  it('keeps v2 and v3 strict: neither can carry a routine block', async () => {
    const routine = { name: 'Shoulders', index: 1, count: 2 };
    expect(SessionLogSchema.safeParse({ ...(await minimalLog()), routine }).success).toBe(false);
    expect(SessionLogSchema.safeParse({ ...(await minimalLog()), schemaVersion: 3, routine }).success).toBe(false);
  });

  it('rejects a malformed routine block', async () => {
    for (const routine of [
      { name: '', index: 1, count: 1 },
      { name: 'x', index: 0, count: 1 },
      { name: 'x', index: 1.5, count: 2 },
      { name: 'x', index: 1, count: 13 },
      { name: 'x', index: 1 },
      { name: 'x', index: 1, count: 1, id: 'extra' },
    ]) {
      expect(SessionLogSchema.safeParse(await v4({ routine })).success, JSON.stringify(routine)).toBe(false);
    }
  });

  it('names a set beyond the routine\'s count as an invariant problem, and nothing else changes', async () => {
    const two = (await minimalLog()) as unknown as SessionLog;
    const ok = { ...two, schemaVersion: 4, routine: { name: 'x', index: 2, count: 2 } } as SessionLog;
    expect(logInvariantProblems(ok)).toEqual(logInvariantProblems(two));
    const bad = { ...ok, routine: { name: 'x', index: 3, count: 2 } } as SessionLog;
    expect(logInvariantProblems(bad)).toEqual([...logInvariantProblems(two), 'routine: set 3 of a routine of 2 sets']);
  });
});

describe('pose trace schema v1', () => {
  const frame = (t: number) => ({
    t,
    lm: Array(NUM_LANDMARKS * LM_STRIDE).fill(0.5),
    world: Array(NUM_LANDMARKS * WORLD_STRIDE).fill(0),
  });
  const trace = {
    schemaVersion: 1,
    model: { variant: 'lite', delegate: 'CPU' },
    video: { width: 640, height: 480 },
    frames: [frame(0), { t: 33, lm: null, world: null }],
  };

  it('accepts frames with and without a pose', () => {
    expect(PoseTraceSchema.safeParse(trace).success).toBe(true);
  });

  it('rejects a landmark array of the wrong length', () => {
    const bad = { ...trace, frames: [{ ...frame(0), lm: [0.5, 0.5] }] };
    expect(PoseTraceSchema.safeParse(bad).success).toBe(false);
  });

  it('rejects half a pose', () => {
    for (const half of [{ ...frame(0), world: null }, { ...frame(0), lm: null }]) {
      expect(PoseTraceSchema.safeParse({ ...trace, frames: [half] }).success).toBe(false);
    }
  });

  it('rejects timestamps that repeat or go backwards', () => {
    for (const ts of [[0, 33, 33], [0, 33, 20]]) {
      const frames = ts.map((t) => ({ t, lm: null, world: null }));
      expect(PoseTraceSchema.safeParse({ ...trace, frames }).success).toBe(false);
    }
  });
});

describe('pose trace schema v2 (M6)', () => {
  const frame = (t: number, luma?: number) => ({
    t,
    lm: Array(NUM_LANDMARKS * LM_STRIDE).fill(0.5),
    world: Array(NUM_LANDMARKS * WORLD_STRIDE).fill(0),
    ...(luma !== undefined ? { luma } : {}),
  });
  const trace = (version: number, frames: unknown[]) => ({
    schemaVersion: version,
    model: { variant: 'full', delegate: 'GPU' },
    video: { width: 640, height: 480 },
    frames,
  });

  it('accepts frames with and without brightness', () => {
    expect(PoseTraceSchema.safeParse(trace(2, [frame(0, 120), frame(33), { t: 66, lm: null, world: null, luma: 3 }])).success).toBe(true);
  });

  it('rejects brightness outside 0–255', () => {
    for (const luma of [-1, 256]) expect(PoseTraceSchema.safeParse(trace(2, [frame(0, luma)])).success).toBe(false);
  });

  it('keeps v1 strict: a v1 frame cannot carry brightness', () => {
    expect(PoseTraceSchema.safeParse(trace(1, [frame(0)])).success).toBe(true);
    expect(PoseTraceSchema.safeParse(trace(1, [frame(0, 120)])).success).toBe(false);
  });

  it('rejects an unknown version, half a pose and repeated timestamps in v2', () => {
    expect(PoseTraceSchema.safeParse(trace(3, [frame(0)])).success).toBe(false);
    expect(PoseTraceSchema.safeParse(trace(2, [{ ...frame(0), world: null }])).success).toBe(false);
    expect(PoseTraceSchema.safeParse(trace(2, [frame(0), frame(0)])).success).toBe(false);
  });
});
