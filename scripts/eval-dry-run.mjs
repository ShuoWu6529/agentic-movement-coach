#!/usr/bin/env node
// The M6 dry run (PLANS.md §8 M6 exit): builds a synthetic evaluation dataset with known answers, then
// runs the real pipeline on it: replay → validate_dataset.py → score.py for the dev and test splits.
// No real people: every trace comes from the generators in fixtures/synthetic/, and the "therapist"
// labels, manual counts and goniometer readings are written from the generators' own movement plan
// (ground truth by construction), never from the app's output. A few labels disagree with the app on
// purpose, so precision, recall and the count share are not trivially 100%.
//
//   node scripts/eval-dry-run.mjs [--out DIR] [--python PYTHON]
//
// Writes the dataset to DIR/dataset/ and the tables to DIR/tables-{dev,test}.md (JSON next to them).
//
// The test split is scored against a freeze lock written for this run (config hash and commit). A tree
// with uncommitted changes has no commit to lock to, so its test split is refused, as it must be; the
// dry run then shows that refusal instead of the test tables. Exit status 0 when every step behaved as
// expected.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { gitSha } from './lib/build-info.mjs';
import { importTs, ROOT } from './lib/core.mjs';
import { loadReplay } from './replay.mjs';

const CONFIG = join(ROOT, 'public/config/targets.json');

/**
 * A movement plan: filler segments, and movements with what a therapist would record for them.
 * `issues`: labeled issue categories; `rep`: whether a manual count counts it; `ref`: goniometer readings
 * taken `at` ms into the movement, as the true angle plus a reading offset.
 */
const move = (segments, { issues = [], rep = false, refs = [] } = {}) => ({ segments, issues, rep, refs });
const pause = (segments) => ({ segments });

async function generators() {
  const [k, s, r] = await Promise.all([
    importTs('fixtures/synthetic/kneeTrace.ts'),
    importTs('fixtures/synthetic/sitToStandTrace.ts'),
    importTs('fixtures/synthetic/shoulderRaiseTrace.ts'),
  ]);
  const ext = (peak, holdMs) => k.extension(peak, holdMs);
  // The knee reading is taken 1 s into the hold (lift 1.2 s); the shoulder one in the middle of the hold.
  const kneeRef = (deg, offset) => ({ at: 2200, joint: 'kneeFlexion', deg: deg + offset });
  const srRef = (deg, offset) => ({ at: 1450, joint: 'shoulderElevation', deg: deg + offset });
  const leanRef = (deg, offset) => ({ at: 1450, joint: 'trunkLean', deg: deg + offset });
  return {
    kneeExtension: {
      side: 'left',
      trace: (segments, seed) => k.kneeTrace({ side: 'left', segments, seed }),
      settle: k.SETTLE,
      sets: {
        // Agrees except: 18° is cued as short of the target but the therapist accepted it (a false positive),
        // and 12° is inside the target band but the therapist wanted it straighter (a false negative).
        dev: [
          move(ext(5, 3500), { rep: true, refs: [kneeRef(5, 0.5)] }),
          move(ext(25, 1500), { issues: ['insufficient_range'], refs: [kneeRef(25, -0.5)] }),
          move(ext(5, 1500), { issues: ['hold_break'] }),
          move(ext(18, 3500)),
          move(ext(12, 3500), { rep: true, issues: ['insufficient_range'], refs: [kneeRef(12, 1)] }),
        ],
        testA: [
          move(ext(5, 3500), { rep: true, refs: [kneeRef(5, -1)] }),
          move(ext(25, 1500), { issues: ['insufficient_range'], refs: [kneeRef(25, 0.5)] }),
          move(ext(5, 3500), { rep: true }),
        ],
        // The camera is covered for 0.8 s in the middle of a good hold: the person completed it, so the
        // manual count has it, but the app discards it and pauses (a count error and a tracking failure;
        // the reading taken while covered has no reliable frame).
        testB: [
          move(ext(5, 3500), { rep: true, refs: [kneeRef(5, 0.5)] }),
          move(
            [{ ms: 1200, from: 90, to: 5 }, { ms: 1500, flexion: 5 }, { ms: 800, noPose: true, flexion: 5 }, { ms: 2000, flexion: 5 }, { ms: 1200, from: 5, to: 90 }],
            { rep: true, refs: [{ at: 3000, joint: 'kneeFlexion', deg: 5 }] },
          ),
          pause([{ ms: 5000, flexion: 90 }]),
          move(ext(25, 1500), { issues: ['insufficient_range'] }),
        ],
      },
    },
    sitToStand: {
      side: null,
      trace: (segments, seed) => s.sitToStandTrace({ segments, seed }),
      settle: s.STS_SETTLE,
      sets: {
        dev: [
          move(s.cycle(), { rep: true }),
          move(s.cycle({ up: 1000 }), { rep: true, issues: ['too_fast'] }),
          move(s.cycle({ peak: 0.6 })), // a partial rise: an attempt, not a repetition
          move(s.cycle(), { rep: true }),
        ],
        testA: [
          move(s.cycle(), { rep: true }),
          move(s.cycle({ down: 1500 }), { rep: true, issues: ['too_fast'] }),
          move(s.cycle(), { rep: true }),
        ],
        // The therapist saw the first rise as too fast; the app timed it within range (a false negative).
        testB: [
          move(s.cycle(), { rep: true, issues: ['too_fast'] }),
          move(s.cycle({ up: 6000 }), { rep: true, issues: ['too_slow'] }),
        ],
      },
    },
    shoulderRaise: {
      side: 'right',
      trace: (segments, seed) => r.shoulderRaiseTrace({ side: 'right', segments, seed }),
      settle: r.SR_SETTLE,
      sets: {
        // 85° reaches the counting threshold (90° − 10°) but the therapist wanted more (a false negative).
        dev: [
          move(r.raise(95), { rep: true, refs: [srRef(95, 0.5)] }),
          move(r.raise(60), { issues: ['insufficient_range'], refs: [srRef(60, -1)] }),
          move(r.raise(95, { lean: 15 }), { rep: true, issues: ['trunk_lean'], refs: [leanRef(15, 0.5)] }),
          move(r.raise(85), { rep: true, issues: ['insufficient_range'] }),
        ],
        testA: [
          move(r.raise(95), { rep: true, refs: [srRef(95, -0.5)] }),
          move(r.raise(95, { lean: 15 }), { rep: true, issues: ['trunk_lean'], refs: [leanRef(15, -1)] }),
          move(r.raise(60), { issues: ['insufficient_range'], refs: [srRef(60, 0.5)] }),
        ],
        // A 12° lean the therapist judged acceptable is cued (a false positive).
        testB: [
          move(r.raise(95), { rep: true, refs: [srRef(95, 1)] }),
          move(r.raise(95, { lean: 12 }), { rep: true }),
          move(r.raise(40), { issues: ['insufficient_range'] }),
        ],
      },
    },
  };
}

