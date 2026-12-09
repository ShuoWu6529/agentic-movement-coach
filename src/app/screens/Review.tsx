// Review (SPEC R-V7, AC 34): the recorded video of the set, mirrored like the live view, with the
// skeleton overlay as it was drawn live (the smoothed landmarks the runner kept), and a timeline and list of what the app showed
// live: each repetition, each cue (its time and text) and each pause. Everything comes from the session
// log and the overlay kept in memory; the review runs no exercise logic and adds no advice (R-S1, R-S2).
// The video plays from its in-memory object URL only (C-2).

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { buildSessionLog } from '../../core/log/build';
import { getRule } from '../../core/rules/registry';
import type { RecordedVideo } from '../../pose/videoRecorder';
import { drawPose } from '../components/overlay';
import { EXERCISE_INFO } from '../exercises';
import { buildTimeline, clock, logTimeMs, nearestFrame, videoTimeS, type Marker, type Pause } from '../review/timeline';
import type { FinishedSet } from '../session/phase';
import ui from '../components/ui.module.css';
import styles from './Review.module.css';

/** Selecting an event starts the video this long before it (PLANS.md §13.2). */
const LEAD_S = 2;

interface Props {
  finished: FinishedSet & { video: RecordedVideo };
  onBack: () => void;
  onDownload: () => void;
  onDelete: () => void;
  onExit: () => void;
  /** The exit's label: back to the list, or in a routine back to its summary. */
  exitLabel?: string;
}

type Item = { kind: 'marker'; m: Marker; s: number } | { kind: 'pause'; p: Pause; s: number; endS: number; recoveredS: number | null };

const LOST_TEXT = getRule('ST-TRACKING-LOST')!.text;

