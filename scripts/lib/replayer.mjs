// A trace-to-session-log replayer bound to one source tree (this checkout, or the frozen tag's worktree
// from scripts/lib/frozen-core.mjs), with that tree's own config. Used by `npm run equivalence` and
// `npm run gen:golden`, so v1 and the current code replay a trace through the same entry point,
// `replayToLog` (src/core/session/replayLog.ts), that `npm run replay` uses.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { importTsFrom } from './core.mjs';

/** Loads `root`'s core and `root`/public/config/targets.json. `app` is recorded in each log. */
export async function treeReplayer(root, app) {
  const [{ replayToLog }, { PoseTraceSchema }, { parseConfig }, { configHash }] = await Promise.all([
    importTsFrom(root, 'src/core/session/replayLog.ts'),
    importTsFrom(root, 'src/core/trace/schema.ts'),
    importTsFrom(root, 'src/core/config/load.ts'),
    importTsFrom(root, 'src/core/config/hash.ts'),
  ]);
  const parsed = parseConfig(JSON.parse(readFileSync(join(root, 'public/config/targets.json'), 'utf8')));
  // A missing or invalid config stops here: nothing is guessed (AC 15).
  if (!parsed.ok) throw new Error(`config in ${root} is invalid: ${parsed.problems.join('; ')}`);
  const config = parsed.config;
  const hash = await configHash(config);

  /** Replays a parsed trace JSON; returns replayToLog's result, or an `invalid` result for a bad trace. */
  const replay = (traceJson, exercise, side) => {
    const r = PoseTraceSchema.safeParse(traceJson);
    if (!r.success) {
      const issues = r.error.issues.slice(0, 3).map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`).join('; ');
      return { ok: false, kind: 'invalid', reason: `not a pose trace: ${issues}` };
    }
    return replayToLog(r.data, { config, configHash: hash, exercise, side, app });
  };
  return { replay, config: { version: config.configVersion, hash } };
}
