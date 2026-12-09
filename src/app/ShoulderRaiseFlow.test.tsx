// Component tests of the M3 flow on trace-driven sources (PLANS.md §8 M3): the shoulder-raise set from
// choosing an arm through calibration to the summary, with the elevation readout (AC 12), the counter
// per raise (AC 5, AC 12), the lean cue (AC 13), tracking loss (AC 16), the summary (AC 6) and log
// export (AC 20), with the disclaimer on every screen (AC 7).

import { readFileSync } from 'node:fs';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { manualSource, type ManualSource, at } from '../../test/fakes';
import { raise, shoulderRaiseTrace, SR_SETTLE, type SrSegment } from '../../fixtures/synthetic/shoulderRaiseTrace';
import { logInvariantProblems } from '../core/log/invariants';
import { SessionLogSchema } from '../core/log/schema';
import type { PoseFrame } from '../core/pose';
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

/**
 * Pushes frames one at a time with the wall clock following the frame clock, so the live store's
 * 100 ms readout throttle behaves as it does with a camera and the elevation readout can be checked.
 */
function feeder(src: ManualSource, side: 'left' | 'right') {
  let lastT = 0;
  let wall = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => wall);
  return (segments: SrSegment[]) => {
    const frames = shoulderRaiseTrace({ side, segments, seed: Math.round(lastT) + 1 }).frames.map((f): PoseFrame => ({ ...f, t: f.t + lastT + 1 }));
    act(() => {
      for (const f of frames) {
        wall = f.t;
        src.pushAll([f]);
      }
    });
    lastT = frames.at(-1)!.t;
  };
}

