import type { Selection } from './phase';

/** The set's way out: in a routine it skips the set and the routine goes on (R-W4); else back to the list. */
export const backLabel = (selection: Pick<Selection, 'routine'>): string => (selection.routine ? 'Skip this set' : 'Back to exercises');
