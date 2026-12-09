// Session log invariants (AC 18, R-S1). Checked in tests on fixture sessions; eval/validate_logs.py
// applies the same rules to every real log (eval/coach_eval/invariants.py: keep the two in step).

import { getRule } from '../rules/registry';
import type { SessionLog } from './schema';

export function logInvariantProblems(log: SessionLog): string[] {
  const problems: string[] = [];
  let prevT = -Infinity;
  let prevRep = 0;
  const okAt = new Map<number, boolean>();

  log.frames.forEach((f, i) => {
    if (f.t <= prevT) problems.push(`frames[${i}]: t ${f.t} does not increase`);
    prevT = f.t;
    if (f.rep < prevRep) problems.push(`frames[${i}]: rep went down`);
    prevRep = f.rep;
    okAt.set(f.t, f.trackingOk);
    if (f.cue !== null) {
      const rule = getRule(f.cue);
      if (!rule) problems.push(`frames[${i}]: unknown rule ID ${f.cue}`);
      else if (!f.trackingOk && rule.kind !== 'status') {
        problems.push(`frames[${i}]: ${rule.kind} cue ${f.cue} on a frame with unreliable tracking`);
      } else if (rule.exercise !== null && rule.exercise !== log.exercise) {
        problems.push(`frames[${i}]: cue ${f.cue} belongs to ${rule.exercise}, not ${log.exercise}`);
      }
    }
  });

  let counted = 0;
  log.events.forEach((e, i) => {
    if (e.type === 'cue') {
      const rule = getRule(e.ruleId);
      if (!rule || rule.kind === 'status') problems.push(`events[${i}]: cue event for ${e.ruleId} is not advice or positive`);
      else if (rule.exercise !== log.exercise) problems.push(`events[${i}]: cue ${e.ruleId} belongs to ${rule.exercise}, not ${log.exercise}`);
      if (!(e.onsetT <= e.confirmT && e.confirmT <= e.shownAt)) problems.push(`events[${i}]: cue times out of order`);
      if (okAt.get(e.confirmT) !== true) problems.push(`events[${i}]: cue ${e.ruleId} committed on a frame without reliable tracking`);
    } else if (e.type === 'attempt') {
      if (e.counted) counted++;
      if (e.tStart > e.t) problems.push(`events[${i}]: attempt ends before it starts`);
    } else if (e.type === 'tracking_lost') {
      if (e.firstBadT > e.t) problems.push(`events[${i}]: tracking_lost before its first bad frame`);
    }
  });

  const finalRep = log.frames.at(-1)?.rep ?? 0;
  if (finalRep !== counted) problems.push(`final rep count ${finalRep} differs from ${counted} counted attempts`);
  if (log.routine && log.routine.index > log.routine.count) {
    problems.push(`routine: set ${log.routine.index} of a routine of ${log.routine.count} sets`);
  }
  return problems;
}
