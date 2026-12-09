import type { BrowseRoute, Route } from '../router';
import { Link } from './Link';
import styles from './Sidebar.module.css';

interface Item {
  label: string;
  to: BrowseRoute;
  /** Routes that light this item up. */
  matches: ReadonlyArray<Route['name']>;
  icon: string;
}

/** Simple line icons, drawn here (C-8: no icon set). Each is a 20×20 path. */
const ICONS = {
  home: 'M3 9.5 10 3.5l7 6V17a1 1 0 0 1-1 1h-4v-5H8v5H4a1 1 0 0 1-1-1z',
  routines: 'M4 5h12M4 10h12M4 15h8M15 13.5l2.5 1.5-2.5 1.5z',
  exercises: 'M10 3.5a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM5 10l5-1 5 1M10 9v4.5l-3 4M10 13.5l3 4',
  settings: 'M4 6h8M15 6h1M4 14h1M8 14h8M13.5 4v4M6.5 12v4',
  research: 'M8.5 3.5h3M9 3.5v5L4.5 16a1 1 0 0 0 .9 1.5h9.2a1 1 0 0 0 .9-1.5L11 8.5v-5M6.5 13h7',
  saved: 'M3.5 5.5a1 1 0 0 1 1-1h11a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1zM3.5 12.5h13M7 15.5v1.5M13 15.5v1.5',
};

const ITEMS: readonly Item[] = [
  { label: 'Home', to: { name: 'home' }, matches: ['home'], icon: ICONS.home },
  { label: 'Routines', to: { name: 'routines' }, matches: ['routines', 'routine', 'routineNew', 'routineEdit'], icon: ICONS.routines },
  { label: 'Exercises', to: { name: 'exercises' }, matches: ['exercises', 'exercise'], icon: ICONS.exercises },
  { label: 'Therapist settings', to: { name: 'settings' }, matches: ['settings'], icon: ICONS.settings },
  { label: 'Saved on this computer', to: { name: 'saved' }, matches: ['saved'], icon: ICONS.saved },
  { label: 'Research', to: { name: 'research' }, matches: ['research'], icon: ICONS.research },
];

/** The application's navigation (SPEC R-W1), shown on every page except the set flow. */
export function Sidebar({ route }: { route: Route }) {
  return (
    <div className={styles.sidebar}>
      <header className={styles.brand}>
        <svg className={styles.mark} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
          <circle cx="16" cy="16" r="14" fill="none" stroke="currentColor" strokeWidth="2.5" opacity="0.35" />
          <path d="M6 22 A11 11 0 0 1 24 8" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
          <circle cx="24" cy="8" r="3" fill="currentColor" />
        </svg>
        <span className={styles.name}>Movement Coach</span>
        <span className={styles.badge}>Pilot</span>
      </header>
      <nav aria-label="Main" className={styles.nav}>
        <ul className={styles.list}>
          {ITEMS.map((item) => {
            const current = item.matches.includes(route.name);
            return (
              <li key={item.label}>
                <Link to={item.to} className={styles.link} aria-current={current ? 'page' : undefined}>
                  <svg className={styles.icon} viewBox="0 0 20 20" aria-hidden="true" focusable="false">
                    <path d={item.icon} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  <span>{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <p className={styles.foot}>Everything runs on this computer. Nothing you do here is sent anywhere.</p>
    </div>
  );
}
