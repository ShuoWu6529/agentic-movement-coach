import { useEffect, useReducer, useState } from 'react';
import { configHash } from '../core/config/hash';
import { Disclaimer } from './components/Disclaimer';
import { defaultDeps, type AppDeps } from './deps';
import { CameraError } from './screens/CameraError';
import { ConfigError } from './screens/ConfigError';
import { ExerciseSelect } from './screens/ExerciseSelect';
import { SessionScreen } from './screens/SessionScreen';
import { SetupGuide } from './screens/SetupGuide';
import { Settings } from './screens/Settings';
import { Summary } from './screens/Summary';
import { Review } from './screens/Review';
import { ConfirmDialog } from './components/ConfirmDialog';
import { downloadUrl, fileBase, fileStamp, videoExtension } from './download';
import { initialPhase, isEdited, phaseReducer, type AppPhase } from './session/phase';
import { loadTargets } from './session/loadTargets';
import { AppHeader } from './components/AppHeader';
import { stepOf, stepsOf } from './components/steps';
import styles from './App.module.css';

/** Phases shown in the wide set view: the camera picture beside the far-reading panel. */
const SET_VIEW_PHASES: ReadonlySet<AppPhase> = new Set(['framing', 'calibration', 'countdown', 'active', 'trackingLost']);

export function App({ deps = defaultDeps }: { deps?: AppDeps }) {
  const [state, dispatch] = useReducer(phaseReducer, initialPhase);
  const [confirming, setConfirming] = useState<'delete' | 'leave' | null>(null);
  // The observer note belongs to the finished set, not to the Summary screen, so it survives a visit
  // to Review; a new set starts with an empty note.
  const finishedResult = state.phase === 'summary' || state.phase === 'review' ? state.finished.result : null;
  const [noteState, setNoteState] = useState<{ result: unknown; text: string }>({ result: null, text: '' });
  const note = noteState.result === finishedResult ? noteState.text : '';

  // The recorded video lives only while the summary or review holds it (R-V6, O-15). When it is
  // deleted, or the patient leaves for the exercise list, its object URL is revoked, so it is gone.
  const video = state.phase === 'summary' || state.phase === 'review' ? state.finished.video : null;
  useEffect(() => {
    if (!video) return;
    return () => {
      if (typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(video.url);
    };
  }, [video]);
  // Closing or reloading the page while a video exists asks first; afterwards the video is gone.
  useEffect(() => {
    if (!video) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [video]);

  const downloadVideo = () => {
    if ((state.phase !== 'summary' && state.phase !== 'review') || !state.finished.video) return;
    const v = state.finished.video;
    downloadUrl(`video-${fileBase(state.finished.result.summary, fileStamp())}.${videoExtension(v.mimeType)}`, v.url);
  };
  const leave = () => (video ? setConfirming('leave') : dispatch({ type: 'back' }));

  useEffect(() => {
    const ctrl = new AbortController();
    loadTargets(ctrl.signal)
      .then(async (r) => {
        if (!r.ok) return dispatch({ type: 'configFailed', problems: r.problems });
        const hash = await configHash(r.config);
        if (!ctrl.signal.aborted) dispatch({ type: 'configLoaded', config: r.config, configHash: hash });
      })
      .catch((e: unknown) => {
        // An abort on unmount is expected. Anything else fails closed with a message, never a stuck loading screen.
        if (!ctrl.signal.aborted) {
          dispatch({ type: 'configFailed', problems: [`Could not load config/targets.json (${String(e)})`] });
        }
      });
    return () => ctrl.abort();
  }, []);

  const inSet = SET_VIEW_PHASES.has(state.phase);

  return (
    <div className={styles.shell}>
      <div className={styles.top}>
        <AppHeader step={stepOf(state)} steps={stepsOf(state)} />
        <Disclaimer />
      </div>
      <main className={inSet ? styles.wide : styles.main}>
        {state.phase === 'loading' && <p aria-live="polite" className={styles.loading}>Loading exercise settings…</p>}
        {state.phase === 'configError' && <ConfigError problems={state.problems} />}
        {state.phase === 'select' && (
          <ExerciseSelect
            edited={isEdited(state)}
            onChoose={(selection) => dispatch({ type: 'choose', selection })}
            onSettings={() => dispatch({ type: 'openSettings' })}
          />
        )}
        {state.phase === 'settings' && (
          <Settings
            config={state.config}
            fileConfig={state.file.config}
            onApply={(config) => void configHash(config).then((hash) => dispatch({ type: 'applySettings', config, configHash: hash }))}
            onCancel={() => dispatch({ type: 'back' })}
          />
        )}
        {state.phase === 'guide' && (
          <SetupGuide
            exercise={state.selection.exercise}
            side={state.selection.side}
            onContinue={() => dispatch({ type: 'guideDone' })}
            onBack={() => dispatch({ type: 'back' })}
          />
        )}
        {state.phase === 'cameraError' && (
          <CameraError kind={state.error} onRetry={() => dispatch({ type: 'retry' })} onBack={() => dispatch({ type: 'back' })} />
        )}
        {(state.phase === 'permission' ||
          state.phase === 'framing' ||
          state.phase === 'calibration' ||
          state.phase === 'countdown' ||
          state.phase === 'active' ||
          state.phase === 'trackingLost') && (
          <SessionScreen key={state.attempt} state={state} deps={deps} dispatch={dispatch} />
        )}
        {state.phase === 'summary' && (
          <Summary
            finished={state.finished}
            note={note}
            onNote={(text) => setNoteState({ result: finishedResult, text })}
            onBack={leave}
            onReview={() => dispatch({ type: 'openReview' })}
            onDownloadVideo={downloadVideo}
            onDeleteVideo={() => setConfirming('delete')}
          />
        )}
        {state.phase === 'review' && (
          <Review
            finished={state.finished}
            onBack={() => dispatch({ type: 'closeReview' })}
            onDownload={downloadVideo}
            onDelete={() => setConfirming('delete')}
            onExit={leave}
          />
        )}
        {confirming && video && (
          <ConfirmDialog
            title={confirming === 'delete' ? 'Delete the video?' : 'Leave and delete the video?'}
            confirmLabel={confirming === 'delete' ? 'Delete video' : 'Delete video and leave'}
            cancelLabel={confirming === 'delete' ? 'Keep the video' : 'Stay here'}
            onCancel={() => setConfirming(null)}
            onConfirm={() => {
              setConfirming(null);
              dispatch(confirming === 'delete' ? { type: 'deleteVideo' } : { type: 'back' });
            }}
          >
            <p>
              {confirming === 'delete'
                ? 'The video of this set will be deleted from this page. This cannot be undone.'
                : 'Going back to the exercises deletes the video of this set. Download it first if you want to keep it.'}
            </p>
          </ConfirmDialog>
        )}
      </main>
    </div>
  );
}
