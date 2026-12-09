// Spoken cues (SPEC R-V10, AC 39; PLANS.md §13.2). Speaks what the set screen shows, and nothing it
// does not: each cue as it is shown (the rule registry's text), the repetition count when it goes up,
// the calibration and countdown prompts, "can't see you well" and the end of the set. It reads, never
// decides: `SetRunner` hands it each frame's view and that frame's cue commit (owner, 2026-12-08), and
// nothing in `src/core/` changes for it.
//
// Safety (R-S1): a movement cue is spoken only on the frame it is shown, which the cue gate allows only
// while tracking is reliable; speech of a cue stops on the first frame tracking is unreliable or the
// cue is no longer shown, and while the set is paused only the status message is spoken.
//
// Timing: each new message replaces the one being spoken, so speech never runs behind the screen. The
// one exception is the countdown's numbers after the first: a number is spoken only when nothing else
// is being spoken, and skipped otherwise, so the countdown's opening prompt is heard in full (owner,
// 2026-12-08, PLANS V4 progress point 3).
//
// When a cue starts to be heard, its time on the log clock is kept (`spokenAt`, session log v3).

import type { SessionLogV4 } from '../../core/log/schema';
import { getRule, type RuleId } from '../../core/rules/registry';
import type { BuiltExerciseId, Side } from '../../core/types';
import type { LiveView } from '../session/liveStore';
import { calibrationHeading, calibrationPrompt, COUNTDOWN_HEADING, SIT_DOWN_TO_START } from '../session/prompts';
import type { SpeechPort } from './webSpeech';

/** A committed cue, as the cue gate reports it on the frame it is first shown. */
export interface CueShown {
  ruleId: RuleId;
  confirmT: number;
}

/** The key of a cue event in `spokenAt`: a cue is committed at most once per rule and frame. */
export const spokenKey = (ruleId: string, confirmT: number): string => `${ruleId}@${confirmT}`;

type Kind = 'cue' | 'count' | 'prompt' | 'tick' | 'status' | 'end';

/** The texts spoken besides the registry's cue texts (patient text, checked by `test/patientText.test.ts`). */
export const spoken = {
  count: (reps: number, target: number) => `${reps} of ${target}.`,
  calibration: (exercise: BuiltExerciseId, side: Side | null, stage: LiveView['calibrationStage']) =>
    `${calibrationHeading(exercise, stage)}. ${calibrationPrompt(exercise, side, stage)}`,
  countdownStart: (exercise: BuiltExerciseId, remainingS: number) =>
    exercise === 'sitToStand' ? `${COUNTDOWN_HEADING}. ${SIT_DOWN_TO_START}` : `${COUNTDOWN_HEADING}. ${remainingS}.`,
  tick: (remainingS: number) => `${remainingS}.`,
  lost: (lostText: string | null) => [getRule('ST-TRACKING-LOST')!.text, lostText].filter(Boolean).join(' '),
  end: (complete: boolean) => `${complete ? 'Set complete.' : 'Set ended.'} Your summary is on the screen.`,
};

export class CueSpeaker {
  private prev: LiveView | null = null;
  private current: { kind: Kind; ruleId: RuleId | null } | null = null;
  private readonly started = new Map<string, number>();
  private ended = false;
  /** The calibration prompt last spoken, so a change of stage that keeps the same text is not repeated. */
  private calibrationSaid: string | null = null;
  /** The countdown's opening prompt has been spoken (it waits for the first frame that shows a number). */
  private countdownSaid = false;

  constructor(
    private readonly port: SpeechPort,
    private readonly opts: { exercise: BuiltExerciseId; side: Side | null; now: () => number },
  ) {}

  /** When each cue's speech started, on the log clock, by `spokenKey`. Filled in as speech starts. */
  get spokenAt(): ReadonlyMap<string, number> {
    return this.started;
  }

