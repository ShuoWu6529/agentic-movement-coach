// YUV4MPEG2 (.y4m), the raw format Chrome's fake camera plays (--use-file-for-fake-video-capture).
// Planar 4:2:0 frames, each preceded by "FRAME\n".

export function y4mHeader({ width, height, fpsNum, fpsDen }) {
  return Buffer.from(`YUV4MPEG2 W${width} H${height} F${fpsNum}:${fpsDen} Ip A1:1 C420jpeg\n`);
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
