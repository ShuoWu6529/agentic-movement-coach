// The v2 equivalence check's pure parts (scripts/lib/equivalence.mjs; SPEC E-V1, PLANS.md §13.4 V0):
// which traces are replayed, the summary both cores are reduced to, and what counts as a difference.

import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { extension, kneeTrace, SETTLE } from '../fixtures/synthetic/kneeTrace';
import {
  compareReplays,
  CORE_LOCK_PACKAGES,
  compareSummaries,
  equivalenceReport,
  findTraces,
  forbiddenReason,
  idToName,
  lockDifferences,
  logsIdentical,
  movementSummary,
  type SummaryAttempt,
} from '../scripts/lib/equivalence.mjs';
import { configHash } from '../src/core/config/hash';
import type { TargetsConfig } from '../src/core/config/schema';
import type { SessionLog } from '../src/core/log/schema';
import { replayToLog } from '../src/core/session/replayLog';

const config: TargetsConfig = JSON.parse(readFileSync('public/config/targets.json', 'utf8'));

async function kneeLog(): Promise<SessionLog> {
  const trace = kneeTrace({ side: 'left', segments: [...SETTLE, ...extension(5, 3500), ...extension(25, 1500), { ms: 1500, flexion: 90 }] });
  const r = replayToLog(trace, { config, configHash: await configHash(config), exercise: 'kneeExtension', side: 'left', app: { version: '0', gitSha: 'a' } });
  if (!r.ok) throw new Error(r.reason);
  return r.log;
}

describe('which traces are replayed', () => {
  const fakeTrace = { schemaVersion: 2, model: { variant: 'full', delegate: 'CPU' }, video: { width: 640, height: 480 }, frames: [] };
  const put = (root: string, rel: string, value: unknown) => {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), JSON.stringify(value));
  };

  it('never reads the test split', () => {
    expect(forbiddenReason('eval/test/kneeExtension-S01-left-standard-bright-02/trace.json')).toMatch(/G-3/);
    expect(forbiddenReason('test-frames/x/frame.json')).toMatch(/G-3/);
    expect(forbiddenReason('eval/dev/x/trace.json')).toBeNull();
    expect(forbiddenReason('eval/testing/x.json')).toBeNull();
  });

  it('finds exercise and side from labels, the file name or the session logs beside a trace', () => {
    const root = mkdtempSync(join(tmpdir(), 'equivalence-'));
    put(root, 'eval/dev/take-a/trace.json', fakeTrace);
    put(root, 'eval/dev/take-a/labels.json', { exercise: 'sitToStand' });
    put(root, 'eval/test/take-b/trace.json', fakeTrace);
    put(root, 'eval/test/take-b/labels.json', { exercise: 'kneeExtension', side: 'left' });
    put(root, 'test-frames/take-b/trace.json', fakeTrace);
    put(root, 'live-traces/trace-shoulder-raise-right-2026-12-07T20-36-12.json', fakeTrace);
    put(root, 'm6-clip/trace.json', fakeTrace);
    put(root, 'm6-clip/replay-left.json', { exercise: 'shoulderRaise', side: 'left', events: [] });
    put(root, 'm6-clip/replay-right.json', { exercise: 'shoulderRaise', side: 'right', events: [] });
    put(root, 'm7-compare-live/x/trace.json', fakeTrace);
    put(root, 'm7-compare-live/x/notes.json', { hello: 1 });

    const { items, skipped } = findTraces(root);
    expect(items.map((i) => [i.id, i.source])).toEqual([
      ['eval/dev/take-a/trace:sitToStand', 'labels'],
      ['live-traces/trace-shoulder-raise-right-2026-12-07T20-36-12:shoulderRaise-right', 'file name'],
      ['m6-clip/trace:shoulderRaise-left', 'session log'],
      ['m6-clip/trace:shoulderRaise-right', 'session log'],
    ]);
    expect(items[0]!.side).toBeNull();
    expect(skipped).toEqual([{ trace: 'm7-compare-live/x/trace.json', reason: expect.stringMatching(/exercise/) }]);
    expect(items.some((i) => i.trace.includes('test'))).toBe(false);
    expect(idToName(items[2]!.id)).toBe('m6-clip__trace__shoulderRaise-left');
  });
});

