// Local downloads only (C-2): the session log, pose trace, exported settings and the recorded video are
// handed to the user as files and are never sent anywhere.

import type { SetSummary } from '../core/summary';
import type { PoseTrace } from '../core/trace/schema';

export function downloadJson(filename: string, value: unknown): void {
  downloadText(filename, JSON.stringify(value));
}

export function downloadText(filename: string, text: string, type = 'application/json'): void {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Saves the recorded video as a file (R-V6). The object URL stays valid: it also serves the review, and
 * is revoked only when the video is deleted or dropped.
 */
export function downloadUrl(filename: string, url: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
}

/** File extension for a recorded video's MIME type. */
export function videoExtension(mimeType: string): string {
  return mimeType.startsWith('video/mp4') ? 'mp4' : 'webm';
}

export function fileStamp(d = new Date()): string {
  return d.toISOString().replace(/[:.]/g, '-').slice(0, 19);
}

/** Rounds landmark values so an exported trace stays compact. */
export function compactTrace(trace: PoseTrace): PoseTrace {
  const r = (v: number) => Math.round(v * 1e5) / 1e5;
  return {
    ...trace,
    frames: trace.frames.map((f) => ({
      t: Math.round(f.t * 10) / 10,
      lm: f.lm ? f.lm.map(r) : null,
      world: f.world ? f.world.map(r) : null,
      ...('luma' in f && f.luma !== undefined ? { luma: Math.round(f.luma * 10) / 10 } : {}),
    })),
  };
}

/** Shared file-name stem of a set's downloads: exercise, side and time, no personal details. */
export function fileBase(summary: SetSummary, stamp: string): string {
  switch (summary.exercise) {
    case 'kneeExtension':
      return `knee-extension-${summary.side}-${stamp}`;
    case 'sitToStand':
      return `sit-to-stand-${stamp}`;
    case 'shoulderRaise':
      return `shoulder-raise-${summary.side}-${stamp}`;
  }
}
