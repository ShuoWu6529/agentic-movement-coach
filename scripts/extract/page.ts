// The browser half of `extract` (PLANS.md §7): decodes a video one frame at a time and runs the app's
// own PoseEngine (same model file, VIDEO running mode) and brightness measure on each frame. Driven by
// scripts/extract.mjs through Playwright; every frame goes back to Node, nothing leaves the computer.
//
// Frame stepping: the video plays, and on each requestVideoFrameCallback the presented frame is taken
// as a VideoFrame and drawn to a canvas, and playback pauses while the model runs, then resumes. Each
// picture is timed by the VideoFrame's own timestamp, not the callback's: on a busy machine the video can
// move on to the next frame before the callback runs, and the picture taken is then that next frame
// (found 2026-12-06: about 0.2% of frames of a 1080p clip were stored under the previous frame's time).
//
// On real 1080p clips playback sometimes drops a frame, and the browser's counters do not always show it.
// So any interval longer than 1.5 × the recent median (or a jump in `presentedFrames`) is checked: extract
// seeks to just before the frame that ended the gap, which shows the frame preceding it in the video. If
// that frame was not processed it is processed now, in order, and playback continues from it; if it is
// the last frame processed, the gap is in the recording. A gap it cannot check is a skipped frame, which
// makes extract fail rather than write a trace with missing frames.

import { lumaContext, measureLuma } from '../../src/pose/camera';
import { createPoseEngine } from '../../src/pose/poseEngine';

export interface ExtractOptions {
  url: string;
  /** Also send each decoded frame as I420 (for a .y4m fake-camera file). */
  y4m: boolean;
  /** Model delegate; by default the app's choice (GPU, falling back to CPU). */
  delegate?: 'GPU' | 'CPU';
  /** Scale frames down (never up) to fit this size before the model and the .y4m see them. */
  fit?: { width: number; height: number };
}

export interface ExtractSummary {
  width: number;
  height: number;
  delegate: 'GPU' | 'CPU';
  frames: number;
  skipped: number;
  repeats: number;
  duration: number;
}

/** A picture taken from the video, with the time of the frame it shows. */
interface Shown {
  /** The picture's own media time (VideoFrame timestamp), in ms. */
  t: number;
  /** The media time the frame callback reported, in ms; differs from `t` when the video moved on first. */
  reportedT: number;
  presented: number;
}

/** True when the picture is the frame the callback reported. */
const settled = (s: Shown) => Math.abs(s.t - s.reportedT) < 0.5;

export interface ExtractFrame {
  t: number;
  lm: number[] | null;
  world: number[] | null;
  luma?: number;
}

declare global {
  interface Window {
    runExtract(opts: ExtractOptions): Promise<ExtractSummary>;
    __extractFrame(frame: ExtractFrame): Promise<void>;
    __extractI420(b64: string): Promise<void>;
  }
}

/** RGBA → planar I420 (BT.601, limited range), as base64. Odd sizes round the chroma planes up. */
function i420Base64(img: ImageData): string {
  const { width: w, height: h, data } = img;
  const cw = Math.ceil(w / 2);
  const ch = Math.ceil(h / 2);
  const out = new Uint8Array(w * h + 2 * cw * ch);
  for (let i = 0, p = 0; i < w * h; i++, p += 4) {
    out[i] = Math.round(16 + (65.481 * data[p]! + 128.553 * data[p + 1]! + 24.966 * data[p + 2]!) / 255);
  }
  const u0 = w * h;
  const v0 = u0 + cw * ch;
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      let r = 0, g = 0, b = 0, n = 0;
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const sx = 2 * x + dx, sy = 2 * y + dy;
          if (sx >= w || sy >= h) continue;
          const p = 4 * (sy * w + sx);
          r += data[p]!; g += data[p + 1]!; b += data[p + 2]!; n++;
        }
      }
      r /= n; g /= n; b /= n;
      out[u0 + y * cw + x] = Math.round(128 + (-37.797 * r - 74.203 * g + 112 * b) / 255);
      out[v0 + y * cw + x] = Math.round(128 + (112 * r - 93.786 * g - 18.214 * b) / 255);
    }
  }
  let s = '';
  for (let i = 0; i < out.length; i += 0x8000) s += String.fromCharCode(...out.subarray(i, i + 0x8000));
  return btoa(s);
}