describe('shoulder raise set in the app', () => {
  it('walks calibration, countdown and the set, with the elevation readout, counter and lean cue', async () => {
    serveConfig();
    const user = userEvent.setup();
    const src = manualSource();
    at('#/exercises/shoulderRaise');
    render(<App deps={deps(async () => src)} />);

    await user.click(await screen.findByRole('button', { name: /shoulder raise, right arm/i }));
    await user.click(await screen.findByRole('button', { name: /start the camera/i }));
    const feed = feeder(src, 'right');
    feed([{ ms: 1200, elevation: 5 }]); // framing passes and calibration starts by itself (AC 30)

    expect(screen.getByRole('heading', { name: /hold still/i })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/both arms relaxed at your sides/i);
    expectDisclaimer();
    feed([{ ms: 2200, elevation: 5 }]);
    expect(screen.getByRole('heading', { name: /get ready/i })).toBeInTheDocument();
    feed([{ ms: 3100, elevation: 5 }]);

    // Active: the elevation readout follows the arm (AC 12), and reaching the target counts one.
    expect(screen.getByLabelText('Repetitions')).toHaveTextContent('0');
    expect(screen.getByText(`${config.exercises.shoulderRaise.targetElevationDeg}° from your side`)).toBeInTheDocument();
    const readout = () => Number(screen.getByLabelText('Arm elevation').textContent!.replace('°', ''));
    feed([{ ms: 300, from: 5, to: 27 }]);
    const early = readout();
    feed([{ ms: 300, from: 27, to: 50 }]);
    expect(readout()).toBeGreaterThan(early); // updates while the arm moves
    feed([{ ms: 300, elevation: 50 }]);
    expect(Math.abs(readout() - 50)).toBeLessThanOrEqual(3);
    feed([{ ms: 600, from: 50, to: 95 }, { ms: 200, elevation: 95 }]);
    expect(Number(screen.getByLabelText('Arm elevation').textContent!.replace('°', ''))).toBeGreaterThan(90);
    expect(screen.getByLabelText('Repetitions')).toHaveTextContent('1');
    expect(screen.getByLabelText('Feedback')).toHaveTextContent(/good height/i);
    feed([{ ms: 1200, from: 95, to: 5 }, { ms: 800, elevation: 5 }]);
    expect(screen.getByLabelText('Repetitions')).toHaveTextContent('1'); // lowering does not count again

    // Leaning sideways beyond tolerance during a raise shows the lean cue (AC 13).
    feed([{ ms: 1200, from: 5, to: 95, lean: 15 }, { ms: 600, elevation: 95, lean: 15 }]);
    expect(screen.getByLabelText('Repetitions')).toHaveTextContent('2');
    expect(screen.getByLabelText('Feedback')).toHaveTextContent(/keep your body upright/i);

    // Covering the camera clears the cue and pauses the set (AC 16).
    feed([{ ms: 100, noPose: true }]);
    expect(screen.getByLabelText('Feedback').textContent?.trim()).toBe('');
    expect(screen.getByLabelText('Arm elevation')).toHaveTextContent('–');
    feed([{ ms: 500, noPose: true }]);
    expect(screen.getByRole('alert')).toHaveTextContent(/can't see you well/i);
    expectDisclaimer();

    await user.click(screen.getByRole('button', { name: /end set/i }));
    expect(screen.getByRole('heading', { name: /set summary/i })).toBeInTheDocument();
    expect(screen.getByText('Shoulder raise, right arm')).toBeInTheDocument();
    expect(screen.getByLabelText('Repetitions completed')).toHaveTextContent(`2 / ${config.exercises.shoulderRaise.reps}`);
    expect(screen.getByRole('list', { name: /to adjust/i })).toHaveTextContent(/upper body tilted to the side/);
    expectDisclaimer();
  });

  it('shows the best elevation in the summary and exports a valid log with the arm (AC 6, 20)', async () => {
    serveConfig();
    const user = userEvent.setup();
    const trace = shoulderRaiseTrace({ side: 'left', segments: [...SR_SETTLE, ...raise(100), ...raise(60), ...raise(95)] });
    at('#/exercises/shoulderRaise');
    render(<App deps={deps(async () => openTrace(trace, { speed: Infinity }))} />);
    await user.click(await screen.findByRole('button', { name: /shoulder raise, left arm/i }));
    await user.click(await screen.findByRole('button', { name: /start the camera/i }));

    expect(await screen.findByRole('heading', { name: /set summary/i })).toBeInTheDocument();
    expect(screen.getByLabelText('Repetitions completed')).toHaveTextContent('2 /');
    expect(screen.getByLabelText('Best elevation')).toHaveTextContent(/^\d+° from your side \(target 90°\)$/);
    expect(screen.getByLabelText('Peak per raise').textContent).toMatch(/^\d+°, \d+°, \d+°$/);
    expect(screen.queryByLabelText('Best knee angle')).not.toBeInTheDocument();
    expect(screen.getByRole('list', { name: /to adjust/i })).toHaveTextContent(/1 raise stopped short of the target height/);
    expectDisclaimer();

    const blobs: Blob[] = [];
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn((b: Blob) => (blobs.push(b), 'blob:x')), revokeObjectURL: vi.fn() }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.download).toMatch(/^session-shoulder-raise-left-.*\.json$/);
    });
    await user.click(screen.getByText(/research export/i));
    await user.click(screen.getByRole('button', { name: /download session log/i }));
    expect(click).toHaveBeenCalledTimes(1);
    const log = JSON.parse(await blobs[0]!.text());
    const parsed = SessionLogSchema.safeParse(log);
    expect(parsed.success).toBe(true);
    expect(logInvariantProblems(parsed.data!)).toEqual([]);
    expect(log).toMatchObject({ exercise: 'shoulderRaise', side: 'left' });
  });

  it('replays a shoulder-raise pose trace chosen on the select screen, with the arm', async () => {
    serveConfig();
    const user = userEvent.setup();
    const trace = shoulderRaiseTrace({ side: 'right', segments: [...SR_SETTLE, ...raise(95)] });
    at('#/research');
    render(<App deps={deps(async () => Promise.reject(new Error('camera not used')))} />);
    await user.click(await screen.findByText(/replay a recorded pose trace/i));
    await user.upload(screen.getByLabelText(/pose trace file/i), new File([JSON.stringify(trace)], 'sr.json', { type: 'application/json' }));
    await user.selectOptions(screen.getByLabelText(/^exercise$/i), 'shoulderRaise');
    await user.selectOptions(screen.getByLabelText(/^arm$/i), 'right');
    await user.click(await screen.findByRole('button', { name: /replay trace/i }));
    expect(await screen.findByLabelText('Repetitions completed')).toHaveTextContent('1 /');
    expect(screen.getByText('Shoulder raise, right arm')).toBeInTheDocument();
  });
});
