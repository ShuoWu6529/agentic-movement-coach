// Building a routine (SPEC R-W5): a name, 1–12 sets in order, and the rest between sets. The routine
// sets no targets (R-W3): each set's repetitions come from the therapist's settings.

import { useState } from 'react';
import { BUILT_EXERCISE_IDS, type Side } from '../../core/types';
import { Link } from '../components/Link';
import { EXERCISE_INFO, setName } from '../exercises';
import { MAX_NAME, MAX_SETS, newRoutineId, REST_CHOICES, RoutineSchema, type Routine, type RoutineSet } from '../library/routineSchema';
import { navigate } from '../router';
import { findRoutine, savedRoutines } from '../storage/routines';
import { NotFoundPage } from './NotFoundPage';
import ui from '../components/ui.module.css';
import styles from './Pages.module.css';

/** Every set a routine can hold: each exercise, with each side where it has one. */
const SET_OPTIONS: RoutineSet[] = BUILT_EXERCISE_IDS.flatMap((exercise): RoutineSet[] =>
  EXERCISE_INFO[exercise].sideNoun ? (['left', 'right'] as Side[]).map((side) => ({ exercise, side })) : [{ exercise, side: null }],
);
const optionKey = (s: RoutineSet) => `${s.exercise}:${s.side ?? ''}`;

export function RoutineEditPage({ id }: { id: string | null }) {
  const found = id === null ? null : findRoutine(id);
  if (id !== null && (!found || found.readyMade)) return <NotFoundPage />;
  return <Editor key={id ?? 'new'} existing={found?.routine ?? null} />;
}

function Editor({ existing }: { existing: Routine | null }) {
  const [name, setName_] = useState(existing?.name ?? '');
  const [sets, setSets] = useState<RoutineSet[]>(existing?.sets ?? []);
  const [rest, setRest] = useState<number>(existing?.restSeconds ?? 60);
  const [adding, setAdding] = useState(optionKey(SET_OPTIONS[0]!));
  const [problems, setProblems] = useState<string[]>([]);

  const move = (i: number, by: -1 | 1) =>
    setSets((s) => {
      const next = [...s];
      [next[i], next[i + by]] = [next[i + by]!, next[i]!];
      return next;
    });

  function save() {
    const r = RoutineSchema.safeParse({ id: existing?.id ?? newRoutineId(), name, sets, restSeconds: rest });
    if (!r.success) {
      setProblems(r.error.issues.map((i) => i.message));
      return;
    }
    const problem = savedRoutines.put(r.data);
    if (problem) return setProblems([problem]);
    navigate({ name: 'routine', id: r.data.id }, { replace: existing !== null });
  }

  const title = existing ? `Edit ${existing.name}` : 'Create a routine';
  return (
    <div className={styles.page}>
      <div className={styles.intro}>
        <p className={styles.crumbs}><Link to={{ name: 'routines' }}>Routines</Link> / {existing ? existing.name : 'New routine'}</p>
        <h1 className={ui.pageHeading}>{title}</h1>
        <p className={ui.lede}>Put the exercises from your care plan in the order you do them. The repetitions in each set come from your therapist's settings.</p>
      </div>
      <form
        className={`${ui.card} ${styles.editor}`}
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <label className={styles.field}>
          Name
          <input value={name} maxLength={MAX_NAME} onChange={(e) => setName_(e.target.value)} className={styles.nameInput} />
        </label>
        <fieldset className={styles.group}>
          <legend>Sets, in order</legend>
          {sets.length === 0 ? (
            <p className={styles.setMeta}>No sets yet. Add the first one below.</p>
          ) : (
            <ol className={styles.setList} aria-label="Sets, in order">
              {sets.map((s, i) => {
                const n = setName(s.exercise, s.side);
                return (
                  <li key={i} className={styles.setRow}>
                    <span className={styles.setText}>{n}</span>
                    <span className={styles.rowActions}>
                      <button type="button" className={ui.secondary} aria-label={`Move set ${i + 1}, ${n}, up`} disabled={i === 0} onClick={() => move(i, -1)}>Up</button>
                      <button type="button" className={ui.secondary} aria-label={`Move set ${i + 1}, ${n}, down`} disabled={i === sets.length - 1} onClick={() => move(i, 1)}>Down</button>
                      <button type="button" className={ui.secondary} aria-label={`Remove set ${i + 1}, ${n}`} onClick={() => setSets((all) => all.filter((_, j) => j !== i))}>Remove</button>
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
          <div className={styles.addRow}>
            <label className={styles.field}>
              Set to add
              <select value={adding} onChange={(e) => setAdding(e.target.value)}>
                {SET_OPTIONS.map((o) => <option key={optionKey(o)} value={optionKey(o)}>{setName(o.exercise, o.side)}</option>)}
              </select>
            </label>
            <button
              type="button"
              className={ui.secondary}
              disabled={sets.length >= MAX_SETS}
              onClick={() => setSets((all) => [...all, SET_OPTIONS.find((o) => optionKey(o) === adding)!])}
            >
              Add set
            </button>
          </div>
          {sets.length >= MAX_SETS && <p className={styles.setMeta}>A routine has at most {MAX_SETS} sets.</p>}
        </fieldset>
        <label className={styles.field}>
          Rest between sets
          <select value={rest} onChange={(e) => setRest(Number(e.target.value))}>
            {REST_CHOICES.map((n) => <option key={n} value={n}>{n} s</option>)}
          </select>
        </label>
        {problems.length > 0 && (
          <div role="alert" className={styles.error}>
            <p>The routine was not saved:</p>
            <ul>{problems.map((p) => <li key={p}>{p}</li>)}</ul>
          </div>
        )}
        <div className={ui.actions}>
          <button type="submit" className={ui.primary}>Save routine</button>
          <Link to={existing ? { name: 'routine', id: existing.id } : { name: 'routines' }} className={ui.secondary}>Cancel</Link>
        </div>
      </form>
    </div>
  );
}
