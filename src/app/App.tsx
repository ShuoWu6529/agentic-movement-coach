import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { configHash } from '../core/config/hash';
import { Disclaimer } from './components/Disclaimer';
import { defaultDeps, type AppDeps } from './deps';
import { CameraError } from './screens/CameraError';
import { ConfigError } from './screens/ConfigError';
import { SessionScreen } from './screens/SessionScreen';
import { SetupGuide } from './screens/SetupGuide';
import { Settings } from './screens/Settings';
import { Summary } from './screens/Summary';
import { Review } from './screens/Review';
import { ConfirmDialog } from './components/ConfirmDialog';
import { downloadUrl, fileBase, fileStamp, videoExtension } from './download';
import { initialPhase, isEdited, phaseReducer, type AppPhase, type Selection } from './session/phase';
import { loadTargets } from './session/loadTargets';
import { AppHeader } from './components/AppHeader';
import { stepOf, stepsOf } from './components/steps';
import { Sidebar } from './components/Sidebar';
import { EXERCISE_INFO, isBuiltExercise, setName } from './exercises';
import { readyMade } from './library/readyMade';
import { ExercisePage } from './pages/ExercisePage';
import { ExercisesPage } from './pages/ExercisesPage';
import { HomePage } from './pages/HomePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { ResearchPage } from './pages/ResearchPage';
import { RoutinePage } from './pages/RoutinePage';
import { RoutinesPage } from './pages/RoutinesPage';
import type { PageProps } from './pages/common';
import { navigate, returnOf, routeKey, useRoute, type BrowseRoute, type Route, type RunRoute } from './router';
import styles from './App.module.css';

/** Phases shown in the wide set view: the camera picture beside the far-reading panel. */
const SET_VIEW_PHASES: ReadonlySet<AppPhase> = new Set(['framing', 'calibration', 'countdown', 'active', 'trackingLost']);

/**
 * Where the phase machine is, coarsely, for keeping the address in step with it (SPEC R-W1): `boot`
 * before the config is ready, `browse` on a library page, `settings`, or `run` for the whole set flow
 * from the guide to Review, where the navigation hides.
 */
type PhaseKind = 'boot' | 'browse' | 'settings' | 'run';
function kindOf(phase: AppPhase): PhaseKind {
  switch (phase) {
    case 'loading':
    case 'configError':
      return 'boot';
    case 'select':
      return 'browse';
    case 'settings':
      return 'settings';
    default:
      return 'run';
  }
}

/** The run route for a set: its exercise and side, or a trace replay, and the page it started from. */
function runRouteOf(selection: Selection, from: BrowseRoute | null): RunRoute {
  return selection.source.kind === 'trace'
    ? { name: 'run', target: 'trace', side: null, from }
    : { name: 'run', target: selection.exercise, side: selection.side, from };
}

/** The document title for a route (and the set's name while one runs). */
function titleOf(route: Route, selection: Selection | null): string {
  const page = (() => {
    switch (route.name) {
      case 'home':
        return 'Home';
      case 'exercises':
        return 'Exercises';
      case 'exercise':
        return isBuiltExercise(route.id) ? EXERCISE_INFO[route.id].name : 'Page not found';
      case 'routines':
        return 'Routines';
      case 'routine':
        return readyMade(route.id)?.name ?? 'Page not found';
      case 'settings':
        return 'Therapist settings';
      case 'research':
        return 'Research';
      case 'notFound':
        return 'Page not found';
      case 'run':
        return selection ? setName(selection.exercise, selection.side) : 'Exercise';
    }
  })();
  return `${page} · Movement Coach`;
}

