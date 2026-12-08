// The speech edge and the voice choice (SPEC R-V10, C-2; PLANS.md §13.4 V4), with a fake
// `speechSynthesis` (jsdom has none).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeSpeechSynthesis, FakeUtterance, fakeVoice } from '../../../test/fakes';
import { currentVoice, NO_LOCAL_VOICE, NO_SPEECH, pickVoice } from './voices';
import { WebSpeech } from './webSpeech';

let synth: FakeSpeechSynthesis;
beforeEach(() => {
  synth = new FakeSpeechSynthesis();
  vi.stubGlobal('speechSynthesis', synth);
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
});
afterEach(() => vi.unstubAllGlobals());

describe('WebSpeech', () => {
  const local = fakeVoice('en-GB', true) as unknown as SpeechSynthesisVoice;

  it('speaks with the chosen on-device voice, never the browser default', () => {
    const s = new WebSpeech(synth as unknown as SpeechSynthesis, local);
    s.speak('Nice steady hold.');
    expect(synth.current?.voice).toBe(local);
    expect(synth.current?.lang).toBe('en-GB');
  });

  it('replaces the utterance in progress (cancel, then speak) and reports a start only for the current one', async () => {
    const s = new WebSpeech(synth as unknown as SpeechSynthesis, local);
    synth.autoStart = false;
    const started: string[] = [];
    s.speak('first', () => started.push('first'));
    const first = synth.current!;
    s.speak('second', () => started.push('second'));
    expect(synth.log.map((e) => e.op)).toEqual(['cancel', 'speak', 'cancel', 'speak']);
    // A late start event from the replaced utterance is ignored: it was never heard.
    first.onstart?.();
    synth.current!.onstart?.();
    expect(started).toEqual(['second']);
    expect(s.speaking).toBe(true);
    synth.finish();
    expect(s.speaking).toBe(false);
  });

  it('stops at once on cancel, and a cancelled utterance is never reported as started', async () => {
    const s = new WebSpeech(synth as unknown as SpeechSynthesis, local);
    const started: string[] = [];
    s.speak('Try to straighten your knee a little more.', () => started.push('cue'));
    s.cancel();
    expect(s.speaking).toBe(false);
    await Promise.resolve();
    expect(started).toEqual([]);
  });
});

describe('voice choice (on-device English voices only)', () => {
  it('picks an on-device English voice, preferring the browser\'s English variant', () => {
    const voices = [fakeVoice('en-US', false), fakeVoice('en-US', true), fakeVoice('en-GB', true), fakeVoice('fr-FR', true)];
    expect(pickVoice(voices, ['en-GB', 'en'])?.lang).toBe('en-GB');
    expect(pickVoice(voices, ['fr-FR', 'en-US'])?.lang).toBe('en-US');
    expect(pickVoice(voices, ['de-DE'])?.localService).toBe(true);
    expect(pickVoice([{ ...fakeVoice('en_AU', true) }], ['en-AU'])?.lang).toBe('en_AU');
  });

  it('never picks a network voice, nor a non-English one', () => {
    expect(pickVoice([fakeVoice('en-US', false), fakeVoice('en-GB', false)], ['en-US'])).toBeNull();
    expect(pickVoice([fakeVoice('fr-FR', true), fakeVoice('de-DE', true)], ['fr-FR'])).toBeNull();
  });

  it('says why when there is no on-device voice, or no speech at all', () => {
    synth.voices = [fakeVoice('en-US', false)];
    expect(currentVoice()).toEqual({ voice: null, reason: NO_LOCAL_VOICE });
    vi.stubGlobal('speechSynthesis', undefined);
    expect(currentVoice()).toEqual({ voice: null, reason: NO_SPEECH });
  });
});
