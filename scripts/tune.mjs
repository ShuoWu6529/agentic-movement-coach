#!/usr/bin/env node
// tune (R-E9, M7): compare candidate configs on the DEVELOPMENT split only.
//
//   node scripts/tune.mjs --dataset DIR --config a.json [--config b.json ...] --out OUT [--python PY]
//
// For the current public/config/targets.json and each candidate, it builds a copy of the dataset's
// development split under OUT/<name>/dataset/ (labels copied; video and trace linked, never changed),
// replays every trace with that config, scores it with score.py --split dev, and writes OUT/comparison.md.
// The dataset's own logs are not touched, and the test split is never opened: only DIR/dataset.json and
// DIR/dev/ are read (R-E2). Keep candidates and OUT under data/ (C-4).

import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { basename, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { importTs, ROOT } from './lib/core.mjs';
import { loadReplay } from './replay.mjs';

const USAGE = 'usage: tune --dataset DIR --config FILE [--config FILE ...] --out DIR [--python PY]';
const EXERCISES = ['kneeExtension', 'sitToStand', 'shoulderRaise', 'all'];
const VIDEO_EXT = new Set(['.webm', '.mp4', '.mov', '.mkv', '.m4v', '.avi']);

function fail(msg) {
  console.error(`tune: ${msg}`);
  process.exit(2);
}

function link(from, to) {
  try {
    symlinkSync(from, to);
  } catch {
    copyFileSync(from, to);
  }
}

/** Flat leaf paths of a config, for listing what a candidate changes. */
export function leaves(value, prefix = '') {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    return Object.entries(value).flatMap(([k, v]) => leaves(v, prefix ? `${prefix}.${k}` : k));
  }
  return [[prefix, JSON.stringify(value)]];
}

export function configDiff(base, candidate) {
  const a = new Map(leaves(base));
  const b = new Map(leaves(candidate));
  const keys = [...new Set([...a.keys(), ...b.keys()])].sort();
  return keys.filter((k) => a.get(k) !== b.get(k)).map((k) => `${k}: ${a.get(k) ?? '(none)'} → ${b.get(k) ?? '(none)'}`);
}

/** A copy of DIR's development split for one config: labels copied, video and trace linked. */
export function shadowDevSplit(datasetDir, out) {
  const dev = join(datasetDir, 'dev');
  mkdirSync(join(out, 'dev'), { recursive: true });
  copyFileSync(join(datasetDir, 'dataset.json'), join(out, 'dataset.json'));
  const videos = [];
  for (const videoId of readdirSync(dev).sort()) {
    const src = join(dev, videoId);
    if (videoId.startsWith('.') || !existsSync(join(src, 'labels.json'))) continue;
    if (!existsSync(join(src, 'trace.json'))) fail(`dev/${videoId}: labels.json but no trace.json (run extract first)`);
    const dst = join(out, 'dev', videoId);
    mkdirSync(dst);
    copyFileSync(join(src, 'labels.json'), join(dst, 'labels.json'));
    link(join(src, 'trace.json'), join(dst, 'trace.json'));
    for (const f of readdirSync(src)) {
      const dot = f.lastIndexOf('.');
      if (dot > 0 && VIDEO_EXT.has(f.slice(dot).toLowerCase())) link(join(src, f), join(dst, f));
    }
    videos.push(videoId);
  }
  return videos;
}

/** A path relative to the repository when it is inside it, else absolute. */
const show = (p) => (p.startsWith(ROOT) ? relative(ROOT, p) || '.' : p);

const pct = (x) => (x == null ? '–' : `${(100 * x).toFixed(1)}%`);
const deg = (x) => (x == null ? '–' : `${x.toFixed(2)}°`);

export function comparisonMarkdown({ dataset, synthetic, runs }) {
  const out = [
    '# Candidate configs on the development split',
    '',
    `${synthetic ? '**SYNTHETIC DRY RUN.** ' : ''}Development split of \`${dataset}\` only (R-E2, R-E9): these numbers choose thresholds, and are not results. The test split was not opened.`,
    '',
  ];
  for (const ex of EXERCISES) {
    out.push(`## ${ex === 'all' ? 'All exercises' : ex}`, '', '| Config | Sets | Exact count | Mean angle error | Precision | Recall | TP / FP / FN |', '|---|---|---|---|---|---|---|');
    for (const r of runs) {
      const s = r.scores?.byExercise?.[ex];
      if (!s) {
        out.push(`| ${r.name} | ${r.error ? 'refused' : '0'} | | | | | |`);
        continue;
      }
      out.push(`| ${r.name} | ${s.sets} | ${s.exact_sets} / ${s.sets} (${pct(s.exactShare)}) | ${ex === 'sitToStand' ? 'n/a' : deg(s.mean_angle_error)} | ${pct(s.precision)} | ${pct(s.recall)} | ${s.tp} / ${s.fp} / ${s.fn} |`);
    }
    out.push('');
  }
  out.push('## Configs', '');
  for (const r of runs) {
    out.push(`### ${r.name}`, '', `\`${r.path}\`, configVersion \`${r.configVersion}\`, hash \`${r.hash.slice(0, 12)}…\`. Tables: \`${r.tables}\`.`, '');
    if (r.error) out.push(`score.py refused it:`, '', '```', r.error.trim(), '```', '');
    out.push(r.diff.length ? 'Changes from the current config:' : 'Same values as the current config.', '', ...r.diff.map((d) => `- ${d}`), '');
  }
  return out.join('\n');
}

