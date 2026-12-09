import { useState } from 'react';
import { Link } from '../components/Link';
import { saveImported } from '../library/routineActions';
import { CARE_PLAN_NOTE, READY_MADE } from '../library/readyMade';
import { parseRoutineFile } from '../library/routineSchema';
import { navigate } from '../router';
import { useSavedRoutines } from '../storage/routines';
import { RoutineCard } from './cards';
import { EditedNotice, type PageProps } from './common';
import ui from '../components/ui.module.css';
import styles from './Pages.module.css';

export function RoutinesPage({ config, edited }: PageProps) {
  const saved = useSavedRoutines();
  const [problem, setProblem] = useState<string | null>(null);

  async function onImport(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const parsed = parseRoutineFile(await file.text());
    if (!parsed.ok) return setProblem(`${file.name} was not imported. ${parsed.problem}`);
    const r = saveImported(parsed.routine);
    if (!r.ok) return setProblem(r.problem);
    setProblem(null);
    navigate({ name: 'routine', id: r.routine.id });
  }

  return (
    <div className={styles.page}>
      <div className={styles.intro}>
        <h1 className={ui.pageHeading}>Routines</h1>
        <p className={ui.lede}>A routine is a few sets done in one session, one after another. {CARE_PLAN_NOTE}</p>
      </div>
      <EditedNotice edited={edited} />
      <div className={ui.actions}>
        <Link to={{ name: 'routineNew' }} className={ui.primary}>Create a routine</Link>
        <label className={`${ui.secondary} ${styles.fileButton}`}>
          Import a routine
          <input type="file" accept="application/json,.json" aria-label="Import a routine file" onChange={(e) => void onImport(e.currentTarget)} />
        </label>
      </div>
      {problem && <p role="alert" className={styles.error}>{problem}</p>}
      <YourRoutines config={config} saved={saved} />
      <section aria-labelledby="ready-made-heading" className={styles.section}>
        <h2 id="ready-made-heading" className={styles.sectionTitle}>Ready-made routines</h2>
        <ul className={styles.grid}>
          {READY_MADE.map((r) => (
            <li key={r.id}><RoutineCard routine={r} config={config} /></li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/** "Your routines" (R-W2): shown only when something is saved; anything unreadable points to Saved on this computer. */
export function YourRoutines({ config, saved }: { config: PageProps['config']; saved: ReturnType<typeof useSavedRoutines> }) {
  const good = saved.entries.flatMap((e) => (e.ok ? [e.value] : []));
  const bad = saved.entries.length - good.length;
  if (good.length === 0 && bad === 0 && !saved.problem) return null;
  return (
    <section aria-labelledby="your-routines-heading" className={styles.section}>
      <h2 id="your-routines-heading" className={styles.sectionTitle}>Your routines</h2>
      {(bad > 0 || saved.problem) && (
        <p role="alert" className={styles.error}>
          {saved.problem ?? `${bad} saved ${bad === 1 ? 'routine cannot' : 'routines cannot'} be read.`}{' '}
          <Link to={{ name: 'saved' }}>See what is saved on this computer</Link>
        </p>
      )}
      {good.length > 0 && (
        <ul className={styles.grid}>
          {good.map((r) => (
            <li key={r.id}><RoutineCard routine={r} config={config} /></li>
          ))}
        </ul>
      )}
    </section>
  );
}
