// The v2 equivalence check (SPEC §8.4 E-V1, AC 37; PLANS.md §13.4 V0): the same pose trace replayed with
// v1's frozen core and with the current core must give the same attempts, repetition count and cues per
// attempt. This module holds the parts that need no git or Vite: which traces may be replayed, the
// movement summary both sides are reduced to, the comparison, the report, and which dependency changes
// stop the frozen core from running. The golden synthetic
// results (fixtures/golden/) are the same summary.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join, relative, sep } from 'node:path';

/**
 * Folders under data/ whose traces may be replayed for v2 (PLANS.md §13.3): development takes and the
 * team's own live and manual-check traces. data/eval/live/ holds only the session logs of the traces in
 * data/live-traces/, so it has nothing to replay.
 */
export const ALLOWED_TRACE_DIRS = ['eval/dev', 'live-traces', 'm2-manual', 'm3-manual', 'm5-manual', 'm6-clip', 'm7-compare-live'];

/** The test split stays closed in v2 (SPEC G-3): never read, whatever folder is asked for. */
export const FORBIDDEN_TRACE_DIRS = ['eval/test', 'test-frames'];

const toPosix = (p) => p.split(sep).join('/');

/** Why a path relative to the data folder must not be read, or null when it may be. */
export function forbiddenReason(relPath) {
  const p = toPosix(relPath).replace(/^\.\//, '');
  for (const dir of FORBIDDEN_TRACE_DIRS) {
    if (p === dir || p.startsWith(`${dir}/`)) return `${p} is in the test split (data/${dir}), which v2 does not use (SPEC G-3)`;
  }
  return null;
}

const FILE_EXERCISE = { 'knee-extension': 'kneeExtension', 'sit-to-stand': 'sitToStand', 'shoulder-raise': 'shoulderRaise' };
const FILE_NAME = /^trace-(knee-extension|sit-to-stand|shoulder-raise)(?:-(left|right))?-\d{4}-\d{2}-\d{2}T[\d-]+\.json$/;

const isTrace = (j) => j && Array.isArray(j.frames) && j.model && j.video && !('events' in j);
const isLog = (j) => j && Array.isArray(j.events) && typeof j.exercise === 'string';
const readJson = (path) => {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
};

function jsonFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...jsonFiles(path));
    else if (entry.isFile() && entry.name.endsWith('.json')) out.push(path);
  }
  return out;
}

/**
 * The traces to replay under `dataDir`, each with the exercise and side it was recorded for:
 * from labels.json in its folder (development takes), else from the app's trace file name
 * (`trace-<exercise>[-<side>]-<time>.json`), else from the session logs beside it (one target per
 * distinct exercise and side, so a clip replayed for both arms is replayed for both). Traces with none
 * of these are listed in `skipped`. Only ALLOWED_TRACE_DIRS are read, and never the test split.
 */
export function findTraces(dataDir) {
  const items = [];
  const skipped = [];
  for (const dir of ALLOWED_TRACE_DIRS) {
    if (forbiddenReason(dir)) throw new Error(forbiddenReason(dir));
    const abs = join(dataDir, dir);
    if (!existsSync(abs)) continue;
    const files = jsonFiles(abs);
    const parsed = new Map(files.map((f) => [f, readJson(f)]));
    for (const file of files) {
      const rel = toPosix(relative(dataDir, file));
      if (forbiddenReason(rel)) throw new Error(forbiddenReason(rel));
      if (!isTrace(parsed.get(file))) continue;
      const folder = dirname(file);
      const labels = readJson(join(folder, 'labels.json'));
      const named = FILE_NAME.exec(basename(file));
      let targets;
      let source;
      if (labels && typeof labels.exercise === 'string') {
        targets = [{ exercise: labels.exercise, side: labels.side ?? null }];
        source = 'labels';
      } else if (named) {
        targets = [{ exercise: FILE_EXERCISE[named[1]], side: named[2] ?? null }];
        source = 'file name';
      } else {
        const seen = new Map();
        for (const f of files.filter((f) => dirname(f) === folder)) {
          const j = parsed.get(f);
          if (isLog(j)) seen.set(`${j.exercise}/${j.side ?? ''}`, { exercise: j.exercise, side: j.side ?? null });
        }
        targets = [...seen.values()].sort((a, b) => `${a.exercise}/${a.side}`.localeCompare(`${b.exercise}/${b.side}`));
        source = 'session log';
      }
      if (targets.length === 0) {
        skipped.push({ trace: rel, reason: 'no labels.json, app file name or session log says which exercise it is' });
        continue;
      }
      for (const t of targets) items.push({ id: `${rel.replace(/\.json$/, '')}:${t.exercise}${t.side ? `-${t.side}` : ''}`, trace: rel, ...t, source });
    }
  }
  return { items, skipped };
}

/**
 * The packages that decide what the frozen core computes: zod, the core's one runtime dependency, and
 * the Vite module runner that loads it with its TypeScript transform (rolldown). src/core/ imports
 * nothing else from node_modules; add a package here if it ever does.
 */
export const CORE_LOCK_PACKAGES = ['zod', 'vite', 'rolldown'];

