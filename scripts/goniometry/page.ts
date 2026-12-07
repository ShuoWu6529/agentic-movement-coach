// Video goniometry page (served by scripts/goniometry.mjs). The video is opened from a local file as an
// object URL and drawn to a canvas: it is never sent anywhere, and no pose model is loaded, so the
// marked points are the person's own (SPEC O-3, docs/recording-protocol.md §6).

import { JOINT_POINTS, markedAngle, referenceReading, type GoniometryJoint, type MarkedPoint, type ReferenceReading } from '../../src/core/videoGoniometry';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const video = $<HTMLVideoElement>('video');
const canvas = $<HTMLCanvasElement>('frame');
const ctx = canvas.getContext('2d')!;
const loupe = $<HTMLCanvasElement>('loupe');
const lctx = loupe.getContext('2d')!;
const jointSel = $<HTMLSelectElement>('joint');
const readingsBox = $<HTMLTextAreaElement>('readings');
const addBtn = $<HTMLButtonElement>('add');
const status = (msg: string) => ($('status').textContent = msg);

/** Nominal frame step; the shown time is always the presented frame's own. */
const FRAME_MS = 1000 / 30;
const LOUPE_ZOOM = 4;

let frameMs: number | null = null;
let points: MarkedPoint[] = [];
let readings: ReferenceReading[] = [];
let pointer: MarkedPoint | null = null;
let objectUrl: string | null = null;

const joint = (): GoniometryJoint => jointSel.value as GoniometryJoint;

/** The presented frame's media time in ms, as extract stamps trace frames (VideoFrame timestamp). */
function presentedTime(mediaTime?: number): number {
  try {
    const vf = new VideoFrame(video);
    const t = vf.timestamp / 1000;
    vf.close();
    return t;
  } catch {
    return (mediaTime ?? video.currentTime) * 1000;
  }
}

function drawFrame() {
  if (!video.videoWidth) return;
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  const spec = JOINT_POINTS[joint()];
  ctx.lineWidth = Math.max(1, canvas.width / 640);
  ctx.strokeStyle = '#ffd400';
  ctx.beginPath();
  if (joint() === 'kneeFlexion') {
    points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  } else {
    if (points[1]) {
      ctx.moveTo(points[0]!.x, points[0]!.y);
      ctx.lineTo(points[1].x, points[1].y);
    }
    if (points.length === 5) {
      const sm = { x: (points[0]!.x + points[2]!.x) / 2, y: (points[0]!.y + points[2]!.y) / 2 };
      const hm = { x: (points[3]!.x + points[4]!.x) / 2, y: (points[3]!.y + points[4]!.y) / 2 };
      ctx.moveTo(sm.x, sm.y);
      ctx.lineTo(hm.x, hm.y);
    }
  }
  ctx.stroke();
  const r = canvas.width / 160;
  ctx.font = `${Math.round(r * 2.5)}px system-ui`;
  points.forEach((p, i) => {
    ctx.strokeStyle = '#00e5ff';
    ctx.beginPath();
    ctx.moveTo(p.x - r, p.y);
    ctx.lineTo(p.x + r, p.y);
    ctx.moveTo(p.x, p.y - r);
    ctx.lineTo(p.x, p.y + r);
    ctx.stroke();
    ctx.fillStyle = '#00e5ff';
    ctx.fillText(String(i + 1), p.x + r, p.y - r);
  });
  $('next').textContent = points.length < spec.length ? `${points.length + 1}. ${spec[points.length]!.label}` : 'all points marked';
  const deg = frameMs === null ? null : markedAngle(joint(), points, canvas.width, canvas.height);
  $('angle').textContent = deg === null ? '–' : `${deg.toFixed(1)}° → reading ${referenceReading(joint(), frameMs!, deg).deg}°`;
  addBtn.disabled = deg === null;
  drawLoupe();
}

function drawLoupe() {
  lctx.fillStyle = '#222';
  lctx.fillRect(0, 0, loupe.width, loupe.height);
  if (!pointer || !video.videoWidth) return;
  const span = loupe.width / LOUPE_ZOOM;
  lctx.imageSmoothingEnabled = false;
  lctx.drawImage(canvas, pointer.x - span / 2, pointer.y - span / 2, span, span, 0, 0, loupe.width, loupe.height);
  lctx.strokeStyle = '#ff3b3b';
  lctx.beginPath();
  lctx.moveTo(loupe.width / 2, 0);
  lctx.lineTo(loupe.width / 2, loupe.height);
  lctx.moveTo(0, loupe.height / 2);
  lctx.lineTo(loupe.width, loupe.height / 2);
  lctx.stroke();
}

function showTime() {
  $('time').textContent = frameMs === null ? 'No video' : `Frame at ${Math.round(frameMs)} ms of ${Math.round(video.duration * 1000)} ms`;
}

