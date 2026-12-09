import { useState } from 'react';
import { PoseTraceSchema } from '../../core/trace/schema';
import type { BuiltExerciseId, Side } from '../../core/types';
import { unsupportedTraceReason } from '../../pose/traceSource';
import { EXERCISE_INFO } from '../exercises';
import type { Selection } from '../session/phase';
import ui from '../components/ui.module.css';
import styles from './Pages.module.css';

/** Research use: replay a pose trace file from this device through the same pipeline as the camera. */
export function ResearchPage({ onChoose }: { onChoose: (s: Selection) => void }) {
  const [loaded, setLoaded] = useState<{ name: string; trace: Selection['source'] & { kind: 'trace' } } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [side, setSide] = useState<Side>('left');
  const [exercise, setExercise] = useState<BuiltExerciseId>('kneeExtension');
  const hasSide = exercise !== 'sitToStand';

  async function onFile(file: File | undefined) {
    setLoaded(null);
    setError(null);
    if (!file) return;
    let value: unknown;
    try {
      value = JSON.parse(await file.text());
    } catch {
      setError('The file is not valid JSON.');
      return;
    }
    const r = PoseTraceSchema.safeParse(value);
    if (!r.success) {
      const i = r.error.issues[0]!;
      setError(`Not a pose trace (v1 or v2): ${i.path.join('.') || '(root)'}: ${i.message}`);
      return;
    }
    const unsupported = unsupportedTraceReason(r.data);
    if (unsupported) {
      setError(unsupported);
      return;
    }
    setLoaded({ name: file.name, trace: { kind: 'trace', name: file.name, trace: r.data } });
  }

  return (
    <div className={styles.page}>
      <div className={styles.intro}>
        <h1 className={ui.pageHeading}>Research: replay a recorded pose trace</h1>
        <p className={ui.lede}>
          Plays a pose trace file from this device through a set of the chosen exercise, with the same pipeline as the camera.
          The set starts and resumes by itself, as it does with the camera.
        </p>
      </div>
      <div className={`${ui.card} ${styles.research}`}>
        <label className={styles.field}>
          Pose trace file (.json)
          <input type="file" accept="application/json,.json" onChange={(e) => void onFile(e.target.files?.[0])} />
        </label>
        <label className={styles.field}>
          Exercise
          <select aria-label="Exercise" value={exercise} onChange={(e) => setExercise(e.target.value as BuiltExerciseId)}>
            <option value="kneeExtension">{EXERCISE_INFO.kneeExtension.name}</option>
            <option value="sitToStand">{EXERCISE_INFO.sitToStand.name}</option>
            <option value="shoulderRaise">{EXERCISE_INFO.shoulderRaise.name}</option>
          </select>
        </label>
        {hasSide && (
          <label className={styles.field}>
            {exercise === 'shoulderRaise' ? 'Arm' : 'Leg'}
            <select aria-label={exercise === 'shoulderRaise' ? 'Arm' : 'Leg'} value={side} onChange={(e) => setSide(e.target.value as Side)}>
              <option value="left">Left</option>
              <option value="right">Right</option>
            </select>
          </label>
        )}
        {error && <p role="alert" className={styles.error}>{error}</p>}
        <button
          type="button"
          className={ui.secondary}
          disabled={!loaded}
          onClick={() => loaded && onChoose({ exercise, side: hasSide ? side : null, source: loaded.trace })}
        >
          Replay trace
        </button>
      </div>
    </div>
  );
}