/**
 * The CORE_LOCK_PACKAGES whose locked version or integrity differs between two parsed
 * package-lock.json files, as sentences; empty when the frozen core would run on the same packages.
 */
export function lockDifferences(frozenLock, currentLock, names = CORE_LOCK_PACKAGES) {
  const entry = (lock, name) => {
    const e = lock?.packages?.[`node_modules/${name}`];
    return e ? { version: e.version, integrity: e.integrity } : null;
  };
  const out = [];
  for (const name of names) {
    const a = entry(frozenLock, name);
    const b = entry(currentLock, name);
    if (JSON.stringify(a) === JSON.stringify(b)) continue;
    const v = (e) => (e ? e.version : 'not locked');
    out.push(a && b && a.version === b.version ? `${name} ${a.version}: integrity differs` : `${name}: ${v(a)} at the tag, ${v(b)} now`);
  }
  return out;
}

/** A file or folder name for a trace id ('m6-clip/trace:shoulderRaise-left' → 'm6-clip__trace__shoulderRaise-left'). */
export const idToName = (id) => id.replace(/[/:]/g, '__');

/**
 * What E-V1 compares (and what the golden synthetic results record): whether the set started, the
 * repetition count, each logged attempt (index, counted, issues) with the cues shown for it in order,
 * and cues that name no logged attempt. `log` is a session log, or null when the set did not start.
 */
export function movementSummary(log) {
  if (!log) return { started: false, reps: 0, attempts: [], otherCues: [] };
  const attempts = log.events.filter((e) => e.type === 'attempt');
  const indices = new Set(attempts.map((a) => a.index));
  const cues = log.events.filter((e) => e.type === 'cue');
  return {
    started: true,
    reps: log.frames.at(-1)?.rep ?? 0,
    attempts: attempts.map((a) => ({
      index: a.index,
      counted: a.counted,
      issues: [...a.issues],
      cues: cues.filter((c) => c.attemptIndex === a.index).map((c) => c.ruleId),
    })),
    otherCues: cues.filter((c) => c.attemptIndex === null || !indices.has(c.attemptIndex)).map((c) => ({ ruleId: c.ruleId, attemptIndex: c.attemptIndex })),
  };
}

