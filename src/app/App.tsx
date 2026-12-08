import { useEffect, useReducer } from 'react';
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
import { initialPhase, isEdited, phaseReducer, type AppPhase } from './session/phase';
import { loadTargets } from './session/loadTargets';
import { AppHeader } from './components/AppHeader';
import { stepOf } from './components/steps';
import styles from './App.module.css';

/** Phases shown in the wide set view: the camera picture beside the far-reading panel. */
const SET_VIEW_PHASES: ReadonlySet<AppPhase> = new Set(['framing', 'calibration', 'countdown', 'active', 'trackingLost']);

export function App({ deps = defaultDeps }: { deps?: AppDeps }) {
  const [state, dispatch] = useReducer(phaseReducer, initialPhase);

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
        <AppHeader step={stepOf(state)} />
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
        {state.phase === 'summary' && <Summary finished={state.finished} onBack={() => dispatch({ type: 'back' })} />}
      </main>
    </div>
  );
}
