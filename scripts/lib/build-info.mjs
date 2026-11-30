// The app version and git commit recorded in every session log (PLANS.md §5, §7), shared by the Vite
// build and the offline `replay` script, so a replayed log names its code the same way a live one does.
// A tree with uncommitted changes to tracked files is marked "-dirty", so it can't pass for a clean
// commit (and so never matches the freeze lock).

import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

export function gitSha(cwd = process.cwd()) {
  try {
    const sha = execSync('git rev-parse --short=12 HEAD', { cwd, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    let dirty = false;
    try {
      execSync('git diff --quiet HEAD --', { cwd, stdio: 'ignore' });
    } catch {
      dirty = true;
    }
    return dirty ? `${sha}-dirty` : sha;
  } catch {
    return 'unknown';
  }
}

export function appVersion() {
  return JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version;
}
