// The browser edge for spoken cues (SPEC R-V10): `speechSynthesis` with one on-device voice. Each new
// utterance replaces the one in progress, so speech never runs behind the screen. Events from an
// utterance that has been replaced or cancelled are ignored, so a cancelled cue is never reported as
// spoken.

/** What `CueSpeaker` needs from a speech engine (a fake in tests). */
export interface SpeechPort {
  /** Speaks `text` at once, replacing anything being spoken. `onStart` runs when it starts to be heard. */
  speak(text: string, onStart?: () => void): void;
  /** Stops anything being spoken or waiting to be. */
  cancel(): void;
  /** True from `speak` until that utterance ends or is cancelled or replaced. */
  readonly speaking: boolean;
}

export class WebSpeech implements SpeechPort {
  private current: SpeechSynthesisUtterance | null = null;

  constructor(
    private readonly synth: SpeechSynthesis,
    private readonly voice: SpeechSynthesisVoice,
  ) {}

  get speaking(): boolean {
    return this.current !== null;
  }

  speak(text: string, onStart?: () => void): void {
    this.cancel();
    const u = new SpeechSynthesisUtterance(text);
    // Always set the voice: the browser's default may be a network voice (C-2).
    u.voice = this.voice;
    u.lang = this.voice.lang;
    u.onstart = () => {
      if (this.current === u) onStart?.();
    };
    u.onend = u.onerror = () => {
      if (this.current === u) this.current = null;
    };
    this.current = u;
    this.synth.speak(u);
  }

  cancel(): void {
    this.current = null;
    this.synth.cancel();
  }
}
