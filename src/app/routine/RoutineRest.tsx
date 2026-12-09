// Between two sets of a routine (SPEC R-W4): how the last set went, a rest timer that can be skipped,
// and the next set. When the rest ends the next set starts: straight to the camera when the set-up
// stays the same, else its set-up guide first. Skipping a set or ending the routine is always there.

import { useEffect, useRef, useState } from 'react';
import { setName } from '../exercises';
import type { SpeechPort } from '../speech/webSpeech';
import { needsGuide, recordingFull, type RoutineRun } from './run';
import { bestText, repsText } from './setResult';
import ui from '../components/ui.module.css';
import styles from './Routine.module.css';

interface Props {
  run: RoutineRun;
  onNext: () => void;
  onSkipNext: () => void;
  onEnd: () => void;
  /** Speaks the rest prompt when the patient chose spoken cues (R-V10). */
  speech?: SpeechPort | null;
}

export function RoutineRest({ run, onNext, onSkipNext, onEnd, speech }: Props) {
  const count = run.routine.sets.length;
  const lastIndex = run.outcomes.length - 1;
  const last = run.outcomes[lastIndex]!;
  const lastSet = run.routine.sets[lastIndex]!;
  const next = run.routine.sets[run.index]!;
  const nextName = setName(next.exercise, next.side);
  const rested = last.status === 'done';
  const [left, setLeft] = useState<number>(run.routine.restSeconds);
  const guide = needsGuide(run);
  const onNextRef = useRef(onNext);
  useEffect(() => {
    onNextRef.current = onNext;
  });

  // The rest counts down once a second and starts the next set at zero (hands-free, R-W4).
  useEffect(() => {
    if (!rested) return;
    const started = Date.now();
    const id = setInterval(() => {
      const remaining = run.routine.restSeconds - Math.floor((Date.now() - started) / 1000);
      setLeft(Math.max(0, remaining));
      if (remaining <= 0) {
        clearInterval(id);
        onNextRef.current();
      }
    }, 250);
    return () => clearInterval(id);
  }, [rested, run.routine.restSeconds]);

  useEffect(() => {
    if (rested) speech?.speak(`Rest. Next: ${nextName}.`);
    return () => speech?.cancel();
  }, [speech, rested, nextName]);

  const summary = last.finished?.result.summary;
  const best = summary ? bestText(summary) : null;
  return (
    <section aria-labelledby="rest-heading" className={styles.page}>
      <p className={styles.progress}>{run.routine.name} · set {run.index} of {count} {rested ? 'done' : 'skipped'}</p>
      <h1 id="rest-heading" className={ui.pageHeading}>{rested ? 'Rest' : 'Set skipped'}</h1>
      <div className={styles.restGrid}>
        <div className={`${ui.card} ${styles.panel}`}>
          <h2 className={styles.panelTitle}>{setName(lastSet.exercise, lastSet.side)}</h2>
          {summary ? (
            <>
              <p className={styles.big} aria-label="Repetitions completed">{repsText(summary)}</p>
              {best && <p className={styles.muted}>{best}</p>}
              {summary.wentWell[0] && <p className={styles.good}>{summary.wentWell[0]}</p>}
              {summary.adjust[0] && <p className={styles.adjust}>{summary.adjust[0]}</p>}
            </>
          ) : (
            <p className={styles.muted}>This set was skipped.</p>
          )}
        </div>
        <div className={`${ui.card} ${styles.panel}`}>
          {rested && (
            <p role="timer" aria-label="Rest time left" className={styles.timer}>
              {left}
              <span className={styles.unit}> s</span>
            </p>
          )}
          <h2 className={styles.panelTitle}>Next: {nextName}</h2>
          <p className={styles.muted}>
            {guide
              ? 'Next you will see where to put the camera and the chair for this set.'
              : 'The camera stays where it is. The set starts by itself once you are in position.'}
          </p>
          {recordingFull(run) && (
            <p role="status" className={styles.muted}>
              The videos of this routine fill the space kept for them, so the next sets are not recorded.
            </p>
          )}
          <div className={ui.actions}>
            <button type="button" className={ui.primary} onClick={onNext}>
              {rested ? 'Start the next set now' : 'Start the next set'}
            </button>
            <button type="button" className={ui.secondary} onClick={onSkipNext}>Skip the next set</button>
          </div>
          <button type="button" className={ui.quiet} onClick={onEnd}>End the routine</button>
        </div>
      </div>
    </section>
  );
}
