// Joint angles (R-F2), clinical goniometer convention (docs/definitions.md): knee flexion is 0° when
// the knee is fully straight and grows as it bends; shoulder elevation is 0° with the arm hanging
// along the trunk and grows as the arm is raised out to the side.
//
// Two versions are computed. The image-plane angle is primary for knee extension (the side view puts
// the leg in the image plane) and for shoulder raise (the front view puts the frontal plane, where
// abduction happens, in the image plane). The world-landmark angle is logged next to it so M1–M3 live
// testing can choose the primary angle per exercise (PLANS.md §10).

import { armJoints, imagePoint, LM, legJoints, worldPoint, type ImagePoint, type WorldPoint } from './pose';
import type { Side } from './types';

const DEG = 180 / Math.PI;

function angleBetween(ax: number, ay: number, az: number, bx: number, by: number, bz: number): number {
  const na = Math.hypot(ax, ay, az);
  const nb = Math.hypot(bx, by, bz);
  if (!(na > 0) || !(nb > 0)) return NaN;
  const cos = Math.min(1, Math.max(-1, (ax * bx + ay * by + az * bz) / (na * nb)));
  return Math.acos(cos) * DEG;
}

/**
 * Interior angle at `b` in the image plane, in degrees. Normalized coordinates are scaled to pixels
 * first, because x and y are fractions of different lengths unless the frame is square.
 */
export function interiorAngle2d(a: ImagePoint, b: ImagePoint, c: ImagePoint, width: number, height: number): number {
  return angleBetween((a.x - b.x) * width, (a.y - b.y) * height, 0, (c.x - b.x) * width, (c.y - b.y) * height, 0);
}

export function interiorAngle3d(a: WorldPoint, b: WorldPoint, c: WorldPoint): number {
  return angleBetween(a.x - b.x, a.y - b.y, a.z - b.z, c.x - b.x, c.y - b.y, c.z - b.z);
}

const finiteOrNull = (v: number): number | null => (Number.isFinite(v) ? v : null);

/** Knee flexion from image landmarks (primary for the side view). Null when it can't be computed. */
export function kneeFlexion2d(lm: readonly number[], side: Side, width: number, height: number): number | null {
  const j = legJoints(side);
  const inner = interiorAngle2d(imagePoint(lm, j.hip), imagePoint(lm, j.knee), imagePoint(lm, j.ankle), width, height);
  return finiteOrNull(180 - inner);
}

/** Knee flexion from world landmarks (logged for comparison). */
export function kneeFlexion3d(world: readonly number[], side: Side): number | null {
  const j = legJoints(side);
  const inner = interiorAngle3d(worldPoint(world, j.hip), worldPoint(world, j.knee), worldPoint(world, j.ankle));
  return finiteOrNull(180 - inner);
}

/** Midpoint of two points, in the units given. */
const mid = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => ({
  x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2,
});

/**
 * Shoulder elevation from image landmarks (primary for the front view): the angle at the chosen
 * shoulder between the upper arm (shoulder to elbow) and the trunk midline pointing down (shoulder
 * midpoint to hip midpoint), as a goniometer measures abduction against the trunk. Measured against
 * the trunk, not the image vertical, so leaning sideways does not raise it. Unsigned, 0–180°.
 */
export function shoulderElevation2d(lm: readonly number[], side: Side, width: number, height: number): number | null {
  const a = armJoints(side);
  const s = imagePoint(lm, a.shoulder);
  const e = imagePoint(lm, a.elbow);
  const sm = mid(imagePoint(lm, LM.leftShoulder), imagePoint(lm, LM.rightShoulder));
  const hm = mid(imagePoint(lm, LM.leftHip), imagePoint(lm, LM.rightHip));
  return finiteOrNull(angleBetween((e.x - s.x) * width, (e.y - s.y) * height, 0, (hm.x - sm.x) * width, (hm.y - sm.y) * height, 0));
}

/** Shoulder elevation from world landmarks (logged for comparison). */
export function shoulderElevation3d(world: readonly number[], side: Side): number | null {
  const a = armJoints(side);
  const s = worldPoint(world, a.shoulder);
  const e = worldPoint(world, a.elbow);
  const sm = mid(worldPoint(world, LM.leftShoulder), worldPoint(world, LM.rightShoulder));
  const hm = mid(worldPoint(world, LM.leftHip), worldPoint(world, LM.rightHip));
  return finiteOrNull(angleBetween(e.x - s.x, e.y - s.y, e.z - s.z, hm.x - sm.x, hm.y - sm.y, hm.z - sm.z));
}

/**
 * Sideways tilt of the trunk midline (hip midpoint to shoulder midpoint) from the image vertical, in
 * degrees, in the camera's real (unmirrored) orientation: positive when the shoulders are toward the
 * image's right. Trunk lean is its change from the calibrated tilt (docs/definitions.md), so the sign
 * convention only has to be consistent within a set.
 */
export function trunkTilt2d(lm: readonly number[], width: number, height: number): number | null {
  const sm = mid(imagePoint(lm, LM.leftShoulder), imagePoint(lm, LM.rightShoulder));
  const hm = mid(imagePoint(lm, LM.leftHip), imagePoint(lm, LM.rightHip));
  const dx = (sm.x - hm.x) * width;
  const dy = (hm.y - sm.y) * height; // up is positive
  if (!(Math.hypot(dx, dy) > 0)) return null;
  return finiteOrNull(Math.atan2(dx, dy) * DEG);
}
