// The set-up guide (SPEC R-V11, AC 40): shown after the exercise and side are chosen, before the camera
// starts, and again from set-up ("How to set up"). Advice only: nothing here can stop a set.

import { useEffect, useId, useRef, type ReactNode } from 'react';
import type { BuiltExerciseId, Side } from '../../core/types';
import { EXERCISE_INFO } from '../exercises';
import { setupGuideText } from '../setupGuide';
import { SetupSideView, SetupTopView } from '../components/SetupIllustration';
import ui from '../components/ui.module.css';
import styles from './SetupGuide.module.css';

interface GuideProps {
  exercise: BuiltExerciseId;
  side: Side | null;
}

function GuideBody({ exercise, side, headingId, heading }: GuideProps & { headingId: string; heading: ReactNode }) {
  const g = setupGuideText(exercise, side);
  return (
    <>
      <div className={styles.intro}>
        {heading}
        <p className={ui.lede}>
          Set up once before you start. When the camera can see you, the app goes on by itself: a short still hold,
          a countdown, then the set. You don&apos;t need to touch the computer.
        </p>
      </div>
      <div className={styles.layout}>
        <div className={styles.figures}>
          <figure className={`${ui.card} ${styles.figure}`}>
            <SetupTopView exercise={exercise} side={side} alt={g.topAlt} distance={g.distance} />
            <figcaption>From above</figcaption>
          </figure>
          <figure className={`${ui.card} ${styles.figure}`}>
            <SetupSideView exercise={exercise} alt={g.sideAlt} height={g.height} />
            <figcaption>From the side</figcaption>
          </figure>
        </div>
        <div className={styles.text}>
          <section aria-labelledby={`${headingId}-camera`}>
            <h2 id={`${headingId}-camera`} className={styles.subheading}>Camera</h2>
            <ul className={styles.list}>{g.camera.map((t) => <li key={t}>{t}</li>)}</ul>
          </section>
          <section aria-labelledby={`${headingId}-chair`}>
            <h2 id={`${headingId}-chair`} className={styles.subheading}>Chair</h2>
            <ul className={styles.list}>{g.chair.map((t) => <li key={t}>{t}</li>)}</ul>
          </section>
          <section aria-labelledby={`${headingId}-check`}>
            <h2 id={`${headingId}-check`} className={styles.subheading}>Before you start</h2>
            <ul className={styles.checklist} aria-label="Set-up checklist">
              {g.checklist.map((t) => <li key={t}>{t}</li>)}
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}

/** The guide as a step of its own, before the camera starts. */
export function SetupGuide({
  exercise,
  side,
  onContinue,
  onBack,
  backLabel = 'Back to exercises',
}: GuideProps & { onContinue: () => void; onBack: () => void; backLabel?: string }) {
  const id = useId();
  const name = EXERCISE_INFO[exercise].name;
  const what = side ? `, ${side} ${exercise === 'shoulderRaise' ? 'arm' : 'leg'}` : '';
  return (
    <section aria-labelledby={id} className={styles.page}>
      <GuideBody
        exercise={exercise}
        side={side}
        headingId={id}
        heading={<h1 id={id} className={ui.pageHeading}>How to set up: {name}{what}</h1>}
      />
      <div className={ui.actions}>
        <button type="button" className={`${ui.primary} ${ui.large}`} onClick={onContinue}>
          Start the camera
        </button>
        <button type="button" className={ui.secondary} onClick={onBack}>
          {backLabel}
        </button>
      </div>
    </section>
  );
}

/** The guide opened again from set-up, over the set view. The camera keeps running behind it. */
export function SetupGuideDialog({ exercise, side, onClose }: GuideProps & { onClose: () => void }) {
  const id = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    return () => opener?.focus?.();
  }, []);
  return (
    <div className={styles.backdrop}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        className={`${ui.card} ${styles.dialog}`}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            // Closes the guide only; Escape does not also end a set (SessionScreen checks this).
            e.preventDefault();
            e.stopPropagation();
            onClose();
          }
        }}
      >
        <GuideBody
          exercise={exercise}
          side={side}
          headingId={id}
          heading={
            // The close button comes first, so focusing it on open keeps the dialog scrolled to its top.
            <div className={styles.dialogHead}>
              <h1 id={id} className={ui.pageHeading}>How to set up</h1>
              <button ref={closeRef} type="button" className={ui.secondary} onClick={onClose}>
                Close the guide
              </button>
            </div>
          }
        />
        <div className={ui.actions}>
          <button type="button" className={`${ui.primary} ${ui.large}`} onClick={onClose}>
            Back to the camera
          </button>
        </div>
      </div>
    </div>
  );
}
