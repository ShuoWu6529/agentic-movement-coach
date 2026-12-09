import { Link } from '../components/Link';
import { useSetChoices } from '../components/SetChoices';
import { setName, targetsText } from '../exercises';
import { CARE_PLAN_NOTE, minutesText, readyMade, routineMinutes } from '../library/readyMade';
import { EditedNotice, type PageProps } from './common';
import { NotFoundPage } from './NotFoundPage';
import ui from '../components/ui.module.css';
import styles from './Pages.module.css';

/** A routine's details (SPEC R-W3, §9.3 step 3): its sets in order, each started from here. */
export function RoutinePage({ id, config, edited, onChoose }: PageProps & { id: string }) {
  const { choices, element } = useSetChoices('For each set');
  const routine = readyMade(id);
  if (!routine) return <NotFoundPage />;
  const camera = { kind: 'camera' } as const;
  return (
    <div className={styles.page}>
      <div className={styles.intro}>
        <p className={styles.crumbs}><Link to={{ name: 'routines' }}>Routines</Link> / {routine.name}</p>
        <h1 className={ui.pageHeading}>{routine.name}</h1>
        <p className={ui.lede}>{routine.description} {CARE_PLAN_NOTE}</p>
      </div>
      <EditedNotice edited={edited} />
      <div className={styles.details}>
        <section aria-labelledby="sets-heading" className={`${ui.card} ${styles.start}`}>
          <h2 id="sets-heading" className={styles.startTitle}>Sets, in order</h2>
          <ol className={styles.setList} aria-labelledby="sets-heading">
            {routine.sets.map((s, i) => (
              <li key={i} className={styles.setRow}>
                <span className={styles.setText}>
                  <span>{setName(s.exercise, s.side)}</span>
                  <span className={styles.setMeta}>{targetsText(s.exercise, config)}</span>
                </span>
                <button
                  type="button"
                  className={ui.secondary}
                  aria-label={`Start ${setName(s.exercise, s.side)}`}
                  onClick={() => onChoose({ exercise: s.exercise, side: s.side, source: camera, ...choices })}
                >
                  Start
                </button>
              </li>
            ))}
          </ol>
        </section>
        <section aria-labelledby="how-heading" className={`${ui.card} ${styles.start}`}>
          <h2 id="how-heading" className={styles.startTitle}>How it runs</h2>
          <p className={ui.lede}>
            Start each set from the list, in order, and rest about {routine.restSeconds} s between sets. In all, {minutesText(routineMinutes(routine, config))}.
            After each set you come back to this page.
          </p>
          {element}
        </section>
      </div>
    </div>
  );
}
