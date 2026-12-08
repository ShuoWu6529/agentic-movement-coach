// The fake-camera clip variants of scripts/hands-free.mjs (PLANS.md §13.4 V2): a frame zoomed so its
// bottom leaves the picture (AC 31), and a black frame for a covered camera (AC 32).

import { describe, expect, it } from 'vitest';
import { blackFrame, cropBottomFrame, FRAME_CODE, frameCodeBlock, readFrameCode, stampFrameCode, y4mFrameBytes } from '../scripts/lib/y4m.mjs';

/** A 4:2:0 frame whose luma is the row number and whose chroma planes are 1 and 2. */
function rows(width: number, height: number): Buffer {
  const f = Buffer.alloc(y4mFrameBytes(width, height));
  for (let y = 0; y < height; y++) f.fill(y, y * width, (y + 1) * width);
  const c = Math.ceil(width / 2) * Math.ceil(height / 2);
  f.fill(1, width * height, width * height + c);
  f.fill(2, width * height + c);
  return f;
}

describe('y4m clip variants', () => {
  it('cuts the bottom of the picture and keeps the top, at the same size', () => {
    const f = rows(8, 20);
    const out = cropBottomFrame(f, 8, 20, 0.25);
    expect(out.length).toBe(f.length);
    expect(out[0]).toBe(0); // the top row stays at the top
    expect(out[19 * 8]).toBe(14); // the last row now shows row 14: rows 15–19 are out of the picture
    expect(Math.max(...out.subarray(0, 8 * 20))).toBeLessThan(15);
    const c = 4 * 10;
    expect(out.subarray(8 * 20, 8 * 20 + c).every((v) => v === 1)).toBe(true);
    expect(out.subarray(8 * 20 + c).every((v) => v === 2)).toBe(true);
  });

  it('makes a black frame: luma 16, neutral chroma', () => {
    const b = blackFrame(6, 4);
    expect(b.length).toBe(y4mFrameBytes(6, 4));
    expect(b.subarray(0, 24).every((v) => v === 16)).toBe(true);
    expect(b.subarray(24).every((v) => v === 128)).toBe(true);
  });

  it('stamps a frame number in the top-right corner that reads back, and leaves the rest of the picture (V3 alignment)', () => {
    const w = 1280;
    const h = 720;
    const grey = Buffer.alloc(y4mFrameBytes(w, h), 128);
    for (const index of [0, 1, 37, 1234, 65535]) {
      const f = stampFrameCode(grey, w, h, index);
      expect(readFrameCode((x, y) => f[y * w + x]!, w)).toBe(index);
    }
    const f = stampFrameCode(grey, w, h, 0xffff);
    const left = frameCodeBlock(0, w).x;
    expect(left).toBe(w - FRAME_CODE.margin - FRAME_CODE.bits * FRAME_CODE.block);
    expect(f[100 * w + 100]).toBe(128); // the body's part of the picture is untouched
    expect(f[(FRAME_CODE.margin + FRAME_CODE.block + 2) * w + left]).toBe(128);
    // An unclear block (mid-grey, e.g. a blurred frame) gives no code rather than a wrong one.
    expect(readFrameCode(() => 128, w)).toBeNull();
  });
});
