import { describe, expect, it } from 'vitest';
import { LM_STRIDE, NUM_LANDMARKS, WORLD_STRIDE } from '../core/trace/schema';
import { compactTrace } from './download';

describe('compactTrace', () => {
  it('keeps each frame\'s brightness (trace v2), rounded like the other values', () => {
    const out = compactTrace({
      schemaVersion: 2,
      model: { variant: 'full', delegate: 'GPU' },
      video: { width: 640, height: 480 },
      frames: [
        { t: 0.04, lm: Array(NUM_LANDMARKS * LM_STRIDE).fill(0.123456), world: Array(NUM_LANDMARKS * WORLD_STRIDE).fill(0), luma: 101.26 },
        { t: 33.36, lm: null, world: null },
      ],
    });
    expect(out.frames[0]).toMatchObject({ t: 0, luma: 101.3 });
    expect(out.frames[0]!.lm![0]).toBe(0.12346);
    expect('luma' in out.frames[1]!).toBe(false);
  });
});
