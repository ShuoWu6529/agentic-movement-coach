import { BUILT_EXERCISE_IDS } from '../../core/types';
import { Link } from '../components/Link';
import { CARE_PLAN_NOTE, READY_MADE } from '../library/readyMade';
import { ExerciseCard, RoutineCard } from './cards';
import { YourRoutines } from './RoutinesPage';
import { useSavedRoutines } from '../storage/routines';
import { EditedNotice, type PageProps } from './common';
import ui from '../components/ui.module.css';
import styles from './Pages.module.css';

/** Home (SPEC R-W2): ready-made routines first, then the individual exercises. */
export function HomePage({ config, edited }: PageProps) {
  const saved = useSavedRoutines();
  return (
    <div className={styles.page}>
      <div className={styles.intro}>
        <h1 className={ui.pageHeading}>Start a session</h1>
        <p className={ui.lede}>Pick a ready-made routine, or a single exercise from your care plan.</p>
      </div>
      <EditedNotice edited={edited} />
      <section aria-labelledby="ready-made-heading" className={styles.section}>
        <div className={styles.sectionHead}>
          <h2 id="ready-made-heading" className={styles.sectionTitle}>Ready-made routines</h2>
          <span className={styles.headLinks}>
            <Link to={{ name: 'routineNew' }}>Create a routine</Link>
            <Link to={{ name: 'routines' }}>All routines</Link>
          </span>
        </div>
        <p className={styles.sectionNote}>
          {CARE_PLAN_NOTE} Each routine groups exercises; the repetitions and holds come from your therapist's settings.
        </p>
        <ul className={styles.grid}>
          {READY_MADE.map((r) => (
            <li key={r.id}><RoutineCard routine={r} config={config} /></li>
          ))}
        </ul>
      </section>
      <YourRoutines config={config} saved={saved} />
      <section aria-labelledby="exercises-heading" className={styles.section}>
        <div className={styles.sectionHead}>
          <h2 id="exercises-heading" className={styles.sectionTitle}>Exercises</h2>
          <Link to={{ name: 'exercises' }}>All exercises</Link>
        </div>
        <ul className={styles.grid}>
          {BUILT_EXERCISE_IDS.map((id) => (
            <li key={id}><ExerciseCard id={id} config={config} /></li>
          ))}
        </ul>
      </section>
    </div>
  );
}
