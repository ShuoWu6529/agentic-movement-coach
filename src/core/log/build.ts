// Assembles the downloadable session log (R-F10, AC 20) from a finished set. Everything here stays on
// the device: the app offers the log as a local download only (C-2). Written as v3: when video was
// recorded, `recording` says when it started and its format (R-V8); the video is never in the log.
// v4 (v3 app, R-W10): a set run as part of a routine says which (`routine`).

import type { TargetsConfig } from '../config/schema';
import type { SetResult } from '../session/setSession';
import { SESSION_LOG_SCHEMA_VERSION, type Recording, type RoutineBlock, type SessionLogV4 } from './schema';

export interface SessionMeta {
  app: { version: string; gitSha: string };
  config: { hash: string; value: TargetsConfig };
  device: SessionLogV4['device'];
  model: SessionLogV4['model'];
}

export function buildSessionLog(
  result: SetResult,
  meta: SessionMeta,
  observerNote: string,
  recording: Recording | null = null,
  routine: RoutineBlock | null = null,
): SessionLogV4 {
  return {
    schemaVersion: SESSION_LOG_SCHEMA_VERSION,
    app: meta.app,
    config: meta.config,
    exercise: result.exercise,
    // Anatomical side for knee extension; sit-to-stand has none, so the field is left out.
    ...(result.side ? { side: result.side } : {}),
    device: meta.device,
    model: meta.model,
    calibration: result.calibration,
    frames: result.frames,
    events: result.events,
    observerNote,
    ...(recording ? { recording: { startT: recording.startT, mimeType: recording.mimeType } } : {}),
    ...(routine ? { routine: { name: routine.name, index: routine.index, count: routine.count } } : {}),
  };
}
