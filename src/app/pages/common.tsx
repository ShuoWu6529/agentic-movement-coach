import type { TargetsConfig } from '../../core/config/schema';
import type { Choices } from '../components/SetChoices';
import type { Routine } from '../library/routineSchema';
import type { Selection } from '../session/phase';
import styles from './Pages.module.css';

/** What every library page gets from the app. */
export interface PageProps {
  /** The config sets use: the file's, or one applied from Therapist settings. */
  config: TargetsConfig;
  /** True when sets use values applied from Therapist settings rather than `targets.json`. */
  edited: boolean;
  onChoose: (selection: Selection) => void;
  /** Runs a routine's sets in order (R-W4). */
  onStartRoutine: (routine: Routine, choices: Choices) => void;
}

export function EditedNotice({ edited }: { edited: boolean }) {
  if (!edited) return null;
  return (
    <p role="status" className={styles.edited}>
      Using settings changed on the settings page, not <code>config/targets.json</code>, until the page is reloaded.
    </p>
  );
}
