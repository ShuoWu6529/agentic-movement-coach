// Synthetic pose traces of a lateral shoulder raise seen from the front (PLANS.md §4
// fixtures/synthetic). No person is involved: the skeleton is drawn from an elevation and lean profile.
// Noise is hand-written Gaussian jitter, as in kneeTrace.ts.
//
// Geometry (pixels, y down, unmirrored): the patient faces the camera, so their left side appears on
// the image's right. The hip midpoint is at (320, 400) and the trunk is 200 px long. The trunk tilts
// by `baseTiltDeg` + the segment's `lean` about the hip midpoint (positive toward the image's right).
// The chosen arm is raised by `elevation` degrees from the trunk midline, out to its own side; the
// other arm hangs at 5°.

import { LM_STRIDE, NUM_LANDMARKS, WORLD_STRIDE, type PoseTrace, type TraceFrame } from '../../src/core/trace/schema';

export type SrSegment =
  /** Elevation held, or moved linearly from `from` to `to`, over `ms`; `lean` (deg) held or ramped. */
  | { ms: number; elevation: number; lean?: number; leanTo?: number }
  | { ms: number; from: number; to: number; lean?: number; leanTo?: number }
  /** No pose detected (camera covered). */
  | { ms: number; noPose: true }
  /** Pose present but the chosen elbow scores low (a required joint out of view). */
  | { ms: number; lowVisibility: true; elevation: number };

export interface SrTraceOptions {
  side: 'left' | 'right';
  segments: SrSegment[];
  /** Constant sideways tilt of the trunk, degrees (a patient who sits a little tilted). */
  baseTiltDeg?: number;
  fps?: number;
  /** Image jitter, pixels (1 SD). */
  noisePx?: number;
  seed?: number;
  width?: number;
  height?: number;
}

