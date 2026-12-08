// Loads TypeScript modules of the app (src/core, fixtures) into Node through Vite's module runner, so
// the offline scripts run exactly the code the browser runs (PLANS.md §2 principle 3, §7).

import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';

export const ROOT = fileURLToPath(new URL('../..', import.meta.url));

/**
 * Imports a module by its path relative to a source tree's root, e.g. 'src/core/session/replayLog.ts'.
 * `root` is this repository by default; `npm run equivalence` and `gen:golden` pass a checkout of the
 * frozen tag (scripts/lib/frozen-core.mjs) to run v1's core.
 */
export async function importTsFrom(root, relPath) {
  const { module } = await runnerImport(`/${relPath}`, { root, configFile: false, logLevel: 'silent' });
  return module;
}

/** Imports a module of this repository by its path relative to the root. */
export async function importTs(relPath) {
  return importTsFrom(ROOT, relPath);
}
