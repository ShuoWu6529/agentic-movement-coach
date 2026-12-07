import { describe, expect, it } from 'vitest';
import { JOINT_POINTS, markedAngle, referenceReading } from './videoGoniometry';

describe('video goniometry', () => {
  it('reads knee flexion as 180° minus the angle at the knee: straight is 0°, a right angle 90°', () => {
    expect(markedAngle('kneeFlexion', [{ x: 100, y: 500 }, { x: 400, y: 500 }, { x: 700, y: 500 }], 1280, 720)).toBeCloseTo(0, 6);
    expect(markedAngle('kneeFlexion', [{ x: 100, y: 300 }, { x: 400, y: 300 }, { x: 400, y: 600 }], 1280, 720)).toBeCloseTo(90, 6);
    // 30° short of straight: the shank points 30° below the thigh's line.
    const r = 300;
    const shank = { x: 400 + r * Math.cos(Math.PI / 6), y: 300 + r * Math.sin(Math.PI / 6) };
    expect(markedAngle('kneeFlexion', [{ x: 100, y: 300 }, { x: 400, y: 300 }, shank], 1280, 720)).toBeCloseTo(30, 6);
  });

  it('measures in pixels, so the frame size does not distort the angle', () => {
    const pts = [{ x: 100, y: 300 }, { x: 400, y: 300 }, { x: 400, y: 600 }];
    expect(markedAngle('kneeFlexion', pts, 1920, 1080)).toBeCloseTo(90, 6);
    expect(markedAngle('kneeFlexion', pts, 700, 700)).toBeCloseTo(90, 6);
  });

  it('reads shoulder elevation against the trunk midline, not the image vertical', () => {
    // Shoulders at y 200, hips at y 500: the midline points straight down. Arm out sideways: 90°.
    const trunk = [{ x: 500, y: 200 }, { x: 300, y: 500 }, { x: 500, y: 500 }];
    expect(markedAngle('shoulderElevation', [{ x: 300, y: 200 }, { x: 100, y: 200 }, ...trunk], 1280, 720)).toBeCloseTo(90, 6);
    expect(markedAngle('shoulderElevation', [{ x: 300, y: 200 }, { x: 300, y: 450 }, ...trunk], 1280, 720)).toBeCloseTo(0, 6);
    // The whole body tilted 20°: the same arm-to-trunk angle reads the same.
    const rot = (p: { x: number; y: number }) => {
      const a = (20 * Math.PI) / 180;
      return { x: 640 + (p.x - 640) * Math.cos(a) - (p.y - 360) * Math.sin(a), y: 360 + (p.x - 640) * Math.sin(a) + (p.y - 360) * Math.cos(a) };
    };
    const tilted = [{ x: 300, y: 200 }, { x: 100, y: 200 }, ...trunk].map(rot);
    expect(markedAngle('shoulderElevation', tilted, 1280, 720)).toBeCloseTo(90, 6);
  });

  it('gives no angle until every point is marked, or for coinciding points', () => {
    expect(markedAngle('kneeFlexion', [{ x: 1, y: 1 }, { x: 2, y: 2 }], 1280, 720)).toBeNull();
    expect(markedAngle('shoulderElevation', Array(4).fill({ x: 1, y: 1 }), 1280, 720)).toBeNull();
    expect(markedAngle('kneeFlexion', [{ x: 5, y: 5 }, { x: 5, y: 5 }, { x: 9, y: 9 }], 1280, 720)).toBeNull();
    expect(JOINT_POINTS.kneeFlexion).toHaveLength(3);
    expect(JOINT_POINTS.shoulderElevation).toHaveLength(5);
  });

  it('writes a labels.json reading: whole ms, 0.5°, video-goniometry', () => {
    expect(referenceReading('kneeFlexion', 52340.6, 4.26)).toEqual({ tVideo: 52341, joint: 'kneeFlexion', deg: 4.5, method: 'video-goniometry' });
    expect(referenceReading('shoulderElevation', 0, 89.74)).toEqual({ tVideo: 0, joint: 'shoulderElevation', deg: 89.5, method: 'video-goniometry' });
  });
});