export function App({ deps = defaultDeps }: { deps?: AppDeps }) {
  const [state, dispatch] = useReducer(phaseReducer, initialPhase);
  const [confirming, setConfirming] = useState<'delete' | 'leave' | null>(null);
  const route = useRoute();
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

  // Keep the address and the phase machine in step (SPEC R-W1, AC 41). Whichever of the two changed
  // leads: a link, Back or Forward changes the route, and the app follows; starting or leaving a set
  // changes the phase, and the address follows. Leaving a set returns to the page it started from.
  const kind = kindOf(state.phase);
  const key = routeKey(route);
  const selection = 'selection' in state ? state.selection : null;
  const prev = useRef<{ kind: PhaseKind; key: string } | null>(null);
  const lastBrowse = useRef<BrowseRoute>({ name: 'home' });
  const lastRun = useRef<RunRoute | null>(null);
  useLayoutEffect(() => {
    if (route.name !== 'run' && route.name !== 'settings') lastBrowse.current = route;
    if (route.name === 'run') lastRun.current = route;
    const before = prev.current;
    prev.current = { kind, key };
    if (kind === 'boot') return;
    const routeLed = before !== null && before.kind === kind && before.key !== key;
    if (routeLed) {
      if (kind === 'run' && route.name !== 'run') {
        // Back (or a typed address) out of a set. A recorded video asks first, as Back to exercises does.
        if (video && lastRun.current) {
          navigate(lastRun.current, { replace: true });
          setConfirming('leave');
        } else {
          dispatch({ type: 'back' });
        }
      } else if (kind === 'settings' && route.name !== 'settings') {
        dispatch({ type: 'back' });
      } else if (kind === 'browse' && route.name === 'settings') {
        dispatch({ type: 'openSettings' });
      } else if (kind === 'browse' && route.name === 'run') {
        navigate(returnOf(route), { replace: true });
      }
      return;
    }
    // The phase led, or the app just loaded.
    if (kind === 'run' && route.name !== 'run' && selection) {
      navigate(runRouteOf(selection, route.name === 'settings' ? lastBrowse.current : route));
    } else if (kind === 'browse' && route.name === 'run') {
      navigate(returnOf(route), { replace: true });
    } else if (kind === 'browse' && route.name === 'settings') {
      if (before?.kind === 'settings') navigate(lastBrowse.current, { replace: true });
      else dispatch({ type: 'openSettings' });
    } else if (kind === 'settings' && route.name !== 'settings') {
      navigate({ name: 'settings' });
    }
  }, [kind, key, route, selection, video]);

  // The title names the page; on a new page, focus moves to its heading so it is announced (R-W1).
  useEffect(() => {
    document.title = titleOf(route, selection);
  }, [route, selection]);
  const focusKey = kind === 'run' ? null : `${kind}:${key}`;
  const lastFocusKey = useRef<string | null>(null);
  useEffect(() => {
    if (focusKey === null || kind === 'boot') return;
    const first = lastFocusKey.current === null;
    lastFocusKey.current = focusKey;
    if (first) return;
    const h1 = document.querySelector<HTMLElement>('main h1');
    if (h1) {
      h1.tabIndex = -1;
      h1.focus({ preventScroll: false });
    }
  }, [focusKey, kind]);

  const inSet = SET_VIEW_PHASES.has(state.phase);

  // A library page for the route, while no set runs (SPEC R-W1, R-W2).
  const page = (() => {
    if (state.phase !== 'select') return null;
    const props: PageProps = { config: state.config, edited: isEdited(state), onChoose: (sel) => dispatch({ type: 'choose', selection: sel }) };
    switch (route.name) {
      case 'home':
        return <HomePage {...props} />;
      case 'exercises':
        return <ExercisesPage {...props} />;
      case 'exercise':
        return <ExercisePage key={route.id} id={route.id} {...props} />;
      case 'routines':
        return <RoutinesPage {...props} />;
      case 'routine':
        return <RoutinePage key={route.id} id={route.id} {...props} />;
      case 'research':
        return <ResearchPage onChoose={props.onChoose} />;
      case 'notFound':
        return <NotFoundPage />;
      // Settings and a run route are brought in step by the effect above on the next render.
      case 'settings':
      case 'run':
        return null;
    }
  })();

  const running = kind === 'run';
  return (
    <div className={running ? styles.shell : styles.app}>
      {running ? (
        <div className={styles.top}>
          <AppHeader step={stepOf(state)} steps={stepsOf(state)} />
          <Disclaimer />
        </div>
      ) : (
        <Sidebar route={route} />
      )}
      <div className={running ? styles.runBody : styles.content}>
      {!running && (
        <div className={styles.topNote}>
          <Disclaimer />
        </div>
      )}
      <main className={inSet ? styles.wide : running ? styles.main : styles.page}>
        {state.phase === 'loading' && <p aria-live="polite" className={styles.loading}>Loading exercise settings…</p>}
        {state.phase === 'configError' && <ConfigError problems={state.problems} />}
        {page}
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
    </div>
  );
}
