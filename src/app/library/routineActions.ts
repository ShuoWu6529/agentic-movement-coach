// What the routine pages do with saved routines (R-W5): duplicate, import and export. Saving goes
// through `savedRoutines` (storage/routines.ts), the only code that writes to browser storage.

import { downloadJson } from '../download';
import { savedRoutines } from '../storage/routines';
import { MAX_NAME, newRoutineId, routineFile, type Routine } from './routineSchema';

const clip = (name: string) => (name.length > MAX_NAME ? `${name.slice(0, MAX_NAME - 1).trimEnd()}…` : name);

/** Saves a copy under a new id; returns the copy, or why it could not be saved. */
export function duplicateRoutine(r: Routine): { ok: true; routine: Routine } | { ok: false; problem: string } {
  const copy: Routine = { id: newRoutineId(), name: clip(`Copy of ${r.name}`), sets: r.sets.map((s) => ({ ...s })), restSeconds: r.restSeconds };
  const problem = savedRoutines.put(copy);
  return problem ? { ok: false, problem } : { ok: true, routine: copy };
}

/** Saves an imported routine as a new one (a new id, so it never replaces a routine already here). */
export function saveImported(r: Routine): { ok: true; routine: Routine } | { ok: false; problem: string } {
  const routine: Routine = { ...r, id: newRoutineId() };
  delete routine.description;
  const problem = savedRoutines.put(routine);
  return problem ? { ok: false, problem } : { ok: true, routine };
}

export function exportRoutine(r: Routine): void {
  const slug = r.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'routine';
  downloadJson(`routine-${slug}.json`, routineFile(r));
}
