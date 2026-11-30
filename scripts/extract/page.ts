// The browser half of `extract` (PLANS.md §7): decodes a video one frame at a time and runs the app's
// own PoseEngine (same model file, VIDEO running mode) and brightness measure on each frame. Driven by
// scripts/extract.mjs through Playwright; every frame goes back to Node, nothing leaves the computer.
//
// Frame stepping: the video plays, and on each requestVideoFrameCallback the presented frame is drawn
// to a canvas and playback pauses while the model runs, then resumes. `presentedFrames` must go up by
// exactly one per callback; any gap is a skipped frame, which makes extract fail rather than write a
// trace with missing frames.

import { lumaContext, measureLuma } from '../../src/pose/camera';
import { createPoseEngine } from '../../src/pose/poseEngine';

export interface ExtractOptions {
  url: string;
  /** Also send each decoded frame as I420 (for a .y4m fake-camera file). */
  y4m: boolean;
  /** Model delegate; by default the app's choice (GPU, falling back to CPU). */
  delegate?: 'GPU' | 'CPU';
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

window.runExtract = async ({ url, y4m, delegate }) => {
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
  /** Copies the frame being presented, before anything can move the video on. */
  const grab = () => {
    if (!ctx) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      ctx = canvas.getContext('2d', { willReadFrequently: y4m })!;
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  };
  // The first frame is presented when the video loads, before playback, so its callback is set first.
  const first = new Promise<VideoFrameCallbackMetadata>((resolve) =>
    video.requestVideoFrameCallback((_now, meta) => {
      grab();
      resolve(meta);
    }),
  );
  video.src = url;
  await new Promise<void>((resolve, reject) => {
    video.addEventListener('loadeddata', () => resolve(), { once: true });
    video.addEventListener('error', () => reject(new Error(`the browser cannot decode this video (${video.error?.message || `media error ${video.error?.code}`})`)), { once: true });
  });

  let frames = 0;
  let skipped = 0;
  let repeats = 0;
  let lastPresented = -1;
  let lastT = -Infinity;
  let detectMs = 0;
  const loopStart = performance.now();

  /** Runs the model on the grabbed frame. */
  const handle = async (meta: VideoFrameCallbackMetadata) => {
    if (lastPresented >= 0 && meta.presentedFrames > lastPresented + 1) skipped += meta.presentedFrames - lastPresented - 1;
    lastPresented = meta.presentedFrames;
    const t = meta.mediaTime * 1000;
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
    const fail = (e: unknown) => reject(e instanceof Error ? e : new Error(String(e)));
    const finish = () => {
      if (done) return;
      done = true;
      engine.close();
      const total = performance.now() - loopStart;
      console.info(`extract: ${frames} frames in ${Math.round(total)} ms, ${Math.round(detectMs / Math.max(frames, 1))} ms per frame in the model`);
      resolve({ width: canvas.width, height: canvas.height, delegate: engine.delegate, frames, skipped, repeats, duration: video.duration * 1000 });
    };
    video.addEventListener('ended', () => {
      ended = true;
      if (!busy) finish();
    });
    video.addEventListener('error', () => fail(new Error(`decoding failed (${video.error?.message || video.error?.code})`)));

    const onFrame = async (_now: number, meta: VideoFrameCallbackMetadata) => {
      busy = true;
      grab();
      video.pause();
      try {
        await handle(meta);
      } catch (e) {
        fail(e);
        return;
      }
      busy = false;
      if (ended || video.ended) {
        finish();
        return;
      }
      video.requestVideoFrameCallback(onFrame);
      video.play().catch(fail);
    };
    video.requestVideoFrameCallback(onFrame);
    video.play().catch(fail);
  });
};
