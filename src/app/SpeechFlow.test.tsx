// Spoken cues in the app (SPEC R-V10, AC 39; PLANS.md §13.4 V4 "Unit and component"): the choice on
// the exercise list, a set from a camera-like source with a fake `speechSynthesis` (jsdom has none),
// and the session log's `spokenAt`. The fake-camera check on development clips runs locally with
// `npm run hands-free -- --speak` (PLANS V4 progress, point 2).

import { readFileSync } from 'node:fs';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { extension, kneeTrace, type Segment } from '../../fixtures/synthetic/kneeTrace';
import { FakeSpeechSynthesis, FakeUtterance, fakeVoice, manualSource, type ManualSource, at } from '../../test/fakes';
import { logInvariantProblems } from '../core/log/invariants';
import { SessionLogSchema, type SessionLog } from '../core/log/schema';
import type { PoseFrame } from '../core/pose';
import { getRule } from '../core/rules/registry';
import { openTrace } from '../pose/traceSource';
import { App } from './App';
import type { AppDeps } from './deps';
import { spoken } from './speech/cueSpeaker';
import { NO_LOCAL_VOICE, NO_SPEECH } from './speech/voices';

const config = JSON.parse(readFileSync('public/config/targets.json', 'utf8'));

let created: Blob[];
let synth: FakeSpeechSynthesis;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(config), { status: 200 })));
  synth = new FakeSpeechSynthesis([fakeVoice('en-US', false, 'Network voice'), fakeVoice('en-US', true, 'On-device voice')]);
  // Frames are pushed a batch at a time, so speech starts at once rather than after the whole batch.
  synth.syncStart = true;
  vi.stubGlobal('speechSynthesis', synth);
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
  created = [];
  URL.createObjectURL = vi.fn((b: Blob) => {
    created.push(b);
    return `blob:file-${created.length}`;
  });
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function camera(): { src: ManualSource; feed: (s: Segment[]) => Promise<void> } {
  const src = manualSource();
  let lastT = 0;
  src.now = () => lastT;
  const feed = async (segments: Segment[]) => {
    const frames = kneeTrace({ side: 'left', segments, seed: Math.round(lastT) + 1 }).frames.map((f): PoseFrame => ({ ...f, t: f.t + lastT + 1 }));
    act(() => {
      for (const f of frames) {
        lastT = f.t;
        src.push(f);
      }
    });
    await act(async () => {}); // speech start events (asynchronous, as in a browser)
  };
  return { src, feed };
}

const deps = (src: ManualSource): AppDeps => ({ openCamera: async () => src, openTrace: (t) => openTrace(t, { speed: Infinity }) });
const speakBox = () => screen.findByRole('checkbox', { name: /speak cues aloud/i });

async function start(user: ReturnType<typeof userEvent.setup>, src: ManualSource, speak: boolean) {
  at('#/exercises/kneeExtension');
  render(<App deps={deps(src)} />);
  const box = await speakBox();
  expect(box).not.toBeChecked(); // off by default (AC 39)
  if (speak) await user.click(box);
  await user.click(screen.getByRole('button', { name: /seated knee extension, left leg/i }));
  await user.click(screen.getByRole('button', { name: /start the camera/i }));
  await screen.findByRole('heading', { name: /get into position/i });
}

/** Set-up → calibration → countdown → two held repetitions and a short one, a pause and a resume. */
async function playSet(feed: (s: Segment[]) => Promise<void>) {
  await feed([{ ms: 300, noPose: true }]);
  await feed([{ ms: 1200, flexion: 90 }, { ms: 2300, flexion: 90 }]);
  await feed([{ ms: 3100, flexion: 90 }]);
  await feed([...extension(5, 3500), ...extension(40, 1500)]);
  await feed([{ ms: 800, from: 90, to: 30 }, { ms: 900, noPose: true }]);
  await feed([{ ms: 1100, flexion: 90 }, { ms: 1100, flexion: 90 }]);
  await feed([{ ms: 3100, flexion: 90 }, ...extension(5, 3500)]);
}

async function downloadLog(user: ReturnType<typeof userEvent.setup>): Promise<SessionLog> {
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  await user.click(screen.getByText(/research export/i));
  await user.click(screen.getByRole('button', { name: /download session log/i }));
  return JSON.parse(await created.at(-1)!.text());
}

describe('spoken cues off (AC 39)', () => {
  it('speaks nothing, and the log has no spokenAt', async () => {
    const user = userEvent.setup();
    const { src, feed } = camera();
    await start(user, src, false);
    await playSet(feed);
    await user.keyboard('{Escape}');
    await screen.findByRole('heading', { name: /set summary/i });
    expect(synth.log).toEqual([]);
    const log = await downloadLog(user);
    expect(log.events.some((e) => e.type === 'cue')).toBe(true);
    expect(log.events.some((e) => 'spokenAt' in e)).toBe(false);
  });

  it('starts unticked again for the next set (chosen before each set)', async () => {
    const user = userEvent.setup();
    at('#/exercises/kneeExtension');
    render(<App deps={deps(camera().src)} />);
    await user.click(await speakBox());
    await user.click(screen.getByRole('button', { name: /seated knee extension, left leg/i }));
    await user.click(screen.getByRole('button', { name: /back to exercises/i }));
    expect(await speakBox()).not.toBeChecked();
  });
});

