// Saved on this computer (SPEC R-W9): everything the app keeps between visits, with Delete for each item
// and Delete all. Only routines are kept (custom exercises join in W4): no results, logs, video,
// pictures or landmarks.

import { useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Link } from '../components/Link';
import { savedRoutines, useSavedRoutines } from '../storage/routines';
import ui from '../components/ui.module.css';
import styles from './Pages.module.css';

export function SavedPage() {
  const routines = useSavedRoutines();
  const [clearing, setClearing] = useState(false);
  const empty = routines.entries.length === 0 && !routines.problem;
  return (
    <div className={styles.page}>
      <div className={styles.intro}>
        <h1 className={ui.pageHeading}>Saved on this computer</h1>
        <p className={ui.lede}>
          The app keeps only the routines you make, in this browser on this computer. It keeps no results, session logs, videos, pictures
          or body positions between visits, and nothing is sent anywhere.
        </p>
      </div>
      <section aria-labelledby="saved-routines-heading" className={styles.section}>
        <h2 id="saved-routines-heading" className={styles.sectionTitle}>Routines</h2>
        {routines.problem && (
          <p role="alert" className={styles.error}>{routines.problem} Use Delete all to start afresh.</p>
        )}
        {empty ? (
          <p className={styles.sectionNote}>
            No routines are saved. <Link to={{ name: 'routineNew' }}>Create a routine</Link>
          </p>
        ) : (
          <ul className={styles.savedList} aria-label="Saved routines">
            {routines.entries.map((e, i) => (
              <li key={i} className={`${ui.card} ${styles.savedRow}`}>
                {e.ok ? (
                  <span className={styles.setText}>
                    <Link to={{ name: 'routine', id: e.value.id }}>{e.value.name}</Link>
                    <span className={styles.setMeta}>{e.value.sets.length} {e.value.sets.length === 1 ? 'set' : 'sets'}</span>
                  </span>
                ) : (
                  <span className={styles.setText} role="alert">
                    <span>A routine that cannot be read</span>
                    <span className={styles.setMeta}>{e.problem}</span>
                  </span>
                )}
                <button
                  type="button"
                  className={ui.secondary}
                  aria-label={`Delete ${e.ok ? e.value.name : 'the routine that cannot be read'}`}
                  onClick={() => savedRoutines.removeAt(i)}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      {!empty && (
        <div className={ui.actions}>
          <button type="button" className={ui.secondary} onClick={() => setClearing(true)}>Delete all</button>
        </div>
      )}
      {clearing && (
        <ConfirmDialog
          title="Delete everything saved?"
          confirmLabel="Delete all"
          cancelLabel="Keep it"
          onCancel={() => setClearing(false)}
          onConfirm={() => {
            setClearing(false);
            savedRoutines.clear();
          }}
        >
          <p>Every routine saved on this computer will be deleted. This cannot be undone.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
