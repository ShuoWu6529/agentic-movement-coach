// Routines saved on this computer (SPEC R-W5, R-W9), and finding a routine by id among the ready-made
// ones and the saved ones.

import { firstProblem, RoutineSchema, type Routine } from '../library/routineSchema';
import { readyMade } from '../library/readyMade';
import { savedList, useSavedList } from './savedList';

export const ROUTINES_KEY = 'amc.routines.v1';

export const savedRoutines = savedList<Routine>(ROUTINES_KEY, RoutineSchema, firstProblem);

export function useSavedRoutines() {
  return useSavedList(savedRoutines);
}

export interface FoundRoutine {
  routine: Routine;
  /** Ready-made routines can be duplicated but not edited or deleted. */
  readyMade: boolean;
}

export function findRoutine(id: string): FoundRoutine | null {
  const r = readyMade(id);
  if (r) return { routine: r, readyMade: true };
  const saved = savedRoutines.read().entries.find((e) => e.ok && e.value.id === id);
  return saved?.ok ? { routine: saved.value, readyMade: false } : null;
}