  /** One frame of the set: the view the screen shows and the cue committed on this frame, if any. */
  update(view: LiveView, commit: CueShown | null): void {
    if (this.ended) return;
    const prev = this.prev;
    this.prev = view;
    // R-S1: a movement cue being spoken stops at once when tracking is unreliable or the cue is cleared.
    if (this.current?.kind === 'cue' && this.port.speaking && (!view.trackingOk || view.shown !== this.current.ruleId)) this.silence();

    const { exercise, side } = this.opts;
    const entered = view.phase !== prev?.phase;
    if (entered) {
      this.calibrationSaid = null;
      this.countdownSaid = false;
      if (view.phase === 'framing' && prev) {
        // Back to set-up (or to the position check before resuming): the step being spoken has ended.
        this.silence();
      } else if (view.phase === 'trackingLost') {
        this.say('status', spoken.lost(view.lostText));
      }
    }
    if (view.phase === 'calibration') {
      if (view.calibrationText !== null) {
        // Interrupted: the screen says what to fix instead of the prompt; it is spoken again on restart.
        if (this.calibrationSaid !== null) this.silence();
        this.calibrationSaid = null;
      } else {
        const text = spoken.calibration(exercise, side, view.calibrationStage);
        if (text !== this.calibrationSaid) {
          this.calibrationSaid = text;
          this.say('prompt', text);
        }
      }
    } else if (view.phase === 'countdown') {
      const n = view.countdownRemainingS;
      if (!this.countdownSaid) {
        if (n !== null) {
          this.countdownSaid = true;
          this.say('prompt', spoken.countdownStart(exercise, n));
        }
      } else if (n !== null && n !== prev?.countdownRemainingS && !this.port.speaking) {
        this.say('tick', spoken.tick(n));
      }
    } else if (view.phase === 'trackingLost' && !entered) {
      if (view.lostText !== null && view.lostText !== prev.lostText) this.say('status', spoken.lost(view.lostText));
    }

    if (view.phase !== 'active') return;
    const parts: string[] = [];
    let cue: CueShown | null = null;
    if (commit && view.trackingOk && view.shown === commit.ruleId) {
      const rule = getRule(commit.ruleId);
      if (rule && rule.kind !== 'status') {
        parts.push(rule.text);
        cue = commit;
      }
    }
    if (prev && view.reps > prev.reps) parts.push(spoken.count(view.reps, view.targetReps));
    if (parts.length > 0) this.say(cue ? 'cue' : 'count', parts.join(' '), cue);
  }

  /** The set has ended (summary): says so, with the last count if the screen never showed it. */
  finish(reps: number, targetReps: number): void {
    if (this.ended) return;
    const last = this.prev && reps > this.prev.reps ? `${spoken.count(reps, targetReps)} ` : '';
    this.say('end', last + spoken.end(reps >= targetReps));
    this.ended = true;
  }

  /** Leaving the set before it ended: stops speaking, and says nothing more. */
  stop(): void {
    this.ended = true;
    this.silence();
  }

  private say(kind: Kind, text: string, cue: CueShown | null = null): void {
    this.current = { kind, ruleId: cue?.ruleId ?? null };
    const now = this.opts.now;
    this.port.speak(
      text,
      cue
        ? () => {
            const k = spokenKey(cue.ruleId, cue.confirmT);
            if (!this.started.has(k)) this.started.set(k, now());
          }
        : undefined,
    );
  }

  private silence(): void {
    this.current = null;
    if (this.port.speaking) this.port.cancel();
  }
}

/**
 * The session log with each spoken cue's `spokenAt` (log v3, R-V10). The log is built when it is
 * downloaded, after the set, so a cue whose speech started late in the set is still included. A cue
 * that was cancelled before it was heard has no `spokenAt`.
 */
export function withSpokenAt(log: SessionLogV4, spokenAt: ReadonlyMap<string, number> | null): SessionLogV4 {
  if (!spokenAt || spokenAt.size === 0) return log;
  return {
    ...log,
    events: log.events.map((e) => {
      if (e.type !== 'cue') return e;
      const at = spokenAt.get(spokenKey(e.ruleId, e.confirmT));
      return at === undefined ? e : { ...e, spokenAt: at };
    }),
  };
}