describe('what counts as a difference', async () => {
  const log = await kneeLog();

  it('summarizes attempts with their cues, and the count', () => {
    const s = movementSummary(log);
    expect(s).toEqual({
      started: true,
      reps: 1,
      attempts: [
        { index: 0, counted: true, issues: [], cues: ['KE-HOLD-DONE'] },
        { index: 1, counted: false, issues: ['insufficient_range'], cues: ['KE-RANGE-LOW'] },
      ],
      otherCues: [],
    });
    expect(movementSummary(null)).toEqual({ started: false, reps: 0, attempts: [], otherCues: [] });
  });

  it('a log matches itself, and only the app commit and log version may differ for logs to be identical', () => {
    const other = structuredClone(log);
    other.app.gitSha = 'b';
    other.schemaVersion = log.schemaVersion === 2 ? 3 : 2;
    expect(compareSummaries(movementSummary(log), movementSummary(other))).toEqual([]);
    expect(logsIdentical(log, other)).toBe(true);
    other.frames[0]!.t += 1;
    expect(logsIdentical(log, other)).toBe(false);
  });

  it('reports a changed count, a cue moved to another attempt, an extra attempt and a set that did not start', () => {
    const a = movementSummary(log);
    const b = structuredClone(a);
    b.reps = 2;
    const [first, second] = b.attempts as [SummaryAttempt, SummaryAttempt];
    second.counted = true;
    second.cues = [];
    first.cues.push('KE-RANGE-LOW');
    b.attempts.push({ index: 2, counted: false, issues: [], cues: [] });
    const d = compareSummaries(a, b);
    expect(d).toEqual([
      'repetitions: v1 1, current 2',
      'attempts: v1 2, current 3',
      'attempt 0: cues v1 KE-HOLD-DONE, current KE-HOLD-DONE, KE-RANGE-LOW',
      'attempt 1: counted v1 false, current true',
      'attempt 1: cues v1 KE-RANGE-LOW, current none',
      'attempt 2: only in current',
    ]);
    expect(compareSummaries(a, movementSummary(null))).toEqual(['set started: v1 yes, current no']);
  });

  it('lists a later start as timing, not as a difference, when attempts and cues still match', () => {
    const later = structuredClone(log);
    for (const e of later.events) if (e.type === 'phase' && e.phase === 'active') e.t += 500;
    const row = compareReplays({ id: 'x:kneeExtension-left', trace: 'x.json', exercise: 'kneeExtension', side: 'left', source: 'labels' }, { ok: true, log }, { ok: true, log: later });
    expect(row.differences).toEqual([]);
    expect(row.identical).toBe(false);
    expect(row.timing).toEqual([expect.stringMatching(/^set start: v1 \d+\.\d\d s, current \d+\.\d\d s$/)]);
  });

  it('fails when only one core can replay the trace, and not when neither can', () => {
    const item = { id: 'x:sitToStand', trace: 'x.json', exercise: 'sitToStand', side: null, source: 'labels' } as const;
    const bad = { ok: false, kind: 'invalid', reason: 'a lite trace' } as const;
    expect(compareReplays(item, bad, { ok: true, log }).differences).toEqual(['v1 could not replay the trace: a lite trace']);
    const both = compareReplays(item, bad, bad);
    expect(both.differences).toEqual([]);
    expect(both.invalid).toBe('a lite trace');
  });

  it('writes PASS only with no differences and the same config', () => {
    const item = { id: 'x:kneeExtension-left', trace: 'x.json', exercise: 'kneeExtension', side: 'left', source: 'labels' } as const;
    const meta = { ref: 'config-1.0.0-frozen', v1Sha: 'aaa', currentSha: 'bbb', v1Config: { version: '1', hash: 'h'.repeat(64) }, currentConfig: { version: '1', hash: 'h'.repeat(64) }, configDiffers: false };
    const pass = equivalenceReport([compareReplays(item, { ok: true, log }, { ok: true, log })], meta);
    expect(pass).toMatch(/\*\*PASS\*\*: 1 replays, 0 with differences/);
    expect(pass).toMatch(/\| `x.json` \| kneeExtension left \| labels \| 1 reps, 2 att, 2 cues \| 1 reps, 2 att, 2 cues \| match \| yes \|/);
    expect(equivalenceReport([compareReplays(item, { ok: true, log }, { ok: false, kind: 'notStarted', reason: 'no' })], meta)).toMatch(/\*\*FAIL\*\*/);
    expect(equivalenceReport([], { ...meta, configDiffers: true })).toMatch(/\*\*FAIL\*\*/);
  });
});

describe('which dependency changes stop the frozen core', () => {
  const lock = (pkgs: Record<string, string>) => ({
    packages: Object.fromEntries(Object.entries(pkgs).map(([name, version]) => [`node_modules/${name}`, { version, integrity: `sha512-${name}-${version}` }])),
  });
  const frozen = lock({ zod: '4.6.7', vite: '8.3.8', rolldown: '1.2.19', vitest: '5.1.1' });

  it('allows a new dev tool or another tool version, which the core does not load', () => {
    expect(lockDifferences(frozen, lock({ zod: '4.6.7', vite: '8.3.8', rolldown: '1.2.19', vitest: '5.2.0', '@axe-core/playwright': '4.10.0' }))).toEqual([]);
  });

  it('refuses another zod, vite or rolldown, a changed integrity, or a missing entry', () => {
    expect(lockDifferences(frozen, lock({ zod: '4.7.0', vite: '8.3.8', rolldown: '1.2.19' }))).toEqual(['zod: 4.6.7 at the tag, 4.7.0 now']);
    expect(lockDifferences(frozen, lock({ zod: '4.6.7', vite: '8.4.0', rolldown: '1.3.0' }))).toEqual(['vite: 8.3.8 at the tag, 8.4.0 now', 'rolldown: 1.2.19 at the tag, 1.3.0 now']);
    const tampered = lock({ zod: '4.6.7', vite: '8.3.8', rolldown: '1.2.19' });
    tampered.packages['node_modules/zod']!.integrity = 'sha512-other';
    expect(lockDifferences(frozen, tampered)).toEqual(['zod 4.6.7: integrity differs']);
    expect(lockDifferences(frozen, lock({ vite: '8.3.8', rolldown: '1.2.19' }))).toEqual(['zod: 4.6.7 at the tag, not locked now']);
  });

  it('guards the core\'s one runtime dependency and its loader', () => {
    expect(CORE_LOCK_PACKAGES).toEqual(['zod', 'vite', 'rolldown']);
  });
});
