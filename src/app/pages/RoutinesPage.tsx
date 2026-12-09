import { CARE_PLAN_NOTE, READY_MADE } from '../library/readyMade';
import { RoutineCard } from './cards';
import { EditedNotice, type PageProps } from './common';
import ui from '../components/ui.module.css';
import styles from './Pages.module.css';

export function RoutinesPage({ config, edited }: PageProps) {
  return (
    <div className={styles.page}>
      <div className={styles.intro}>
        <h1 className={ui.pageHeading}>Routines</h1>
        <p className={ui.lede}>A routine is a few sets done in one session, one after another. {CARE_PLAN_NOTE}</p>
      </div>
      <EditedNotice edited={edited} />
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