/** Segments, labeled attempts, manual count and readings of one set. Attempts span the movement, rest excluded. */
function layout(settle, plan) {
  const segments = [...settle];
  let t = settle.reduce((a, s) => a + s.ms, 0);
  const attempts = [];
  const readings = [];
  let manual = 0;
  for (const item of plan) {
    const start = t;
    const span = item.segments.reduce((a, s) => a + s.ms, 0);
    // The generators end each movement with a rest at the starting pose, which is not part of the attempt.
    const last = item.segments.at(-1);
    const rest = item.issues && last && !('from' in last) && !('noPose' in last) && item.segments.length > 1 ? last.ms : 0;
    segments.push(...item.segments);
    t += span;
    if (!item.issues) continue;
    attempts.push({ tStart: start, tEnd: start + span - rest, issues: item.issues });
    if (item.rep) manual++;
    for (const ref of item.refs) readings.push({ tVideo: start + ref.at, joint: ref.joint, deg: Math.round(ref.deg * 10) / 10, method: 'goniometer' });
  }
  segments.push({ ...settle[0], ms: 1500 });
  return { segments, attempts, readings, manual };
}

export async function buildDryRun(out) {
  const gen = await generators();
  const subjects = { testA: ['synthetic-a', 'synthetic-consent-a'], dev: ['synthetic-a', 'synthetic-consent-a'], testB: ['synthetic-b', 'synthetic-consent-b'] };
  const conditions = { dev: ['bright', 'standard'], testA: ['bright', 'standard'], testB: ['dim', 'alternate'] };
  mkdirSync(out, { recursive: true });
  writeFileSync(
    join(out, 'dataset.json'),
    JSON.stringify({
      schemaVersion: 1,
      synthetic: true,
      consents: [
        { consentId: 'synthetic-consent-a', subjectId: 'synthetic-a' },
        { consentId: 'synthetic-consent-b', subjectId: 'synthetic-b' },
      ],
    }, null, 2),
  );
  let seed = 11;
  for (const [exercise, g] of Object.entries(gen)) {
    for (const [set, plan] of Object.entries(g.sets)) {
      const split = set === 'dev' ? 'dev' : 'test';
      const videoId = `${exercise}-${set}`;
      const folder = join(out, split, videoId);
      mkdirSync(folder, { recursive: true });
      const { segments, attempts, readings, manual } = layout(g.settle, plan);
      writeFileSync(join(folder, 'trace.json'), JSON.stringify(g.trace(segments, seed++)));
      const [subjectId, consentId] = subjects[set];
      const [lighting, cameraPosition] = conditions[set];
      writeFileSync(
        join(folder, 'labels.json'),
        JSON.stringify({
          schemaVersion: 1, videoId, subjectId, consentId, split, exercise,
          ...(g.side ? { side: g.side } : {}),
          lighting, cameraPosition, manualRepCount: manual, referenceAngles: readings,
          therapistAttempts: attempts.map((a, index) => ({ index, ...a })),
          assessedBy: 'synthetic',
          notes: 'Synthetic: generated by scripts/eval-dry-run.mjs, no real person.',
        }, null, 2),
      );
    }
  }
}

