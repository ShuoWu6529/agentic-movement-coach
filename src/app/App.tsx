import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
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
import { findRoutine } from './storage/routines';
import { RoutineEditPage } from './pages/RoutineEditPage';
import { SavedPage } from './pages/SavedPage';
import { ExercisePage } from './pages/ExercisePage';
import { ExercisesPage } from './pages/ExercisesPage';
import { HomePage } from './pages/HomePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { ResearchPage } from './pages/ResearchPage';
import { RoutinePage } from './pages/RoutinePage';
import { RoutinesPage } from './pages/RoutinesPage';
import type { PageProps } from './pages/common';
import { navigate, returnOf, routeKey, useRoute, type BrowseRoute, type Route, type RunRoute } from './router';
import { RoutineRest } from './routine/RoutineRest';
import { backLabel } from './session/backLabel';
import { RoutineSummary } from './routine/RoutineSummary';
import { runReducer, runVideos, selectionFor, startRun, type RoutineRun } from './routine/run';
import type { Routine } from './library/routineSchema';
import type { Choices } from './components/SetChoices';
import { currentVoice } from './speech/voices';
import { WebSpeech } from './speech/webSpeech';
import type { Step } from './components/steps';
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
  if (selection.routine) return { name: 'run', target: 'routine', side: null, from };
  return selection.source.kind === 'trace'
    ? { name: 'run', target: 'trace', side: null, from }
    : { name: 'run', target: selection.exercise, side: selection.side, from };
}

/** The document title for a route (and the set's name while one runs). */
function titleOf(route: Route, selection: Selection | null, run: RoutineRun | null): string {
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
        return findRoutine(route.id)?.routine.name ?? 'Page not found';
      case 'routineNew':
        return 'Create a routine';
      case 'routineEdit':
        return findRoutine(route.id)?.readyMade === false ? `Edit ${findRoutine(route.id)!.routine.name}` : 'Page not found';
      case 'saved':
        return 'Saved on this computer';
      case 'settings':
        return 'Therapist settings';
      case 'research':
        return 'Research';
      case 'notFound':
        return 'Page not found';
      case 'run':
        if (run) return run.routine.name;
        return selection ? setName(selection.exercise, selection.side) : 'Exercise';
    }
  })();
  return `${page} · Movement Coach`;
}

