// Video goniometry (SPEC O-3, docs/recording-protocol.md §6): reference angles from joint centres a
// person marks by hand on a still video frame. The angle is computed by the app's own image-plane
// functions (geometry.ts), so a reading and the app's angle follow the same definition
// (docs/definitions.md). The marked points never come from the pose model.

import { kneeFlexion2d, shoulderElevation2d } from './geometry';
import { LM } from './pose';
import { LM_STRIDE } from './trace/schema';

export type GoniometryJoint = 'kneeFlexion' | 'shoulderElevation';

/** A point marked on the frame, in pixels of the video's own size. */
export interface MarkedPoint {
  x: number;
  y: number;
}

/** What to mark for each joint, in order, and where each point goes among the landmarks. */
export const JOINT_POINTS: Record<GoniometryJoint, ReadonlyArray<{ label: string; landmark: number }>> = {
  // The moving leg is put in the left-leg landmarks; which side is used does not change the angle.
  kneeFlexion: [
    { label: 'Hip (greater trochanter) of the moving leg', landmark: LM.leftHip },
    { label: 'Knee (centre of the joint) of the moving leg', landmark: LM.leftKnee },
    { label: 'Ankle (lateral malleolus) of the moving leg', landmark: LM.leftAnkle },
  ],
  // The moving arm is put in the left-arm landmarks; the trunk midline uses both shoulders and hips.
  shoulderElevation: [
    { label: 'Shoulder of the moving arm', landmark: LM.leftShoulder },
    { label: 'Elbow of the moving arm', landmark: LM.leftElbow },
    { label: 'Other shoulder', landmark: LM.rightShoulder },
    { label: 'Hip on the moving arm’s side', landmark: LM.leftHip },
    { label: 'Other hip', landmark: LM.rightHip },
  ],
};

/**
 * The angle the marked points give, in degrees, by the app's definition; null until every point is
 * marked or when the points coincide.
 */
export function markedAngle(joint: GoniometryJoint, points: readonly MarkedPoint[], width: number, height: number): number | null {
  const spec = JOINT_POINTS[joint];
  if (points.length < spec.length || !(width > 0) || !(height > 0)) return null;
  const lm = new Array<number>(33 * LM_STRIDE).fill(0);
  spec.forEach(({ landmark }, i) => {
    const p = points[i]!;
    lm.splice(landmark * LM_STRIDE, LM_STRIDE, p.x / width, p.y / height, 0, 1, 1);
  });
  return joint === 'kneeFlexion' ? kneeFlexion2d(lm, 'left', width, height) : shoulderElevation2d(lm, 'left', width, height);
}

export interface ReferenceReading {
  tVideo: number;
  joint: GoniometryJoint;
  deg: number;
  method: 'video-goniometry';
}

/** A `referenceAngles` entry for labels.json: time in whole ms of video time, angle to 0.5°. */
export function referenceReading(joint: GoniometryJoint, tVideoMs: number, deg: number): ReferenceReading {
  return { tVideo: Math.round(tVideoMs), joint, deg: Math.round(deg * 2) / 2, method: 'video-goniometry' };
}