export function Review({ finished, onBack, onDownload, onDelete, onExit, exitLabel = 'Back to exercises' }: Props) {
  const { video, result, overlay } = finished;
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [now, setNow] = useState(0);
  const [playing, setPlaying] = useState(false);
  const fallbackS = Math.max(0, (video.stopT - video.startT) / 1000);
  const [duration, setDuration] = useState(fallbackS);

  const timeline = useMemo(
    () => buildTimeline(buildSessionLog(result, finished.meta, '', { startT: video.startT, mimeType: video.mimeType })),
    [result, finished.meta, video.startT, video.mimeType],
  );
  const items = useMemo<Item[]>(() => {
    const at = (t: number) => videoTimeS(t, video.startT);
    const list: Item[] = [
      ...timeline.markers.map((m): Item => ({ kind: 'marker', m, s: at(m.t) })),
      ...timeline.pauses.map((p): Item => ({ kind: 'pause', p, s: at(p.start), endS: at(p.end), recoveredS: p.recoveredAt === null ? null : at(p.recoveredAt) })),
    ];
    return list.sort((a, b) => a.s - b.s);
  }, [timeline, video.startT]);

  const { w, h } = finished.meta.device.camera;
  const size = useMemo(() => (w > 0 && h > 0 ? { width: w, height: h } : null), [w, h]);

  // The overlay frame nearest the video time, drawn as it was live: same landmarks, same fading.
  const draw = useCallback(() => {
    const v = videoRef.current;
    const ctx = canvasRef.current?.getContext('2d');
    if (!v || !ctx || !overlay || !size) return;
    const f = nearestFrame(overlay, logTimeMs(v.currentTime, video.startT));
    drawPose(ctx, f?.lm ?? null, size, finished.joints, f?.ok ?? false);
  }, [overlay, size, video.startT, finished.joints]);

  // Redraw on every video frame while playing (rVFC where available), and after each seek.
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    let handle: number | null = null;
    let raf: number | null = null;
    const loop = () => {
      draw();
      if (typeof v.requestVideoFrameCallback === 'function') handle = v.requestVideoFrameCallback(loop);
      else raf = requestAnimationFrame(loop);
    };
    loop();
    return () => {
      if (handle !== null) v.cancelVideoFrameCallback(handle);
      if (raf !== null) cancelAnimationFrame(raf);
    };
  }, [draw]);

  const onMeta = () => {
    const v = videoRef.current;
    if (v && Number.isFinite(v.duration) && v.duration > 0) setDuration(v.duration);
  };

  const seek = (s: number, play: boolean) => {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = Math.min(Math.max(0, s), duration);
    setNow(v.currentTime);
    draw();
    if (play) void v.play()?.catch(() => {});
  };

  const toggle = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) void v.play()?.catch(() => {});
    else v.pause();
  };

  const pct = (s: number) => `${(Math.min(Math.max(s, 0), duration) / (duration || 1)) * 100}%`;
  const info = EXERCISE_INFO[result.exercise];

  return (
    <section aria-labelledby="review-heading" className={styles.review}>
      <div className={styles.head}>
        <h1 id="review-heading" className={ui.pageHeading}>Review your set</h1>
        <p className={styles.sub}>
          {info.name}
          {result.side ? `, ${result.side} ${result.exercise === 'shoulderRaise' ? 'arm' : 'leg'}` : ''}. The video with the feedback the app
          showed during the set. Choose an event to watch from just before it.
        </p>
      </div>
      <div className={styles.layout}>
        <div className={styles.player}>
          <div className={styles.stage} style={{ aspectRatio: size ? `${size.width} / ${size.height}` : '16 / 9' } as CSSProperties}>
            <video
              ref={videoRef}
              src={video.url}
              playsInline
              preload="auto"
              aria-label="Video of your set"
              onLoadedMetadata={onMeta}
              onDurationChange={onMeta}
              onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)}
              onSeeked={(e) => {
                setNow(e.currentTarget.currentTime);
                draw();
              }}
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onEnded={() => setPlaying(false)}
            />
            {size && <canvas ref={canvasRef} width={size.width} height={size.height} className={styles.overlay} aria-hidden="true" />}
          </div>
          <div className={styles.controls}>
            <button type="button" className={`${ui.primary} ${styles.play}`} onClick={toggle} aria-label={playing ? 'Pause the video' : 'Play the video'}>
              {playing ? 'Pause' : 'Play'}
            </button>
            <span className={styles.time}>
              {clock(now)} / {clock(duration)}
            </span>
          </div>
          <div className={styles.timeline}>
            <div className={styles.track} aria-hidden="true" data-testid="timeline-track">
              {timeline.pauses.map((p) => (
                <span
                  key={`p${p.start}`}
                  className={styles.pauseSpan}
                  data-start={videoTimeS(p.start, video.startT)}
                  style={{ left: pct(videoTimeS(p.start, video.startT)), width: `calc(${pct(videoTimeS(p.end, video.startT))} - ${pct(videoTimeS(p.start, video.startT))})` }}
                />
              ))}
              {timeline.markers.map((m) => (
                <span
                  key={`${m.kind}${m.t}${m.ruleId ?? ''}`}
                  className={styles.mark}
                  data-kind={m.kind}
                  data-s={videoTimeS(m.t, video.startT)}
                  style={{ left: pct(videoTimeS(m.t, video.startT)) }}
                  onClick={() => seek(videoTimeS(m.t, video.startT) - LEAD_S, true)}
                />
              ))}
              <span className={styles.playhead} style={{ left: pct(now) }} />
            </div>
            <input
              type="range"
              className={styles.scrub}
              min={0}
              max={duration || 0}
              step={0.1}
              value={Math.min(now, duration)}
              aria-label="Position in the video"
              aria-valuetext={`${clock(now)} of ${clock(duration)}`}
              onChange={(e) => seek(Number(e.target.value), false)}
            />
            <ul className={styles.legend} aria-label="Timeline key">
              <li data-kind="rep">Repetition</li>
              <li data-kind="advice">Tip</li>
              <li data-kind="positive">Going well</li>
              <li data-kind="pause">Paused</li>
            </ul>
          </div>
        </div>

        <div className={styles.events}>
          <h2 className={styles.eventsHeading}>What the app showed</h2>
          {items.length === 0 ? (
            <p className={styles.empty}>No repetitions, tips or pauses in this set.</p>
          ) : (
            <ol aria-label="Events in the set" className={styles.list}>
              {items.map((it) => (
                <li key={it.kind === 'marker' ? `m${it.m.kind}${it.m.t}${it.m.ruleId ?? ''}` : `p${it.p.start}`}>
                  <EventButton item={it} duration={duration} onSelect={() => seek(it.s - LEAD_S, true)} />
                </li>
              ))}
            </ol>
          )}
          {video.stoppedAtLimit && <p className={styles.empty}>Recording stopped after 10 minutes; later events are not in the video.</p>}
        </div>
      </div>

      <div className={ui.actions}>
        <button type="button" className={ui.primary} onClick={onBack}>Back to the summary</button>
        <button type="button" className={ui.secondary} onClick={onDownload}>Download video</button>
        <button type="button" className={ui.secondary} onClick={onDelete}>Delete video</button>
        <button type="button" className={ui.secondary} onClick={onExit}>{exitLabel}</button>
      </div>
      <p className={styles.privacy}>
        The video is kept only on this page, on this computer. It is not uploaded. It is deleted when you go back to the exercises
        or close the page.
      </p>
    </section>
  );
}

function EventButton({ item, duration, onSelect }: { item: Item; duration: number; onSelect: () => void }) {
  const outside = item.s > duration + 0.5;
  if (item.kind === 'pause') {
    const { p } = item;
    return (
      <button type="button" className={styles.event} data-kind="pause" data-s={item.s} onClick={onSelect} disabled={outside}>
        <span className={styles.eventTime}>
          {clock(item.s)}–{clock(item.endS)}
        </span>
        <span className={styles.eventKind}>Paused</span>
        <span className={styles.eventText}>
          {LOST_TEXT}
          {item.recoveredS !== null && ` Seen again at ${clock(item.recoveredS)}.`}
          {p.endedSet ? ' The set ended during the pause.' : ' The set went on after a countdown.'}
        </span>
      </button>
    );
  }
  const { m } = item;
  const kind = m.kind === 'rep' ? 'Repetition' : m.kind === 'advice' ? 'Tip' : 'Going well';
  return (
    <button type="button" className={styles.event} data-kind={m.kind} data-s={item.s} data-rule={m.ruleId} onClick={onSelect} disabled={outside}>
      <span className={styles.eventTime}>{clock(item.s)}</span>
      <span className={styles.eventKind}>{kind}</span>
      <span className={styles.eventText}>{m.kind === 'rep' ? `Repetition ${m.rep} counted.` : m.text}</span>
    </button>
  );
}
