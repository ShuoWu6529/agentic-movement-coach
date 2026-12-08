// PoseEngine (R-F1, PLANS.md §2 principle 4): MediaPipe PoseLandmarker in VIDEO mode, on the device.
// The "full" model only: there is no lighter fallback (SPEC R-F1, O-6). A device too slow for it fails
// the framing check on frame rate.
// `detect` is async from day one so inference can move to a worker without changing callers.
// Model and wasm are self-hosted under BASE_URL (C-2): no third-party requests at runtime. MediaPipe's
// own usage logger is refused before the model loads (`offSiteGuard.ts`).

import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import { blockOffSiteFetch } from './offSiteGuard';
import { LM_STRIDE, NUM_LANDMARKS, WORLD_STRIDE } from '../core/trace/schema';

export interface PoseResult {
  lm: number[];
  world: number[];
}

export interface PoseEngine {
  readonly variant: 'full';
  readonly delegate: 'GPU' | 'CPU';
  /** The live camera passes its video element; `extract` passes a canvas holding one decoded video frame. */
  detect(frame: HTMLVideoElement | HTMLCanvasElement, timestampMs: number): Promise<PoseResult | null>;
  close(): void;
}

const BASE = import.meta.env.BASE_URL;

/**
 * The app tries the GPU delegate first and falls back to CPU. `extract` may ask for one delegate
 * (headless browsers often have only a software GPU, which is much slower than the CPU path).
 */
export async function createPoseEngine(opts: { delegate?: 'GPU' | 'CPU' } = {}): Promise<PoseEngine> {
  const variant = 'full';
  blockOffSiteFetch();
  const fileset = await FilesetResolver.forVisionTasks(`${BASE}wasm`);
  const create = (delegate: 'GPU' | 'CPU') =>
    PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: `${BASE}models/pose_landmarker_${variant}.task`, delegate },
      runningMode: 'VIDEO',
      numPoses: 1,
      outputSegmentationMasks: false,
    });
  let delegate: 'GPU' | 'CPU' = opts.delegate ?? 'GPU';
  let landmarker: PoseLandmarker;
  if (opts.delegate) {
    landmarker = await create(opts.delegate);
  } else {
    try {
      landmarker = await create('GPU');
    } catch {
      delegate = 'CPU';
      landmarker = await create('CPU');
    }
  }

  return {
    variant,
    delegate,
    async detect(frame, timestampMs) {
      let out: PoseResult | null = null;
      landmarker.detectForVideo(frame, timestampMs, (res) => {
        const img = res.landmarks[0];
        const world = res.worldLandmarks[0];
        if (!img || !world || img.length < NUM_LANDMARKS || world.length < NUM_LANDMARKS) return;
        const lm = new Array<number>(NUM_LANDMARKS * LM_STRIDE);
        const w = new Array<number>(NUM_LANDMARKS * WORLD_STRIDE);
        for (let i = 0; i < NUM_LANDMARKS; i++) {
          const p = img[i]!;
          lm[i * LM_STRIDE] = p.x;
          lm[i * LM_STRIDE + 1] = p.y;
          lm[i * LM_STRIDE + 2] = p.z;
          lm[i * LM_STRIDE + 3] = p.visibility ?? 0;
          lm[i * LM_STRIDE + 4] = p.presence ?? 0;
          const q = world[i]!;
          w[i * WORLD_STRIDE] = q.x;
          w[i * WORLD_STRIDE + 1] = q.y;
          w[i * WORLD_STRIDE + 2] = q.z;
        }
        out = { lm, world: w };
      });
      return out;
    },
    close() {
      landmarker.close();
    },
  };
}
