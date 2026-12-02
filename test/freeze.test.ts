// The threshold freeze (R-E9, PLANS.md §7, M7): the lock names a clean commit holding a frozen config,
// the check fails when the config drifts from the lock, and the tag must point at the locked commit.

import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { buildLock, freezeProblems, isFrozenVersion, lockShapeProblems, tagFor } from '../scripts/lib/freeze.mjs';

const HASH = 'a'.repeat(64);
const lock = { schemaVersion: 1 as const, configVersion: '1.0.0-frozen', configHash: HASH, gitSha: '0123456789ab', tag: 'config-1.0.0-frozen', frozenAt: '2026-12-02' };

describe('freeze lock rules', () => {
  it('knows a frozen version and its tag', () => {
    expect(isFrozenVersion('1.0.0-frozen')).toBe(true);
    expect(isFrozenVersion('0.4-dev')).toBe(false);
    expect(isFrozenVersion('1.0.0-frozen-2')).toBe(false);
    expect(tagFor('1.0.0-frozen')).toBe('config-1.0.0-frozen');
  });

  it('accepts a well-formed lock and names each fault of a bad one', () => {
    expect(lockShapeProblems(lock)).toEqual([]);
    expect(lockShapeProblems({ ...lock, gitSha: '0123456789ab-dirty' })).toEqual(['gitSha must be a clean 12-character commit']);
    expect(lockShapeProblems({ ...lock, tag: 'v1' })).toEqual(['tag "v1" should be "config-1.0.0-frozen"']);
    expect(lockShapeProblems({ ...lock, configVersion: '0.4-dev', tag: 'x' })[0]).toMatch(/not a frozen version/);
    expect(lockShapeProblems({ ...lock, extra: 1 })).toEqual(['unknown field "extra"']);
    expect(lockShapeProblems([])).toEqual(['the lock is not a JSON object']);
  });

  it('passes a development config with no lock, and refuses a frozen config without one', () => {
    expect(freezeProblems({ configVersion: '0.4-dev', hash: HASH, lock: null })).toEqual([]);
    expect(freezeProblems({ configVersion: '1.0.0-frozen', hash: HASH, lock: null })[0]).toMatch(/needs its lock/);
  });

  it('refuses a config that changed after the freeze (R-E9)', () => {
    expect(freezeProblems({ configVersion: '1.0.0-frozen', hash: HASH, lock })).toEqual([]);
    expect(freezeProblems({ configVersion: '1.0.0-frozen', hash: 'b'.repeat(64), lock })[0]).toMatch(/must not change after the freeze/);
    expect(freezeProblems({ configVersion: '1.0.1-frozen', hash: HASH, lock })[0]).toMatch(/differs from the locked 1.0.0-frozen/);
  });

  it('writes a lock only for a clean commit with a frozen config, and only once', () => {
    const args: Parameters<typeof buildLock>[0] = { configVersion: '1.0.0-frozen', hash: HASH, sha: '0123456789ab', existing: null, today: '2026-12-02' };
    expect(buildLock(args)).toEqual({ ok: true, lock });
    const refused = (over: Partial<typeof args>) => {
      const r = buildLock({ ...args, ...over });
      return r.ok ? [] : r.problems;
    };
    expect(refused({ sha: '0123456789ab-dirty' })[0]).toMatch(/uncommitted changes/);
    expect(refused({ sha: 'unknown' })[0]).toMatch(/no clean git commit/);
    expect(refused({ configVersion: '0.4-dev' })[0]).toMatch(/set it to a frozen version/);
    expect(refused({ existing: lock })[0]).toMatch(/already exists/);
  });
});

// The whole procedure in a throwaway repository: the files freeze.mjs needs, copied from this tree.
describe('freeze CLI', () => {
  const ROOT = process.cwd();
  const dir = mkdtempSync(join(tmpdir(), 'freeze-cli-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', '-c', 'tag.gpgSign=false', '-c', 'commit.gpgSign=false', ...args], { cwd: dir, encoding: 'utf8' }).trim();
  const freeze = (...args: string[]) => spawnSync(process.execPath, ['scripts/freeze.mjs', ...args], { cwd: dir, encoding: 'utf8' });
  const configPath = join(dir, 'public/config/targets.json');
  const setVersion = (v: string, patch?: (c: Record<string, unknown>) => void) => {
    const c = JSON.parse(readFileSync(configPath, 'utf8'));
    c.configVersion = v;
    patch?.(c);
    writeFileSync(configPath, `${JSON.stringify(c, null, 2)}\n`);
  };

  it('writes the lock for the tagged commit, then catches a later config edit', () => {
    for (const f of ['scripts/freeze.mjs', 'scripts/lib', 'src/core', 'public/config/targets.json', 'package.json', 'eval/schemas']) {
      mkdirSync(join(dir, f, '..'), { recursive: true });
      cpSync(join(ROOT, f), join(dir, f), { recursive: true });
    }
    symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'));
    writeFileSync(join(dir, '.gitignore'), 'node_modules\n');
    git('init', '-q');
    git('add', '.');
    git('commit', '-q', '-m', 'dev config');

    let r = freeze();
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toMatch(/not frozen yet/);
    r = freeze('--write');
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/set it to a frozen version/);

    setVersion('1.0.0-frozen');
    r = freeze('--write');
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/uncommitted changes/); // the frozen config must be committed first
    r = freeze();
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/needs its lock/);

    git('commit', '-q', '-am', 'freeze config');
    const sha = git('rev-parse', '--short=12', 'HEAD');
    r = freeze('--write');
    expect(r.status, r.stderr).toBe(0);
    const written = JSON.parse(readFileSync(join(dir, 'eval/freeze.lock.json'), 'utf8'));
    expect(written).toMatchObject({ schemaVersion: 1, configVersion: '1.0.0-frozen', gitSha: sha, tag: 'config-1.0.0-frozen' });
    expect(freeze('--write').status).toBe(1); // only once

    git('add', 'eval/freeze.lock.json');
    git('commit', '-q', '-m', 'freeze lock');
    r = freeze('--require-tag');
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/tag config-1.0.0-frozen is not in this clone/);
    git('tag', '-a', 'config-1.0.0-frozen', sha, '-m', 'frozen');
    r = freeze('--require-tag');
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toMatch(/matches the lock/);

    // A tag moved to another commit is caught.
    git('tag', '-f', '-a', 'config-1.0.0-frozen', 'HEAD', '-m', 'moved');
    r = freeze();
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/not the locked commit/);
    git('tag', '-f', '-a', 'config-1.0.0-frozen', sha, '-m', 'frozen');

    // A frozen threshold edited afterwards is caught, even with the version left alone (R-E9).
    setVersion('1.0.0-frozen', (c) => {
      (c.cues as { cooldownMs: number }).cooldownMs = 1500;
    });
    r = freeze();
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/must not change after the freeze/);
  }, 60_000);
});
