#!/usr/bin/env node
// replay (PLANS.md §7): runs a pose trace through the app's core in Node and writes a session log.
// Deterministic: the same trace, config and commit always give a byte-identical log. Frame `t` is the
// trace's, which for an extracted video is the video's media time, so the log lines up with the
// therapist's labels. Start and Resume are pressed as soon as they are offered.
//
//   node scripts/replay.mjs TRACE --exercise kneeExtension --side left [--config FILE] [--out LOG] [--note TEXT]
//   node scripts/replay.mjs TRACE --labels labels.json [--out LOG]       exercise and side from the label file
//   node scripts/replay.mjs --dataset DIR --split dev|test [--config FILE] [--lock FILE]
//       replays DIR/<split>/<videoId>/trace.json into log.json next to it, for every video with labels.
//       The test split is refused unless the freeze lock (default eval/freeze.lock.json) names this clean
//       commit and config, so test logs exist only after the freeze, at the frozen commit (R-E9, M7).
//       When the set does not start, writes no-log.txt with the reason instead (score.py reports it).
//       Input that cannot be replayed (an invalid trace, a "lite" trace, a wrong exercise or side) is not a
//       result: nothing is written for that video, and replay exits with status 1 after the others.
//
// Nothing here touches the network; traces and logs stay on this computer (C-2, C-4).

import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { appVersion, gitSha } from './lib/build-info.mjs';
import { importTs, ROOT } from './lib/core.mjs';
import { LOCK_PATH, testReplayProblems } from './lib/freeze.mjs';

const USAGE = `usage:
  replay TRACE (--exercise ID [--side left|right] | --labels FILE) [--config FILE] [--out FILE] [--note TEXT]
  replay --dataset DIR --split dev|test [--config FILE] [--lock FILE]`;

function fail(msg) {
  console.error(`replay: ${msg}`);
  process.exit(2);
}

function readJson(path, what) {
  let text;
  try {
    text = readFileSync(path, 'utf8');
  } catch (e) {
    fail(`cannot read ${what} ${path}: ${e.message}`);
  }
  try {
    return JSON.parse(text);
  } catch (e) {
    fail(`${what} ${path} is not valid JSON: ${e.message}`);
  }
}

