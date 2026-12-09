// The end of a routine (SPEC R-W4): every set with its repetitions, best angle and notes, or that it was
// skipped; each set's video to review, download or delete (R-V6, R-V7); and each set's session log for
// the research export (one log per set, with its routine block, R-W10).

import { useState } from 'react';
import { compactTrace, downloadJson, fileBase, fileStamp } from '../download';
import { setName } from '../exercises';
import type { RoutineRun } from './run';
import { bestText, repsText, setLog } from './setResult';
import ui from '../components/ui.module.css';
import styles from './Routine.module.css';

interface Props {
  run: RoutineRun;
  onReview: (index: number) => void;
  onDownloadVideo: (index: number) => void;
  onDeleteVideo: (index: number) => void;
  onLeave: () => void;
}

export function RoutineSummary({ run, onReview, onDownloadVideo, onDeleteVideo, onLeave }: Props) {
  const [problem, setProblem] = useState<string | null>(null);
  const done = run.outcomes.filter((o) => o.status === 'done').length;
  const anyVideo = run.outcomes.some((o) => o.finished?.video);
  const stamp = fileStamp();

  function downloadLog(i: number) {
    const finished = run.outcomes[i]?.finished;
    if (!finished) return;
    const r = setLog(finished, '');
    if (!r.ok) return setProblem(r.problem);
    setProblem(null);
    downloadJson(`session-${fileBase(finished.result.summary, stamp)}-set${i + 1}.json`, r.log);
  }

  return (
    <section aria-labelledby="routine-summary-heading" className={styles.page}>
      <p className={styles.progress}>{run.routine.name}</p>
      <h1 id="routine-summary-heading" className={ui.pageHeading}>Routine summary</h1>
      <p className={ui.lede}>
        {done} of {run.routine.sets.length} {run.routine.sets.length === 1 ? 'set' : 'sets'} done.
      </p>
      <ol className={styles.results} aria-label="Sets">
        {run.routine.sets.map((set, i) => {
          const o = run.outcomes[i];
          const summary = o?.finished?.result.summary;
          const best = summary ? bestText(summary) : null;
          const name = setName(set.exercise, set.side);
          return (
            <li key={i} className={`${ui.card} ${styles.result}`}>
              <div className={styles.resultHead}>
                <h2 className={styles.panelTitle}>{i + 1}. {name}</h2>
                <span className={styles.badge} data-status={o?.status ?? 'skipped'}>{o?.status === 'done' ? 'Done' : 'Skipped'}</span>
              </div>
              {summary && (
                <>
                  <p>{repsText(summary)}{best ? ` · ${best}` : ''}</p>
                  {summary.wentWell.length > 0 && <ul className={styles.good} aria-label={`Went well, set ${i + 1}`}>{summary.wentWell.map((n) => <li key={n}>{n}</li>)}</ul>}
                  {summary.adjust.length > 0 && <ul className={styles.adjust} aria-label={`To adjust, set ${i + 1}`}>{summary.adjust.map((n) => <li key={n}>{n}</li>)}</ul>}
                </>
              )}
              {o?.finished?.video && (
                <div className={ui.actions}>
                  <button type="button" className={ui.primary} aria-label={`Review the video of set ${i + 1}`} onClick={() => onReview(i)}>Review the video</button>
                  <button type="button" className={ui.secondary} aria-label={`Download the video of set ${i + 1}`} onClick={() => onDownloadVideo(i)}>Download video</button>
                  <button type="button" className={ui.secondary} aria-label={`Delete the video of set ${i + 1}`} onClick={() => onDeleteVideo(i)}>Delete video</button>
                </div>
              )}
              {o?.finished?.recordingNote && <p role="status" className={styles.muted}>{o.finished.recordingNote}</p>}
              {o?.finished && (
                <details className={styles.export}>
                  <summary>Research export</summary>
                  <div className={ui.actions}>
                    <button type="button" className={ui.secondary} aria-label={`Download session log of set ${i + 1}`} onClick={() => downloadLog(i)}>Download session log</button>
                    {o.finished.trace && (
                      <button
                        type="button"
                        className={ui.secondary}
                        aria-label={`Download pose trace of set ${i + 1}`}
                        onClick={() => downloadJson(`trace-${fileBase(o.finished!.result.summary, stamp)}-set${i + 1}.json`, compactTrace(o.finished!.trace!))}
                      >
                        Download pose trace
                      </button>
                    )}
                  </div>
                </details>
              )}
            </li>
          );
        })}
      </ol>
      {problem && <p role="alert" className={styles.problem}>{problem}</p>}
      {anyVideo && (
        <p className={styles.muted}>
          The videos are kept only on this page, on this computer. They are not uploaded, and they are deleted when you leave this summary or close the page.
        </p>
      )}
      <div className={ui.actions}>
        <button type="button" className={anyVideo ? ui.secondary : ui.primary} onClick={onLeave}>Back to the routine</button>
      </div>
    </section>
  );
}
