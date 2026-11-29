import { describe, expect, it } from 'vitest';
import { kneeTrace } from '../../fixtures/synthetic/kneeTrace';
import { shoulderRaiseTrace } from '../../fixtures/synthetic/shoulderRaiseTrace';
import { interiorAngle2d, kneeFlexion2d, kneeFlexion3d, shoulderElevation2d, shoulderElevation3d, trunkTilt2d } from './geometry';

describe('knee flexion', () => {
  it.each([0, 10, 45, 90])('measures %i° from a synthetic side view, in 2D and 3D', (deg) => {
    const f = kneeTrace({ side: 'right', segments: [{ ms: 50, flexion: deg }], noisePx: 0 }).frames[0]!;
    expect(kneeFlexion2d(f.lm!, 'right', 640, 480)).toBeCloseTo(deg, 0);
    expect(kneeFlexion3d(f.world!, 'right')).toBeCloseTo(deg, 0);
  });

  it('scales normalized coordinates to pixels before measuring', () => {
    // A right angle in pixels on a 640 × 480 frame is not a right angle in normalized units.
    const a = { x: 0, y: 0.5, z: 0, visibility: 1 };
    const b = { x: 0.5, y: 0.5, z: 0, visibility: 1 };
    const c = { x: 0.5 + 0.75 * 0.5, y: 0.5 + 0.5, z: 0, visibility: 1 }; // 240 px right, 240 px down
    expect(interiorAngle2d(a, b, c, 640, 480)).toBeCloseTo(135, 5);
  });

  it('returns null for a degenerate leg', () => {
    const lm = new Array(33 * 5).fill(0.5);
    expect(kneeFlexion2d(lm, 'left', 640, 480)).toBeNull();
  });
});

describe('shoulder elevation and trunk tilt (front view, unmirrored)', () => {
  const frame = (side: 'left' | 'right', elevation: number, lean = 0, baseTiltDeg = 0) =>
    shoulderRaiseTrace({ side, segments: [{ ms: 50, elevation, lean }], noisePx: 0, baseTiltDeg }).frames[0]!;

  it.each([
    ['left', 0], ['left', 30], ['left', 90], ['left', 150], ['right', 0], ['right', 90], ['right', 150],
  ] as const)('measures the %s arm at %i°, in 2D and 3D', (side, deg) => {
    const f = frame(side, deg);
    expect(shoulderElevation2d(f.lm!, side, 640, 480)).toBeCloseTo(deg, 0);
    expect(shoulderElevation3d(f.world!, side)).toBeCloseTo(deg, 0);
  });

  it('measures elevation against the trunk, so a sideways lean does not change it', () => {
    for (const lean of [-15, 15]) {
      expect(shoulderElevation2d(frame('left', 60, lean).lm!, 'left', 640, 480)).toBeCloseTo(60, 0);
    }
  });

  it('reads the arm the patient chose, not the other one', () => {
    const f = frame('left', 90);
    expect(shoulderElevation2d(f.lm!, 'right', 640, 480)).toBeCloseTo(5, 0); // the resting right arm
  });

  it('gives the tilt of the trunk midline, signed toward the image right', () => {
    expect(trunkTilt2d(frame('left', 5).lm!, 640, 480)).toBeCloseTo(0, 1);
    expect(trunkTilt2d(frame('left', 5, 12).lm!, 640, 480)).toBeCloseTo(12, 0);
    expect(trunkTilt2d(frame('left', 5, -12).lm!, 640, 480)).toBeCloseTo(-12, 0);
    expect(trunkTilt2d(frame('left', 5, 8, 4).lm!, 640, 480)).toBeCloseTo(12, 0);
  });
});
