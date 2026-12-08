// The camera-to-summary part of the flow (SPEC §3 steps 2–6). Stays mounted from the permission
// request through the set, so the camera and model are opened once per attempt.

import { useEffect, useRef, useState, type CSSProperties, type Dispatch, type ReactNode } from 'react';
import type { SessionMeta } from '../../core/log/build';
import { getRule } from '../../core/rules/registry';
import { CameraStartError } from '../../pose/cameraErrors';
import type { FrameSource } from '../../pose/types';
import type { AppDeps } from '../deps';
import type { PhaseAction, PhaseState } from '../session/phase';
import { useLiveView, type LiveView } from '../session/liveStore';
import { SetRunner } from '../session/setRunner';
import ui from '../components/ui.module.css';
import styles from './SessionScreen.module.css';

type SessionState = Extract<PhaseState, { phase: 'permission' | 'framing' | 'calibration' | 'countdown' | 'active' | 'trackingLost' }>;

export function SessionScreen({ state, deps, dispatch }: { state: SessionState; deps: AppDeps; dispatch: Dispatch<PhaseAction> }) {
  const [running, setRunning] = useState<{ runner: SetRunner; source: FrameSource } | null>(null);
  const [replayEnded, setReplayEnded] = useState(false);
  const { config, configHash, selection } = state;

  useEffect(() => {
    let cancelled = false;
    let runner: SetRunner | null = null;
    const src = selection.source;
    // A trace the app refuses (openTrace throws) becomes a rejected promise, handled like a camera error.
    const open =
      src.kind === 'camera' ? deps.openCamera() : new Promise<FrameSource>((resolve) => resolve(deps.openTrace(src.trace)));
    open.then(
      (source) => {
        if (cancelled) {
          source.stop();
          return;
        }
        const replay = source.info.kind === 'trace';
        runner = new SetRunner(
          config,
          selection,
          source,
          {
            onPhase: (phase) => dispatch({ type: 'setPhase', phase }),
            onFinish: (result, trace) => {
              const meta: SessionMeta = {
                app: { version: __APP_VERSION__, gitSha: __GIT_SHA__ },
                config: { hash: configHash, value: config },
                device: { userAgent: navigator.userAgent, camera: source.info.camera, clock: source.info.clock() },
                model: source.info.model,
              };
              dispatch({ type: 'finished', finished: { result, meta, trace } });
            },
            onSourceEnded: () => setReplayEnded(true),
          },
          { start: replay, resume: replay },
        );
        dispatch({ type: 'sourceReady' });
        setRunning({ runner, source });
      },
      (e: unknown) => {
        if (!cancelled) dispatch({ type: 'sourceFailed', error: e instanceof CameraStartError ? e.kind : 'other' });
      },
    );
    return () => {
      cancelled = true;
      runner?.stop();
    };
    // One source per camera attempt; config and selection are fixed for the attempt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.attempt]);

  useEffect(() => {
    running?.runner.start();
  }, [running]);

  if (state.phase === 'permission' || !running) {
    return (
      <section className={`${ui.card} ${styles.starting}`} aria-live="polite">
        <span className={styles.spinner} aria-hidden="true" />
        <h1 className={ui.pageHeading}>Starting the camera</h1>
        <p className={styles.startingText}>
          Allow camera access when your browser asks. The pose model then loads on this device; no video is uploaded.
        </p>
        <div className={ui.actions}>
          <button type="button" className={ui.secondary} onClick={() => dispatch({ type: 'back' })}>
            Back to exercises
          </button>
        </div>
      </section>
    );
  }

  return <LiveSet state={state} runner={running.runner} source={running.source} dispatch={dispatch} replayEnded={replayEnded} />;
}

function LiveSet({
  state,
  runner,
  source,
  dispatch,
  replayEnded,
}: {
  state: SessionState;
  runner: SetRunner;
  source: FrameSource;
  dispatch: Dispatch<PhaseAction>;
  replayEnded: boolean;
}) {
  const view = useLiveView(runner.store);
  const stageRef = useRef<HTMLDivElement>(null);
  const { width, height } = source.info.size;

  useEffect(() => {
    const v = source.video;
    const stage = stageRef.current;
    if (!v || !stage) return;
    stage.prepend(v);
    return () => v.remove();
  }, [source]);

  return (
    <section className={styles.session} aria-label="Exercise set">
      <div className={styles.stageWrap}>
        <div
          ref={stageRef}
          className={`${styles.stage} ${source.mirrored ? styles.mirrored : ''}`}
          // The box keeps the picture's aspect ratio, so the overlay lines up with the video, and is no
          // taller than the window allows (1280×720 and up, R-V1).
          style={{ aspectRatio: `${width} / ${height}`, '--ar': width / height } as CSSProperties}
        >
          <canvas
            ref={(c) => runner.attachCanvas(c)}
            className={styles.overlay}
            role="img"
            aria-label="Skeleton overlay"
            data-required-joints={runner.joints.join(',')}
          />
        </div>
      </div>
      <Hud state={state} view={view} runner={runner} dispatch={dispatch} replayEnded={replayEnded} />
    </section>
  );
}

function Hud({
  state,
  view,
  runner,
  dispatch,
  replayEnded,
}: {
  state: SessionState;
  view: LiveView | null;
  runner: SetRunner;
  dispatch: Dispatch<PhaseAction>;
  replayEnded: boolean;
}) {
  const { exercise, side } = state.selection;
  const ke = state.config.exercises.kneeExtension;
  const sts = state.config.exercises.sitToStand;
  const sr = state.config.exercises.shoulderRaise;
  const targetReps = state.config.exercises[exercise].reps;
  const resuming = view?.resuming ?? false;
  const back = (
    <button type="button" className={`${ui.secondary} ${ui.large}`} onClick={() => dispatch({ type: 'back' })}>
      Back to exercises
    </button>
  );
  const endSet = (
    <button type="button" className={`${ui.secondary} ${ui.large}`} onClick={() => runner.endSet()}>
      End set
    </button>
  );
  const counter = (
    <div className={styles.counterBlock}>
      <span className={styles.label} aria-hidden="true">Repetitions</span>
      <p className={styles.counter}>
        <output aria-label="Repetitions">{view?.reps ?? 0}</output>
        <span className={styles.counterOf}> / {targetReps}</span>
      </p>
    </div>
  );
  const seconds = (s: number | null | undefined) => (s != null ? `${s.toFixed(1)} s` : '–');
  const range = ([lo, hi]: readonly [number, number]) => `${lo / 1000}–${hi / 1000} s`;

  switch (state.phase) {
    case 'framing':
      return (
        <Panel heading={resuming ? 'Get back into position' : 'Check your position'}>
          <p role="status" className={styles.message}>
            {view?.framingText ?? (resuming ? 'Hold still for a moment…' : 'Ready when you are.')}
          </p>
          {replayEnded && <p role="status" className={styles.note}>The trace ended before a set started.</p>}
          {resuming ? (
            <div className={ui.actions}>{endSet}</div>
          ) : (
            <div className={ui.actions}>
              <button
                type="button"
                className={`${ui.primary} ${ui.large}`}
                disabled={!view?.canStart}
                onClick={() => runner.startSet()}
              >
                Start set
              </button>
              {back}
            </div>
          )}
        </Panel>
      );
    case 'calibration': {
      const standing = view?.calibrationStage === 'standing';
      const prompt =
        exercise === 'sitToStand'
          ? standing
            ? // The first hold may have been taken standing (the holds count in either order), and only
              // trunk joints are tracked, so the app can't tell which position is still to come.
              'Stand up and hold still while we note your standing position. If you were already standing, sit down and hold still instead.'
            : 'Sit upright with your feet on the floor while we note your seated position.'
          : exercise === 'shoulderRaise'
            ? 'Face the camera, upright, with both arms relaxed at your sides while we note your starting position.'
            : `Rest your ${side} foot on the floor with the knee bent while we note your starting position.`;
      const heading = standing ? 'Now change position and hold still' : exercise === 'shoulderRaise' ? 'Hold still for a moment' : 'Sit still for a moment';
      return (
        <Panel heading={heading}>
          <p role="status" className={styles.message}>
            {view?.calibrationText ?? prompt}
          </p>
          <progress className={styles.progress} max={1} value={view?.calibrationProgress ?? 0} aria-label="Calibration progress" />
          <div className={ui.actions}>{resuming ? endSet : back}</div>
        </Panel>
      );
    }
    case 'countdown':
      return (
        <Panel heading="Get ready">
          {view?.countdownRemainingS != null && (
            <div className={styles.countdown} role="timer" aria-live="assertive" aria-label="Countdown">
              {view.countdownRemainingS}
            </div>
          )}
          {exercise === 'sitToStand' && (
            <p role="status" className={styles.message}>Sit down when you are ready. Counting starts once you are seated.</p>
          )}
          {counter}
          <div className={ui.actions}>{resuming ? endSet : back}</div>
        </Panel>
      );
    case 'active': {
      const rule = view?.shown ? getRule(view.shown) : undefined;
      const kind = rule && rule.kind !== 'status' ? rule.kind : null;
      return (
        <Panel>
          {counter}
          {exercise === 'sitToStand' ? (
            <dl className={styles.readouts}>
              <Readout term="Last stand-up" label="Last rise time" value={seconds(view?.lastRiseS)} />
              <Readout term="Last sit-down" label="Last lower time" value={seconds(view?.lastLowerS)} />
              <Readout term="Target pace" value={`Up ${range(sts.riseMs)}, down ${range(sts.lowerMs)}`} small />
            </dl>
          ) : exercise === 'shoulderRaise' ? (
            <dl className={styles.readouts}>
              <Readout term="Arm raise" label="Arm elevation" value={view?.angle != null ? `${view.angle}°` : '–'} />
              <Readout term="Target" value={`${sr.targetElevationDeg}° from your side`} small />
            </dl>
          ) : (
            <dl className={styles.readouts}>
              <Readout term="Knee bend" label="Knee angle" value={view?.angle != null ? `${view.angle}°` : '–'} />
              <Readout
                term="Hold"
                label="Hold timer"
                value={view?.holdRemainingS != null ? `${view.holdRemainingS.toFixed(1)} s` : `${ke.holdSeconds} s`}
              />
              <Readout term="Target" value={`${ke.targetFlexionAtMostDeg}° or less`} small />
            </dl>
          )}
          {view?.finishing && <p role="status" className={styles.message}>Set complete.</p>}
          <div className={styles.cueBox} data-kind={kind ?? 'none'}>
            {kind && <span className={styles.cueKind}>{kind === 'positive' ? 'Going well' : 'Tip'}</span>}
            <p role="status" aria-label="Feedback" className={styles.cue}>
              {rule && rule.kind !== 'status' ? rule.text : ' '}
            </p>
          </div>
          <div className={ui.actions}>{endSet}</div>
        </Panel>
      );
    }
    case 'trackingLost': {
      const rule = getRule(view?.shown ?? 'ST-TRACKING-LOST');
      return (
        <Panel>
          {counter}
          <div className={styles.lostBox}>
            <span className={styles.cueKind}>Paused</span>
            <p role="alert" className={styles.lost}>
              {rule?.kind === 'status' ? rule.text : getRule('ST-TRACKING-LOST')!.text}
            </p>
            {view?.lostText && (
              <p role="status" aria-label="What to fix" className={styles.lostFix}>
                {view.lostText}
              </p>
            )}
          </div>
          <div className={ui.actions}>
            <button
              type="button"
              className={`${ui.primary} ${ui.large}`}
              disabled={!view?.readyToResume}
              onClick={() => runner.resume()}
            >
              Resume
            </button>
            {endSet}
          </div>
        </Panel>
      );
    }
    case 'permission':
      return null;
  }
}

/** The far-reading panel beside the video (R-V2): large type, high contrast, never over the body. */
function Panel({ heading, children }: { heading?: string; children: ReactNode }) {
  return (
    <div className={styles.hud}>
      {heading && <h1 className={styles.heading}>{heading}</h1>}
      {children}
    </div>
  );
}

function Readout({ term, value, label, small = false }: { term: string; value: string; label?: string; small?: boolean }) {
  return (
    <div className={styles.readout}>
      <dt>{term}</dt>
      <dd aria-label={label} className={small ? styles.readoutSmall : undefined}>{value}</dd>
    </div>
  );
}
