// Component tests of recording and review (SPEC R-V6–R-V8, AC 33–36; PLANS.md §13.4 V3 "Component"),
// on a camera-like source driven by synthetic frames and a fake MediaRecorder (jsdom has none). The
// Playwright checks on real video run locally on development clips (PLANS.md V3 progress, point 2).

import { readFileSync } from 'node:fs';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { extension, kneeTrace, type Segment } from '../../fixtures/synthetic/kneeTrace';
import { at, FakeMediaRecorder, fakeStream, manualSource, type ManualSource } from '../../test/fakes';
import { logInvariantProblems } from '../core/log/invariants';
import { SessionLogSchema, type SessionLog } from '../core/log/schema';
import type { PoseFrame } from '../core/pose';
import { getRule } from '../core/rules/registry';
import { openTrace } from '../pose/traceSource';
import { RECORDING_LIMIT_MS } from '../pose/videoRecorder';
import { App } from './App';
import type { AppDeps } from './deps';
import { buildTimeline, feedbackInPauses, videoTimeS } from './review/timeline';

const config = JSON.parse(readFileSync('public/config/targets.json', 'utf8'));
const VIDEO_URL = 'blob:recorded-video';

let created: Blob[];
let revoked: string[];

beforeEach(() => {
  // The watchdog's wall-clock interval stays off: these frames are pushed by hand, not in real time.
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(config), { status: 200 })));
  vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
  FakeMediaRecorder.reset();
  created = [];
  revoked = [];
  URL.createObjectURL = vi.fn((b: Blob) => {
    created.push(b);
    return b.type.startsWith('video/') ? VIDEO_URL : `blob:file-${created.length}`;
  });
  // Only the video's URL is tracked; downloaded logs revoke their own URLs a second later.
  URL.revokeObjectURL = vi.fn((u: string) => void (u === VIDEO_URL && revoked.push(u)));
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async () => {});
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A camera-like source with a stream and a clock (the last frame's time), as a camera has. */
function camera(): { src: ManualSource; feed: (s: Segment[]) => void } {
  const src = manualSource();
  let lastT = 0;
  src.stream = fakeStream();
  src.now = () => lastT;
  const feed = (segments: Segment[]) => {
    const frames = kneeTrace({ side: 'left', segments, seed: Math.round(lastT) + 1 }).frames.map((f): PoseFrame => ({ ...f, t: f.t + lastT + 1 }));
    act(() => {
      for (const f of frames) {
        lastT = f.t;
        src.push(f);
      }
    });
  };
  return { src, feed };
}

function deps(src: ManualSource): AppDeps {
  return { openCamera: async () => src, openTrace: (t) => openTrace(t, { speed: Infinity }) };
}

const disclaimer = () => expect(screen.getByRole('note', { name: /disclaimer/i })).toHaveTextContent(/not clinically validated/i);
const steps = () => within(screen.getByRole('navigation', { name: 'Steps' })).getAllByRole('listitem').map((i) => i.querySelectorAll('span')[1]?.textContent);
const badge = () => screen.queryByRole('status', { name: 'Video recording' });

async function start(user: ReturnType<typeof userEvent.setup>, src: ManualSource, record: boolean) {
  at('#/exercises/kneeExtension');
  render(<App deps={deps(src)} />);
  const box = await screen.findByRole('checkbox', { name: /record video for review/i });
  expect(box).not.toBeChecked(); // off by default (AC 33)
  if (record) await user.click(box);
  await user.click(screen.getByRole('button', { name: /seated knee extension, left leg/i }));
  await user.click(screen.getByRole('button', { name: /start the camera/i }));
  await screen.findByRole('heading', { name: /get into position/i });
}

/**
 * Framing → calibration → countdown → a held repetition, a short one (advice), a pause and a resume.
 * Between steps the recorder's events (microtasks, as a real recorder's are asynchronous) get to run.
 */
async function playSet(feed0: (s: Segment[]) => void, check: (phase: string) => void = () => {}) {
  const feed = async (s: Segment[]) => {
    feed0(s);
    await act(async () => {});
  };
  await feed([{ ms: 300, noPose: true }]);
  check('framing');
  await feed([{ ms: 1200, flexion: 90 }, { ms: 2300, flexion: 90 }]);
  check('countdown');
  await feed([{ ms: 3100, flexion: 90 }]);
  check('active');
  await feed([...extension(5, 3500), ...extension(40, 1500)]);
  check('active');
  await feed([{ ms: 800, from: 90, to: 30 }, { ms: 900, noPose: true }]);
  check('trackingLost');
  await feed([{ ms: 1100, flexion: 90 }]);
  check('framing');
  await feed([{ ms: 1100, flexion: 90 }]);
  check('countdown');
  await feed([{ ms: 3100, flexion: 90 }, ...extension(5, 3500)]);
  check('active');
}

async function downloadLog(user: ReturnType<typeof userEvent.setup>): Promise<SessionLog> {
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  await user.click(screen.getByText(/research export/i));
  await user.click(screen.getByRole('button', { name: /download session log/i }));
  return JSON.parse(await created.at(-1)!.text());
}

describe('recording off (AC 33)', () => {
  it('records nothing, offers no video and no Review step, and logs no recording', async () => {
    const user = userEvent.setup();
    const { src, feed } = camera();
    await start(user, src, false);
    await playSet(feed, () => expect(badge()).toBeNull());
    await user.keyboard('{Escape}');
    expect(await screen.findByRole('heading', { name: /set summary/i })).toBeInTheDocument();
    expect(FakeMediaRecorder.instances).toHaveLength(0);
    expect(screen.queryByRole('heading', { name: /your video/i })).not.toBeInTheDocument();
    expect(steps()).not.toContain('Review');
    const log = await downloadLog(user);
    expect(log.schemaVersion).toBe(4);
    expect(log).not.toHaveProperty('recording');
    expect(log).not.toHaveProperty('routine');
    expect(SessionLogSchema.safeParse(log).success).toBe(true);
  });

  it('cannot be turned on where the browser cannot record, and says why', async () => {
    vi.stubGlobal('MediaRecorder', undefined);
    at('#/exercises/kneeExtension');
    render(<App deps={deps(camera().src)} />);
    const box = await screen.findByRole('checkbox', { name: /record video for review/i });
    expect(box).toBeDisabled();
    expect(screen.getByText(/this browser cannot record video/i)).toBeInTheDocument();
  });

  it('starts unticked again for the next set (chosen before each set)', async () => {
    const user = userEvent.setup();
    at('#/exercises/kneeExtension');
    render(<App deps={deps(camera().src)} />);
    await user.click(await screen.findByRole('checkbox', { name: /record video for review/i }));
    await user.click(screen.getByRole('button', { name: /seated knee extension, left leg/i }));
    await user.click(screen.getByRole('button', { name: /back to exercises/i }));
    expect(await screen.findByRole('checkbox', { name: /record video for review/i })).not.toBeChecked();
  });
});

describe('recording on (AC 34–36)', () => {
  it('shows the indicator while recording, then reviews the video with every logged event', async () => {
    const user = userEvent.setup();
    const { src, feed } = camera();
    await start(user, src, true);
    expect(steps()).toContain('Review');

    // The indicator shows from the countdown to the end of the set, through the pause (AC 34).
    await playSet(feed, (phase) => {
      if (phase === 'framing' && FakeMediaRecorder.instances.length === 0) expect(badge()).toBeNull();
      else expect(badge()).toHaveTextContent('Recording');
      disclaimer();
    });
    expect(FakeMediaRecorder.instances).toHaveLength(1);
    const rec = FakeMediaRecorder.instances[0]!;
    expect(rec.stream).toBe(src.stream);
    expect(rec.options).toMatchObject({ mimeType: 'video/mp4;codecs=avc1' });
    expect(src.stopped).toBe(false);
    await user.click(screen.getByRole('button', { name: /end set/i }));
    expect(await screen.findByRole('heading', { name: /set summary/i })).toBeInTheDocument();
    expect(rec.state).toBe('inactive');
    expect(src.stopped).toBe(true);

    // The log records the recording start and format, and validates (AC 36, R-V8).
    const log = await downloadLog(user);
    expect(SessionLogSchema.safeParse(log).success).toBe(true);
    expect(logInvariantProblems(log)).toEqual([]);
    expect(log.recording?.mimeType).toBe('video/mp4;codecs=avc1');
    const countdown = log.events.find((e) => e.type === 'phase' && e.phase === 'countdown')!;
    expect(log.recording!.startT).toBeGreaterThanOrEqual((countdown as { t: number }).t);
    // Frames are pushed in batches here, so only the order is checked; the real offset is measured on
    // video (PLANS.md V3 progress, alignment).
    const active = log.events.find((e) => e.type === 'phase' && e.phase === 'active')!;
    expect(log.recording!.startT).toBeLessThan((active as { t: number }).t);
    expect(JSON.stringify(log)).not.toContain(VIDEO_URL);

    // Review: every repetition, every cue the log records as shown, and every pause (AC 34).
    await user.click(screen.getByRole('button', { name: /review the video/i }));
    expect(screen.getByRole('heading', { name: /review your set/i })).toBeInTheDocument();
    expect(steps()).toContain('Review');
    disclaimer();
    expect(screen.getByLabelText('Video of your set')).toHaveAttribute('src', VIDEO_URL);
    const items = within(screen.getByRole('list', { name: /events in the set/i })).getAllByRole('button');
    const startT = log.recording!.startT;
    const tl = buildTimeline(log);
    const cues = log.events.filter((e) => e.type === 'cue');
    const lost = log.events.filter((e) => e.type === 'tracking_lost');
    const byKind = (k: string) => items.filter((b) => b.dataset.kind === k);
    expect(byKind('rep')).toHaveLength(log.frames.at(-1)!.rep);
    expect([...byKind('advice'), ...byKind('positive')].map((b) => b.dataset.rule).sort()).toEqual(cues.map((c) => c.ruleId).sort());
    expect(byKind('pause')).toHaveLength(lost.length);
    expect(byKind('advice').length).toBeGreaterThan(0);
    expect(byKind('positive').length).toBeGreaterThan(0);
    for (const c of cues) {
      const b = items.find((i) => i.dataset.rule === c.ruleId && Math.abs(Number(i.dataset.s) - videoTimeS(c.shownAt, startT)) <= 0.1);
      expect(b, `${c.ruleId} at ${c.shownAt}`).toBeDefined();
      expect(b).toHaveTextContent(getRule(c.ruleId)!.text);
    }
    for (const [i, p] of byKind('pause').entries()) expect(Math.abs(Number(p.dataset.s) - videoTimeS(lost[i]!.t, startT))).toBeLessThanOrEqual(0.1);
    expect(feedbackInPauses(tl)).toEqual([]);
    // No status message is listed as feedback; the pause shows the "can't see you well" text it showed.
    expect(byKind('pause')[0]).toHaveTextContent(/can't see you well/i);
    expect(items.every((b) => !b.dataset.rule?.startsWith('ST-'))).toBe(true);

    // Selecting an event seeks to just before it.
    const video = screen.getByLabelText('Video of your set') as HTMLVideoElement;
    Object.defineProperty(video, 'duration', { configurable: true, value: 120 });
    act(() => void video.dispatchEvent(new Event('durationchange')));
    await user.click(byKind('advice')[0]!);
    expect(video.currentTime).toBeCloseTo(Math.max(0, Number(byKind('advice')[0]!.dataset.s) - 2), 5);

    // Download keeps the video; the file name says the exercise, side and time.
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.href).toBe(VIDEO_URL);
      expect(this.download).toMatch(/^video-knee-extension-left-[\d-T]+\.mp4$/);
    });
    click.mockClear();
    await user.click(screen.getByRole('button', { name: /download video/i }));
    expect(click).toHaveBeenCalledOnce();
    expect(revoked).not.toContain(VIDEO_URL);

    // Delete asks first; keeping it changes nothing; deleting revokes the URL and removes Review (AC 35).
    await user.click(screen.getByRole('button', { name: /delete video/i }));
    const dialog = screen.getByRole('alertdialog', { name: /delete the video/i });
    expect(within(dialog).getByRole('button', { name: /keep the video/i })).toHaveFocus();
    await user.click(within(dialog).getByRole('button', { name: /keep the video/i }));
    expect(screen.getByRole('heading', { name: /review your set/i })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /delete video/i }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: /^delete video$/i }));
    expect(screen.getByRole('heading', { name: /set summary/i })).toBeInTheDocument();
    expect(revoked).toEqual([VIDEO_URL]);
    expect(screen.queryByRole('button', { name: /review the video/i })).not.toBeInTheDocument();
    expect(steps()).not.toContain('Review');
    // The log still says the set was recorded.
    const after = await downloadLog(user);
    expect(after.recording).toEqual(log.recording);
  });

  it('asks before leaving with a video, warns on reload, and drops the video on leaving (AC 35)', async () => {
    const user = userEvent.setup();
    const { src, feed } = camera();
    await start(user, src, true);
    await playSet(feed);
    await user.keyboard('{Escape}');
    await screen.findByRole('heading', { name: /set summary/i });

    const unload = () => {
      const e = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(e);
      return e.defaultPrevented;
    };
    expect(unload()).toBe(true);

    await user.click(screen.getByRole('button', { name: /review the video/i }));
    await user.click(screen.getByRole('button', { name: /back to the summary/i }));
    expect(screen.getByRole('heading', { name: /set summary/i })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /review the video/i }));
    await user.click(screen.getByRole('button', { name: /back to exercises/i }));
    const dialog = screen.getByRole('alertdialog', { name: /leave and delete the video/i });
    await user.keyboard('{Escape}');
    expect(dialog).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /review your set/i })).toBeInTheDocument();
    expect(revoked).toEqual([]);

    await user.click(screen.getByRole('button', { name: /back to exercises/i }));
    await user.click(screen.getByRole('button', { name: /delete video and leave/i }));
    expect(await screen.findByRole('heading', { level: 1, name: /^seated knee extension$/i })).toBeInTheDocument();
    expect(revoked).toEqual([VIDEO_URL]);
    expect(unload()).toBe(false);
  });

  it('keeps the observer note across a visit to Review', async () => {
    const user = userEvent.setup();
    const { src, feed } = camera();
    await start(user, src, true);
    await playSet(feed);
    await user.keyboard('{Escape}');
    await screen.findByRole('heading', { name: /set summary/i });
    await user.click(screen.getByText(/research export/i));
    await user.type(screen.getByLabelText(/observer note/i), 'knee wobbled on rep 2');
    await user.click(screen.getByRole('button', { name: /review the video/i }));
    await user.click(screen.getByRole('button', { name: /back to the summary/i }));
    if (!screen.queryByLabelText(/observer note/i)?.checkVisibility?.()) await user.click(screen.getByText(/research export/i));
    expect(screen.getByLabelText(/observer note/i)).toHaveValue('knee wobbled on rep 2');
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    await user.click(screen.getByRole('button', { name: /download session log/i }));
    const log = JSON.parse(await created.at(-1)!.text()) as SessionLog;
    expect(log.observerNote).toBe('knee wobbled on rep 2');
  });

  it('still asks before closing the page after recording stopped at the 10-minute limit', async () => {
    const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
    const { src, feed } = camera();
    await start(user, src, true);
    // From here the recorder's 10-minute timer is fake too.
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
    feed([{ ms: 300, noPose: true }, { ms: 1200, flexion: 90 }, { ms: 2300, flexion: 90 }]);
    await act(async () => {});
    feed([{ ms: 3100, flexion: 90 }]);
    await act(async () => void vi.advanceTimersByTime(RECORDING_LIMIT_MS + 1));
    feed([{ ms: 200, flexion: 90 }]);
    expect(badge()).toHaveTextContent(/stopped after 10 minutes/i);
    const e = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
  });

  it('drops the recording when the patient goes back before the set ends', async () => {
    const user = userEvent.setup();
    const { src, feed } = camera();
    await start(user, src, true);
    feed([{ ms: 300, noPose: true }, { ms: 1200, flexion: 90 }, { ms: 2300, flexion: 90 }]);
    expect(badge()).toHaveTextContent('Recording');
    // Closing the page while recording asks first.
    const e = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    await user.click(screen.getByRole('button', { name: /back to exercises/i }));
    expect(await screen.findByRole('heading', { level: 1, name: /^seated knee extension$/i })).toBeInTheDocument();
    expect(FakeMediaRecorder.instances[0]!.state).toBe('inactive');
    expect(created.filter((b) => b.type.startsWith('video/'))).toHaveLength(0);
  });

  it('goes on without a video when the recorder fails, and says so on the summary', async () => {
    const user = userEvent.setup();
    const { src, feed } = camera();
    await start(user, src, true);
    feed([{ ms: 300, noPose: true }, { ms: 1200, flexion: 90 }, { ms: 2300, flexion: 90 }]);
    act(() => FakeMediaRecorder.instances[0]!.onerror?.());
    expect(badge()).toHaveTextContent(/not recording/i);
    feed([{ ms: 3100, flexion: 90 }, ...extension(5, 3500)]);
    await user.keyboard('{Escape}');
    await screen.findByRole('heading', { name: /set summary/i });
    expect(screen.getByText(/this set has no video/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /review the video/i })).not.toBeInTheDocument();
    const log = await downloadLog(user);
    expect(log).not.toHaveProperty('recording');
  });
});
