import type { Side } from '../../core/types';
import { Link } from '../components/Link';
import { useSetChoices } from '../components/SetChoices';
import { EXERCISE_INFO, isBuiltExercise, setName, targetsText } from '../exercises';
import { minutesText, setSeconds } from '../library/readyMade';
import { EditedNotice, type PageProps } from './common';
import { NotFoundPage } from './NotFoundPage';
import ui from '../components/ui.module.css';
import styles from './Pages.module.css';

const SIDES: Side[] = ['left', 'right'];

/** An exercise's details (SPEC R-W2, §9.3 step 2): what it involves, the set's choices, and Start. */
export function ExercisePage({ id, config, edited, onChoose }: PageProps & { id: string }) {
  const { choices, element } = useSetChoices();
  if (!isBuiltExercise(id)) return <NotFoundPage />;
  const info = EXERCISE_INFO[id];
  const camera = { kind: 'camera' } as const;
  return (
    <div className={styles.page}>
      <div className={styles.intro}>
        <p className={styles.crumbs}><Link to={{ name: 'exercises' }}>Exercises</Link> / {info.name}</p>
        <h1 className={ui.pageHeading}>{info.name}</h1>
        <p className={ui.lede}>{info.summary}</p>
      </div>
      <EditedNotice edited={edited} />
      <div className={styles.details}>
        <dl className={`${ui.card} ${styles.facts}`}>
          <div className={styles.fact}>
            <dt>Camera</dt>
            <dd id={`${id}-camera`}>{info.camera}</dd>
          </div>
          <div className={styles.fact}>
            <dt>Each set</dt>
            <dd>{targetsText(id, config)}, from your therapist's settings.</dd>
          </div>
          <div className={styles.fact}>
            <dt>Time</dt>
            <dd>{minutesText(Math.max(1, Math.round(setSeconds(id, config) / 60)))} a set, with getting into position.</dd>
          </div>
          <div className={styles.fact}>
            <dt>Before you start</dt>
            <dd>The next page shows where to put the laptop and the chair. Once the camera sees your whole body, the set starts by itself.</dd>
          </div>
        </dl>
        <section aria-labelledby="start-heading" className={`${ui.card} ${styles.start}`}>
          <h2 id="start-heading" className={styles.startTitle}>Start a set</h2>
          {element}
          {info.sideNoun ? (
            <>
              <p className={ui.lede}>Which {info.sideNoun} is this set for?</p>
              <div className={styles.sides}>
                {SIDES.map((side) => (
                  <button
                    key={side}
                    type="button"
                    className={ui.primary}
                    aria-label={setName(id, side)}
                    onClick={() => onChoose({ exercise: id, side, source: camera, ...choices })}
                  >
                    {side === 'left' ? 'Left' : 'Right'} {info.sideNoun}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className={styles.sides}>
              <button
                type="button"
                className={ui.primary}
                aria-describedby={`${id}-camera`}
                onClick={() => onChoose({ exercise: id, side: null, source: camera, ...choices })}
              >
                Start {info.name.toLowerCase()}
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
