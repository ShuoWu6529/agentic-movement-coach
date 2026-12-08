// YUV4MPEG2 (.y4m), the raw format Chrome's fake camera plays (--use-file-for-fake-video-capture).
// Planar 4:2:0 frames, each preceded by "FRAME\n".

export function y4mHeader({ width, height, fpsNum, fpsDen }) {
  return Buffer.from(`YUV4MPEG2 W${width} H${height} F${fpsNum}:${fpsDen} Ip A1:1 C420jpeg\n`);
}

/**
 * Which source frame to show at each tick of a constant frame rate, so a clip keeps its real timing on
 * the fake camera even when its frames are unevenly spaced (variable frame rate, PR #24 review): tick k
 * at times[0] + k × frameMs shows the source frame nearest in time (the earlier one on a tie). An evenly
 * spaced clip maps one to one. Returns the indices, and how many source frames are shown more than once
 * (`held`) or not at all (`skipped`).
 */
export function resampleIndices(times, frameMs) {
  if (times.length === 0) return { indices: [], held: 0, skipped: 0 };
  const ticks = Math.round((times.at(-1) - times[0]) / frameMs) + 1;
  const indices = [];
  let j = 0;
  for (let k = 0; k < ticks; k++) {
    const t = times[0] + k * frameMs;
    while (j + 1 < times.length && Math.abs(times[j + 1] - t) < Math.abs(times[j] - t)) j++;
    indices.push(j);
  }
  const uses = new Map();
  for (const i of indices) uses.set(i, (uses.get(i) ?? 0) + 1);
  let held = 0;
  for (const n of uses.values()) if (n > 1) held++;
  return { indices, held, skipped: times.length - uses.size };
}

/** A y4m file of solid grey frames, one per entry of `levels` (Y values 16–235), for tests. */
export function greyY4m({ width, height, fps, levels }) {
  const y = width * height;
  const c = Math.ceil(width / 2) * Math.ceil(height / 2);
  const parts = [y4mHeader({ width, height, fpsNum: fps, fpsDen: 1 })];
  for (const level of levels) {
    const frame = Buffer.alloc(y + 2 * c, 128);
    frame.fill(level, 0, y);
    parts.push(Buffer.from('FRAME\n'), frame);
  }
  return Buffer.concat(parts);
}

/** Header fields and frame count of a y4m buffer. */
export function parseY4m(buf) {
  const nl = buf.indexOf(0x0a);
  const header = buf.subarray(0, nl).toString('latin1');
  const field = (k) => header.split(' ').find((p) => p.startsWith(k))?.slice(1);
  const width = Number(field('W'));
  const height = Number(field('H'));
  const [num, den] = field('F').split(':').map(Number);
  const frameBytes = width * height + 2 * Math.ceil(width / 2) * Math.ceil(height / 2);
  const frames = [];
  let at = nl + 1;
  while (at < buf.length) {
    if (buf.subarray(at, at + 6).toString('latin1') !== 'FRAME\n') throw new Error(`bad frame marker at byte ${at}`);
    at += 6;
    frames.push(buf.subarray(at, at + frameBytes));
    at += frameBytes;
  }
  return { header, width, height, fps: num / den, frames };
}

/** Frame size in bytes of a 4:2:0 frame. */
export const y4mFrameBytes = (width, height) => width * height + 2 * Math.ceil(width / 2) * Math.ceil(height / 2);

/**
 * One 4:2:0 frame zoomed so its bottom `fraction` leaves the picture: the top (1 − fraction) of the
 * height, and the same share of the width around the centre, scaled back to the full size (nearest
 * neighbour). Used to cut a person's feet out of a clip (v2 AC 31) without moving the head out.
 */
export function cropBottomFrame(frame, width, height, fraction) {
  const keep = 1 - fraction;
  const out = Buffer.alloc(frame.length);
  const plane = (src, dst, w, h, srcOff, dstOff) => {
    const x0 = (w * fraction) / 2;
    const xs = new Int32Array(w);
    for (let x = 0; x < w; x++) xs[x] = Math.min(w - 1, Math.floor(x0 + x * keep));
    for (let y = 0; y < h; y++) {
      const sy = Math.min(h - 1, Math.floor(y * keep));
      const s = srcOff + sy * w;
      const d = dstOff + y * w;
      for (let x = 0; x < w; x++) dst[d + x] = src[s + xs[x]];
    }
  };
  const cw = Math.ceil(width / 2);
  const ch = Math.ceil(height / 2);
  plane(frame, out, width, height, 0, 0);
  plane(frame, out, cw, ch, width * height, width * height);
  plane(frame, out, cw, ch, width * height + cw * ch, width * height + cw * ch);
  return out;
}

/** A black 4:2:0 frame (a covered camera). */
export function blackFrame(width, height) {
  const f = Buffer.alloc(y4mFrameBytes(width, height), 128);
  f.fill(16, 0, width * height);
  return f;
}

/**
 * Frame-number code (v2 V3 alignment check, PLANS.md §13.4): 16 bits of the frame index as black and
 * white blocks in a row along the picture's top-right corner, big enough to survive video compression.
 * `FRAME_CODE` gives the layout, so a page can read the code back from a video frame.
 */
export const FRAME_CODE = { bits: 16, block: 32, margin: 16 };

/** Top-left corner (x, y) of bit `i`'s block in a `width`-wide frame. */
export function frameCodeBlock(i, width, layout = FRAME_CODE) {
  return { x: width - layout.margin - (layout.bits - i) * layout.block, y: layout.margin };
}

/** A copy of a 4:2:0 frame with `index` stamped into it (luma 16 or 235, neutral chroma in the blocks). */
export function stampFrameCode(frame, width, height, index, layout = FRAME_CODE) {
  const out = Buffer.from(frame);
  const cw = Math.ceil(width / 2);
  const ch = Math.ceil(height / 2);
  for (let i = 0; i < layout.bits; i++) {
    const on = (index >> (layout.bits - 1 - i)) & 1;
    const { x, y } = frameCodeBlock(i, width, layout);
    for (let yy = y; yy < y + layout.block; yy++) out.fill(on ? 235 : 16, yy * width + x, yy * width + x + layout.block);
    for (let yy = y / 2; yy < (y + layout.block) / 2; yy++) {
      out.fill(128, width * height + yy * cw + x / 2, width * height + yy * cw + (x + layout.block) / 2);
      out.fill(128, width * height + cw * ch + yy * cw + x / 2, width * height + cw * ch + yy * cw + (x + layout.block) / 2);
    }
  }
  return out;
}

/** Reads the code back: `luma(x, y)` gives the brightness (0–255) of a pixel. Null if any block is unclear. */
export function readFrameCode(luma, width, layout = FRAME_CODE) {
  const means = [];
  for (let i = 0; i < layout.bits; i++) {
    const { x, y } = frameCodeBlock(i, width, layout);
    let sum = 0;
    let n = 0;
    for (let yy = y + 8; yy < y + layout.block - 8; yy += 2) {
      for (let xx = x + 8; xx < x + layout.block - 8; xx += 2) {
        sum += luma(xx, yy);
        n++;
      }
    }
    means.push(sum / n);
  }
  return decodeFrameCode(means);
}

/** The code from each block's mean brightness, most significant bit first; null if a block is unclear. */
export function decodeFrameCode(means) {
  let code = 0;
  for (const mean of means) {
    if (!(mean <= 90 || mean >= 165)) return null;
    code = (code << 1) | (mean >= 128 ? 1 : 0);
  }
  return code;
}
