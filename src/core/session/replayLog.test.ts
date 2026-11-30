// The offline replay's log (PLANS.md §7, M6): deterministic, valid, and the same set as replayTrace.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { extension, kneeTrace, SETTLE } from '../../../fixtures/synthetic/kneeTrace';
import { cycle, sitToStandTrace, STS_SETTLE } from '../../../fixtures/synthetic/sitToStandTrace';
import { configHash } from '../config/hash';
import type { TargetsConfig } from '../config/schema';
import { logInvariantProblems } from '../log/invariants';
import { SessionLogSchema } from '../log/schema';
import { replayTrace } from './replay';
import { REPLAY_USER_AGENT, replayToLog } from './replayLog';

const config: TargetsConfig = JSON.parse(readFileSync('public/config/targets.json', 'utf8'));
const app = { version: '0.0.0', gitSha: 'abc123def456' };
const knee = kneeTrace({ side: 'left', segments: [...SETTLE, ...extension(5, 3500), ...extension(25, 1500), { ms: 600, noPose: true }, { ms: 1500, flexion: 90 }] });

describe('replayToLog', async () => {
  const hash = await configHash(config);
  const opts = { config, configHash: hash, exercise: 'kneeExtension' as const, side: 'left' as const, app };

  it('gives the same bytes every time (M6 check)', () => {
    const a = replayToLog(knee, opts);
    const b = replayToLog(structuredClone(knee), opts);
    expect(a.ok && b.ok).toBe(true);
    expect(JSON.stringify(a.ok && a.log)).toBe(JSON.stringify(b.ok && b.log));
  });

  it('writes a valid log of the same set replayTrace runs, on the trace clock', () => {
    const r = replayToLog(knee, { ...opts, observerNote: 'dry run' });
    if (!r.ok) throw new Error(r.reason);
    expect(SessionLogSchema.safeParse(r.log).success).toBe(true);
    expect(logInvariantProblems(r.log)).toEqual([]);
    const direct = replayTrace(knee, { config, exercise: 'kneeExtension', side: 'left' }).session.result()!;
    expect(r.log.events).toEqual(direct.events);
    expect(r.log.frames).toEqual(direct.frames);
    expect(r.log).toMatchObject({
      app,
      config: { hash, value: config },
      exercise: 'kneeExtension',
      side: 'left',
      device: { userAgent: REPLAY_USER_AGENT, clock: 'trace', camera: { w: knee.video.width, h: knee.video.height, fps: 30 } },
      model: { variant: 'full', delegate: 'CPU' },
      observerNote: 'dry run',
    });
    // Replay has no display clock: shownAt is the confirmation frame (docs/definitions.md, Latency).
    for (const e of r.log.events) if (e.type === 'cue') expect(e.shownAt).toBe(e.confirmT);
  });

  it('leaves out the side for sit-to-stand and requires one for the other exercises', () => {
    const sts = sitToStandTrace({ segments: [...STS_SETTLE, ...cycle(), { ms: 1500, p: 0 }] });
    const ok = replayToLog(sts, { ...opts, exercise: 'sitToStand', side: null });
    expect(ok.ok && 'side' in ok.log).toBe(false);
    expect(replayToLog(sts, { ...opts, exercise: 'sitToStand', side: 'left' })).toMatchObject({ ok: false, kind: 'invalid' });
    expect(replayToLog(knee, { ...opts, side: null })).toMatchObject({ ok: false, kind: 'invalid', reason: expect.stringMatching(/side/) });
  });

  it('refuses a "lite" trace and reports a set that never started', () => {
    expect(replayToLog({ ...knee, model: { variant: 'lite', delegate: 'CPU' } }, opts)).toMatchObject({ ok: false, kind: 'invalid', reason: expect.stringMatching(/"full" model only/) });
    const empty = { ...knee, frames: knee.frames.map(({ t }) => ({ t, lm: null, world: null })) };
    expect(replayToLog(empty, opts)).toMatchObject({ ok: false, kind: 'notStarted', reason: expect.stringMatching(/did not start/) });
  });
});
