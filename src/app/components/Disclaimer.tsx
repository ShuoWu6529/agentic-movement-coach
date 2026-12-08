import styles from './Disclaimer.module.css';

/** R-F12: persistent on every screen, including error states (AC 7, AC 38). */
export function Disclaimer() {
  return (
    <aside role="note" aria-label="Disclaimer" className={styles.disclaimer}>
      <svg className={styles.icon} viewBox="0 0 20 20" aria-hidden="true" focusable="false">
        <circle cx="10" cy="10" r="8.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <rect x="9" y="8.5" width="2" height="6" rx="1" fill="currentColor" />
        <circle cx="10" cy="6" r="1.2" fill="currentColor" />
      </svg>
      <span>
        <strong>Experimental pilot, not clinically validated.</strong> This app supports the care plan from
        your physical therapist. It does not diagnose or prescribe exercise.
      </span>
    </aside>
  );
}
