// The FrameSource boundary (PLANS.md §2 principle 3): the session runs the same pipeline on live
// camera frames and on recorded pose traces.

import type { PoseFrame } from '../core/pose';

export type ClockKind = 'captureTime' | 'callback' | 'trace';

export interface SourceInfo {
  kind: 'camera' | 'trace';
  /** Frame size in pixels, for image-plane angles and the overlay. */
  size: { width: number; height: number };
  camera: { w: number; h: number; fps: number };
  /** v1 runs the "full" model only (SPEC R-F1). The log and trace schemas still accept 'lite'. */
  model: { variant: 'full'; delegate: 'GPU' | 'CPU' };
  /** Which clock frame `t` comes from; known after the first frame for a camera. */
  clock(): ClockKind;
}

export interface FrameSource {
  info: SourceInfo;
  /** The live preview, when there is one. */
  video: HTMLVideoElement | null;
  /** The camera's MediaStream, for the optional video recording (R-V6); absent for a trace. */
  stream?: MediaStream;
  /** Mirror the preview (and overlay with it) for a user-facing camera. Data stays unmirrored. */
  mirrored: boolean;
  /** Current time on the frame clock (ms from session start), or null for a source without a live clock. */
  now: (() => number) | null;
  /**
   * Frame-clock time of the newest frame the camera has delivered, whether or not the pose model has
   * processed it yet; null before the first. A recording that starts now begins with the next frame,
   * so this anchors the video to the log clock (R-V8).
   */
  latestFrameT?: () => number | null;
  start(onFrame: (f: PoseFrame) => void, onEnd?: () => void): void;
  stop(): void;
}
