import { BASE_STEPS, type Step } from './steps';
import styles from './AppHeader.module.css';

/** App name and step indicator (SPEC R-V1). The mark is an original abstract arc, not a medical symbol. */
export function AppHeader({ step, steps = BASE_STEPS }: { step: Step | null; steps?: readonly Step[] }) {
  const current = step ? steps.indexOf(step) : -1;
  return (
    <header className={styles.header}>
      <div className={styles.brand}>
        <svg className={styles.mark} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
          <circle cx="16" cy="16" r="14" fill="none" stroke="currentColor" strokeWidth="2.5" opacity="0.35" />
          <path d="M6 22 A11 11 0 0 1 24 8" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
          <circle cx="24" cy="8" r="3" fill="currentColor" />
        </svg>
        <span className={styles.name}>Movement Coach</span>
        <span className={styles.badge}>Pilot</span>
      </div>
      <nav aria-label="Steps" className={styles.nav}>
        <ol className={styles.steps}>
          {steps.map((s, i) => {
            const state = i === current ? 'current' : i < current ? 'done' : 'todo';
            return (
              <li key={s} className={styles.step} data-state={state} aria-current={state === 'current' ? 'step' : undefined}>
                <span className={styles.num} aria-hidden="true">{state === 'done' ? '✓' : i + 1}</span>
                <span>{s}</span>
                {state === 'done' && <span className={styles.hidden}> (done)</span>}
              </li>
            );
          })}
        </ol>
      </nav>
    </header>
  );
}