export function App({ deps = defaultDeps }: { deps?: AppDeps }) {
  const [state, dispatch] = useReducer(phaseReducer, initialPhase);
  const [confirming, setConfirming] = useState<'delete' | 'leave' | { setIndex: number } | null>(null);
  // A routine being run (SPEC R-W4): which set, what happened to each, and what shows between sets.
  const [run, runDispatch] = useReducer(runReducer, null);
  const [reviewing, setReviewing] = useState<number | null>(null);
  const route = useRoute();
  // The observer note belongs to the finished set, not to the Summary screen, so it survives a visit
  // to Review; a new set starts with an empty note.
  const finishedResult = state.phase === 'summary' || state.phase === 'review' ? state.finished.result : null;
  const [noteState, setNoteState] = useState<{ result: unknown; text: string }>({ result: null, text: '' });
  const note = noteState.result === finishedResult ? noteState.text : '';

  // A recorded video lives only while the summary or review holds it, or, in a routine, until the
  // patient leaves the routine's summary (R-V6, O-15, R-W4). When it is deleted or let go, its object
  // URL is revoked, so it is gone.
  const video = state.phase === 'summary' || state.phase === 'review' ? state.finished.video : null;
  const videoUrls = [...(video ? [video.url] : []), ...runVideos(run)];
  const anyVideo = videoUrls.length > 0;
  const urlsKey = videoUrls.join('\n');
  const kept = useRef<Set<string>>(new Set());
  useEffect(() => {
    const now = new Set(urlsKey ? urlsKey.split('\n') : []);
    for (const url of kept.current) if (!now.has(url) && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url);
    kept.current = now;
  }, [urlsKey]);
  useEffect(
    () => () => {
      for (const url of kept.current) if (typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url);
      kept.current = new Set();
    },
    [],
  );
  // Closing or reloading the page while a video exists asks first; afterwards the video is gone.
  useEffect(() => {
    if (!anyVideo) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [anyVideo]);

  const downloadVideo = () => {
    if ((state.phase !== 'summary' && state.phase !== 'review') || !state.finished.video) return;
    const v = state.finished.video;
    downloadUrl(`video-${fileBase(state.finished.result.summary, fileStamp())}.${videoExtension(v.mimeType)}`, v.url);
  };
  const leave = () => (video ? setConfirming('leave') : dispatch({ type: 'back' }));

  // Routines (R-W4). Each set runs through the phase machine as a single set would. When it finishes,
  // its result moves to the routine and the rest (or the routine's summary) shows; when the patient
  // leaves it before it finishes (Back), it counts as skipped.
  useLayoutEffect(() => {
    if (!run || run.stage !== 'set') return;
    if (state.phase === 'summary') {
      runDispatch({ type: 'finished', finished: state.finished });
      dispatch({ type: 'back' });
    } else if (state.phase === 'select') {
      runDispatch({ type: 'left' });
    }
  }, [state, run]);
  const startRoutine = (routine: Routine, choices: Choices) => {
    if (state.phase !== 'select' || route.name === 'run' || route.name === 'settings') return;
    const started = startRun(routine, route, choices);
    setReviewing(null);
    runDispatch({ type: 'start', routine, from: route, choices });
    dispatch({ type: 'choose', selection: selectionFor(started) });
  };
  const nextSet = () => {
    if (!run || run.stage !== 'rest' || state.phase !== 'select') return;
    runDispatch({ type: 'next' });
    dispatch({ type: 'choose', selection: selectionFor(run) });
  };
  /** Leaves the routine for the page it was started from; its videos are let go. */
  const leaveRun = () => {
    runDispatch({ type: 'clear' });
    if (state.phase !== 'select') dispatch({ type: 'back' });
  };
  const runVideo = (i: number) => run?.outcomes[i]?.finished?.video ?? null;
  const downloadRunVideo = (i: number) => {
    const f = run?.outcomes[i]?.finished;
    if (!f?.video) return;
    downloadUrl(`video-${fileBase(f.result.summary, fileStamp())}-set${i + 1}.${videoExtension(f.video.mimeType)}`, f.video.url);
  };
  // Spoken rest prompts use the same on-device voice as the set's cues (R-V10).
  const speakRest = run?.choices.speak === true;
  const restSpeech = useMemo(() => {
    if (!speakRest || typeof speechSynthesis === 'undefined') return null;
    const voice = currentVoice().voice;
    return voice ? new WebSpeech(speechSynthesis, voice) : null;
  }, [speakRest]);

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
  const kind: PhaseKind = run && run.stage !== 'set' ? 'run' : kindOf(state.phase);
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
        // Back (or a typed address) out of a set, or out of a routine: back to the page it started
        // from (R-W1), the whole routine left. A recorded video asks first, as Back to exercises does.
        if (anyVideo && lastRun.current) {
          navigate(lastRun.current, { replace: true });
          setConfirming('leave');
        } else if (run) {
          leaveRun();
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
    // leaveRun only dispatches; it is recreated each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, key, route, selection, anyVideo, run]);

  // The title names the page; on a new page, focus moves to its heading so it is announced (R-W1).
  useEffect(() => {
    document.title = titleOf(route, selection, run);
  }, [route, selection, run]);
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
  const between = run !== null && run.stage !== 'set';
  const page = (() => {
    if (state.phase !== 'select' || between) return null;
    const props: PageProps = {
      config: state.config,
      edited: isEdited(state),
      onChoose: (sel) => dispatch({ type: 'choose', selection: sel }),
      onStartRoutine: startRoutine,
    };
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
      case 'routineNew':
        return <RoutineEditPage key="new" id={null} />;
      case 'routineEdit':
        return <RoutineEditPage key={route.id} id={route.id} />;
      case 'saved':
        return <SavedPage />;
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
  // Between sets and at the routine's end the step indicator stays on Summary (or Review).
  const header: { step: Step | null; steps: readonly Step[] } = between
    ? { step: reviewing !== null ? 'Review' : 'Summary', steps: run.choices.record ? ['Choose', 'Set up', 'Calibrate', 'Exercise', 'Summary', 'Review'] : ['Choose', 'Set up', 'Calibrate', 'Exercise', 'Summary'] }
    : { step: stepOf(state), steps: stepsOf(state) };
  const reviewed = run && reviewing !== null ? run.outcomes[reviewing]?.finished : null;
  const confirmVideo = typeof confirming === 'object' && confirming !== null ? runVideo(confirming.setIndex) : confirming === 'leave' ? anyVideo : video;
  return (
    <div className={running ? styles.shell : styles.app}>
      {running ? (
        <div className={styles.top}>
          <AppHeader step={header.step} steps={header.steps} />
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
            backLabel={backLabel(state.selection)}
          />
        )}
        {state.phase === 'cameraError' && (
          <CameraError kind={state.error} onRetry={() => dispatch({ type: 'retry' })} onBack={() => dispatch({ type: 'back' })} backLabel={backLabel(state.selection)} />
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
        {run && run.stage === 'rest' && state.phase === 'select' && (
          <RoutineRest
            key={run.outcomes.length}
            run={run}
            onNext={nextSet}
            onSkipNext={() => runDispatch({ type: 'skipNext' })}
            onEnd={() => runDispatch({ type: 'end' })}
            speech={restSpeech}
          />
        )}
        {run && run.stage === 'summary' && state.phase === 'select' && !reviewed?.video && (
          <RoutineSummary
            run={run}
            onReview={(i) => setReviewing(i)}
            onDownloadVideo={downloadRunVideo}
            onDeleteVideo={(i) => setConfirming({ setIndex: i })}
            onLeave={() => (anyVideo ? setConfirming('leave') : leaveRun())}
          />
        )}
        {run && reviewing !== null && reviewed?.video && (
          <Review
            finished={{ ...reviewed, video: reviewed.video }}
            onBack={() => setReviewing(null)}
            onDownload={() => downloadRunVideo(reviewing)}
            onDelete={() => setConfirming({ setIndex: reviewing })}
            onExit={() => setReviewing(null)}
            exitLabel="Back to the routine summary"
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
        {confirming && confirmVideo && (
          <ConfirmDialog
            title={confirming === 'leave' ? (run ? 'Leave and delete the videos?' : 'Leave and delete the video?') : 'Delete the video?'}
            confirmLabel={confirming === 'leave' ? (run ? 'Delete videos and leave' : 'Delete video and leave') : 'Delete video'}
            cancelLabel={confirming === 'leave' ? 'Stay here' : 'Keep the video'}
            onCancel={() => setConfirming(null)}
            onConfirm={() => {
              setConfirming(null);
              if (typeof confirming === 'object') {
                runDispatch({ type: 'deleteVideo', index: confirming.setIndex });
                if (reviewing === confirming.setIndex) setReviewing(null);
              } else if (confirming === 'delete') {
                dispatch({ type: 'deleteVideo' });
              } else if (run) {
                leaveRun();
              } else {
                dispatch({ type: 'back' });
              }
            }}
          >
            <p>
              {confirming === 'leave'
                ? run
                  ? 'Leaving the routine deletes the videos of its sets. Download any you want to keep first.'
                  : 'Going back to the exercises deletes the video of this set. Download it first if you want to keep it.'
                : 'The video of this set will be deleted from this page. This cannot be undone.'}
            </p>
          </ConfirmDialog>
        )}
      </main>
      </div>
    </div>
  );
}
