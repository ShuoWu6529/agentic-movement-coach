import type { TargetsConfig } from '../../core/config/schema';
import type { BuiltExerciseId } from '../../core/types';
import { Link } from '../components/Link';
import { EXERCISE_INFO, setName, targetsText } from '../exercises';
import { minutesText, routineMinutes, setSeconds, type Routine } from '../library/readyMade';
import ui from '../components/ui.module.css';
import styles from './Pages.module.css';

export function ExerciseCard({ id, config }: { id: BuiltExerciseId; config: TargetsConfig }) {
  const info = EXERCISE_INFO[id];
  return (
    <article className={`${ui.card} ${styles.card}`} aria-labelledby={`card-${id}`}>
      <h3 id={`card-${id}`} className={styles.cardTitle}>{info.name}</h3>
      <p className={styles.cardText}>{info.summary}</p>
      <ul className={styles.tags} aria-label="Details">
        <li className={styles.tag}>{info.view}</li>
        <li className={styles.tag}>{targetsText(id, config)}</li>
        <li className={styles.tag}>{minutesText(Math.max(1, Math.round(setSeconds(id, config) / 60)))} a set</li>
      </ul>
      <div className={styles.cardActions}>
        <Link to={{ name: 'exercise', id }} className={ui.secondary} aria-label={`Open ${info.name}`}>Open</Link>
      </div>
    </article>
  );
}

export function RoutineCard({ routine, config }: { routine: Routine; config: TargetsConfig }) {
  const n = routine.sets.length;
  return (
    <article className={`${ui.card} ${styles.card}`} aria-labelledby={`routine-${routine.id}`}>
      <h3 id={`routine-${routine.id}`} className={styles.cardTitle}>{routine.name}</h3>
      <p className={styles.cardText}>{routine.description ?? 'A routine you made, saved on this computer.'}</p>
      <ul className={styles.tags} aria-label="Details">
        <li className={styles.tag}>{n} {n === 1 ? 'set' : 'sets'}</li>
        <li className={styles.tag}>{minutesText(routineMinutes(routine, config))}</li>
        <li className={styles.tag}>{routine.restSeconds} s rest between sets</li>
      </ul>
      <ol className={styles.steps} aria-label="Sets">
        {routine.sets.map((s, i) => <li key={i}>{setName(s.exercise, s.side)}</li>)}
      </ol>
      <div className={styles.cardActions}>
        <Link to={{ name: 'routine', id: routine.id }} className={ui.secondary} aria-label={`Open ${routine.name}`}>Open</Link>
      </div>
    </article>
  );
}
