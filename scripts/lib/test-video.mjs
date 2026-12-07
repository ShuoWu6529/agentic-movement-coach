// A synthetic test video with no people in it: solid grey frames whose levels identify each frame, so a
// decoder that skips or repeats a frame shows up in the brightness sequence. Recorded in the browser
// with MediaRecorder (WebM with VP9 or VP8, or MP4 with H.264), one requested frame at a time.

/* global document, MediaRecorder -- used inside the page.evaluate callback, which runs in the browser */
import { writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

/** Grey levels 0–255 for frame i of n: a sawtooth with large steps, so neighbours differ by at least 30. */
export function frameLevels(n) {
  return Array.from({ length: n }, (_, i) => 20 + ((i * 37) % 216));
}

export async function writeGreyVideo(path, { frames = 40, width = 320, height = 240, frameMs = 50, container = 'webm' } = {}) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const b64 = await page.evaluate(
      async ({ levels, width, height, frameMs, container }) => {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        const stream = canvas.captureStream(0);
        const track = stream.getVideoTracks()[0];
        const mime = (container === 'mp4' ? ['video/mp4;codecs=avc1.42E01E'] : ['video/webm;codecs=vp9', 'video/webm;codecs=vp8']).find((m) => MediaRecorder.isTypeSupported(m));
        if (!mime) throw new Error(`MediaRecorder cannot write ${container}`);
        const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 });
        const chunks = [];
        rec.ondataavailable = (e) => chunks.push(e.data);
        const stopped = new Promise((r) => (rec.onstop = r));
        const draw = (v) => {
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          ctx.fillRect(0, 0, width, height);
          track.requestFrame();
        };
        draw(levels[0]);
        rec.start();
        for (const [i, v] of levels.entries()) {
          draw(v);
          await new Promise((r) => setTimeout(r, Array.isArray(frameMs) ? frameMs[i] ?? frameMs.at(-1) : frameMs));
        }
        rec.stop();
        await stopped;
        const buf = new Uint8Array(await new Blob(chunks).arrayBuffer());
        let s = '';
        for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
        return btoa(s);
      },
      { levels: frameLevels(frames), width, height, frameMs, container },
    );
    writeFileSync(path, Buffer.from(b64, 'base64'));
  } finally {
    await browser.close();
  }
}
