// The camera-to-summary part of the flow (SPEC §3 steps 2–6). Stays mounted from the permission
// request through the set, so the camera and model are opened once per attempt.
//
// v2 (SPEC R-V3–R-V5, §8.3): hands-free. Set-up passes by itself once the whole body is in the picture,
// then calibration, the countdown and the set follow with no click or key press, and after a tracking
// loss the set resumes by itself. Each step says what is happening and what comes next. Back stays
// available before the set starts; End set (or Escape) ends a started set. "How to set up" opens the
// set-up guide again (R-V11) without stopping anything.

import { useEffect, useRef, useState, type CSSProperties, type Dispatch, type ReactNode } from 'react';
import type { SessionMeta } from '../../core/log/build';
import { getRule } from '../../core/rules/registry';
import { CameraStartError } from '../../pose/cameraErrors';
import type { FrameSource } from '../../pose/types';
import type { AppDeps } from '../deps';
import type { PhaseAction, PhaseState } from '../session/phase';
import { useLiveView, type LiveView } from '../session/liveStore';
import { SetRunner, type RecordingOption } from '../session/setRunner';
import { VideoRecorder } from '../../pose/videoRecorder';
import { BodyOutline } from '../components/BodyOutline';
import { SetupGuideDialog } from './SetupGuide';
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
        // Recording only when the patient chose it, and only from the camera's own stream (R-V6).
        const stream = source.stream;
        const now = source.now;
        const recording: RecordingOption | null =
          selection.record && stream && now
            ? { create: (events) => new VideoRecorder(stream, { now, frameT: source.latestFrameT, onLimit: events.onLimit, onError: events.onError }) }
            : null;
        const r = (runner = new SetRunner(
          config,
          selection,
          source,
          {
            onPhase: (phase) => dispatch({ type: 'setPhase', phase }),
            onCalibrationInterrupted: (interrupted) => dispatch({ type: 'calibrationInterrupted', interrupted }),
            onFinish: (result, trace, video) => {
              const meta: SessionMeta = {
                app: { version: __APP_VERSION__, gitSha: __GIT_SHA__ },
                config: { hash: configHash, value: config },
                device: { userAgent: navigator.userAgent, camera: source.info.camera, clock: source.info.clock() },
                model: source.info.model,
              };
              // The log's recording block says when the video started and its format (R-V8).
              const recording = video ? { startT: video.startT, mimeType: video.mimeType } : null;
              const finished = {
                result, meta, trace, video, recording, recordingNote: r.recordingNote(video), joints: r.joints,
                overlay: video ? r.overlayFrames() : null,
              };
              dispatch({ type: 'finished', finished });
            },
            onSourceEnded: () => setReplayEnded(true),
          },
          undefined,
          recording,
        ));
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
  const [guideOpen, setGuideOpen] = useState(false);
  const { width, height } = source.info.size;
  const { exercise, side } = state.selection;
  const settingUp = !(view?.resuming ?? false) && (state.phase === 'framing' || (state.phase === 'calibration' && state.interrupted));

  useEffect(() => {
    const v = source.video;
    const stage = stageRef.current;
    if (!v || !stage) return;
    stage.prepend(v);
    return () => v.remove();
  }, [source]);

  // While a video is being recorded, or held after stopping at the 10-minute limit, closing or
  // reloading the page asks first (R-V6).
  const recordingNow = view?.recording === 'on' || view?.recording === 'limit';
  useEffect(() => {
    if (!recordingNow) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [recordingNow]);

  // Escape ends a started set, as End set does (R-V4). The core refuses it before the set starts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || e.repeat) return;
      runner.endSet();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [runner]);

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
          <RecordingBadge view={view} />
          {settingUp && (
            <BodyOutline
              exercise={exercise}
              side={side}
              mirrored={source.mirrored}
              aspect={width / height}
              margin={state.config.tracking.boundsMargin}
            />
          )}
        </div>
      </div>
      <Hud
        state={state}
        view={view}
        runner={runner}
        dispatch={dispatch}
        replayEnded={replayEnded}
        onGuide={source.info.kind === 'camera' ? () => setGuideOpen(true) : null}
      />
      {guideOpen && <SetupGuideDialog exercise={exercise} side={side} onClose={() => setGuideOpen(false)} />}
    </section>
  );
}

function Hud({
  state,
  view,
  runner,
  dispatch,
  replayEnded,
  onGuide,
}: {
  state: SessionState;
  view: LiveView | null;
  runner: SetRunner;
  dispatch: Dispatch<PhaseAction>;
  replayEnded: boolean;
  /** Opens the set-up guide again; null for a trace replay, which has no camera to set up. */
  onGuide: (() => void) | null;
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
    <button type="button" className={`${ui.secondary} ${ui.large}`} aria-keyshortcuts="Escape" onClick={() => runner.endSet()}>
      End set <kbd className={styles.key} aria-hidden="true">Esc</kbd>
    </button>
  );
  const guide = onGuide && (
    <button type="button" className={`${ui.secondary} ${ui.large}`} onClick={onGuide}>
      How to set up
    </button>
  );
  const next = (text: string) => <p className={styles.next}>{text}</p>;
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
      return resuming ? (
        <Panel heading="Get back into position">
          <p role="status" className={styles.message}>{view?.framingText ?? 'Hold still for a moment…'}</p>
          {next('The set continues by itself, after a short countdown, once the camera can see you again.')}
          {counter}
          <div className={ui.actions}>{endSet}</div>
        </Panel>
      ) : (
        <Panel heading="Get into position">
          <p role="status" className={styles.message}>
            {view?.framingText ?? 'Move into the picture so the camera can see all of you.'}
          </p>
          {next('When the camera sees your whole body, the app goes on by itself: a short still hold, then a countdown.')}
          {replayEnded && <p role="status" className={styles.note}>The trace ended before a set started.</p>}
          <div className={ui.actions}>
            {guide}
            {back}
          </div>
        </Panel>
      );
    case 'calibration': {
      if (view?.calibrationText && !resuming) {
        // Tracking dropped before the set started: back to set-up, with what to fix (AC 30). The still
        // hold restarts by itself once the camera can see the patient again (calibration, unchanged).
        return (
          <Panel heading="Get into position">
            <p role="status" className={styles.message}>{view.calibrationText}</p>
            {next('The still hold starts again by itself once the camera can see you.')}
            <div className={ui.actions}>
              {guide}
              {back}
            </div>
          </Panel>
        );
      }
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
          {next(resuming ? 'Then a short countdown, and the set continues.' : 'Then a short countdown, and the set begins.')}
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
          {next(resuming ? 'The set continues when the countdown ends.' : 'The set begins when the countdown ends.')}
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
          {next('The set continues by itself once the camera can see you again. Repetitions you finished are kept.')}
          <div className={ui.actions}>{endSet}</div>
        </Panel>
      );
    }
    case 'permission':
      return null;
  }
}

/**
 * The recording indicator (R-V6, AC 34): in the picture's top corner, away from the body, for as long
 * as the video is recorded; it also says when recording stopped at the limit or failed.
 */
function RecordingBadge({ view }: { view: LiveView | null }) {
  const state = view?.recording ?? 'off';
  if (state === 'off') return null;
  const text =
    state === 'on' ? 'Recording' : state === 'limit' ? 'Recording stopped after 10 minutes' : 'Not recording: the video could not be recorded';
  return (
    <p role="status" aria-label="Video recording" className={styles.recording} data-state={state}>
      {state === 'on' && <span className={styles.recDot} aria-hidden="true" />}
      {text}
    </p>
  );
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