const HIP_MID: [number, number] = [320, 400];
const TRUNK_PX = 200;
const HALF_SHOULDERS = 60;
const HALF_HIPS = 40;
const UPPER_ARM_PX = 110;
const FOREARM_PX = 100;
const PX_PER_M = 400;
const DEG = Math.PI / 180;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rand: () => number): number {
  const u = Math.max(rand(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
}

interface Profile {
  elevation: number;
  lean: number;
  mode: 'ok' | 'noPose' | 'lowVisibility';
}

function profileAt(segments: SrSegment[], ms: number): Profile | null {
  let start = 0;
  for (const s of segments) {
    if (ms < start + s.ms) {
      const k = (ms - start) / s.ms;
      if ('noPose' in s) return { elevation: 0, lean: 0, mode: 'noPose' };
      if ('lowVisibility' in s) return { elevation: s.elevation, lean: 0, mode: 'lowVisibility' };
      const l0 = s.lean ?? 0;
      const lean = l0 + ((s.leanTo ?? l0) - l0) * k;
      if ('from' in s) return { elevation: s.from + (s.to - s.from) * k, lean, mode: 'ok' };
      return { elevation: s.elevation, lean, mode: 'ok' };
    }
    start += s.ms;
  }
  return null;
}

export function srTotalMs(segments: SrSegment[]): number {
  return segments.reduce((sum, s) => sum + s.ms, 0);
}

export function shoulderRaiseTrace(opts: SrTraceOptions): PoseTrace {
  const fps = opts.fps ?? 30;
  const width = opts.width ?? 640;
  const height = opts.height ?? 480;
  const rand = mulberry32(opts.seed ?? 1);
  const noise = opts.noisePx ?? 0.8;
  const frames: TraceFrame[] = [];
  const duration = srTotalMs(opts.segments);

  for (let i = 0; ; i++) {
    const ms = (i * 1000) / fps;
    if (ms >= duration) break;
    const t = Math.round(ms * 10) / 10;
    const prof = profileAt(opts.segments, ms)!;
    if (prof.mode === 'noPose') {
      frames.push({ t, lm: null, world: null });
      continue;
    }
    const tilt = ((opts.baseTiltDeg ?? 0) + prof.lean) * DEG;
    // Trunk up and the image-right direction across the trunk, rotated by the tilt.
    const up: [number, number] = [Math.sin(tilt), -Math.cos(tilt)];
    const across: [number, number] = [Math.cos(tilt), Math.sin(tilt)];
    const at = (o: [number, number], d: [number, number], k: number): [number, number] => [o[0] + d[0] * k, o[1] + d[1] * k];
    const shoulderMid = at(HIP_MID, up, TRUNK_PX);
    // Facing the camera, unmirrored: the person's left (MediaPipe odd indices) is on the image's right.
    const lShoulder = at(shoulderMid, across, HALF_SHOULDERS);
    const rShoulder = at(shoulderMid, across, -HALF_SHOULDERS);
    const lHip = at(HIP_MID, across, HALF_HIPS);
    const rHip = at(HIP_MID, across, -HALF_HIPS);
    const down: [number, number] = [-up[0], -up[1]];
    const arm = (shoulder: [number, number], outward: 1 | -1, elevationDeg: number) => {
      const e = elevationDeg * DEG;
      const dir: [number, number] = [down[0] * Math.cos(e) + outward * across[0] * Math.sin(e), down[1] * Math.cos(e) + outward * across[1] * Math.sin(e)];
      return { elbow: at(shoulder, dir, UPPER_ARM_PX), wrist: at(shoulder, dir, UPPER_ARM_PX + FOREARM_PX) };
    };
    const leftUp = opts.side === 'left';
    const lArm = arm(lShoulder, 1, leftUp ? prof.elevation : 5);
    const rArm = arm(rShoulder, -1, leftUp ? 5 : prof.elevation);
    const elbowVis = prof.mode === 'lowVisibility' ? 0.15 : 0.92;

    const pts = new Map<number, { px: [number, number]; vis: number }>();
    const set = (k: number, px: [number, number], vis: number) => pts.set(k, { px, vis });
    // Face (0–10) above the shoulders.
    for (let k = 0; k <= 10; k++) set(k, at(at(shoulderMid, up, 50 + Math.floor(k / 5) * 12), across, -10 + (k % 5) * 5), 0.97);
    set(11, lShoulder, 0.97);
    set(12, rShoulder, 0.97);
    set(13, lArm.elbow, leftUp ? elbowVis : 0.92);
    set(14, rArm.elbow, leftUp ? 0.92 : elbowVis);
    set(15, lArm.wrist, 0.85);
    set(16, rArm.wrist, 0.85);
    for (const k of [17, 19, 21]) set(k, at(lArm.wrist, down, 8), 0.7);
    for (const k of [18, 20, 22]) set(k, at(rArm.wrist, down, 8), 0.7);
    set(23, lHip, 0.9);
    set(24, rHip, 0.9);
    // Seated facing the camera: knees come forward and the lower legs drop; not required.
    set(25, [HIP_MID[0] + 50, 440], 0.6);
    set(26, [HIP_MID[0] - 50, 440], 0.6);
    set(27, [HIP_MID[0] + 52, 468], 0.4);
    set(28, [HIP_MID[0] - 52, 468], 0.4);
    for (const k of [29, 31]) set(k, [HIP_MID[0] + 56, 472], 0.3);
    for (const k of [30, 32]) set(k, [HIP_MID[0] - 56, 472], 0.3);

    const lm = new Array<number>(NUM_LANDMARKS * LM_STRIDE).fill(0);
    const world = new Array<number>(NUM_LANDMARKS * WORLD_STRIDE).fill(0);
    for (let k = 0; k < NUM_LANDMARKS; k++) {
      const q = pts.get(k)!;
      const x = q.px[0] + noise * gaussian(rand);
      const y = q.px[1] + noise * gaussian(rand);
      const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
      lm.splice(k * LM_STRIDE, LM_STRIDE, r4(x / width), r4(y / height), 0, q.vis, 0.99);
      world.splice(k * WORLD_STRIDE, WORLD_STRIDE, r4((x - HIP_MID[0]) / PX_PER_M), r4((y - HIP_MID[1]) / PX_PER_M), 0);
    }
    frames.push({ t, lm, world });
  }

  return { schemaVersion: 1, model: { variant: 'full', delegate: 'CPU' }, video: { width, height }, frames };
}

/**
 * Arms relaxed long enough, with the default config, for framing (stableMs 1 s), calibration
 * (durationMs 2 s) and the countdown (3 s) when Start is pressed as soon as framing passes.
 */
export const SR_SETTLE: SrSegment[] = [{ ms: 6500, elevation: 5 }];

/** One raise: lift to `peak`, hold for `holdMs`, lower back to rest (5°). `lean` applies throughout. */
export function raise(
  peak: number,
  opts: { liftMs?: number; holdMs?: number; lowerMs?: number; restMs?: number; lean?: number } = {},
): SrSegment[] {
  const lean = opts.lean ?? 0;
  return [
    { ms: opts.liftMs ?? 1200, from: 5, to: peak, lean },
    { ms: opts.holdMs ?? 500, elevation: peak, lean },
    { ms: opts.lowerMs ?? 1200, from: peak, to: 5, lean },
    { ms: opts.restMs ?? 800, elevation: 5 },
  ];
}