/** Seeks to `ms` and resolves with the presented frame's time once it is shown. */
function seekTo(ms: number): Promise<number> {
  const target = Math.min(Math.max(ms, 0), video.duration * 1000);
  return new Promise((resolve) => {
    let done = false;
    const finish = (mediaTime?: number) => {
      if (done) return;
      done = true;
      resolve(presentedTime(mediaTime));
    };
    video.requestVideoFrameCallback((_now, meta) => finish(meta.mediaTime));
    // A seek that lands on the frame already shown presents no new frame.
    video.addEventListener('seeked', () => setTimeout(() => finish(), 250), { once: true });
    setTimeout(() => finish(), 2000);
    video.currentTime = target / 1000;
  });
}

let busy = false;

/** Shows the frame at `ms`, or the frame `frames` steps from the current one. Points belong to a frame, so they are cleared. */
async function seek(ms: number, frames: -1 | 0 | 1 = 0) {
  if (!video.videoWidth || busy) return;
  busy = true;
  try {
    let t: number;
    if (frames === -1) {
      t = await seekTo(ms - 1); // just before this frame: the previous one
    } else if (frames === 1) {
      // The next frame starts somewhere after this one; try growing offsets until a new frame shows.
      t = ms;
      for (const d of [0.6, 1, 1.5, 2, 3].map((k) => k * FRAME_MS)) {
        t = await seekTo(ms + d);
        if (t > ms + 0.5) break;
      }
    } else {
      t = await seekTo(ms);
    }
    frameMs = t;
    points = [];
    showTime();
    drawFrame();
  } finally {
    busy = false;
  }
}

function step(deltaMs: number) {
  if (frameMs === null) return;
  if (deltaMs === FRAME_MS) void seek(frameMs, 1);
  else if (deltaMs === -FRAME_MS) void seek(frameMs, -1);
  else void seek(frameMs + deltaMs);
}

function canvasPoint(e: MouseEvent): MarkedPoint {
  const rect = canvas.getBoundingClientRect();
  return { x: ((e.clientX - rect.left) / rect.width) * canvas.width, y: ((e.clientY - rect.top) / rect.height) * canvas.height };
}

$('file').addEventListener('change', () => {
  const file = $<HTMLInputElement>('file').files?.[0];
  if (!file) return;
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  objectUrl = URL.createObjectURL(file);
  frameMs = null;
  points = [];
  video.src = objectUrl;
  video.addEventListener(
    'loadeddata',
    () => {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      status(`${file.name}: ${video.videoWidth}×${video.videoHeight}. Mark on the original video, not a scaled copy.`);
      void seek(0);
    },
    { once: true },
  );
});

canvas.addEventListener('click', (e) => {
  if (frameMs === null || points.length >= JOINT_POINTS[joint()].length) return;
  points.push(canvasPoint(e));
  drawFrame();
});
canvas.addEventListener('mousemove', (e) => {
  pointer = canvasPoint(e);
  drawLoupe();
});

jointSel.addEventListener('change', () => {
  points = [];
  drawFrame();
});
$('undo').addEventListener('click', () => {
  points.pop();
  drawFrame();
});
$('clear').addEventListener('click', () => {
  points = [];
  drawFrame();
});
$('back1s').addEventListener('click', () => step(-1000));
$('back1f').addEventListener('click', () => step(-FRAME_MS));
$('fwd1f').addEventListener('click', () => step(FRAME_MS));
$('fwd1s').addEventListener('click', () => step(1000));
$('go').addEventListener('click', () => {
  const v = Number($<HTMLInputElement>('goto').value);
  if (Number.isFinite(v)) void seek(v);
});

addBtn.addEventListener('click', () => {
  const deg = frameMs === null ? null : markedAngle(joint(), points, canvas.width, canvas.height);
  if (deg === null) return;
  readings.push(referenceReading(joint(), frameMs!, deg));
  readingsBox.value = JSON.stringify(readings, null, 2);
  status(`Added a ${joint()} reading at ${Math.round(frameMs!)} ms.`);
});
readingsBox.addEventListener('change', () => {
  try {
    const parsed: unknown = JSON.parse(readingsBox.value);
    if (!Array.isArray(parsed)) throw new Error('not a list');
    readings = parsed as ReferenceReading[];
    status('Readings updated from the text box.');
  } catch (err) {
    status(`The readings box is not a JSON list: ${(err as Error).message}`);
  }
});
$('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(readingsBox.value);
    status('Readings copied.');
  } catch {
    readingsBox.select();
    status('Select-all done: copy with Ctrl+C.');
  }
});

document.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
  if (e.key === 'ArrowLeft') step(e.shiftKey ? -1000 : -FRAME_MS);
  else if (e.key === 'ArrowRight') step(e.shiftKey ? 1000 : FRAME_MS);
  else if (e.key === 'Backspace') {
    points.pop();
    drawFrame();
  } else return;
  e.preventDefault();
});

drawFrame();
