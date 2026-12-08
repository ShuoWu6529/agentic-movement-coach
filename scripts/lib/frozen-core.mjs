// A checkout of v1's frozen code (the `config-1.0.0-frozen` tag, M7) for the v2 equivalence check and
// the golden synthetic results (PLANS.md §13.4 V0, SPEC E-V1). The tag is checked out into a temporary
// git worktree, its modules are loaded through the same Vite module runner as the current tree's
// (scripts/lib/core.mjs), and the worktree is removed afterwards.
//
// The worktree borrows this checkout's node_modules, so it refuses to run when a package that decides
// what the frozen core computes (CORE_LOCK_PACKAGES in scripts/lib/equivalence.mjs) is locked at another
// version than at the tag: v1's core would then run on other dependencies than the ones it was frozen
// with. Other lock changes, such as a new dev tool in v2, do not reach the core and are allowed.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT } from './core.mjs';
import { lockDifferences } from './equivalence.mjs';

export const FROZEN_REF = 'config-1.0.0-frozen';

const git = (args, opts = {}) => execFileSync('git', args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024, ...opts }).toString().trim();

/** The full commit a ref names, or throws with a hint when the tag is missing (a clone without tags). */
export function resolveRef(ref) {
  try {
    return git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]);
  } catch {
    throw new Error(`git ref ${ref} not found; fetch the tags first (git fetch --tags)`);
  }
}

/**
 * Checks that `ref` exists and that the frozen core can run on this checkout's dependencies, before
 * anything is written. Returns the full commit. Throws with the reason otherwise.
 */
export function checkFrozenCore(ref) {
  const sha = resolveRef(ref);
  let frozenLock;
  try {
    frozenLock = JSON.parse(git(['show', `${sha}:package-lock.json`]));
  } catch {
    throw new Error(`cannot read package-lock.json at ${ref}`);
  }
  const currentLock = JSON.parse(readFileSync(join(ROOT, 'package-lock.json'), 'utf8'));
  const diffs = lockDifferences(frozenLock, currentLock);
  if (diffs.length) throw new Error(`the frozen core would run on other dependencies than at ${ref} (${diffs.join('; ')})`);
  return sha;
}

/**
 * Checks out `ref` into a temporary worktree, calls `fn({ root, ref, sha })` and removes the worktree,
 * whether `fn` succeeds or throws. Returns what `fn` returns.
 */
export async function withFrozenCore(ref, fn) {
  const sha = checkFrozenCore(ref);
  const root = join(mkdtempSync(join(tmpdir(), 'coach-frozen-')), 'tree');
  git(['worktree', 'add', '--detach', '--quiet', root, sha]);
  try {
    symlinkSync(join(ROOT, 'node_modules'), join(root, 'node_modules'), 'dir');
    return await fn({ root, ref, sha });
  } finally {
    try {
      git(['worktree', 'remove', '--force', root]);
    } catch {
      rmSync(root, { recursive: true, force: true });
      git(['worktree', 'prune']);
    }
    rmSync(join(root, '..'), { recursive: true, force: true });
  }
}
