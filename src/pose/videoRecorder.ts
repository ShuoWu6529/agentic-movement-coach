// VideoRecorder (SPEC R-V6, R-V8, O-15; PLANS.md §13.2 "Recording"): records the camera's own
// MediaStream with MediaRecorder, only when the patient chose "Record video for review". The video is
// kept in this tab's memory as one Blob and an object URL for the review and the download. Nothing here
// sends it anywhere or writes it to browser storage (no IndexedDB, OPFS, Cache Storage or localStorage),
// and the session log never contains it (C-2, C-7).
//
// `startT` is when recording started, on the log clock (ms from session start, like frame `t`), so an
// event at log time `t` is at `(t − startT) / 1000` s of the video (R-V8). It is the capture time of
// the newest camera frame when recording starts (`frameT`), plus a measured start offset: the recorder's
// first frame came a median 2.5 frames (≈ 83 ms) after that frame in the V3 alignment check (two
// development clips, 16 events, headless Chromium, fake camera at 30 fps; PLANS.md V3 progress).
// Anchoring on the recorder's start event instead put the video about 4 frames early. Where no frame
// time is available, the start event is used.

/**
 * Formats tried in order. H.264 in MP4 first: it has a duration, so the review seeks exactly, and it
 * starts without stalling the camera. Plain `video/mp4` gives VP9 in Chromium, whose encoder held the
 * camera's frames for 120–350 ms when it started (V3 probe, 2026-12-08), long enough to send the
 * countdown back to set-up. VP8 WebM is the light fallback; WebM has no duration in the file.
 */
export const VIDEO_TYPES = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp8', 'video/webm'] as const;
/** About 19 MB a minute. */
export const VIDEO_BITS_PER_SECOND = 2_500_000;
/** Recording stops by itself after 10 minutes; the set goes on (PLANS.md §13.2). */
export const RECORDING_LIMIT_MS = 10 * 60 * 1000;
/** Measured lag from the newest camera frame at start to the recording's first frame (see above). */
export const RECORDING_START_OFFSET_MS = 80;
/** How long `stop()` waits for the recorder's last data before giving up. */
const STOP_TIMEOUT_MS = 5000;

export interface RecordedVideo {
  blob: Blob;
  /** Object URL for the review and the download; revoked when the video is deleted or dropped. */
  url: string;
  /** The format the recorder produced, e.g. `video/mp4;codecs=vp9`. */
  mimeType: string;
  /** Log-clock time (ms) at which recording started. */
  startT: number;
  /** Log-clock time (ms) at which recording stopped. */
  stopT: number;
  /** Recording stopped at the 10-minute limit before the set ended. */
  stoppedAtLimit: boolean;
}

type RecorderCtor = {
  new (stream: MediaStream, options?: MediaRecorderOptions): MediaRecorder;
  isTypeSupported(type: string): boolean;
};

export interface VideoRecorderOptions {
  /** The log clock: ms from session start (the camera source's `now`). */
  now: () => number;
  /** Log-clock capture time of the newest camera frame (the camera source's `latestFrameT`). */
  frameT?: () => number | null;
  limitMs?: number;
  /** Called once when recording stops at the limit. */
  onLimit?: () => void;
  /** Called once if the recorder fails; the set goes on without a video. */
  onError?: (message: string) => void;
  MediaRecorderImpl?: RecorderCtor;
  createUrl?: (blob: Blob) => string;
}

export function pickVideoType(isTypeSupported: (type: string) => boolean): string | undefined {
  return VIDEO_TYPES.find((t) => {
    try {
      return isTypeSupported(t);
    } catch {
      return false;
    }
  });
}

/** True when this browser can record video at all (the record choice is offered only then). */
export function canRecordVideo(impl: RecorderCtor | undefined = globalThis.MediaRecorder): boolean {
  return typeof impl === 'function' && pickVideoType((t) => impl.isTypeSupported(t)) !== undefined;
}

export class VideoRecorder {
  private rec: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private startT: number | null = null;
  private stopT: number | null = null;
  private limitTimer: ReturnType<typeof setTimeout> | null = null;
  private stoppedAtLimit = false;
  private failed = false;
  private discarded = false;
  private stopped: Promise<void> | null = null;
  private resolveStopped: (() => void) | null = null;

