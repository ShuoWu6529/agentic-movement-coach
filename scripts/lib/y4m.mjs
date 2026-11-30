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
