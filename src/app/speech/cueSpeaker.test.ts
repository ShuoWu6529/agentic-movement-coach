// Spoken cues (SPEC R-V10, AC 39; PLANS.md §13.4 V4 "Unit and component"): CueSpeaker driven by a
// real SetRunner on synthetic traces, with a fake speech engine whose utterances last as long as their
// text. Each frame's view, the speech calls made on it and what is still being said are kept, so the
// safety rules are checked frame by frame (R-S1).

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { extension, kneeTrace, SETTLE, type Segment } from '../../../fixtures/synthetic/kneeTrace';
import { manualSource } from '../../../test/fakes';
import type { TargetsConfig } from '../../core/config/schema';
import { buildSessionLog } from '../../core/log/build';
import { logInvariantProblems } from '../../core/log/invariants';
import { SessionLogSchema } from '../../core/log/schema';
import type { PoseFrame } from '../../core/pose';
import { getRule, RULES, type RuleId } from '../../core/rules/registry';
import type { SetResult } from '../../core/session/setSession';
import type { BuiltExerciseId, Side } from '../../core/types';
import type { LiveView } from '../session/liveStore';
import { SetRunner, type SpeakerLike } from '../session/setRunner';
import { CueSpeaker, spoken, spokenKey, withSpokenAt, type CueShown } from './cueSpeaker';
import type { SpeechPort } from './webSpeech';

const config: TargetsConfig = JSON.parse(readFileSync('public/config/targets.json', 'utf8'));

function withKnee(patch: Partial<TargetsConfig['exercises']['kneeExtension']>): TargetsConfig {
  const c = structuredClone(config);
  Object.assign(c.exercises.kneeExtension, patch);
  return c;
}

const MOVEMENT_TEXTS = RULES.filter((r) => r.kind !== 'status').map((r) => r.text as string);
const movementText = (text: string | null) => text !== null && MOVEMENT_TEXTS.some((t) => text.includes(t));

interface Op {
  op: 'speak' | 'cancel';
  text: string | null;
  t: number;
}

/** A speech engine whose utterances last `msPerChar` per character of frame time; each starts at once. */
class FakePort implements SpeechPort {
  ops: Op[] = [];
  private cur: { text: string; endT: number } | null = null;

  constructor(
    private readonly clock: () => number,
    private readonly msPerChar: number,
  ) {}

  get speaking(): boolean {
    return this.cur !== null && this.clock() < this.cur.endT;
  }

  /** What is being said now, if anything. */
  get text(): string | null {
    return this.speaking ? this.cur!.text : null;
  }

  speak(text: string, onStart?: () => void): void {
    this.ops.push({ op: 'speak', text, t: this.clock() });
    this.cur = { text, endT: this.clock() + text.length * this.msPerChar };
    onStart?.();
  }

  cancel(): void {
    this.ops.push({ op: 'cancel', text: this.text, t: this.clock() });
    this.cur = null;
  }

  /** Ends what is being said, as if it had been said in full. */
  done(): void {
    this.cur = null;
  }
}

interface FrameRecord {
  view: LiveView;
  commit: CueShown | null;
  /** Speech calls made on this frame. */
  ops: Op[];
  /** A movement cue is still being said after this frame. */
  cueAfter: boolean;
}

function setup(opts: { cfg?: TargetsConfig; exercise?: BuiltExerciseId; side?: Side | null; msPerChar?: number } = {}) {
  const { cfg = config, exercise = 'kneeExtension', side = 'left', msPerChar = 60 } = opts;
  const src = manualSource();
  let cur = 0;
  const port = new FakePort(() => cur, msPerChar);
  const inner = new CueSpeaker(port, { exercise, side, now: () => cur });
  const frames: FrameRecord[] = [];
  const speaker: SpeakerLike = {
    update(view, commit) {
      const n = port.ops.length;
      inner.update(view, commit);
      frames.push({ view, commit, ops: port.ops.slice(n), cueAfter: movementText(port.text) });
    },
    finish: (reps, target) => inner.finish(reps, target),
    stop: () => inner.stop(),
    get spokenAt() {
      return inner.spokenAt;
    },
  };
  let result: SetResult | null = null;
  const runner = new SetRunner(cfg, { exercise, side }, src, { onPhase() {}, onFinish: (r) => void (result = r) }, undefined, null, speaker);
  runner.start();
  let lastT = 0;
  const feedFrames = (fs: readonly PoseFrame[]) => {
    for (const f of fs) {
      cur = f.t;
      src.push(f);
    }
  };
  const feed = (segments: Segment[], seed = Math.round(lastT) + 1) => {
    const fs = kneeTrace({ side: side ?? 'left', segments, seed }).frames.map((f): PoseFrame => ({ ...f, t: f.t + lastT + 1 }));
    feedFrames(fs);
    lastT = fs.at(-1)!.t;
  };
  return { port, frames, feed, runner, inner, src, result: () => result };
}

