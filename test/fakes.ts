// Test doubles for the browser edges: a 2D canvas context that records drawing calls (jsdom has no
// canvas) and a FrameSource the test pushes frames into by hand.

import { vi } from 'vitest';
import type { PoseFrame } from '../src/core/pose';
import type { PoseTrace } from '../src/core/trace/schema';
import type { FrameSource } from '../src/pose/types';

export interface RecordingContext {
  calls: Array<{ op: string; args: unknown[] }>;
  [k: string]: unknown;
}

export function recordingContext(canvas?: HTMLCanvasElement): CanvasRenderingContext2D & RecordingContext {
  const calls: RecordingContext['calls'] = [];
  const op = (name: string) => (...args: unknown[]) => void calls.push({ op: name, args });
  return {
    canvas,
    calls,
    clearRect: op('clearRect'),
    beginPath: op('beginPath'),
    moveTo: op('moveTo'),
    lineTo: op('lineTo'),
    stroke: op('stroke'),
    arc: op('arc'),
    fill: op('fill'),
    drawImage: op('drawImage'),
    getImageData: () => ({ data: new Uint8ClampedArray(4) }),
    lineWidth: 1,
    strokeStyle: '',
    fillStyle: '',
    globalAlpha: 1,
  } as unknown as CanvasRenderingContext2D & RecordingContext;
}

export const contexts = new WeakMap<HTMLCanvasElement, ReturnType<typeof recordingContext>>();

export function installCanvasStub(): void {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    let ctx = contexts.get(this);
    if (!ctx) {
      ctx = recordingContext(this);
      contexts.set(this, ctx);
    }
    return ctx as never;
  });
}

export interface ManualSource extends FrameSource {
  push(f: PoseFrame): void;
  pushAll(frames: readonly PoseFrame[]): void;
  started: boolean;
  stopped: boolean;
}

/**
 * A camera-like source driven by the test: Start and Resume are pressed by hand, as with a camera.
 * `now` is null, which keeps the wall-clock watchdog off.
 */
export function manualSource(size = { width: 640, height: 480 }): ManualSource {
  let sink: ((f: PoseFrame) => void) | null = null;
  const src: ManualSource = {
    info: {
      kind: 'camera',
      size,
      camera: { w: size.width, h: size.height, fps: 30 },
      model: { variant: 'full', delegate: 'CPU' },
      clock: () => 'callback',
    },
    video: null,
    mirrored: false,
    now: null,
    started: false,
    stopped: false,
    start(onFrame) {
      sink = onFrame;
      src.started = true;
    },
    stop() {
      src.stopped = true;
    },
    push(f) {
      sink?.(f);
    },
    pushAll(frames) {
      for (const f of frames) sink?.(f);
    },
  };
  return src;
}

/** Shifts a trace's frames so they follow on from `afterT`. */
export function after(trace: PoseTrace, afterT: number): PoseFrame[] {
  return trace.frames.map((f) => ({ ...f, t: f.t + afterT + 1 }));
}

/**
 * A MediaRecorder stand-in (jsdom has none). Every instance is kept in `FakeMediaRecorder.instances`,
 * so a test can see whether one was constructed at all (AC 33), and drive its events by hand.
 */
export class FakeMediaRecorder {
  static instances: FakeMediaRecorder[] = [];
  static supported: readonly string[] = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp8', 'video/webm'];
  static isTypeSupported(type: string): boolean {
    return FakeMediaRecorder.supported.includes(type);
  }
  static reset(): void {
    FakeMediaRecorder.instances = [];
    FakeMediaRecorder.supported = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp8', 'video/webm'];
  }

  state: 'inactive' | 'recording' | 'paused' = 'inactive';
  readonly mimeType: string;
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstart: ((e: { timeStamp: number }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;
  timeslice: number | undefined;

  constructor(
    readonly stream: MediaStream,
    readonly options: MediaRecorderOptions = {},
  ) {
    this.mimeType = options.mimeType === 'video/mp4' ? 'video/mp4;codecs=vp9' : (options.mimeType ?? 'video/webm');
    // (A real recorder reports the codec it chose; the fake echoes the request, with VP9 for plain MP4.)
    FakeMediaRecorder.instances.push(this);
  }

  start(timeslice?: number): void {
    this.state = 'recording';
    this.timeslice = timeslice;
    queueMicrotask(() => this.onstart?.({ timeStamp: 0 }));
  }

  /** Hands the recorder a chunk of "video". */
  emit(bytes = 'chunk'): void {
    this.ondataavailable?.({ data: new Blob([bytes], { type: this.mimeType }) });
  }

  stop(): void {
    if (this.state === 'inactive') return;
    this.state = 'inactive';
    queueMicrotask(() => {
      this.emit('last');
      this.onstop?.();
    });
  }
}

/** A stand-in MediaStream; the fake recorder never reads it. */
export const fakeStream = (): MediaStream => ({ id: 'fake-stream', getTracks: () => [] }) as unknown as MediaStream;

/** A `SpeechSynthesisUtterance` stand-in (jsdom has none). */
export class FakeUtterance {
  voice: unknown = null;
  lang = '';
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(readonly text: string) {}
}

export interface FakeVoice {
  name: string;
  lang: string;
  localService: boolean;
  default: boolean;
  voiceURI: string;
}

export const fakeVoice = (lang: string, localService: boolean, name = `${lang} ${localService ? 'local' : 'network'}`): FakeVoice => ({
  name, lang, localService, default: false, voiceURI: name,
});

/**
 * A `speechSynthesis` stand-in: keeps what was spoken and cancelled. Like a browser, an utterance's
 * `start` event comes after `speak` returns (a microtask here), and only for the utterance being spoken;
 * `cancel` ends it with an error event. `finish()` ends the current one as if it had been said in full.
 */
export class FakeSpeechSynthesis extends EventTarget {
  log: Array<{ op: 'speak'; text: string; voice: unknown } | { op: 'cancel' }> = [];
  current: FakeUtterance | null = null;
  autoStart = true;
  /** Start events run inside `speak` (for tests that push a batch of frames at once). */
  syncStart = false;

  constructor(public voices: FakeVoice[] = [fakeVoice('en-US', true)]) {
    super();
  }

  getVoices(): FakeVoice[] {
    return this.voices;
  }

  setVoices(voices: FakeVoice[]): void {
    this.voices = voices;
    this.dispatchEvent(new Event('voiceschanged'));
  }

  speak(u: FakeUtterance): void {
    this.log.push({ op: 'speak', text: u.text, voice: u.voice });
    this.current = u;
    if (this.syncStart) u.onstart?.();
    else if (this.autoStart) queueMicrotask(() => this.current === u && u.onstart?.());
  }

  cancel(): void {
    this.log.push({ op: 'cancel' });
    const u = this.current;
    this.current = null;
    u?.onerror?.();
  }

  finish(): void {
    const u = this.current;
    this.current = null;
    u?.onend?.();
  }

  spoken(): string[] {
    return this.log.flatMap((e) => (e.op === 'speak' ? [e.text] : []));
  }
}

/** Opens the app at a route (SPEC R-W1), for example `at('#/exercises/kneeExtension')`, before it renders. */
export function at(hash: string): void {
  window.history.replaceState(null, '', hash);
}
