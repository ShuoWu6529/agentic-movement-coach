// The live-versus-replay check (PLANS.md §8 M6): a set run live on Chrome's fake camera, and the same clip
// run through extract and replay, must count the same repetitions with attempt angles within a
// tolerance (1–2°). Attempts are paired in order, because the two runs start the clip at different
// moments, so their clocks differ.

const PEAK_IS_ANGLE = { kneeExtension: true, shoulderRaise: true, sitToStand: false };

const attempts = (log) => log.events.filter((e) => e.type === 'attempt');

/** Median frames per second over a log's frames. */
export function logFps(log) {
  const d = log.frames.slice(1).map((f, i) => f.t - log.frames[i].t).sort((a, b) => a - b);
  const m = d[Math.floor(d.length / 2)];
  return m ? 1000 / m : 0;
}
const finalRep = (log) => log.frames.at(-1)?.rep ?? 0;

/**
 * Compares a live log with a replayed one. Returns { ok, problems, rows, reps } where each row pairs one
 * attempt from each log.
 */
export function compareLogs(live, replay, { toleranceDeg = 2 } = {}) {
  const problems = [];
  if (live.exercise !== replay.exercise || live.side !== replay.side) {
    problems.push(`the logs are of different sets: live ${live.exercise} ${live.side ?? ''}, replay ${replay.exercise} ${replay.side ?? ''}`);
  }
  if (live.config.hash !== replay.config.hash) problems.push('the two runs used different configs');
  const reps = { live: finalRep(live), replay: finalRep(replay) };
  if (reps.live !== reps.replay) problems.push(`repetition count differs: live ${reps.live}, replay ${reps.replay}`);

  const a = attempts(live);
  const b = attempts(replay);
  if (a.length !== b.length) problems.push(`attempt count differs: live ${a.length}, replay ${b.length}`);
  // Two runs that both saw no attempt agree only vacuously (a wrong --side, or a clip with no movement).
  if (a.length === 0 && b.length === 0) problems.push('neither run made an attempt, so there is nothing to compare: check --exercise and --side, and that the clip shows the movement');
  const angle = PEAK_IS_ANGLE[live.exercise] ?? false;
  const rows = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const l = a[i];
    const r = b[i];
    const diff = l && r ? r.peak - l.peak : null;
    const row = { i, live: l ?? null, replay: r ?? null, peakDiff: diff, ok: true };
    if (!l || !r) row.ok = false;
    else {
      if (l.counted !== r.counted) {
        row.ok = false;
        problems.push(`attempt ${i}: counted live ${l.counted}, replay ${r.counted}`);
      }
      if (angle && Math.abs(diff) > toleranceDeg) {
        row.ok = false;
        problems.push(`attempt ${i}: peak ${l.peak.toFixed(1)}° live, ${r.peak.toFixed(1)}° replay (${diff >= 0 ? '+' : ''}${diff.toFixed(1)}°, tolerance ${toleranceDeg}°)`);
      }
    }
    rows.push(row);
  }
  return { ok: problems.length === 0, problems, rows, reps, angle };
}

/** A short Markdown report of a comparison. */
export function compareReport(result, { clip, live, replay, toleranceDeg }) {
  const unit = result.angle ? '°' : ' (progress)';
  const lines = [
    `# Live fake-camera run versus extract + replay`,
    '',
    `Clip: \`${clip}\`. Exercise: ${live.exercise}${live.side ? ` (${live.side})` : ''}. Live model: ${live.model.variant} on ${live.model.delegate}; replay trace: ${replay.model.variant} on ${replay.model.delegate}.`,
    `Live camera ${live.device.camera.w}×${live.device.camera.h} at ${live.device.camera.fps} fps, ${live.frames.length} frames processed (median ${logFps(live).toFixed(1)} fps), clock ${live.device.clock}; replay of a ${replay.device.camera.w}×${replay.device.camera.h} trace, ${replay.frames.length} frames (median ${logFps(replay).toFixed(1)} fps). App ${live.app.gitSha}, config ${live.config.value.configVersion}.`,
    '',
    `**${result.ok ? 'MATCH' : 'NO MATCH'}**: repetitions live ${result.reps.live}, replay ${result.reps.replay}; ` +
      (result.angle ? `attempt peaks within ${toleranceDeg}°.` : 'sit-to-stand has no angle; peaks are standing progress and not judged.'),
    '',
    `| Attempt | Live counted | Live peak${unit} | Replay counted | Replay peak${unit} | Difference |`,
    '|---:|---|---:|---|---:|---:|',
    ...result.rows.map((r) => {
      const f = (e, k) => (e ? (k === 'peak' ? e.peak.toFixed(result.angle ? 1 : 2) : String(e.counted)) : '—');
      const d = r.peakDiff === null ? '—' : `${r.peakDiff >= 0 ? '+' : ''}${r.peakDiff.toFixed(result.angle ? 1 : 2)}`;
      return `| ${r.i} | ${f(r.live, 'counted')} | ${f(r.live, 'peak')} | ${f(r.replay, 'counted')} | ${f(r.replay, 'peak')} | ${d} |`;
    }),
  ];
  if (result.problems.length) lines.push('', 'Problems:', ...result.problems.map((p) => `- ${p}`));
  return `${lines.join('\n')}\n`;
}