/** When things happened, for explaining a difference; not compared by E-V1. */
export function timingSummary(log) {
  if (!log) return { activeAt: [], attempts: [] };
  return {
    activeAt: log.events.filter((e) => e.type === 'phase' && e.phase === 'active').map((e) => e.t),
    attempts: log.events.filter((e) => e.type === 'attempt').map((a) => ({ tStart: a.tStart, t: a.t, peak: a.peak })),
  };
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const list = (xs) => (xs.length ? xs.join(', ') : 'none');

/** E-V1 differences between v1's summary `a` and the current one `b`, as sentences; empty when they match. */
export function compareSummaries(a, b) {
  const out = [];
  if (a.started !== b.started) {
    out.push(`set started: v1 ${a.started ? 'yes' : 'no'}, current ${b.started ? 'yes' : 'no'}`);
    return out;
  }
  if (a.reps !== b.reps) out.push(`repetitions: v1 ${a.reps}, current ${b.reps}`);
  if (a.attempts.length !== b.attempts.length) out.push(`attempts: v1 ${a.attempts.length}, current ${b.attempts.length}`);
  for (let i = 0; i < Math.max(a.attempts.length, b.attempts.length); i++) {
    const x = a.attempts[i];
    const y = b.attempts[i];
    if (!x || !y) {
      out.push(`attempt ${i}: only in ${x ? 'v1' : 'current'}`);
      continue;
    }
    if (x.index !== y.index) out.push(`attempt ${i}: index v1 ${x.index}, current ${y.index}`);
    if (x.counted !== y.counted) out.push(`attempt ${i}: counted v1 ${x.counted}, current ${y.counted}`);
    if (!same(x.issues, y.issues)) out.push(`attempt ${i}: issues v1 ${list(x.issues)}, current ${list(y.issues)}`);
    if (!same(x.cues, y.cues)) out.push(`attempt ${i}: cues v1 ${list(x.cues)}, current ${list(y.cues)}`);
  }
  if (!same(a.otherCues, b.otherCues)) {
    const f = (cs) => list(cs.map((c) => `${c.ruleId}${c.attemptIndex === null ? '' : ` (attempt ${c.attemptIndex}, not logged)`}`));
    out.push(`cues outside a logged attempt: v1 ${f(a.otherCues)}, current ${f(b.otherCues)}`);
  }
  return out;
}

/** Timing changes between v1 and current, to explain a difference (for example a later start). */
export function compareTiming(a, b) {
  const out = [];
  const ms = (x) => `${(x / 1000).toFixed(2)} s`;
  if (a.activeAt.length !== b.activeAt.length) out.push(`set started or resumed ${a.activeAt.length} times in v1, ${b.activeAt.length} in current`);
  for (let i = 0; i < Math.min(a.activeAt.length, b.activeAt.length); i++) {
    if (a.activeAt[i] !== b.activeAt[i]) out.push(`${i === 0 ? 'set start' : `resume ${i}`}: v1 ${ms(a.activeAt[i])}, current ${ms(b.activeAt[i])}`);
  }
  const n = Math.min(a.attempts.length, b.attempts.length);
  let shift = 0;
  let peak = 0;
  for (let i = 0; i < n; i++) {
    shift = Math.max(shift, Math.abs(a.attempts[i].tStart - b.attempts[i].tStart), Math.abs(a.attempts[i].t - b.attempts[i].t));
    peak = Math.max(peak, Math.abs(a.attempts[i].peak - b.attempts[i].peak));
  }
  if (shift > 0) out.push(`attempt times moved by up to ${shift.toFixed(1)} ms`);
  if (peak > 0) out.push(`attempt peaks moved by up to ${peak.toPrecision(3)}`);
  return out;
}

/** Whether two session logs (or two missing logs) are the same apart from the app version and commit. */
export function logsIdentical(a, b) {
  if (!a || !b) return !a && !b;
  // The frozen tag writes session log v2 and the current app v3 (R-V8: an optional recording block,
  // never present in a replay), so the version number is not a difference either.
  const strip = (log) => ({ ...log, app: null, schemaVersion: null });
  return same(strip(a), strip(b));
}

/**
 * One row of the table from the two replays of a trace. `v1` and `current` are replay results:
 * { ok: true, log } or { ok: false, kind: 'notStarted' | 'invalid', reason }.
 */
export function compareReplays(item, v1, current) {
  const row = { ...item, v1: null, current: null, differences: [], timing: [], identical: false, invalid: null };
  if (!v1.ok && v1.kind === 'invalid' && !current.ok && current.kind === 'invalid') {
    row.invalid = v1.reason === current.reason ? v1.reason : `v1: ${v1.reason}; current: ${current.reason}`;
    row.identical = v1.reason === current.reason;
    return row;
  }
  for (const [name, r] of [['v1', v1], ['current', current]]) {
    if (!r.ok && r.kind === 'invalid') row.differences.push(`${name} could not replay the trace: ${r.reason}`);
  }
  if (row.differences.length) return row;
  const la = v1.ok ? v1.log : null;
  const lb = current.ok ? current.log : null;
  row.v1 = movementSummary(la);
  row.current = movementSummary(lb);
  row.differences = compareSummaries(row.v1, row.current);
  row.timing = compareTiming(timingSummary(la), timingSummary(lb));
  row.identical = logsIdentical(la, lb);
  return row;
}

const brief = (s) => (s ? (s.started ? `${s.reps} reps, ${s.attempts.length} att, ${s.attempts.reduce((n, a) => n + a.cues.length, 0) + s.otherCues.length} cues` : 'did not start') : '—');

/** The Markdown report: a table of every trace, then each difference and timing change with its trace. */
export function equivalenceReport(rows, meta) {
  const failing = rows.filter((r) => r.differences.length);
  const lines = [
    '# v2 equivalence check (SPEC E-V1)',
    '',
    `v1: \`${meta.ref}\` (${meta.v1Sha}), config ${meta.v1Config.version} (${meta.v1Config.hash.slice(0, 12)}). Current: ${meta.currentSha}, config ${meta.currentConfig.version} (${meta.currentConfig.hash.slice(0, 12)}).`,
    `Traces from ${ALLOWED_TRACE_DIRS.map((d) => `data/${d}/`).join(', ')}; the test split is not read (SPEC G-3).`,
    '',
    `**${failing.length === 0 && !meta.configDiffers ? 'PASS' : 'FAIL'}**: ${rows.length} replays, ${failing.length} with differences in attempts, counts or cues per attempt; ${rows.filter((r) => r.identical).length} with identical logs.`,
    ...(meta.configDiffers ? ['', 'The two configs differ: v2 keeps the frozen config (PLANS.md §13.1).'] : []),
    '',
    '| Trace | Exercise | Found by | v1 | Current | E-V1 | Log identical |',
    '|---|---|---|---|---|---|---|',
    ...rows.map(
      (r) =>
        `| \`${r.trace}\` | ${r.exercise}${r.side ? ` ${r.side}` : ''} | ${r.source} | ${r.invalid ? 'not replayable' : brief(r.v1)} | ${r.invalid ? 'not replayable' : brief(r.current)} | ${r.differences.length ? `**${r.differences.length} differences**` : 'match'} | ${r.identical ? 'yes' : 'no'} |`,
    ),
  ];
  const noted = rows.filter((r) => r.differences.length || r.timing.length || r.invalid);
  if (noted.length) {
    lines.push('', '## Differences and timing changes', '');
    for (const r of noted) {
      lines.push(`- \`${r.id}\``);
      for (const d of r.differences) lines.push(`  - difference: ${d}`);
      for (const t of r.timing) lines.push(`  - timing: ${t}`);
      if (r.invalid) lines.push(`  - not replayable by either core: ${r.invalid}`);
    }
  }
  if (meta.skipped?.length) {
    lines.push('', '## Skipped', '');
    for (const s of meta.skipped) lines.push(`- \`${s.trace}\`: ${s.reason}`);
  }
  return `${lines.join('\n')}\n`;
}
