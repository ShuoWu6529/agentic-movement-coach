// Short descriptions of a finished set for the routine's rest and summary screens (R-W4), and its
// session log for the research export, built as the single set's summary builds it.

import { buildSessionLog } from '../../core/log/build';
import { SessionLogSchema, type SessionLogV4 } from '../../core/log/schema';
import type { SetSummary } from '../../core/summary';
import { withSpokenAt } from '../speech/cueSpeaker';
import type { FinishedSet } from '../session/phase';

export function repsText(s: SetSummary): string {
  return `${s.reps} of ${s.targetReps} ${s.targetReps === 1 ? 'repetition' : 'repetitions'}`;
}

/** The set's best angle, elevation or pace, in words, or null when nothing was measured. */
export function bestText(s: SetSummary): string | null {
  switch (s.exercise) {
    case 'kneeExtension':
      return s.bestFlexion !== null ? `Best knee angle ${Math.round(s.bestFlexion)}° from straight` : null;
    case 'shoulderRaise':
      return s.bestElevation !== null ? `Best arm raise ${Math.round(s.bestElevation)}° from your side` : null;
    case 'sitToStand':
      return s.meanRiseMs !== null && s.meanLowerMs !== null
        ? `Average stand-up ${(s.meanRiseMs / 1000).toFixed(1)} s, sit-down ${(s.meanLowerMs / 1000).toFixed(1)} s`
        : null;
  }
}

/** The set's session log (v4, with its routine block), or why it failed validation. */
export function setLog(finished: FinishedSet, note: string): { ok: true; log: SessionLogV4 } | { ok: false; problem: string } {
  const log = withSpokenAt(buildSessionLog(finished.result, finished.meta, note, finished.recording, finished.routine ?? null), finished.spokenAt ?? null);
  const parsed = SessionLogSchema.safeParse(log);
  if (!parsed.success) {
    const i = parsed.error.issues[0]!;
    return { ok: false, problem: `The session log failed validation (${i.path.join('.')}: ${i.message}), so it was not saved.` };
  }
  return { ok: true, log };
}
