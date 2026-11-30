// Local downloads only (C-2): the session log, pose trace and exported settings are handed to the user
// as files and are never sent anywhere.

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