export async function replayDataset(out) {
  const replayFile = await loadReplay({ configPath: CONFIG });
  const { readdirSync, readFileSync, rmSync } = await import('node:fs');
  for (const split of ['dev', 'test']) {
    for (const videoId of readdirSync(join(out, split)).sort()) {
      const folder = join(out, split, videoId);
      const labels = JSON.parse(readFileSync(join(folder, 'labels.json'), 'utf8'));
      const r = replayFile(join(folder, 'trace.json'), { exercise: labels.exercise, side: labels.side ?? null });
      rmSync(join(folder, 'log.json'), { force: true });
      rmSync(join(folder, 'no-log.txt'), { force: true });
      if (r.ok) writeFileSync(join(folder, 'log.json'), r.text);
      else if (r.kind === 'notStarted') writeFileSync(join(folder, 'no-log.txt'), `${r.reason}\n`);
      else throw new Error(`${split}/${videoId}: cannot be replayed: ${r.reason}`);
    }
  }
}

async function writeLock(out) {
  const sha = gitSha(ROOT);
  if (!/^[0-9a-f]{12}$/.test(sha)) return { lock: null, sha };
  const { parseConfig } = await importTs('src/core/config/load.ts');
  const { configHash } = await importTs('src/core/config/hash.ts');
  const { readFileSync } = await import('node:fs');
  const parsed = parseConfig(JSON.parse(readFileSync(CONFIG, 'utf8')));
  const lock = { schemaVersion: 1, configVersion: parsed.config.configVersion, configHash: await configHash(parsed.config), gitSha: sha, tag: 'dry-run (not a freeze)' };
  const path = join(out, 'dry-run.lock.json');
  writeFileSync(path, JSON.stringify(lock, null, 2));
  return { lock: path, sha };
}

function python(py, args) {
  return spawnSync(py, args, { cwd: ROOT, encoding: 'utf8' });
}

async function main() {
  const { values } = parseArgs({ options: { out: { type: 'string' }, python: { type: 'string' } } });
  const out = resolve(values.out ?? mkdtempSync(join(tmpdir(), 'eval-dry-run-')));
  const ds = join(out, 'dataset');
  const py = values.python ?? (existsSync(join(ROOT, '.venv/bin/python')) ? join(ROOT, '.venv/bin/python') : 'python3');
  const say = (m) => console.error(`dry-run: ${m}`);

  say(`building a synthetic dataset in ${ds}`);
  await buildDryRun(ds);
  await replayDataset(ds);

  let ok = true;
  const v = python(py, ['eval/validate_dataset.py', ds]);
  process.stderr.write(v.stdout);
  if (v.status !== 0) {
    say('validate_dataset.py found problems');
    ok = false;
  }
  const dev = python(py, ['eval/score.py', ds, '--split', 'dev', '--out', join(out, 'tables-dev.md'), '--json', join(out, 'scores-dev.json')]);
  if (dev.status !== 0) {
    process.stderr.write(dev.stderr);
    ok = false;
  } else say(`dev tables: ${join(out, 'tables-dev.md')}`);

  const { lock, sha } = await writeLock(out);
  if (lock) {
    const test = python(py, ['eval/score.py', ds, '--split', 'test', '--lock', lock, '--out', join(out, 'tables-test.md'), '--json', join(out, 'scores-test.json')]);
    if (test.status !== 0) {
      process.stderr.write(test.stderr);
      ok = false;
    } else say(`test tables (AC 24): ${join(out, 'tables-test.md')}`);
  } else {
    // A dirty tree: replayed logs carry "<sha>-dirty", which no lock may name, so the test split must be refused.
    const fake = join(out, 'dry-run.lock.json');
    const { readFileSync } = await import('node:fs');
    const anyLog = JSON.parse(readFileSync(join(ds, 'test', 'kneeExtension-testA', 'log.json'), 'utf8'));
    writeFileSync(fake, JSON.stringify({ schemaVersion: 1, configVersion: anyLog.config.value.configVersion, configHash: anyLog.config.hash, gitSha: sha.slice(0, 12), tag: 'dry-run (not a freeze)' }));
    const test = python(py, ['eval/score.py', ds, '--split', 'test', '--lock', fake]);
    if (test.status === 1 && /built from uncommitted code/.test(test.stderr)) {
      say(`uncommitted changes (${sha}): the test split was refused, as it must be. Commit and run again for the test tables.`);
    } else {
      process.stderr.write(test.stderr);
      say('expected score.py to refuse the test split of a dirty tree');
      ok = false;
    }
  }
  process.exit(ok ? 0 : 1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main();