/** From nothing in the picture into the active set: set-up, calibration, the countdown. */
function toActive(feed: (s: Segment[]) => void) {
  feed([{ ms: 300, noPose: true }]);
  feed([{ ms: 1200, flexion: 90 }, { ms: 2300, flexion: 90 }]);
  feed([{ ms: 3100, flexion: 90 }]);
}

const speaks = (ops: Op[]) => ops.filter((o) => o.op === 'speak').map((o) => o.text!);
const cueEvents = (r: SetResult) => r.events.filter((e): e is Extract<typeof e, { type: 'cue' }> => e.type === 'cue');

const view = (patch: Partial<LiveView>): LiveView => ({
  phase: 'framing', recording: 'off', recordingProblem: null, resuming: false, trackingOk: true, framingText: null,
  calibrationProgress: 0, calibrationStage: null, calibrationText: null, lostText: null, countdownRemainingS: null,
  angle: null, reps: 0, targetReps: 10, holdRemainingS: null, lastRiseS: null, lastLowerS: null, shown: null, finishing: false,
  ...patch,
});

describe('CueSpeaker in a set (R-V10, AC 39)', () => {
  it('speaks the calibration and countdown prompts, each shown cue in its registry text, each count and the end, once each', () => {
    const { port, feed, result, inner } = setup({ cfg: withKnee({ reps: 3 }) });
    toActive(feed);
    feed([...extension(5, 3500), ...extension(40, 1500), ...extension(5, 3500), ...extension(5, 3500)]);
    const r = result();
    expect(r).not.toBeNull();
    const said = speaks(port.ops);

    expect(said.filter((s) => s === spoken.calibration('kneeExtension', 'left', 'seated'))).toHaveLength(1);
    expect(said[0]).toBe('Sit still for a moment. Rest your left foot on the floor with the knee bent while we note your starting position.');
    expect(said).toContain('Get ready. 3.');
    expect(said.filter((s) => s === 'Get ready. 3.')).toHaveLength(1);
    // The opening prompt is over within a second, so the later numbers are spoken.
    expect(said.indexOf('2.')).toBeGreaterThan(said.indexOf('Get ready. 3.'));
    expect(said.indexOf('1.')).toBeGreaterThan(said.indexOf('2.'));

    // Every cue the log records as shown is spoken, in order, in the registry's words.
    const cues = cueEvents(r!);
    expect(cues.map((c) => c.ruleId)).toEqual(expect.arrayContaining(['KE-HOLD-DONE', 'KE-RANGE-LOW']));
    const cueSpeech = said.filter(movementText);
    expect(cueSpeech).toHaveLength(cues.length);
    cues.forEach((c, i) => expect(cueSpeech[i]!.startsWith(getRule(c.ruleId)!.text)).toBe(true));

    // Every count, once, in order; the last with the end of the set (it ends on the frame that counts it).
    const counts = said.flatMap((s) => s.match(/\b\d+ of 3\./g) ?? []);
    expect(counts).toEqual(['1 of 3.', '2 of 3.', '3 of 3.']);
    expect(said.at(-1)).toBe('3 of 3. Set complete. Your summary is on the screen.');
    // A positive cue and the count on the same frame are one utterance, so neither cuts the other.
    expect(said).toContain('Nice steady hold. 1 of 3.');

    // spokenAt: when each cue's speech started, on the log clock; here at once, on the frame it was shown.
    for (const c of cues) expect(inner.spokenAt.get(spokenKey(c.ruleId, c.confirmT))).toBe(c.confirmT);
    const log = withSpokenAt(
      buildSessionLog(r!, {
        app: { version: 'test', gitSha: 'test' },
        config: { hash: '0'.repeat(64), value: withKnee({ reps: 3 }) },
        device: { userAgent: 'vitest', camera: { w: 640, h: 480, fps: 30 }, clock: 'callback' },
        model: { variant: 'full', delegate: 'CPU' },
      }, ''),
      inner.spokenAt,
    );
    expect(SessionLogSchema.safeParse(log).success).toBe(true);
    expect(logInvariantProblems(log)).toEqual([]);
    const logged = log.events.filter((e) => e.type === 'cue');
    expect(logged.every((e) => 'spokenAt' in e && e.spokenAt === e.confirmT)).toBe(true);
  });

  it('stops a cue on the first unreliable frame, and says only "can\'t see you well" while paused (R-S1)', () => {
    // Slow speech, so the cue is still being said when tracking is lost.
    const { frames, feed } = setup({ msPerChar: 200 });
    toActive(feed);
    // A short extension: its insufficient-range cue comes as the knee is lowered, then the camera loses it.
    feed([{ ms: 600, from: 90, to: 40 }, { ms: 500, flexion: 40 }, { ms: 700, from: 40, to: 90 }, { ms: 1500, noPose: true }]);
    const at = frames.findIndex((f) => f.commit?.ruleId === 'KE-RANGE-LOW');
    expect(at).toBeGreaterThan(0);
    expect(speaks(frames[at]!.ops)).toEqual([getRule('KE-RANGE-LOW')!.text]);
    const bad = frames.findIndex((f, i) => i > at && !f.view.trackingOk);
    // Still being said up to the first unreliable frame, and stopped on it.
    expect(frames.slice(at, bad).every((f) => f.cueAfter)).toBe(true);
    expect(frames[bad]!.ops).toEqual([expect.objectContaining({ op: 'cancel', text: getRule('KE-RANGE-LOW')!.text })]);
    expect(frames[bad]!.cueAfter).toBe(false);
    const lost = frames.findIndex((f) => f.view.phase === 'trackingLost');
    expect(speaks(frames[lost]!.ops)).toEqual([spoken.lost(null)]);
    expect(spoken.lost(null)).toBe(getRule('ST-TRACKING-LOST')!.text);
    for (const f of frames.slice(bad)) {
      expect(f.cueAfter).toBe(false);
      expect(speaks(f.ops).some(movementText)).toBe(false);
    }
  });

  it('stops a cue on the frame it is cleared from the screen', () => {
    const { frames, feed } = setup({ msPerChar: 200 }); // about 8.6 s for the cue, shown for 2.5 s
    toActive(feed);
    feed([{ ms: 600, from: 90, to: 40 }, { ms: 500, flexion: 40 }, { ms: 700, from: 40, to: 90 }, { ms: 4000, flexion: 90 }]);
    const at = frames.findIndex((f) => f.commit?.ruleId === 'KE-RANGE-LOW');
    const cleared = frames.findIndex((f, i) => i > at && f.view.shown !== 'KE-RANGE-LOW');
    expect(cleared).toBeGreaterThan(at);
    expect(frames[cleared]!.view.trackingOk).toBe(true);
    expect(frames[cleared]!.view.shown).toBeNull();
    expect(frames[cleared]!.ops).toEqual([expect.objectContaining({ op: 'cancel' })]);
    expect(frames.slice(at, cleared).every((f) => f.cueAfter)).toBe(true);
    expect(frames[cleared]!.cueAfter).toBe(false);
  });

  it('never says a movement cue on an unreliable frame or while paused, and says every shown cue (randomized, R-S1)', () => {
    let seed = 11;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    let cuesSeen = 0;
    for (let k = 0; k < 25; k++) {
      const side = k % 2 ? 'left' : 'right';
      const segs: Segment[] = [...SETTLE];
      for (let n = 0; n < 6; n++) {
        const peak = 2 + rand() * 30;
        segs.push({ ms: 600 + rand() * 900, from: 90, to: peak });
        segs.push(rand() < 0.35 ? { ms: 50 + rand() * 900, noPose: true } : { ms: 300 + rand() * 3500, flexion: peak });
        if (rand() < 0.25) segs.push({ ms: 50 + rand() * 600, lowVisibility: true, flexion: peak });
        segs.push({ ms: 600 + rand() * 900, from: peak, to: 90 }, { ms: 300 + rand() * 1500, flexion: 90 });
      }
      const { frames, feed, runner, result, inner } = setup({ side, msPerChar: 40 + rand() * 120 });
      feed(segs, k + 1);
      runner.endSet();
      for (const f of frames) {
        if (!f.view.trackingOk || f.view.phase === 'trackingLost') {
          expect(speaks(f.ops).some(movementText)).toBe(false);
          expect(f.cueAfter).toBe(false);
        }
        if (f.view.phase !== 'active') expect(f.cueAfter).toBe(false);
      }
      const r = result();
      if (!r) continue;
      const cues = cueEvents(r);
      cuesSeen += cues.length;
      const cueSpeech = frames.flatMap((f) => speaks(f.ops)).filter(movementText);
      expect(cueSpeech).toHaveLength(cues.length);
      cues.forEach((c, i) => {
        expect(cueSpeech[i]!.startsWith(getRule(c.ruleId)!.text)).toBe(true);
        expect(inner.spokenAt.get(spokenKey(c.ruleId, c.confirmT))).toBe(c.confirmT);
      });
    }
    expect(cuesSeen).toBeGreaterThan(20);
  });

  it('says the set ended when it is ended early, and nothing after leaving mid-set', () => {
    const early = setup();
    toActive(early.feed);
    early.port.done();
    early.runner.endSet();
    expect(speaks(early.port.ops).at(-1)).toBe('Set ended. Your summary is on the screen.');
    // The end message is left to finish when the camera stops after the set.
    expect(early.port.ops.at(-1)!.op).toBe('speak');

    const left = setup({ msPerChar: 200 });
    toActive(left.feed);
    left.feed([{ ms: 600, from: 90, to: 40 }, { ms: 500, flexion: 40 }, { ms: 700, from: 40, to: 90 }, { ms: 300, flexion: 90 }]);
    expect(left.port.speaking).toBe(true);
    const n = left.port.ops.length;
    left.runner.stop(); // Back to exercises, or the page goes away
    expect(left.port.ops.slice(n)).toEqual([expect.objectContaining({ op: 'cancel' })]);
    left.inner.update(view({ phase: 'active', reps: 5 }), null);
    left.inner.finish(5, 10);
    expect(left.port.ops.slice(n)).toHaveLength(1);
  });
});

