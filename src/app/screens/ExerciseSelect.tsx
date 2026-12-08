import { useState } from 'react';
import { PoseTraceSchema } from '../../core/trace/schema';
import { unsupportedTraceReason } from '../../pose/traceSource';
import { canRecordVideo } from '../../pose/videoRecorder';
import { useVoiceChoice } from '../speech/voices';
import type { BuiltExerciseId, Side } from '../../core/types';
import { EXERCISE_INFO } from '../exercises';
import type { Selection } from '../session/phase';
import ui from '../components/ui.module.css';
import styles from './ExerciseSelect.module.css';

const SIDES: Side[] = ['left', 'right'];

interface Props {
  onChoose: (s: Selection) => void;
  onSettings: () => void;
  /** True when sets use values applied from the settings form rather than `targets.json`. */
  edited: boolean;
}

export function ExerciseSelect({ onChoose, onSettings, edited }: Props) {
  // Off by default, and chosen again for each set: the list is shown afresh before every set (R-V6, AC 33).
  const [record, setRecord] = useState(false);
  const recordable = canRecordVideo();
  // Spoken cues: off by default, chosen for each set, and only with a voice that runs on this computer (R-V10, AC 39).
  const [speak, setSpeak] = useState(false);
  const voice = useVoiceChoice();
  const speakable = voice.voice !== null;
  const camera = { kind: 'camera' } as const;
  const choices = { source: camera, record: record && recordable, speak: speak && speakable };
  return (
    <section aria-labelledby="choose-heading" className={styles.page}>
      <div className={styles.intro}>
        <h1 id="choose-heading" className={ui.pageHeading}>Choose an exercise</h1>
        <p className={ui.lede}>Pick the exercise from your care plan. You will set up the camera next.</p>
      </div>
      {edited && (
        <p role="status" className={styles.edited}>
          Using settings changed on the settings page, not <code>config/targets.json</code>, until the page is reloaded.
        </p>
      )}
      <fieldset className={styles.options}>
        <legend className={styles.optionsLegend}>For this set</legend>
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={record && recordable}
            disabled={!recordable}
            onChange={(e) => setRecord(e.target.checked)}
            aria-describedby="record-help"
          />
          <span>Record video for review</span>
        </label>
        <p id="record-help" className={styles.optionHelp}>
          {recordable
            ? 'After the set you can watch the video with the feedback you were shown, download it, or delete it. The video stays on this computer and is deleted when you go back to the exercises or close the page.'
            : 'This browser cannot record video, so this choice is not available.'}
        </p>
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={speak && speakable}
            disabled={!speakable}
            onChange={(e) => setSpeak(e.target.checked)}
            aria-describedby="speak-help"
          />
          <span>Speak cues aloud</span>
        </label>
        <p id="speak-help" className={styles.optionHelp}>
          {voice.reason ??
            'The app says each tip, your repetition count and each step out loud, so you can follow along without looking at the screen. It uses a voice on this computer, so the text stays on this computer.'}
        </p>
      </fieldset>
      <ul className={styles.list}>
        <li className={`${ui.card} ${styles.option}`}>
          <h2 className={styles.name}>{EXERCISE_INFO.kneeExtension.name}</h2>
          <p className={styles.camera}>{EXERCISE_INFO.kneeExtension.camera}</p>
          <p className={styles.ask}>Which leg is this set for?</p>
          <div className={styles.sides}>
            {SIDES.map((side) => (
              <button
                key={side}
                type="button"
                className={ui.primary}
                aria-label={`${EXERCISE_INFO.kneeExtension.name}, ${side} leg`}
                onClick={() => onChoose({ exercise: 'kneeExtension', side, ...choices })}
              >
                {side === 'left' ? 'Left leg' : 'Right leg'}
              </button>
            ))}
          </div>
        </li>
        <li className={`${ui.card} ${styles.option}`}>
          <h2 className={styles.name}>{EXERCISE_INFO.sitToStand.name}</h2>
          <p id="sitToStand-camera" className={styles.camera}>{EXERCISE_INFO.sitToStand.camera}</p>
          <p className={styles.ask}>Stand up from a chair and sit back down.</p>
          <div className={styles.sides}>
            <button
              type="button"
              className={ui.primary}
              aria-describedby="sitToStand-camera"
              onClick={() => onChoose({ exercise: 'sitToStand', side: null, ...choices })}
            >
              Start sit-to-stand
            </button>
          </div>
        </li>
        <li className={`${ui.card} ${styles.option}`}>
          <h2 className={styles.name}>{EXERCISE_INFO.shoulderRaise.name}</h2>
          <p className={styles.camera}>{EXERCISE_INFO.shoulderRaise.camera}</p>
          <p className={styles.ask}>Which arm is this set for?</p>
          <div className={styles.sides}>
            {SIDES.map((side) => (
              <button
                key={side}
                type="button"
                className={ui.primary}
                aria-label={`${EXERCISE_INFO.shoulderRaise.name}, ${side} arm`}
                onClick={() => onChoose({ exercise: 'shoulderRaise', side, ...choices })}
              >
                {side === 'left' ? 'Left arm' : 'Right arm'}
              </button>
            ))}
          </div>
        </li>
      </ul>
      <div className={styles.more}>
        <button type="button" className={ui.quiet} onClick={onSettings}>Therapist settings</button>
        <TraceReplay onChoose={onChoose} />
      </div>
    </section>
  );
}

/** Research use: replay a pose trace file from this device through the same pipeline as the camera. */
function TraceReplay({ onChoose }: { onChoose: (s: Selection) => void }) {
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
    <details className={styles.research}>
      <summary>Research: replay a recorded pose trace</summary>
      <p className={styles.researchText}>
        Plays a pose trace file from this device through a set of the chosen exercise, pressing Start and Resume automatically.
      </p>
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
      {error && <p role="alert" className={styles.researchError}>{error}</p>}
      <button
        type="button"
        className={ui.secondary}
        disabled={!loaded}
        onClick={() => loaded && onChoose({ exercise, side: hasSide ? side : null, source: loaded.trace })}
      >
        Replay trace
      </button>
    </details>
  );
}
