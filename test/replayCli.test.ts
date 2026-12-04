// scripts/replay.mjs (PLANS.md §7, M6): byte-identical logs from the same trace, dataset mode, and no
// guessing when the config is bad.

import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { extension, kneeTrace, SETTLE } from '../fixtures/synthetic/kneeTrace';
import { logInvariantProblems } from '../src/core/log/invariants';
import { SessionLogSchema } from '../src/core/log/schema';

const run = (args: string[]) => spawnSync(process.execPath, ['scripts/replay.mjs', ...args], { encoding: 'utf8' });

describe('replay CLI', () => {
  const dir = mkdtempSync(join(tmpdir(), 'replay-cli-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const tracePath = join(dir, 'trace.json');
  writeFileSync(tracePath, JSON.stringify(kneeTrace({ side: 'right', segments: [...SETTLE, ...extension(5, 3500), { ms: 1500, flexion: 90 }] })));

  it('writes byte-identical logs when run twice on one trace (M6 check)', () => {
    for (const out of ['a.json', 'b.json']) {
      const r = run([tracePath, '--exercise', 'kneeExtension', '--side', 'right', '--out', join(dir, out)]);
      expect(r.status, r.stderr).toBe(0);
    }
    const a = readFileSync(join(dir, 'a.json'));
    expect(a.equals(readFileSync(join(dir, 'b.json')))).toBe(true);
    const log = SessionLogSchema.parse(JSON.parse(a.toString()));
    expect(logInvariantProblems(log)).toEqual([]);
    expect(log.frames.at(-1)!.rep).toBe(1);
    expect(log.app.gitSha).toMatch(/^([0-9a-f]{12}(-dirty)?|unknown)$/);
  }, 30_000);

  it('replays a dataset split into log.json, and says why when a set never starts', () => {
    const ds = join(dir, 'ds');
    const good = join(ds, 'dev', 'v1');
    const blank = join(ds, 'dev', 'v2');
    for (const d of [good, blank]) mkdirSync(d, { recursive: true });
    writeFileSync(join(good, 'trace.json'), readFileSync(tracePath));
    writeFileSync(join(good, 'labels.json'), JSON.stringify({ exercise: 'kneeExtension', side: 'right' }));
    const empty = JSON.parse(readFileSync(tracePath, 'utf8'));
    empty.frames = empty.frames.map(({ t }: { t: number }) => ({ t, lm: null, world: null }));
    writeFileSync(join(blank, 'trace.json'), JSON.stringify(empty));
    writeFileSync(join(blank, 'labels.json'), JSON.stringify({ exercise: 'kneeExtension', side: 'right' }));

    const r = run(['--dataset', ds, '--split', 'dev']);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stderr).toMatch(/1 logs written, 1 without a log \(the set did not start\)/);
    expect(readFileSync(join(good, 'log.json')).equals(readFileSync(join(dir, 'a.json')))).toBe(true);
    expect(existsSync(join(blank, 'log.json'))).toBe(false);
    expect(readFileSync(join(blank, 'no-log.txt'), 'utf8')).toMatch(/did not start/);
  }, 30_000);

  it('does not turn input it cannot replay into a set that did not start (PR #24 review)', () => {
    const ds = join(dir, 'ds-invalid');
    const good = join(ds, 'dev', 'ok');
    const repeated = join(ds, 'dev', 'repeated-t');
    const wrongSide = join(ds, 'dev', 'no-side');
    for (const d of [good, repeated, wrongSide]) mkdirSync(d, { recursive: true });
    const trace = JSON.parse(readFileSync(tracePath, 'utf8'));
    writeFileSync(join(good, 'trace.json'), JSON.stringify(trace));
    writeFileSync(join(good, 'labels.json'), JSON.stringify({ exercise: 'kneeExtension', side: 'right' }));
    // Schema-invalid: a repeated frame time. A stale log from an earlier run must not survive either.
    writeFileSync(join(repeated, 'trace.json'), JSON.stringify({ ...trace, frames: [trace.frames[0], ...trace.frames] }));
    writeFileSync(join(repeated, 'labels.json'), JSON.stringify({ exercise: 'kneeExtension', side: 'right' }));
    writeFileSync(join(repeated, 'log.json'), '{}');
    writeFileSync(join(wrongSide, 'trace.json'), JSON.stringify(trace));
    writeFileSync(join(wrongSide, 'labels.json'), JSON.stringify({ exercise: 'kneeExtension' }));

    const r = run(['--dataset', ds, '--split', 'dev']);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/2 video\(s\) with input that cannot be replayed/);
    expect(r.stderr).toMatch(/dev\/repeated-t: not a pose trace: frames\.1\.t/);
    expect(r.stderr).toMatch(/dev\/no-side: kneeExtension needs a side/);
    expect(existsSync(join(good, 'log.json'))).toBe(true);
    for (const d of [repeated, wrongSide]) {
      expect(existsSync(join(d, 'log.json'))).toBe(false);
      expect(existsSync(join(d, 'no-log.txt'))).toBe(false);
    }
  }, 30_000);

  it('replays the test split only at the frozen commit, with the frozen config (R-E9, M7)', () => {
    const ds = join(dir, 'ds-test');
    const v = join(ds, 'test', 'v1');
    mkdirSync(v, { recursive: true });
    writeFileSync(join(v, 'trace.json'), readFileSync(tracePath));
    writeFileSync(join(v, 'labels.json'), JSON.stringify({ exercise: 'kneeExtension', side: 'right' }));
    const lockPath = join(dir, 'lock.json');
    const refused = (args: string[]) => {
      const r = run(['--dataset', ds, '--split', 'test', ...args]);
      expect(r.status).toBe(2);
      expect(existsSync(join(v, 'log.json'))).toBe(false);
      return r.stderr;
    };

    expect(refused(['--lock', join(dir, 'no-such-lock.json')])).toMatch(/the test split is replayed only after the freeze/);
    const sha = execFileSync(process.execPath, ['-e', "import('./scripts/lib/build-info.mjs').then(m => process.stdout.write(m.gitSha()))"], { encoding: 'utf8' });
    const lock = { schemaVersion: 1, configVersion: '1.0.0-frozen', configHash: 'f'.repeat(64), gitSha: 'ffffffffffff', tag: 'config-1.0.0-frozen' };
    writeFileSync(lockPath, JSON.stringify(lock));
    const msg = refused(['--lock', lockPath]);
    expect(msg).toMatch(sha.endsWith('-dirty') ? /uncommitted changes/ : /not the locked commit ffffffffffff/);
    expect(msg).toMatch(/is not the frozen config/);
  }, 30_000);

  it('stops on an invalid config instead of guessing (AC 15)', () => {
    const bad = join(dir, 'bad-config.json');
    const cfg = JSON.parse(readFileSync('public/config/targets.json', 'utf8'));
    cfg.exercises.kneeExtension.holdSeconds = -1;
    writeFileSync(bad, JSON.stringify(cfg));
    const r = run([tracePath, '--exercise', 'kneeExtension', '--side', 'right', '--config', bad]);
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/holdSeconds/);
    expect(r.stdout).toBe('');
  }, 30_000);

  it('records the same commit as the build', () => {
    const sha = execFileSync(process.execPath, ['-e', "import('./scripts/lib/build-info.mjs').then(m => process.stdout.write(m.gitSha()))"], { encoding: 'utf8' });
    const log = JSON.parse(readFileSync(join(dir, 'a.json'), 'utf8'));
    expect(log.app.gitSha).toBe(sha);
  });
});