describe('spoken cues on (AC 39)', () => {
  it('speaks each shown cue, each count, the prompts and "can\'t see you well" with the on-device voice, and logs when each cue was spoken', async () => {
    const user = userEvent.setup();
    const { src, feed } = camera();
    await start(user, src, true);
    await playSet(feed);
    await user.keyboard('{Escape}');
    await screen.findByRole('heading', { name: /set summary/i });

    // Only the on-device voice is used.
    const voices = synth.log.flatMap((e) => (e.op === 'speak' ? [(e.voice as { name: string }).name] : []));
    expect(new Set(voices)).toEqual(new Set(['On-device voice']));

    const said = synth.spoken();
    expect(said[0]).toBe(spoken.calibration('kneeExtension', 'left', 'seated'));
    expect(said).toContain('Get ready. 3.');
    expect(said).toContain(getRule('ST-TRACKING-LOST')!.text);
    expect(said.at(-1)).toBe('Set ended. Your summary is on the screen.');

    const log = await downloadLog(user);
    expect(SessionLogSchema.safeParse(log).success).toBe(true);
    expect(logInvariantProblems(log)).toEqual([]);
    const cues = log.events.filter((e) => e.type === 'cue');
    expect(cues.map((c) => c.ruleId)).toEqual(expect.arrayContaining(['KE-HOLD-DONE', 'KE-RANGE-LOW']));
    // Every cue shown is spoken, in order, in the registry's words, and has a spokenAt on the log clock.
    const cueSpeech = said.filter((s) => cues.some((c) => s.startsWith(getRule(c.ruleId)!.text)));
    expect(cueSpeech).toHaveLength(cues.length);
    cues.forEach((c, i) => {
      expect(cueSpeech[i]!.startsWith(getRule(c.ruleId)!.text)).toBe(true);
      expect(c.spokenAt).toBeGreaterThanOrEqual(c.confirmT);
    });
    // Every repetition count, in order.
    const reps = log.frames.at(-1)!.rep;
    expect(reps).toBe(2);
    expect(said.flatMap((s) => s.match(/\b\d+ of 10\./g) ?? [])).toEqual(['1 of 10.', '2 of 10.']);
  });

  it('stops speaking when the patient goes back to the exercises mid-set', async () => {
    const user = userEvent.setup();
    const { src, feed } = camera();
    await start(user, src, true);
    await feed([{ ms: 300, noPose: true }]);
    await feed([{ ms: 1200, flexion: 90 }]);
    expect(synth.current).not.toBeNull();
    await user.click(screen.getByRole('button', { name: /back to exercises/i }));
    expect(synth.current).toBeNull();
    expect(synth.log.at(-1)).toEqual({ op: 'cancel' });
  });
});

describe('spoken cues unavailable (AC 39, C-2)', () => {
  it('cannot be turned on with only network voices, and says why', async () => {
    synth.voices = [fakeVoice('en-US', false), fakeVoice('en-GB', false)];
    at('#/exercises/kneeExtension');
    render(<App deps={deps(camera().src)} />);
    const box = await speakBox();
    expect(box).toBeDisabled();
    expect(screen.getByText(NO_LOCAL_VOICE)).toBeInTheDocument();
    expect(box).toHaveAccessibleDescription(NO_LOCAL_VOICE);
  });

  it('cannot be turned on with only on-device voices in another language', async () => {
    synth.voices = [fakeVoice('fr-FR', true)];
    at('#/exercises/kneeExtension');
    render(<App deps={deps(camera().src)} />);
    expect(await speakBox()).toBeDisabled();
    expect(screen.getByText(NO_LOCAL_VOICE)).toBeInTheDocument();
  });

  it('cannot be turned on where the browser cannot speak, and says why', async () => {
    vi.stubGlobal('speechSynthesis', undefined);
    at('#/exercises/kneeExtension');
    render(<App deps={deps(camera().src)} />);
    expect(await speakBox()).toBeDisabled();
    expect(screen.getByText(NO_SPEECH)).toBeInTheDocument();
  });

  it('becomes available when the browser loads an on-device voice after the page', async () => {
    synth.voices = [];
    at('#/exercises/kneeExtension');
    render(<App deps={deps(camera().src)} />);
    expect(await speakBox()).toBeDisabled();
    act(() => synth.setVoices([fakeVoice('en-GB', true)]));
    expect(await speakBox()).toBeEnabled();
    expect(screen.queryByText(NO_LOCAL_VOICE)).not.toBeInTheDocument();
  });
});
