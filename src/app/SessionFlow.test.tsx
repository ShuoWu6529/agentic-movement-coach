// Component tests of the M1 flow on trace-driven sources (PLANS.md §8 M1): full phase walk, framing
// from bad to good frames, overlay and counter per repetition (AC 5), resume (AC 17), summary with
// zero repetitions (AC 6), disclaimer in every phase (AC 7), camera denied (AC 2), log export (AC 20).
// v2: the set-up guide (AC 40), the hands-free start and resume (AC 30, 32) and the whole-body check (AC 31).

import { readFileSync } from 'node:fs';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { contexts, manualSource, type ManualSource, at } from '../../test/fakes';
import { extension, kneeTrace, SETTLE, type Segment } from '../../fixtures/synthetic/kneeTrace';
import { SessionLogSchema } from '../core/log/schema';
import type { PoseFrame } from '../core/pose';
import { CameraStartError } from '../pose/cameraErrors';
import { openTrace } from '../pose/traceSource';
import { App } from './App';
import type { AppDeps } from './deps';

const config = JSON.parse(readFileSync('public/config/targets.json', 'utf8'));

function serveConfig() {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(config), { status: 200 })));
}

function expectDisclaimer() {
  expect(screen.getByRole('note', { name: /disclaimer/i })).toHaveTextContent(/not clinically validated/i);
}

function deps(source: () => Promise<ManualSource | ReturnType<typeof openTrace>>): AppDeps {
  return { openCamera: source as AppDeps['openCamera'], openTrace: (t) => openTrace(t, { speed: Infinity }) };
}

/** The step the header marks as current. */
function current(): string | undefined {
  const item = within(screen.getByRole('navigation', { name: 'Steps' })).getAllByRole('listitem').find((i) => i.hasAttribute('aria-current'));
  return item?.querySelectorAll('span')[1]?.textContent ?? undefined;
}

/** Frames continue from the last pushed `t`. `luma`, if given, is the measured brightness of each frame. */
function feeder(src: ManualSource, side: 'left' | 'right' = 'left') {
  let lastT = 0;
  return (segments: Segment[], luma?: number) => {
    const frames = kneeTrace({ side, segments, seed: Math.round(lastT) + 1 }).frames.map((f): PoseFrame => ({ ...f, t: f.t + lastT + 1, luma }));
    act(() => src.pushAll(frames));
    lastT = frames.at(-1)!.t;
  };
}

