import { useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Link } from '../components/Link';
import { useSetChoices } from '../components/SetChoices';
import { setName, targetsText } from '../exercises';
import { duplicateRoutine, exportRoutine } from '../library/routineActions';
import { CARE_PLAN_NOTE, minutesText, routineMinutes } from '../library/readyMade';
import { navigate } from '../router';
import { findRoutine, savedRoutines, useSavedRoutines } from '../storage/routines';
import { EditedNotice, type PageProps } from './common';
import { NotFoundPage } from './NotFoundPage';
import ui from '../components/ui.module.css';
import styles from './Pages.module.css';

/** A routine's details (SPEC R-W3–R-W5, §9.3 step 3): its sets in order, Start routine, and its actions. */
export function RoutinePage({ id, config, edited, onStartRoutine }: PageProps & { id: string }) {
  const { choices, element } = useSetChoices('For every set');
  const saved = useSavedRoutines(); // re-render when what is saved changes
  const [problem, setProblem] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const found = findRoutine(id);
  if (!found) return <NotFoundPage />;
  const { routine, readyMade } = found;

  const duplicate = () => {
    const r = duplicateRoutine(routine);
    if (!r.ok) return setProblem(r.problem);
    navigate({ name: 'routineEdit', id: r.routine.id });
  };
  const remove = () => {
    setDeleting(false);
    const index = saved.entries.findIndex((e) => e.ok && e.value.id === routine.id);
    if (index >= 0) savedRoutines.removeAt(index);
    navigate({ name: 'routines' }, { replace: true });
  };

  return (
    <div className={styles.page}>
      <div className={styles.intro}>
        <p className={styles.crumbs}><Link to={{ name: 'routines' }}>Routines</Link> / {routine.name}</p>
        <h1 className={ui.pageHeading}>{routine.name}</h1>
        <p className={ui.lede}>{routine.description ?? 'A routine you made, saved on this computer.'} {CARE_PLAN_NOTE}</p>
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
              </li>
            ))}
          </ol>
          <p className={styles.setMeta}>
            {routine.restSeconds} s rest between sets · {minutesText(routineMinutes(routine, config))} in all
          </p>
          <div className={ui.actions}>
            <button type="button" className={ui.secondary} onClick={duplicate}>Duplicate</button>
            {!readyMade && <Link to={{ name: 'routineEdit', id: routine.id }} className={ui.secondary}>Edit</Link>}
            <button type="button" className={ui.secondary} onClick={() => exportRoutine(routine)}>Export</button>
            {!readyMade && <button type="button" className={ui.secondary} onClick={() => setDeleting(true)}>Delete</button>}
          </div>
          {problem && <p role="alert" className={styles.error}>{problem}</p>}
        </section>
        <section aria-labelledby="how-heading" className={`${ui.card} ${styles.start}`}>
          <h2 id="how-heading" className={styles.startTitle}>Start the routine</h2>
          <p className={ui.lede}>
            The sets run one after another. Between sets you rest for {routine.restSeconds} s; you can skip the rest, skip a set or end the
            routine at any time. When the next set needs the camera moved, its set-up guide comes first.
          </p>
          {element}
          <button type="button" className={ui.primary} onClick={() => onStartRoutine(routine, choices)}>Start routine</button>
        </section>
      </div>
      {deleting && (
        <ConfirmDialog title="Delete this routine?" confirmLabel="Delete routine" cancelLabel="Keep it" onConfirm={remove} onCancel={() => setDeleting(false)}>
          <p>{routine.name} will be deleted from this computer. This cannot be undone. Export it first if you want a copy.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
