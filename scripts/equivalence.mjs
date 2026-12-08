#!/usr/bin/env node
// equivalence (SPEC §8.4 E-V1, AC 37; PLANS.md §13.4 V0): replays every allowed trace (PLANS.md §13.3)
// with v1's frozen core (the `config-1.0.0-frozen` tag, checked out into a temporary worktree) and with
// the current core, and compares attempts, repetition counts and cues per attempt. The only allowed
// differences in v2 are ones caused by the whole-body check starting or resuming a set at another frame;
// each is listed with its timing so its cause can be stated.
//
//   node scripts/equivalence.mjs [--ref config-1.0.0-frozen] [--data data] [--out data/v2-baseline]
//
// Writes, under OUT: <trace>/v1.json and <trace>/current.json (or *-no-log.txt when the set did not
// start), report.md and report.json. v1's logs are the v2 baseline. Exit status 0 when nothing differs.
// The test split is never read (SPEC G-3), and OUT must be git-ignored (C-4). Nothing touches the network.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { appVersion, gitSha } from './lib/build-info.mjs';
import { ROOT } from './lib/core.mjs';
import { compareReplays, equivalenceReport, findTraces, forbiddenReason, idToName } from './lib/equivalence.mjs';
import { checkFrozenCore, FROZEN_REF, withFrozenCore } from './lib/frozen-core.mjs';
import { treeReplayer } from './lib/replayer.mjs';

const USAGE = 'usage: equivalence [--ref REF] [--data DIR] [--out DIR]';

function fail(msg) {
  console.error(`equivalence: ${msg}`);
  process.exit(2);
}

/** OUT is replaced on each run, so it must be ours (empty, or holding a previous report.json) and git-ignored. */
function prepareOut(out) {
  const rel = relative(ROOT, out);
  if (!rel.startsWith('..') && rel !== '') {
    try {
      execFileSync('git', ['check-ignore', '-q', rel], { cwd: ROOT, stdio: 'ignore' });
    } catch {
      fail(`${rel} is not git-ignored; replayed logs of volunteer traces must stay out of git (C-4). Use a folder under data/.`);
    }
  }
  if (existsSync(out) && readdirSync(out).length && !existsSync(join(out, 'report.json'))) {
    fail(`${out} is not empty and holds no report.json from an earlier run; not replacing it`);
  }
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
}

function writeResult(dir, name, r) {
  if (r.ok) writeFileSync(join(dir, `${name}.json`), `${JSON.stringify(r.log)}\n`);
  else writeFileSync(join(dir, `${name}-no-log.txt`), `${r.kind}: ${r.reason}\n`);
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      ref: { type: 'string', default: FROZEN_REF },
      data: { type: 'string', default: join(ROOT, 'data') },
      out: { type: 'string', default: join(ROOT, 'data/v2-baseline') },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) return console.log(USAGE);
  if (positionals.length) fail(USAGE);
  const dataDir = resolve(values.data);
  const out = resolve(values.out);
  const outRel = relative(dataDir, out);
  if (!outRel.startsWith('..') && forbiddenReason(outRel)) fail(`--out: ${forbiddenReason(outRel)}`);

  const { items, skipped } = findTraces(dataDir);
  if (items.length === 0) fail(`no traces found in the allowed folders under ${dataDir} (ALLOWED_TRACE_DIRS in scripts/lib/equivalence.mjs)`);
  // The ref and the dependencies are checked before OUT is replaced, so a run that cannot replay with
  // v1 leaves the previous baseline in place.
  try {
    checkFrozenCore(values.ref);
  } catch (e) {
    fail(`${e.message}; ${relative(process.cwd(), out)} left as it was`);
  }
  prepareOut(out);

  const currentSha = gitSha(ROOT);
  const current = await treeReplayer(ROOT, { version: appVersion(), gitSha: currentSha });
  const report = await withFrozenCore(values.ref, async ({ root, ref, sha }) => {
    const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
    const v1 = await treeReplayer(root, { version, gitSha: sha.slice(0, 12) });
    const rows = [];
    for (const item of items) {
      const trace = JSON.parse(readFileSync(join(dataDir, item.trace), 'utf8'));
      const a = v1.replay(trace, item.exercise, item.side);
      const b = current.replay(trace, item.exercise, item.side);
      const dir = join(out, idToName(item.id));
      mkdirSync(dir, { recursive: true });
      writeResult(dir, 'v1', a);
      writeResult(dir, 'current', b);
      const row = compareReplays(item, a, b);
      rows.push(row);
      console.error(`equivalence: ${item.id}: ${row.invalid ? 'not replayable by either core' : row.differences.length ? `${row.differences.length} differences` : 'match'}`);
    }
    const configDiffers = v1.config.hash !== current.config.hash;
    const meta = { ref, v1Sha: sha.slice(0, 12), currentSha, v1Config: v1.config, currentConfig: current.config, configDiffers, skipped };
    return { meta, rows, text: equivalenceReport(rows, meta) };
  });

  writeFileSync(join(out, 'report.md'), report.text);
  writeFileSync(join(out, 'report.json'), `${JSON.stringify({ ...report.meta, rows: report.rows }, null, 2)}\n`);
  const failing = report.rows.filter((r) => r.differences.length).length;
  const ok = failing === 0 && !report.meta.configDiffers;
  console.log(report.text);
  console.error(`equivalence: ${ok ? 'PASS' : 'FAIL'}: ${report.rows.length} replays, ${failing} with differences; report in ${relative(process.cwd(), join(out, 'report.md'))}`);
  process.exit(ok ? 0 : 1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    await main();
  } catch (e) {
    fail(e.message);
  }
}