  constructor(
    private readonly stream: MediaStream,
    private readonly opts: VideoRecorderOptions,
  ) {}

  get active(): boolean {
    return this.rec !== null && this.rec.state !== 'inactive' && !this.failed;
  }

  start(): void {
    if (this.rec || this.discarded) return;
    const Impl = this.opts.MediaRecorderImpl ?? globalThis.MediaRecorder;
    const mimeType = Impl ? pickVideoType((t) => Impl.isTypeSupported(t)) : undefined;
    if (!Impl || !mimeType) return this.fail('This browser cannot record video.');
    let rec: MediaRecorder;
    try {
      rec = new Impl(this.stream, { mimeType, videoBitsPerSecond: VIDEO_BITS_PER_SECOND });
    } catch (e) {
      return this.fail(`The video could not be recorded (${String(e)}).`);
    }
    this.rec = rec;
    const anchor = this.opts.frameT?.() ?? null;
    this.stopped = new Promise((r) => (this.resolveStopped = r));
    rec.ondataavailable = (e) => {
      if (!this.discarded && e.data.size > 0) this.chunks.push(e.data);
    };
    rec.onstart = (e) => {
      if (anchor !== null) {
        this.startT = anchor + RECORDING_START_OFFSET_MS;
        return;
      }
      // No frame time: the event's own time stamp is on the page clock, as the log clock's origin is;
      // take off the time the event waited before this handler ran.
      const waited = typeof e.timeStamp === 'number' && e.timeStamp > 0 ? Math.max(0, performance.now() - e.timeStamp) : 0;
      this.startT = Math.max(0, this.opts.now() - waited);
    };
    rec.onstop = () => {
      this.stopT ??= this.opts.now();
      this.clearLimit();
      this.resolveStopped?.();
    };
    rec.onerror = () => {
      this.fail('The video recording stopped because of an error.');
      this.resolveStopped?.();
    };
    try {
      rec.start(1000);
    } catch (e) {
      this.rec = null;
      return this.fail(`The video could not be recorded (${String(e)}).`);
    }
    this.limitTimer = setTimeout(() => {
      if (!this.active) return;
      this.stoppedAtLimit = true;
      this.stopT = this.opts.now();
      this.rec?.stop();
      this.opts.onLimit?.();
    }, this.opts.limitMs ?? RECORDING_LIMIT_MS);
  }

  /** Stops recording and returns the video, or null if nothing was recorded. */
  async stop(): Promise<RecordedVideo | null> {
    const rec = this.rec;
    if (!rec || this.discarded) return null;
    if (rec.state !== 'inactive') {
      this.stopT = this.opts.now();
      try {
        rec.stop();
      } catch {
        // Already stopping; wait for its stop event below.
      }
    }
    await Promise.race([this.stopped, new Promise((r) => setTimeout(r, STOP_TIMEOUT_MS))]);
    this.clearLimit();
    if (this.discarded || this.failed || this.chunks.length === 0 || this.startT === null) return null;
    const mimeType = rec.mimeType || this.chunks[0]!.type || 'video/webm';
    const blob = new Blob(this.chunks, { type: mimeType });
    this.chunks = [];
    const url = this.opts.createUrl ? this.opts.createUrl(blob) : URL.createObjectURL(blob);
    return { blob, url, mimeType, startT: this.startT, stopT: this.stopT ?? this.opts.now(), stoppedAtLimit: this.stoppedAtLimit };
  }

  /** Stops recording and drops everything recorded so far. */
  discard(): void {
    this.discarded = true;
    this.clearLimit();
    this.chunks = [];
    const rec = this.rec;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        // Nothing to keep either way.
      }
    }
  }

  private fail(message: string): void {
    if (this.failed) return;
    this.failed = true;
    this.chunks = [];
    this.clearLimit();
    this.opts.onError?.(message);
  }

  private clearLimit(): void {
    if (this.limitTimer !== null) clearTimeout(this.limitTimer);
    this.limitTimer = null;
  }
}