window.runExtract = async ({ url, y4m, delegate, fit }) => {
  const t0 = performance.now();
  const engine = await createPoseEngine({ delegate });
  console.info(`extract: model ready on ${engine.delegate} after ${Math.round(performance.now() - t0)} ms`);

  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  document.body.append(video);
  const canvas = document.createElement('canvas');
  let ctx: CanvasRenderingContext2D | null = null;
  const lctx = lumaContext()!;
  /** Copies the video's current picture to the canvas, with the media time of the frame it shows. */
  const grab = (meta: VideoFrameCallbackMetadata): Shown => {
    const vf = new VideoFrame(video);
    try {
      if (!ctx) {
        const scale = fit ? Math.min(1, fit.width / video.videoWidth, fit.height / video.videoHeight) : 1;
        canvas.width = Math.round(video.videoWidth * scale);
        canvas.height = Math.round(video.videoHeight * scale);
        ctx = canvas.getContext('2d', { willReadFrequently: y4m })!;
      }
      ctx.drawImage(vf, 0, 0, canvas.width, canvas.height);
      return { t: vf.timestamp / 1000, reportedT: meta.mediaTime * 1000, presented: meta.presentedFrames };
    } finally {
      vf.close();
    }
  };
  // The first frame is presented when the video loads, before playback, so its callback is set first.
  const first = new Promise<Shown>((resolve) => video.requestVideoFrameCallback((_now, meta) => resolve(grab(meta))));
  video.src = url;
  await new Promise<void>((resolve, reject) => {
    video.addEventListener('loadeddata', () => resolve(), { once: true });
    video.addEventListener('error', () => reject(new Error(`the browser cannot decode this video (${video.error?.message || `media error ${video.error?.code}`})`)), { once: true });
  });

  let frames = 0;
  let skipped = 0;
  let repeats = 0;
  let recovered = 0;
  let movedOn = 0;
  let lastPresented = -1;
  let lastT = -Infinity;
  let detectMs = 0;
  const loopStart = performance.now();

  /** Runs the model on the grabbed frame, unless it is one already done (a repeat). */
  const handle = async (s: Shown) => {
    lastPresented = s.presented;
    const t = s.t;
    if (t <= lastT) {
      repeats++;
      return;
    }
    lastT = t;
    const luma = measureLuma(canvas, lctx);
    const d0 = performance.now();
    const pose = await engine.detect(canvas, t);
    detectMs += performance.now() - d0;
    await window.__extractFrame({ t, lm: pose?.lm ?? null, world: pose?.world ?? null, ...(luma !== undefined ? { luma } : {}) });
    if (y4m) await window.__extractI420(i420Base64(ctx!.getImageData(0, 0, canvas.width, canvas.height)));
    frames++;
  };

  await handle(await first);

  return new Promise<ExtractSummary>((resolve, reject) => {
    let ended = false;
    let busy = false;
    let done = false;
    // Recent frame intervals, for spotting a gap that is a missing frame.
    const intervals: number[] = [];
    const medianInterval = (): number | null => {
      if (intervals.length < 5) return null;
      const sorted = [...intervals].sort((a, b) => a - b);
      return sorted[Math.floor(sorted.length / 2)]!;
    };
    /** Gaps already checked and found to be in the recording itself, by the time of the frame after them. */
    const verified = new Set<number>();
    const tries = new Map<number, number>();
    let probing: { gapT: number; timer: ReturnType<typeof setTimeout> | null } | null = null;

    const fail = (e: unknown) => reject(e instanceof Error ? e : new Error(String(e)));
    const finish = () => {
      if (done) return;
      done = true;
      if (endProbe?.timer) clearTimeout(endProbe.timer);
      engine.close();
      const total = performance.now() - loopStart;
      console.info(
        `extract: ${frames} frames in ${Math.round(total)} ms, ${Math.round(detectMs / Math.max(frames, 1))} ms per frame in the model` +
          (recovered ? `; ${recovered} frame(s) dropped in playback and recovered by seeking back` : '') +
          (verified.size ? `; ${verified.size} longer interval(s) checked and found in the recording` : '') +
          (movedOn ? `; ${movedOn} picture(s) taken after the video had moved on, timed by the frame shown` : ''),
      );
      resolve({ width: canvas.width, height: canvas.height, delegate: engine.delegate, frames, skipped, repeats, duration: video.duration * 1000 });
    };
    /**
     * At the end of the video a dropped last frame leaves no later frame to show the gap, so extract seeks
     * to just before the end: a frame there that was not processed is taken in order (after any frame
     * still missing before it). A few tries, then it stops.
     */
    let endProbe: { tries: number; timer: ReturnType<typeof setTimeout> | null; active: boolean } | null = null;
    const atEnd = () => {
      if (done) return;
      endProbe ??= { tries: 0, timer: null, active: false };
      if (endProbe.tries >= 4) {
        finish();
        return;
      }
      endProbe.tries++;
      endProbe.active = true;
      ended = false;
      const ep = endProbe;
      video.addEventListener(
        'seeked',
        () => {
          // No callback means the frame on screen did not change: it is the last one processed.
          ep.timer = setTimeout(() => {
            if (ep.active) finish();
          }, 500);
        },
        { once: true },
      );
      video.requestVideoFrameCallback(onFrame);
      video.currentTime = Math.max(0, video.duration - 0.0005);
    };
    video.addEventListener('ended', () => {
      ended = true;
      if (!busy && !probing && !endProbe?.active) atEnd();
    });
    video.addEventListener('error', () => fail(new Error(`decoding failed (${video.error?.message || video.error?.code})`)));

    const playOn = () => {
      busy = false;
      if (ended || video.ended) {
        atEnd();
        return;
      }
      video.requestVideoFrameCallback(onFrame);
      video.play().catch(fail);
    };

    /** Processes a frame and records its interval, then plays on. */
    const take = async (s: Shown, countInterval: boolean) => {
      const t = s.t;
      if (countInterval && t > lastT && Number.isFinite(lastT)) {
        intervals.push(t - lastT);
        if (intervals.length > 61) intervals.shift();
      }
      await handle(s);
      playOn();
    };

    /**
     * Seeks to just before `gapT`, the frame after a suspicious gap: the frame shown there is the one
     * that precedes it in the video. If that is the last frame processed, nothing is missing.
     */
    const probe = (gapT: number) => {
      const n = tries.get(gapT) ?? 0;
      if (n >= 4) {
        // Counted as skipped, so extract fails; playback goes on to report any others.
        skipped++;
        console.info(`extract: could not check the gap before ${gapT.toFixed(1)} ms`);
        verified.add(gapT);
        playOn();
        return;
      }
      tries.set(gapT, n + 1);
      const r = { gapT, timer: null as ReturnType<typeof setTimeout> | null };
      probing = r;
      video.addEventListener(
        'seeked',
        () => {
          // A seek that shows no new frame gives no callback; then the gap cannot be checked this way.
          r.timer = setTimeout(() => {
            if (probing !== r) return;
            probing = null;
            probe(gapT);
          }, 500);
        },
        { once: true },
      );
      video.requestVideoFrameCallback(onFrame);
      video.currentTime = (gapT - Math.min(1, (gapT - lastT) / 4)) / 1000;
      busy = false;
    };

    const onFrame = async (_now: number, meta: VideoFrameCallbackMetadata) => {
      busy = true;
      const s = grab(meta);
      video.pause();
      try {
        const t = s.t;
        const med = medianInterval();
        if (endProbe?.active && !probing) {
          endProbe.active = false;
          if (endProbe.timer !== null) clearTimeout(endProbe.timer);
          lastPresented = -1;
          if (!settled(s)) {
            // The picture is not yet the frame the seek reached: look again, and count it if it never is.
            busy = false;
            if (endProbe.tries >= 4) {
              skipped++;
              finish();
            } else atEnd();
            return;
          }
          if (t <= lastT) {
            finish();
            return;
          }
          if (med !== null && t - lastT > 1.5 * med && !verified.has(t)) {
            probe(t);
            return;
          }
          recovered++;
          await handle(s);
          finish();
          return;
        }
        if (probing) {
          const r = probing;
          probing = null;
          if (r.timer !== null) clearTimeout(r.timer);
          lastPresented = -1;
          if (!settled(s)) {
            // The picture is not yet the frame the seek reached, so it cannot show what precedes the gap.
            probe(r.gapT);
            return;
          }
          if (t <= lastT) {
            // The frame before the gap is the last one processed: the gap is in the recording.
            verified.add(r.gapT);
            repeats++;
            busy = false;
            playOn();
            return;
          }
          if (t >= r.gapT) {
            // Should not happen: the seek did not land before the gap. Count it rather than guess.
            skipped++;
            verified.add(r.gapT);
            console.info(`extract: the seek before ${r.gapT.toFixed(1)} ms landed at ${t.toFixed(1)} ms`);
            await take(s, false);
            return;
          }
          // A frame playback dropped. If there is still a gap before it, look further back first.
          if (med !== null && t - lastT > 1.5 * med) {
            probe(t);
            return;
          }
          recovered++;
          await take(s, true);
          return;
        }
        // In playback, a picture of a later frame than reported is still timed right; the frame it skipped
        // shows as a gap below and is recovered by seeking back.
        if (!settled(s)) movedOn++;
        const jumped = lastPresented >= 0 && s.presented > lastPresented + 1;
        const long = med !== null && t - lastT > 1.5 * med;
        if (Number.isFinite(lastT) && t > lastT && !verified.has(t) && (jumped || long)) {
          probe(t);
          return;
        }
        await take(s, !verified.has(t));
      } catch (e) {
        fail(e);
      }
    };
    video.requestVideoFrameCallback(onFrame);
    video.play().catch(fail);
  });
};