async function main() {
  const { values } = parseArgs({
    options: { dataset: { type: 'string' }, config: { type: 'string', multiple: true }, out: { type: 'string' }, python: { type: 'string' }, split: { type: 'string' } },
  });
  if (values.split && values.split !== 'dev') fail('tune runs on the development split only; the test split is scored once, against the freeze lock (R-E9)');
  if (!values.dataset || !values.out || !values.config?.length) fail(USAGE);
  const dataset = resolve(values.dataset);
  const out = resolve(values.out);
  if (!existsSync(join(dataset, 'dev'))) fail(`no dev/ folder in ${dataset}`);
  if (!existsSync(join(dataset, 'dataset.json'))) fail(`no dataset.json in ${dataset}`);
  if (out === dataset || out.startsWith(dataset + sep)) fail('--out must be outside the dataset folder');
  if (existsSync(out) && readdirSync(out).length) fail(`${out} is not empty; give a new folder`);
  const py = values.python ?? (existsSync(join(ROOT, '.venv/bin/python')) ? join(ROOT, '.venv/bin/python') : 'python3');

  const current = join(ROOT, 'public/config/targets.json');
  const candidates = [{ name: 'current', path: current }, ...values.config.map((p) => ({ name: basename(p).replace(/\.json$/i, ''), path: resolve(p) }))];
  const names = new Set();
  for (const c of candidates) {
    if (names.has(c.name)) fail(`two configs are named "${c.name}"; rename one (the name is the file name)`);
    names.add(c.name);
  }
  const base = JSON.parse(readFileSync(current, 'utf8'));
  const synthetic = Boolean(JSON.parse(readFileSync(join(dataset, 'dataset.json'), 'utf8')).synthetic);

  // Load every config first, so an invalid candidate stops the run before anything is written (AC 15).
  const [{ parseConfig }, { configHash }] = await Promise.all([importTs('src/core/config/load.ts'), importTs('src/core/config/hash.ts')]);
  const loaded = [];
  for (const c of candidates) {
    const replayFile = await loadReplay({ configPath: c.path });
    const raw = JSON.parse(readFileSync(c.path, 'utf8'));
    const parsed = parseConfig(raw);
    loaded.push({ ...c, replayFile, raw, configVersion: parsed.config.configVersion, hash: await configHash(parsed.config) });
  }

  const runs = [];
  for (const c of loaded) {
    const dir = join(out, c.name);
    const ds = join(dir, 'dataset');
    const videos = shadowDevSplit(dataset, ds);
    if (!videos.length) fail('no labeled videos in dev/');
    for (const videoId of videos) {
      const folder = join(ds, 'dev', videoId);
      const labels = JSON.parse(readFileSync(join(folder, 'labels.json'), 'utf8'));
      const r = c.replayFile(join(folder, 'trace.json'), { exercise: labels.exercise, side: labels.side ?? null });
      if (r.ok) writeFileSync(join(folder, 'log.json'), r.text);
      else if (r.kind === 'notStarted') writeFileSync(join(folder, 'no-log.txt'), `${r.reason}\n`);
      else fail(`dev/${videoId}: cannot be replayed: ${r.reason}`);
    }
    const tables = join(dir, 'tables-dev.md');
    const json = join(dir, 'scores-dev.json');
    const s = spawnSync(py, ['eval/score.py', ds, '--split', 'dev', '--live-logs', '--out', tables, '--json', json], { cwd: ROOT, encoding: 'utf8' });
    const run = { name: c.name, path: show(c.path), configVersion: c.configVersion, hash: c.hash, tables: show(tables), diff: configDiff(base, c.raw) };
    if (s.status === 0) run.scores = JSON.parse(readFileSync(json, 'utf8'));
    else run.error = s.stderr || s.stdout || `score.py exited with ${s.status}`;
    runs.push(run);
    console.error(`tune: ${c.name}: ${videos.length} dev videos ${s.status === 0 ? 'scored' : 'refused by score.py'}`);
  }
  const md = comparisonMarkdown({ dataset: show(dataset), synthetic, runs });
  writeFileSync(join(out, 'comparison.md'), md);
  console.error(`tune: comparison: ${join(out, 'comparison.md')}`);
  process.exit(runs.some((r) => r.error) ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main();