describe('knee extension set in the app', () => {
  it('walks every phase hands-free, showing the disclaimer throughout (AC 3, 4, 5, 7, 16, 17, 30, 32, 40)', async () => {
    serveConfig();
    const user = userEvent.setup();
    const src = manualSource();
    let resolve!: (s: ManualSource) => void;
    const openCamera = vi.fn(() => new Promise<ManualSource>((r) => (resolve = r)));
    at('#/exercises/kneeExtension');
    render(<App deps={deps(openCamera)} />);

    // The set-up guide comes first, before the camera starts (AC 40).
    await user.click(await screen.findByRole('button', { name: /seated knee extension, left leg/i }));
    expect(screen.getByRole('heading', { name: /how to set up: seated knee extension, left leg/i })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /seen from above/i })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: /set-up checklist/i })).toHaveTextContent(/no bright window behind you/i);
    expect(openCamera).not.toHaveBeenCalled();
    expect(current()).toBe('Set up');
    expectDisclaimer();
    await user.click(screen.getByRole('button', { name: /start the camera/i }));
    expect(screen.getByRole('heading', { name: /starting the camera/i })).toBeInTheDocument();
    expectDisclaimer();
    await act(async () => resolve(src));
    expect(src.started).toBe(true);
    const feed = feeder(src);

    // Set-up: no pose → message; there is no Start button at all (AC 3, 30).
    feed([{ ms: 600, noPose: true }]);
    expect(screen.getByRole('heading', { name: /get into position/i })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/can't see you/i);
    expect(screen.queryByRole('button', { name: /start set/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /how to set up/i })).toBeInTheDocument();
    expectDisclaimer();

    // A good position: calibration starts by itself, with no click (AC 4, 30).
    feed([{ ms: 1200, flexion: 90 }]);
    expect(screen.getByRole('heading', { name: /sit still/i })).toBeInTheDocument();
    expect(current()).toBe('Calibrate');
    expectDisclaimer();

    // Leaving the picture before the set starts: back to set-up, with what to fix (AC 30).
    feed([{ ms: 300, noPose: true }]);
    expect(screen.getByRole('heading', { name: /get into position/i })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/can't see you yet/i);
    expect(current()).toBe('Set up');
    // Back in the picture: the still hold restarts by itself, then the countdown (AC 4).
    feed([{ ms: 1000, flexion: 90 }]);
    expect(screen.getByRole('heading', { name: /sit still/i })).toBeInTheDocument();
    feed([{ ms: 1200, flexion: 90 }]);
    expect(screen.getByRole('heading', { name: /get ready/i })).toBeInTheDocument();
    expect(screen.getByLabelText('Countdown')).toHaveTextContent('3');
    expectDisclaimer();
    // Leaving during the countdown also goes back to set-up; returning starts again by itself.
    feed([{ ms: 100, noPose: true }]);
    expect(screen.getByRole('heading', { name: /get into position/i })).toBeInTheDocument();
    feed([{ ms: 1100, flexion: 90 }, { ms: 2100, flexion: 90 }]);
    expect(screen.getByRole('heading', { name: /get ready/i })).toBeInTheDocument();
    feed([{ ms: 3100, flexion: 90 }]);

    // Active: overlay drawn, angle shown, counter rises by one per held rep (AC 5, 8).
    expect(screen.getByLabelText('Repetitions')).toHaveTextContent('0');
    expect(current()).toBe('Exercise');
    expectDisclaimer();
    feed([{ ms: 1200, from: 90, to: 5 }, { ms: 1000, flexion: 5 }]);
    expect(screen.getByLabelText('Knee angle').textContent).toMatch(/^\d+°$/);
    expect(screen.getByLabelText('Hold timer').textContent).toMatch(/^\d\.\d s$/); // throttled readout
    const ctx = contexts.get(screen.getByLabelText('Skeleton overlay') as HTMLCanvasElement)!;
    expect(ctx.calls.some((c) => c.op === 'arc')).toBe(true);
    feed([{ ms: 2500, flexion: 5 }]);
    expect(screen.getByLabelText('Repetitions')).toHaveTextContent('1');
    expect(screen.getByLabelText('Feedback')).toHaveTextContent(/nice steady hold/i);
    feed([{ ms: 1200, from: 5, to: 90 }, { ms: 500, flexion: 90 }]);

    // Cover the camera mid-rep: the cue clears at once, then "can't see you well" (AC 16).
    feed([{ ms: 800, from: 90, to: 30 }]);
    feed([{ ms: 100, noPose: true }]);
    expect(screen.getByLabelText('Feedback').textContent?.trim()).toBe('');
    feed([{ ms: 500, noPose: true }]);
    expect(screen.getByRole('alert')).toHaveTextContent(/can't see you well/i);
    expect(screen.queryByLabelText('Feedback')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /resume/i })).not.toBeInTheDocument();
    expect(screen.getByText(/continues by itself/i)).toBeInTheDocument();
    expectDisclaimer();

    // Recovery → automatic resume → short framing check → countdown → active; the rep is kept (AC 17, 32).
    feed([{ ms: 1100, flexion: 90 }]);
    expect(screen.getByRole('heading', { name: /get back into position/i })).toBeInTheDocument();
    expect(screen.queryByText(/press resume/i)).not.toBeInTheDocument();
    expect(current()).toBe('Exercise');
    feed([{ ms: 1100, flexion: 90 }]);
    expect(screen.getByRole('heading', { name: /get ready/i })).toBeInTheDocument();
    feed([{ ms: 3100, flexion: 90 }]);
    expect(screen.getByLabelText('Repetitions')).toHaveTextContent('1');

    // Escape ends the set, as End set does (R-V4).
    await user.keyboard('{Escape}');
    expect(screen.getByRole('heading', { name: /set summary/i })).toBeInTheDocument();
    expect(screen.getByLabelText('Repetitions completed')).toHaveTextContent(`1 / ${config.exercises.kneeExtension.reps}`);
    expect(screen.getByLabelText('Best knee angle')).toHaveTextContent(/° from straight/);
    expect(within(screen.getByRole('list', { name: /to adjust/i })).getByText(/lost sight/i)).toBeInTheDocument();
    expect(src.stopped).toBe(true);
    expectDisclaimer();
  });

  it('opens the set-up guide again from set-up, and closing it leaves the set to start by itself (AC 40)', async () => {
    serveConfig();
    const user = userEvent.setup();
    const src = manualSource();
    at('#/exercises/kneeExtension');
    render(<App deps={deps(async () => src)} />);
    await user.click(await screen.findByRole('button', { name: /seated knee extension, right leg/i }));
    await user.click(screen.getByRole('button', { name: /start the camera/i }));
    await screen.findByRole('heading', { name: /get into position/i });
    const feed = feeder(src, 'right');
    feed([{ ms: 300, noPose: true }]);

    await user.click(screen.getByRole('button', { name: /how to set up/i }));
    const dialog = screen.getByRole('dialog', { name: /how to set up/i });
    expect(within(dialog).getByRole('list', { name: /set-up checklist/i })).toBeInTheDocument();
    expect(dialog).toHaveTextContent(/to your right side/i);
    expect(within(dialog).getByRole('button', { name: /close the guide/i })).toHaveFocus();
    expectDisclaimer();
    // The guide never blocks: framing passes and calibration starts while it is open.
    feed([{ ms: 1200, flexion: 90 }]);
    expect(screen.getByRole('heading', { name: /sit still/i })).toBeInTheDocument();
    // Escape closes the guide and does not end anything.
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /sit still/i })).toBeInTheDocument();
  });

  it('does not start in a dim room even when tracking is confident, and starts by itself once the light improves (AC 19, 30)', async () => {
    serveConfig();
    const user = userEvent.setup();
    const src = manualSource();
    at('#/exercises/kneeExtension');
    render(<App deps={deps(async () => src)} />);
    await user.click(await screen.findByRole('button', { name: /seated knee extension, left leg/i }));
    await user.click(screen.getByRole('button', { name: /start the camera/i }));
    await screen.findByRole('heading', { name: /get into position/i });
    const feed = feeder(src);

    feed([{ ms: 3000, flexion: 90 }], 17);
    expect(screen.getByRole('status')).toHaveTextContent(/room looks dim/i);
    expect(screen.getByRole('heading', { name: /get into position/i })).toBeInTheDocument();
    expectDisclaimer();

    feed([{ ms: 1200, flexion: 90 }], 105);
    expect(screen.getByRole('heading', { name: /sit still/i })).toBeInTheDocument();
  });

  it('does not start on a device too slow for the model, and says so (R-F1)', async () => {
    serveConfig();
    const user = userEvent.setup();
    const src = manualSource();
    at('#/exercises/kneeExtension');
    render(<App deps={deps(async () => src)} />);
    await user.click(await screen.findByRole('button', { name: /seated knee extension, left leg/i }));
    await user.click(screen.getByRole('button', { name: /start the camera/i }));
    await screen.findByRole('heading', { name: /get into position/i });
    const frames = kneeTrace({ side: 'left', segments: [{ ms: 4000, flexion: 90 }], fps: 8 }).frames.map((f) => ({ ...f, t: f.t + 1 }));
    act(() => src.pushAll(frames));
    expect(screen.getByRole('status')).toHaveTextContent(/running slowly on this device/i);
    expect(screen.getByRole('heading', { name: /get into position/i })).toBeInTheDocument();
  });

  it('does not start with the feet out of the picture, though the chosen leg is tracked, and names them (AC 31)', async () => {
    serveConfig();
    const user = userEvent.setup();
    const src = manualSource();
    at('#/exercises/kneeExtension');
    render(<App deps={deps(async () => src)} />);
    await user.click(await screen.findByRole('button', { name: /seated knee extension, left leg/i }));
    await user.click(screen.getByRole('button', { name: /start the camera/i }));
    await screen.findByRole('heading', { name: /get into position/i });
    // The far (right) ankle below the picture; the left leg's joints are all reliable.
    const frames = kneeTrace({ side: 'left', segments: [{ ms: 3000, flexion: 90 }] }).frames.map((f) => {
      const lm = [...f.lm!];
      lm[28 * 5 + 1] = 1.05;
      return { ...f, lm, t: f.t + 1 };
    });
    act(() => src.pushAll(frames));
    expect(screen.getByRole('status')).toHaveTextContent('Move back from the camera so your feet are in the picture.');
    expect(screen.getByRole('heading', { name: /get into position/i })).toBeInTheDocument();
  });

  it('runs a whole replayed set to the summary and exports a valid log with the observer note (AC 6, 20)', async () => {
    serveConfig();
    const user = userEvent.setup();
    const trace = kneeTrace({ side: 'right', segments: [...SETTLE, ...extension(5, 3500), ...extension(25, 1500)] });
    at('#/exercises/kneeExtension');
    render(<App deps={deps(async () => openTrace(trace, { speed: Infinity }))} />);
    await user.click(await screen.findByRole('button', { name: /seated knee extension, right leg/i }));
    await user.click(await screen.findByRole('button', { name: /start the camera/i }));

    expect(await screen.findByRole('heading', { name: /set summary/i })).toBeInTheDocument();
    expect(screen.getByLabelText('Repetitions completed')).toHaveTextContent('1 /');
    expect(screen.getByRole('list', { name: /went well/i })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: /to adjust/i })).toHaveTextContent(/short of the target/);
    expectDisclaimer();

    const blobs: Blob[] = [];
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn((b: Blob) => (blobs.push(b), 'blob:x')), revokeObjectURL: vi.fn() }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    await user.click(screen.getByText(/research export/i));
    await user.type(screen.getByLabelText(/observer note/i), 'synthetic run');
    await user.click(screen.getByRole('button', { name: /download session log/i }));
    expect(click).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: /download pose trace/i })).not.toBeInTheDocument(); // replay: no new trace

    const log = JSON.parse(await blobs[0]!.text());
    expect(SessionLogSchema.safeParse(log).success).toBe(true);
    expect(log).toMatchObject({ exercise: 'kneeExtension', side: 'right', observerNote: 'synthetic run', device: { clock: 'trace' } });
    expect(log.events.map((e: { ruleId?: string }) => e.ruleId).filter(Boolean)).toEqual(['KE-HOLD-DONE', 'KE-RANGE-LOW']);
  });

  it('shows a summary with a note for a set with no repetitions (AC 6)', async () => {
    serveConfig();
    const user = userEvent.setup();
    const trace = kneeTrace({ side: 'left', segments: [...SETTLE, { ms: 2000, flexion: 90 }] });
    at('#/exercises/kneeExtension');
    render(<App deps={deps(async () => openTrace(trace, { speed: Infinity }))} />);
    await user.click(await screen.findByRole('button', { name: /seated knee extension, left leg/i }));
    await user.click(await screen.findByRole('button', { name: /start the camera/i }));
    expect(await screen.findByLabelText('Repetitions completed')).toHaveTextContent('0 /');
    expect(screen.getByRole('list', { name: /to adjust/i })).toHaveTextContent(/no repetitions were counted/i);
  });

  it('says camera access was denied and how to allow it, with no way to start (AC 2)', async () => {
    serveConfig();
    const user = userEvent.setup();
    at('#/exercises/kneeExtension');
    render(<App deps={deps(async () => Promise.reject(new CameraStartError('denied')))} />);
    await user.click(await screen.findByRole('button', { name: /seated knee extension, left leg/i }));
    await user.click(await screen.findByRole('button', { name: /start the camera/i }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/camera access was denied/i);
    expect(alert).toHaveTextContent(/allow/i);
    expect(screen.queryByRole('heading', { name: /get into position/i })).not.toBeInTheDocument();
    expectDisclaimer();

    await user.click(screen.getByRole('button', { name: /back to exercises/i }));
    expect(screen.getByRole('heading', { level: 1, name: /^seated knee extension$/i })).toBeInTheDocument();
  });

  it('replays a pose trace file chosen on the select screen', async () => {
    serveConfig();
    const user = userEvent.setup();
    const trace = kneeTrace({ side: 'left', segments: [...SETTLE, ...extension(5, 3500)] });
    at('#/research');
    render(<App deps={deps(async () => Promise.reject(new Error('camera not used')))} />);
    await user.click(await screen.findByText(/replay a recorded pose trace/i));
    const file = new File([JSON.stringify(trace)], 'trace.json', { type: 'application/json' });
    await user.upload(screen.getByLabelText(/pose trace file/i), file);
    await user.click(await screen.findByRole('button', { name: /replay trace/i }));
    expect(await screen.findByLabelText('Repetitions completed')).toHaveTextContent('1 /');
  });

  it('rejects a trace recorded with the "lite" model (SPEC R-F1)', async () => {
    serveConfig();
    const user = userEvent.setup();
    at('#/research');
    render(<App />);
    const trace = { ...kneeTrace({ side: 'left', segments: [...SETTLE] }), model: { variant: 'lite', delegate: 'GPU' } };
    await user.click(await screen.findByText(/replay a recorded pose trace/i));
    await user.upload(screen.getByLabelText(/pose trace file/i), new File([JSON.stringify(trace)], 'lite.json', { type: 'application/json' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/"full" model only/);
    expect(screen.getByRole('button', { name: /replay trace/i })).toBeDisabled();
  });

  it('rejects a file that is not a pose trace', async () => {
    serveConfig();
    const user = userEvent.setup();
    at('#/research');
    render(<App />);
    await user.click(await screen.findByText(/replay a recorded pose trace/i));
    await user.upload(screen.getByLabelText(/pose trace file/i), new File(['{"schemaVersion": 1}'], 'x.json', { type: 'application/json' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/not a pose trace/i);
    expect(screen.getByRole('button', { name: /replay trace/i })).toBeDisabled();
  });
});