const issueText = (issues) => issues.slice(0, 5).map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`).join('; ');

export async function loadReplay({ configPath }) {
  const [{ replayToLog }, { PoseTraceSchema }, { parseConfig }, { configHash }, { BUILT_EXERCISE_IDS }] = await Promise.all([
    importTs('src/core/session/replayLog.ts'),
    importTs('src/core/trace/schema.ts'),
    importTs('src/core/config/load.ts'),
    importTs('src/core/config/hash.ts'),
    importTs('src/core/types.ts'),
  ]);
  const raw = readJson(configPath, 'config');
  const parsed = parseConfig(raw);
  // A missing or invalid config stops here: nothing is guessed (AC 15).
  if (!parsed.ok) fail(`config ${configPath} is invalid: ${parsed.problems.join('; ')}`);
  const config = parsed.config;
  const hash = await configHash(config);
  const app = { version: appVersion(), gitSha: gitSha(ROOT) };

  const replayFile = (tracePath, { exercise, side, observerNote = '' }) => {
    if (!BUILT_EXERCISE_IDS.includes(exercise)) return { ok: false, kind: 'invalid', reason: `unknown exercise "${exercise}" (one of ${BUILT_EXERCISE_IDS.join(', ')})` };
    const r = PoseTraceSchema.safeParse(readJson(tracePath, 'trace'));
    if (!r.success) return { ok: false, kind: 'invalid', reason: `not a pose trace: ${issueText(r.error.issues)}` };
    const out = replayToLog(r.data, { config, configHash: hash, exercise, side: side ?? null, app, observerNote });
    return out.ok ? { ok: true, text: `${JSON.stringify(out.log)}\n`, log: out.log } : out;
  };
  return Object.assign(replayFile, { configHash: hash, gitSha: app.gitSha });
}

function labelsTarget(labelsPath) {
  const labels = readJson(labelsPath, 'labels');
  if (typeof labels.exercise !== 'string') fail(`labels ${labelsPath} have no exercise`);
  return { exercise: labels.exercise, side: labels.side ?? null, labels };
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      exercise: { type: 'string' },
      side: { type: 'string' },
      labels: { type: 'string' },
      config: { type: 'string', default: join(ROOT, 'public/config/targets.json') },
      out: { type: 'string' },
      note: { type: 'string', default: '' },
      dataset: { type: 'string' },
      split: { type: 'string' },
      lock: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) {
    console.log(USAGE);
    return;
  }
  const replayFile = await loadReplay({ configPath: resolve(values.config) });

  if (values.dataset) {
    if (positionals.length) fail(`--dataset takes no trace argument\n${USAGE}`);
    if (values.split !== 'dev' && values.split !== 'test') fail(`--dataset needs --split dev or --split test\n${USAGE}`);
    const dir = join(resolve(values.dataset), values.split);
    if (!existsSync(dir)) fail(`no ${values.split} folder in ${values.dataset}`);
    if (values.split === 'test') {
      const lockPath = resolve(values.lock ?? join(ROOT, LOCK_PATH));
      const lock = existsSync(lockPath) ? readJson(lockPath, 'freeze lock') : null;
      const problems = testReplayProblems({ lock, sha: replayFile.gitSha, hash: replayFile.configHash });
      if (problems.length) fail(`refused to replay the test split:\n  ${problems.join('\n  ')}`);
    }
    let written = 0;
    let noLog = 0;
    const invalid = [];
    for (const videoId of readdirSync(dir).sort()) {
      const folder = join(dir, videoId);
      const labelsPath = join(folder, 'labels.json');
      const tracePath = join(folder, 'trace.json');
      if (!existsSync(labelsPath)) continue;
      if (!existsSync(tracePath)) fail(`${folder}: labels.json but no trace.json (run extract first)`);
      const { exercise, side } = labelsTarget(labelsPath);
      const r = replayFile(tracePath, { exercise, side });
      rmSync(join(folder, 'log.json'), { force: true });
      rmSync(join(folder, 'no-log.txt'), { force: true });
      if (r.ok) {
        writeFileSync(join(folder, 'log.json'), r.text);
        written++;
      } else if (r.kind === 'notStarted') {
        writeFileSync(join(folder, 'no-log.txt'), `${r.reason}\n`);
        console.error(`replay: ${values.split}/${videoId}: no log: ${r.reason}`);
        noLog++;
      } else {
        // Bad input is not a result: leave neither file, so score.py refuses this video until it is fixed.
        invalid.push(`${values.split}/${videoId}: ${r.reason}`);
      }
    }
    console.error(`replay: ${values.split}: ${written} logs written, ${noLog} without a log (the set did not start)`);
    if (invalid.length) {
      console.error(`replay: ${invalid.length} video(s) with input that cannot be replayed; nothing written for them:`);
      for (const line of invalid) console.error(`  ${line}`);
      process.exit(1);
    }
    return;
  }

  if (positionals.length !== 1) fail(USAGE);
  let { exercise, side } = values;
  if (values.labels) {
    const t = labelsTarget(resolve(values.labels));
    if ((exercise && exercise !== t.exercise) || (side && side !== t.side)) fail('--exercise or --side disagrees with the label file');
    ({ exercise, side } = t);
  }
  if (!exercise) fail(`give --exercise or --labels\n${USAGE}`);
  if (side !== undefined && side !== null && side !== 'left' && side !== 'right') fail('--side must be left or right');
  const r = replayFile(resolve(positionals[0]), { exercise, side: side ?? null, observerNote: values.note });
  if (!r.ok) fail(r.reason);
  if (values.out) writeFileSync(resolve(values.out), r.text);
  else process.stdout.write(r.text);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main();
}
