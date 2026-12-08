// The review's timeline (SPEC R-V7, R-V8, AC 34; PLANS.md §13.2 "Review"), built from the session log
// alone. It places on the video what the app showed live: each repetition (when the counter went up),
// each cue that was shown (at `shownAt`, with the registry text the patient saw) and each pause. It
// runs no exercise logic and computes no new advice after the set.
//
// A pause runs from `tracking_lost` (when "can't see you well" was shown) to the set's return to
// `active` after the automatic resume, or to the end of the set if it never resumed; the time tracking
// came back (`tracking_recovered`) is marked inside it (owner, 2026-12-08). Status messages are not
// listed. No advice or positive cue can fall inside a pause: the log invariants forbid a cue on an
// unreliable frame, and cues are shown only while the set is active.

import type { SessionLog } from '../../core/log/schema';
import type { TraceFrame } from '../../core/trace/schema';
import { getRule } from '../../core/rules/registry';

/** Video time (s) of an event at log time `t` (ms), for a recording that started at log time `startT`. */
export function videoTimeS(t: number, startT: number): number {
  return (t - startT) / 1000;
}

/** Log time (ms) of video time `s`. */
export function logTimeMs(s: number, startT: number): number {
  return startT + s * 1000;
}

export type MarkerKind = 'rep' | 'advice' | 'positive';

export interface Marker {
  kind: MarkerKind;
  /** Log time (ms). */
  t: number;
  /** What the patient saw: "Repetition 2", or the cue's text. */
  text: string;
  ruleId?: string;
  rep?: number;
}

export interface Pause {
  /** When "can't see you well" was shown (log ms). */
  start: number;
  /** When the set was active again, or when it ended (log ms). */
  end: number;
  /** When tracking had been reliable long enough to resume, if it was (log ms). */
  recoveredAt: number | null;
  /** The set ended during this pause. */
  endedSet: boolean;
}

export interface Timeline {
  markers: Marker[];
  pauses: Pause[];
  /** Log time of the last frame. */
  endT: number;
}

export function buildTimeline(log: SessionLog): Timeline {
  const markers: Marker[] = [];

  // Repetitions: the frame on which the counter went up, as it did on screen.
  let rep = 0;
  for (const f of log.frames) {
    while (f.rep > rep) {
      rep++;
      markers.push({ kind: 'rep', t: f.t, text: `Repetition ${rep}`, rep });
    }
  }

  for (const e of log.events) {
    if (e.type !== 'cue') continue;
    const rule = getRule(e.ruleId);
    if (!rule || rule.kind === 'status') continue;
    markers.push({ kind: rule.kind, t: e.shownAt, text: rule.text, ruleId: e.ruleId });
  }
  markers.sort((a, b) => a.t - b.t || order(a.kind) - order(b.kind));

  const endT = log.frames.at(-1)?.t ?? 0;
  const pauses: Pause[] = [];
  log.events.forEach((e, i) => {
    if (e.type !== 'tracking_lost') return;
    let end: number | null = null;
    let recoveredAt: number | null = null;
    let endedSet = false;
    for (const later of log.events.slice(i + 1)) {
      if (later.type === 'tracking_recovered' && recoveredAt === null) recoveredAt = later.t;
      if (later.type === 'phase' && later.phase === 'active') {
        end = later.t;
        break;
      }
      if (later.type === 'phase' && later.phase === 'summary') {
        end = later.t;
        endedSet = true;
        break;
      }
    }
    if (end === null) {
      end = endT;
      endedSet = true;
    }
    pauses.push({ start: e.t, end, recoveredAt, endedSet });
  });

  return { markers, pauses, endT };
}

const order = (k: MarkerKind) => (k === 'rep' ? 0 : k === 'advice' ? 1 : 2);

/** Advice or positive markers inside a pause: always empty for a valid log (R-S1, AC 34). */
export function feedbackInPauses(tl: Timeline): Marker[] {
  return tl.markers.filter((m) => m.kind !== 'rep' && tl.pauses.some((p) => m.t >= p.start && m.t <= p.end));
}

/** "1:05" for 65.2 s. */
export function clock(s: number): string {
  const whole = Math.max(0, Math.floor(s));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

/** The trace frame nearest log time `t` (frames are in time order). */
export function nearestFrame(frames: readonly TraceFrame[], t: number): TraceFrame | null {
  if (frames.length === 0) return null;
  let lo = 0;
  let hi = frames.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid]!.t < t) lo = mid + 1;
    else hi = mid;
  }
  const after = frames[lo]!;
  const before = frames[lo - 1];
  return before && t - before.t <= after.t - t ? before : after;
}
