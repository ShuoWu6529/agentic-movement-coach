// Loads TypeScript modules of the app (src/core, fixtures) into Node through Vite's module runner, so
// the offline scripts run exactly the code the browser runs (PLANS.md §2 principle 3, §7).

import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';

export const ROOT = fileURLToPath(new URL('../..', import.meta.url));

/** Imports a module by its path relative to the repository root, e.g. 'src/core/session/replayLog.ts'. */
export async function importTs(relPath) {
  const { module } = await runnerImport(`/${relPath}`, { root: ROOT, configFile: false, logLevel: 'silent' });
  return module;
}
