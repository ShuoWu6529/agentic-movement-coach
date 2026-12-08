import { BUILT_EXERCISE_IDS } from '../../core/types';
import { ExerciseCard } from './cards';
import { EditedNotice, type PageProps } from './common';
import ui from '../components/ui.module.css';
import styles from './Pages.module.css';

export function ExercisesPage({ config, edited }: PageProps) {
  return (
    <div className={styles.page}>
      <div className={styles.intro}>
        <h1 className={ui.pageHeading}>Exercises</h1>
        <p className={ui.lede}>The exercises this app can follow. Open one to choose the side and start a set.</p>
      </div>
      <EditedNotice edited={edited} />
      <ul className={styles.grid}>
        {BUILT_EXERCISE_IDS.map((id) => (
          <li key={id}><ExerciseCard id={id} config={config} /></li>
        ))}
      </ul>
    </div>
  );
}