describe('CueSpeaker rules (R-V10)', () => {
  const make = (exercise: BuiltExerciseId = 'kneeExtension', side: Side | null = 'left') => {
    let t = 0;
    const port = new FakePort(() => t, 1000); // speech lasts until done()
    const s = new CueSpeaker(port, { exercise, side, now: () => t });
    const step = (v: Partial<LiveView>, commit: CueShown | null = null) => {
      t += 33;
      const n = port.ops.length;
      s.update(view(v), commit);
      return port.ops.slice(n);
    };
    return { port, step };
  };

  it('says the countdown\'s opening prompt in full: later numbers never cut it, and are said when it is over', () => {
    const { port, step } = make('sitToStand', null);
    step({ phase: 'calibration', calibrationStage: 'seated' });
    expect(speaks(step({ phase: 'countdown', countdownRemainingS: 3 }))).toEqual([
      'Get ready. Sit down when you are ready. Counting starts once you are seated.',
    ]);
    expect(step({ phase: 'countdown', countdownRemainingS: 2 })).toEqual([]);
    port.done();
    expect(speaks(step({ phase: 'countdown', countdownRemainingS: 1 }))).toEqual(['1.']);
  });

  it('replaces speech in progress with a newer message at once (no queue)', () => {
    const { port, step } = make();
    step({ phase: 'active' });
    step({ phase: 'active', shown: 'KE-RANGE-LOW' }, { ruleId: 'KE-RANGE-LOW', confirmT: 66 });
    expect(port.speaking).toBe(true);
    // A count while the cue is still being said: said now, not after it.
    expect(speaks(step({ phase: 'active', shown: 'KE-RANGE-LOW', reps: 1 }))).toEqual(['1 of 10.']);
  });

  it('speaks the calibration prompt again for the standing hold and after an interruption, and stops for the interruption', () => {
    const { port, step } = make('sitToStand', null);
    expect(speaks(step({ phase: 'calibration', calibrationStage: 'seated' }))).toEqual([spoken.calibration('sitToStand', null, 'seated')]);
    expect(step({ phase: 'calibration', calibrationStage: 'seated', calibrationText: 'Move so your hips are in the picture.' })).toEqual([
      expect.objectContaining({ op: 'cancel' }),
    ]);
    expect(port.speaking).toBe(false);
    expect(speaks(step({ phase: 'calibration', calibrationStage: 'seated' }))).toEqual([spoken.calibration('sitToStand', null, 'seated')]);
    expect(speaks(step({ phase: 'calibration', calibrationStage: 'standing' }))).toEqual([
      'Now change position and hold still. Stand up and hold still while we note your standing position. If you were already standing, sit down and hold still instead.',
    ]);
  });

  it('says what to fix with "can\'t see you well" when the pause has a specific cause', () => {
    const { step } = make('sitToStand', null);
    step({ phase: 'active' });
    expect(speaks(step({ phase: 'trackingLost', trackingOk: false, shown: 'ST-TRACKING-LOST', lostText: 'Move back to where you were.' }))).toEqual([
      `${getRule('ST-TRACKING-LOST')!.text} Move back to where you were.`,
    ]);
  });

  it('stops speech when the set goes back to set-up', () => {
    const { port, step } = make();
    step({ phase: 'calibration' });
    step({ phase: 'countdown', countdownRemainingS: 3 });
    expect(port.speaking).toBe(true);
    expect(step({ phase: 'framing', trackingOk: false })).toEqual([expect.objectContaining({ op: 'cancel' })]);
  });

  it('never speaks a status rule as a cue, nor a commit the screen does not show', () => {
    const { step } = make();
    step({ phase: 'active' });
    const ruleId: RuleId = 'KE-RANGE-LOW';
    expect(step({ phase: 'active', trackingOk: false, shown: null }, { ruleId, confirmT: 1 })).toEqual([]);
    expect(step({ phase: 'active', shown: null }, { ruleId, confirmT: 2 })).toEqual([]);
  });
});
