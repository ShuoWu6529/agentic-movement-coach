// Set summary (SPEC §3 step 7, AC 6) and research export (step 8, AC 20). The log and trace are
// local downloads only (C-2).

import { useId, useState } from 'react';
import { buildSessionLog } from '../../core/log/build';
import { SessionLogSchema } from '../../core/log/schema';
import type { KneeSummary, SetSummary, ShoulderRaiseSummary, SitToStandSummary } from '../../core/summary';
import { compactTrace, downloadJson, fileStamp } from '../download';
import type { FinishedSet } from '../session/phase';
import ui from '../components/ui.module.css';
import styles from './Summary.module.css';

export function Summary({ finished, onBack }: { finished: FinishedSet; onBack: () => void }) {
  const { summary } = finished.result;
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const noteId = useId();
  const stamp = fileStamp();
  const base = fileBase(summary, stamp);

  function downloadLog() {
    const log = buildSessionLog(finished.result, finished.meta, note);
    const parsed = SessionLogSchema.safeParse(log);
    if (!parsed.success) {
      const i = parsed.error.issues[0]!;
      setProblem(`The session log failed validation (${i.path.join('.')}: ${i.message}), so it was not saved.`);
      return;
    }
    setProblem(null);
    downloadJson(`session-${base}.json`, log);
  }

  return (
    <section aria-labelledby="summary-heading" className={styles.summary}>
      <h1 id="summary-heading" className={ui.pageHeading}>Set summary</h1>
      {summary.exercise === 'sitToStand' ? (
        <SitToStandStats summary={summary} />
      ) : summary.exercise === 'shoulderRaise' ? (
        <ShoulderRaiseStats summary={summary} />
      ) : (
        <KneeStats summary={summary} />
      )}
      {(summary.wentWell.length > 0 || summary.adjust.length > 0) && (
        <div className={styles.notes}>
          {summary.wentWell.length > 0 && (
            <div className={`${styles.noteCard} ${styles.good}`}>
              <h2 className={styles.subheading}>Went well</h2>
              <ul aria-label="Went well">{summary.wentWell.map((n) => <li key={n}>{n}</li>)}</ul>
            </div>
          )}
          {summary.adjust.length > 0 && (
            <div className={`${styles.noteCard} ${styles.adjust}`}>
              <h2 className={styles.subheading}>To adjust</h2>
              <ul aria-label="To adjust">{summary.adjust.map((n) => <li key={n}>{n}</li>)}</ul>
            </div>
          )}
        </div>
      )}

      <div className={ui.actions}>
        <button type="button" className={ui.primary} onClick={onBack}>Back to exercises</button>
      </div>

      <details className={styles.export}>
        <summary>Research export</summary>
        <label htmlFor={noteId}>Observer note</label>
        <textarea id={noteId} value={note} onChange={(e) => setNote(e.target.value)} rows={3} />
        <div className={ui.actions}>
          <button type="button" className={ui.secondary} onClick={downloadLog}>Download session log</button>
          {finished.trace && (
            <button type="button" className={ui.secondary} onClick={() => downloadJson(`trace-${base}.json`, compactTrace(finished.trace!))}>
              Download pose trace
            </button>
          )}
        </div>
        <p className={styles.sub}>Files are saved to this device only. No video is included.</p>
        {problem && <p role="alert" className={styles.problem}>{problem}</p>}
      </details>
    </section>
  );
}

function fileBase(summary: SetSummary, stamp: string): string {
  switch (summary.exercise) {
    case 'kneeExtension':
      return `knee-extension-${summary.side}-${stamp}`;
    case 'sitToStand':
      return `sit-to-stand-${stamp}`;
    case 'shoulderRaise':
      return `shoulder-raise-${summary.side}-${stamp}`;
  }
}

function ShoulderRaiseStats({ summary }: { summary: ShoulderRaiseSummary }) {
  return (
    <>
      <p className={styles.sub}>Shoulder raise, {summary.side} arm</p>
      <dl className={styles.stats}>
        <div>
          <dt>Repetitions</dt>
          <dd aria-label="Repetitions completed">{summary.reps} / {summary.targetReps}</dd>
        </div>
        <div>
          <dt>Best arm raise</dt>
          <dd aria-label="Best elevation">
            {summary.bestElevation !== null ? `${Math.round(summary.bestElevation)}° from your side (target ${summary.targetElevationDeg}°)` : '–'}
          </dd>
        </div>
        <div>
          <dt>Each raise</dt>
          <dd aria-label="Peak per raise">{summary.peaksDeg.length > 0 ? summary.peaksDeg.map((p) => `${Math.round(p)}°`).join(', ') : '–'}</dd>
        </div>
      </dl>
    </>
  );
}

function KneeStats({ summary }: { summary: KneeSummary }) {
  return (
    <>
      <p className={styles.sub}>Seated knee extension, {summary.side} leg</p>
      <dl className={styles.stats}>
        <div>
          <dt>Repetitions</dt>
          <dd aria-label="Repetitions completed">{summary.reps} / {summary.targetReps}</dd>
        </div>
        <div>
          <dt>Best knee angle</dt>
          <dd aria-label="Best knee angle">{summary.bestFlexion !== null ? `${Math.round(summary.bestFlexion)}° from straight` : '–'}</dd>
        </div>
        <div>
          <dt>Holds</dt>
          <dd>{summary.holdsMs.length > 0 ? summary.holdsMs.map((h) => `${(h / 1000).toFixed(1)} s`).join(', ') : '–'}</dd>
        </div>
      </dl>
    </>
  );
}

const sec = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const range = ([lo, hi]: readonly [number, number]) => `target ${lo / 1000}–${hi / 1000} s`;

/** Sit-to-stand measures no angle; its summary reports tempo instead (AC 6, AC 11; PLANS.md M2). */
function SitToStandStats({ summary }: { summary: SitToStandSummary }) {
  return (
    <>
      <p className={styles.sub}>Sit-to-stand</p>
      <dl className={styles.stats}>
        <div>
          <dt>Repetitions</dt>
          <dd aria-label="Repetitions completed">{summary.reps} / {summary.targetReps}</dd>
        </div>
        <div>
          <dt>Average stand-up time</dt>
          <dd aria-label="Average rise time">
            {summary.meanRiseMs !== null ? `${sec(summary.meanRiseMs)} (${range(summary.riseRange)})` : '–'}
          </dd>
        </div>
        <div>
          <dt>Average sit-down time</dt>
          <dd aria-label="Average lower time">
            {summary.meanLowerMs !== null ? `${sec(summary.meanLowerMs)} (${range(summary.lowerRange)})` : '–'}
          </dd>
        </div>
        <div>
          <dt>Each repetition (up / down)</dt>
          <dd aria-label="Tempo per repetition">
            {summary.riseMs.length > 0 ? summary.riseMs.map((r, i) => `${sec(r)} / ${sec(summary.lowerMs[i]!)}`).join(', ') : '–'}
          </dd>
        </div>
      </dl>
    </>
  );
}
