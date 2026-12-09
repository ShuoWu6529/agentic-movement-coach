// Routines in the app (SPEC R-W3–R-W5, R-W9, R-W10, AC 43–45, 50, 52): a routine runs its sets in order
// with rests between them, shows a set's guide only when the camera must move, can skip sets or end,
// writes one valid log per set with its routine block, keeps each set's video until the patient
// leaves the summary; routines are built, saved on this computer, exported and imported.

import { readFileSync } from 'node:fs';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { extension, kneeTrace, SETTLE, type Segment } from '../../fixtures/synthetic/kneeTrace';
import { raise, shoulderRaiseTrace, SR_SETTLE } from '../../fixtures/synthetic/shoulderRaiseTrace';
import { cycle, sitToStandTrace, STS_SETTLE } from '../../fixtures/synthetic/sitToStandTrace';
import { at, FakeMediaRecorder, FakeSpeechSynthesis, fakeStream, FakeUtterance, fakeVoice, manualSource, type ManualSource } from '../../test/fakes';
import { logInvariantProblems } from '../core/log/invariants';
import { SessionLogSchema, type SessionLog } from '../core/log/schema';
import type { PoseFrame } from '../core/pose';
import type { PoseTrace } from '../core/trace/schema';
import { openTrace } from '../pose/traceSource';
import { App } from './App';
import type { AppDeps } from './deps';
import { ROUTINES_KEY } from './storage/routines';

const fileText = readFileSync('public/config/targets.json', 'utf8');
const file = JSON.parse(fileText);
const serve = (text = fileText) => vi.stubGlobal('fetch', vi.fn(async () => new Response(text, { status: 200 })));
const h1 = () => screen.getByRole('heading', { level: 1 });

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** One trace per set, in order, played at once as the camera would. */
function traces(...list: PoseTrace[]): AppDeps & { opened: () => number } {
  let n = 0;
  return {
    openCamera: async () => openTrace(list[n++]!, { speed: Infinity }),
    openTrace: (t) => openTrace(t, { speed: Infinity }),
    opened: () => n,
  };
}

const kneeSet = (side: 'left' | 'right', holds = 1) =>
  kneeTrace({ side, segments: [...SETTLE, ...Array.from({ length: holds }, () => extension(5, 3500)).flat(), { ms: 1500, flexion: 90 }] });
const stsSet = () => sitToStandTrace({ segments: [...STS_SETTLE, ...cycle(), ...cycle()] });
const shoulderSet = (side: 'left' | 'right') => shoulderRaiseTrace({ side, segments: [...SR_SETTLE, ...raise(95), ...raise(95)] });

/** Captures downloads: each file's name and contents. */
function captureDownloads() {
  const files: Array<{ name: string; blob: Blob }> = [];
  let pending: Blob | null = null;
  URL.createObjectURL = vi.fn((b: Blob) => ((pending = b), `blob:file-${files.length}`));
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    if (pending) files.push({ name: this.download, blob: pending });
    pending = null;
  });
  return files;
}

async function startRoutine(user: UserEvent, id: string) {
  at(`#/routines/${id}`);
  await screen.findByRole('heading', { level: 1 });
  await user.click(await screen.findByRole('button', { name: 'Start routine' }));
}

describe('running a routine (AC 44)', () => {
  it('runs Knees and standing: guide before each change of set-up, a rest between sets, and one valid log per set with its routine block', async () => {
    serve();
    const user = userEvent.setup();
    const deps = traces(kneeSet('left', 2), kneeSet('right'), stsSet());
    at('#/routines/knees-and-standing');
    render(<App deps={deps} />);
    await user.click(await screen.findByRole('button', { name: 'Start routine' }));

    // Set 1: its guide first, then the camera.
    expect(h1()).toHaveTextContent('How to set up: Seated knee extension, left leg');
    expect(window.location.hash).toBe('#/run/routine?from=%2Froutines%2Fknees-and-standing');
    expect(document.title).toBe('Knees and standing · Movement Coach');
    await user.click(screen.getByRole('button', { name: /start the camera/i }));

    // Rest: how the set went, the timer, and the next set, which needs the camera moved.
    expect(await screen.findByRole('heading', { level: 1, name: 'Rest' })).toBeInTheDocument();
    expect(screen.getByText(/set 1 of 3 done/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Repetitions completed')).toHaveTextContent(`2 of ${file.exercises.kneeExtension.reps} repetitions`);
    expect(screen.getByRole('timer', { name: 'Rest time left' })).toHaveTextContent('60 s');
    expect(screen.getByRole('heading', { name: 'Next: Seated knee extension, right leg' })).toBeInTheDocument();
    expect(screen.getByText(/where to put the camera and the chair/i)).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument();
    expect(screen.getByRole('note', { name: /disclaimer/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Start the next set now' }));
    expect(h1()).toHaveTextContent('How to set up: Seated knee extension, right leg');
    await user.click(screen.getByRole('button', { name: /start the camera/i }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Rest' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Next: Sit-to-stand' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Start the next set now' }));
    expect(h1()).toHaveTextContent('How to set up: Sit-to-stand');
    await user.click(screen.getByRole('button', { name: /start the camera/i }));

    // The routine summary lists every set.
    expect(await screen.findByRole('heading', { level: 1, name: 'Routine summary' })).toBeInTheDocument();
    expect(screen.getByText('3 of 3 sets done.')).toBeInTheDocument();
    const sets = within(screen.getByRole('list', { name: 'Sets' })).getAllByRole('listitem').filter((li) => li.parentElement?.getAttribute('aria-label') === 'Sets');
    expect(sets.map((li) => li.querySelector('h2')?.textContent)).toEqual([
      '1. Seated knee extension, left leg',
      '2. Seated knee extension, right leg',
      '3. Sit-to-stand',
    ]);
    expect(sets.every((li) => /Done/.test(li.textContent ?? ''))).toBe(true);
    expect(deps.opened()).toBe(3);

    const files = captureDownloads();
    for (let i = 1; i <= 3; i++) {
      await user.click(within(sets[i - 1]!).getByText('Research export'));
      await user.click(screen.getByRole('button', { name: `Download session log of set ${i}` }));
    }
    const logs = await Promise.all(files.map(async (f) => JSON.parse(await f.blob.text()) as SessionLog));
    expect(files.map((f) => f.name)).toEqual([
      expect.stringMatching(/^session-knee-extension-left-.*-set1\.json$/),
      expect.stringMatching(/^session-knee-extension-right-.*-set2\.json$/),
      expect.stringMatching(/^session-sit-to-stand-.*-set3\.json$/),
    ]);
    logs.forEach((log, i) => {
      expect(SessionLogSchema.safeParse(log).success).toBe(true);
      expect(logInvariantProblems(log)).toEqual([]);
      expect(log.schemaVersion).toBe(4);
      expect(log.routine).toEqual({ name: 'Knees and standing', index: i + 1, count: 3 });
    });
    expect(logs.map((l) => l.exercise)).toEqual(['kneeExtension', 'kneeExtension', 'sitToStand']);

    // Leaving returns to the routine's page.
    await user.click(screen.getByRole('button', { name: 'Back to the routine' }));
    expect(h1()).toHaveTextContent('Knees and standing');
    expect(window.location.hash).toBe('#/routines/knees-and-standing');
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
  });

  it('goes straight to the camera when the set-up stays the same (Shoulders: left arm, then right)', async () => {
    serve();
    const user = userEvent.setup();
    render(<App deps={traces(shoulderSet('left'), shoulderSet('right'))} />);
    await startRoutine(user, 'shoulders');
    await user.click(screen.getByRole('button', { name: /start the camera/i }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Rest' })).toBeInTheDocument();
    expect(screen.getByText(/the camera stays where it is/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Start the next set now' }));
    expect(screen.queryByRole('heading', { name: /how to set up/i })).not.toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 1, name: 'Routine summary' })).toBeInTheDocument();
  });

  it('starts the next set by itself when the rest ends', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    serve();
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const deps = traces(shoulderSet('left'), shoulderSet('right'));
    render(<App deps={deps} />);
    await startRoutine(user, 'shoulders');
    await user.click(screen.getByRole('button', { name: /start the camera/i }));
    await screen.findByRole('heading', { level: 1, name: 'Rest' });
    await act(async () => vi.advanceTimersByTime(15_000));
    expect(screen.getByRole('timer')).toHaveTextContent('15 s');
    expect(deps.opened()).toBe(1);
    await act(async () => vi.advanceTimersByTime(15_500));
    await waitFor(() => expect(deps.opened()).toBe(2));
    expect(await screen.findByRole('heading', { level: 1, name: 'Routine summary' })).toBeInTheDocument();
  });

  it('skips a set from its guide, skips the next set, and ends the routine early', async () => {
    serve();
    const user = userEvent.setup();
    render(<App deps={traces(kneeSet('left'))} />);
    await startRoutine(user, 'all-three');
    // Skip on the first set's guide: no rest is needed.
    await user.click(screen.getByRole('button', { name: 'Skip this set' }));
    expect(h1()).toHaveTextContent('Set skipped');
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Next: Seated knee extension, right leg' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Skip the next set' }));
    expect(screen.getByRole('heading', { name: 'Next: Sit-to-stand' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'End the routine' }));
    expect(h1()).toHaveTextContent('Routine summary');
    expect(screen.getByText('0 of 5 sets done.')).toBeInTheDocument();
    expect(screen.getAllByText('Skipped')).toHaveLength(5);
  });

  it('uses the targets set in Therapist settings for every set (AC 43)', async () => {
    serve();
    const user = userEvent.setup();
    at('#/routines/shoulders');
    render(<App deps={traces(shoulderSet('left'), shoulderSet('right'))} />);
    await screen.findByRole('heading', { level: 1, name: 'Shoulders' });
    await user.click(screen.getByRole('link', { name: /therapist settings/i }));
    const reps = within(screen.getByRole('group', { name: 'Shoulder raise' })).getByLabelText('Repetitions per set');
    await user.clear(reps);
    await user.type(reps, '2');
    await user.click(screen.getByRole('button', { name: /use these settings/i }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/using settings changed on the settings page/i));
    expect(h1()).toHaveTextContent('Shoulders');
    expect(screen.getAllByText('2 repetitions per set')).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: 'Start routine' }));
    await user.click(screen.getByRole('button', { name: /start the camera/i }));
    await screen.findByRole('heading', { level: 1, name: 'Rest' });
    expect(screen.getByLabelText('Repetitions completed')).toHaveTextContent('2 of 2 repetitions');
    await user.click(screen.getByRole('button', { name: 'Start the next set now' }));
    await screen.findByRole('heading', { level: 1, name: 'Routine summary' });
    expect(screen.getByRole('list', { name: 'Sets' })).toHaveTextContent('2 of 2 repetitions');
  });
});

describe('spoken prompts in a routine (R-V10, R-W4)', () => {
  it('says the rest and the next set when spoken cues are chosen, and nothing when they are not', async () => {
    for (const speak of [true, false]) {
      const synth = new FakeSpeechSynthesis([fakeVoice('en-US', true, 'On-device voice')]);
      vi.stubGlobal('speechSynthesis', synth);
      vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
      serve();
      const user = userEvent.setup();
      at('#/routines/shoulders');
      const view = render(<App deps={traces(shoulderSet('left'), shoulderSet('right'))} />);
      if (speak) await user.click(await screen.findByRole('checkbox', { name: /speak cues aloud/i }));
      await user.click(await screen.findByRole('button', { name: 'Start routine' }));
      await user.click(screen.getByRole('button', { name: /start the camera/i }));
      await screen.findByRole('heading', { level: 1, name: 'Rest' });
      const said = synth.log.flatMap((e) => (e.op === 'speak' ? [e.text] : []));
      if (speak) {
        expect(said).toContain('Rest. Next: Shoulder raise, right arm.');
        expect(synth.log.filter((e) => e.op === 'speak').every((e) => (e as { voice: { name: string } }).voice.name === 'On-device voice')).toBe(true);
      } else {
        expect(said).toEqual([]);
      }
      view.unmount();
      vi.unstubAllGlobals();
    }
  });
});

describe('recording in a routine (R-V6, R-W4)', () => {
  /** A camera-like source with a stream and a clock, fed by hand. */
  function camera(side: 'left' | 'right'): { src: ManualSource; feed: (s: Segment[]) => Promise<void> } {
    const src = manualSource();
    let lastT = 0;
    src.stream = fakeStream();
    src.now = () => lastT;
    const feed = async (segments: Segment[]) => {
      const frames = kneeTrace({ side, segments, seed: Math.round(lastT) + 1 }).frames.map((f): PoseFrame => ({ ...f, t: f.t + lastT + 1 }));
      act(() => {
        for (const f of frames) {
          lastT = f.t;
          src.push(f);
        }
      });
      await act(async () => {});
    };
    return { src, feed };
  }

  it('keeps each set’s video until the patient leaves the summary, and lets one be reviewed or deleted first', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    serve();
    vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
    FakeMediaRecorder.reset();
    let n = 0;
    const revoked: string[] = [];
    URL.createObjectURL = vi.fn((b: Blob) => (b.type.startsWith('video/') ? `blob:video-${++n}` : 'blob:file'));
    URL.revokeObjectURL = vi.fn((u: string) => void (u.startsWith('blob:video-') && revoked.push(u)));
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async () => {});
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});

    const cams = [camera('left'), camera('right')];
    let opened = 0;
    const user = userEvent.setup();
    at('#/routines/seated-knees');
    render(<App deps={{ openCamera: async () => cams[opened++]!.src, openTrace: (t) => openTrace(t, { speed: Infinity }) }} />);
    await user.click(await screen.findByRole('checkbox', { name: /record video for review/i }));
    await user.click(screen.getByRole('button', { name: 'Start routine' }));
    for (const cam of cams) {
      await user.click(await screen.findByRole('button', { name: /start the camera/i }));
      await screen.findByRole('heading', { name: /get into position/i });
      await cam.feed([{ ms: 1200, flexion: 90 }, { ms: 2300, flexion: 90 }, { ms: 3100, flexion: 90 }]);
      FakeMediaRecorder.instances.at(-1)!.emit();
      await cam.feed([...extension(5, 3500)]);
      await user.keyboard('{Escape}');
      await act(async () => {});
      if (cam === cams[0]) {
        await screen.findByRole('heading', { level: 1, name: 'Rest' });
        expect(revoked).toEqual([]); // the first set's video is kept through the rest and the next set
        await user.click(screen.getByRole('button', { name: 'Start the next set now' }));
      }
    }
    expect(await screen.findByRole('heading', { level: 1, name: 'Routine summary' })).toBeInTheDocument();
    expect(revoked).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Review the video of set 1' }));
    expect(h1()).toHaveTextContent('Review your set');
    await user.click(screen.getByRole('button', { name: /back to the summary/i }));
    expect(h1()).toHaveTextContent('Routine summary');

    await user.click(screen.getByRole('button', { name: 'Delete the video of set 2' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete video' }));
    expect(revoked).toEqual(['blob:video-2']);
    expect(screen.queryByRole('button', { name: 'Review the video of set 2' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Back to the routine' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete videos and leave' }));
    expect(revoked).toEqual(['blob:video-2', 'blob:video-1']);
    expect(h1()).toHaveTextContent('Seated knees');
  });
});

describe('building routines (AC 45, 50)', () => {
  it('creates, reorders and saves a routine that is still there after a reload, and starts it', async () => {
    serve();
    const user = userEvent.setup();
    at('#/routines');
    const first = render(<App deps={traces(stsSet())} />);
    await user.click(await screen.findByRole('link', { name: 'Create a routine' }));
    expect(h1()).toHaveTextContent('Create a routine');
    await user.click(screen.getByRole('button', { name: 'Save routine' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/give the routine a name/i);
    expect(screen.getByRole('alert')).toHaveTextContent(/add at least one set/i);

    await user.type(screen.getByLabelText('Name'), 'My morning');
    await user.selectOptions(screen.getByLabelText('Set to add'), 'shoulderRaise:right');
    await user.click(screen.getByRole('button', { name: 'Add set' }));
    await user.selectOptions(screen.getByLabelText('Set to add'), 'sitToStand:');
    await user.click(screen.getByRole('button', { name: 'Add set' }));
    await user.click(screen.getByRole('button', { name: 'Move set 2, Sit-to-stand, up' }));
    await user.selectOptions(screen.getByLabelText('Rest between sets'), '90');
    await user.click(screen.getByRole('button', { name: 'Save routine' }));

    expect(h1()).toHaveTextContent('My morning');
    const id = window.location.hash.replace('#/routines/', '');
    expect(id).toMatch(/^my-/);
    const stored = JSON.parse(localStorage.getItem(ROUTINES_KEY)!);
    expect(stored).toEqual({ schemaVersion: 1, items: [{ id, name: 'My morning', sets: [{ exercise: 'sitToStand', side: null }, { exercise: 'shoulderRaise', side: 'right' }], restSeconds: 90 }] });
    // Nothing but the routines key is stored (R-W9).
    expect(Object.keys(localStorage)).toEqual([ROUTINES_KEY]);

    first.unmount();
    serve();
    at(`#/routines/${id}`);
    render(<App deps={traces(stsSet())} />);
    expect(await screen.findByRole('heading', { level: 1, name: 'My morning' })).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: /sets, in order/i })).getAllByRole('listitem').map((li) => li.firstChild?.firstChild?.textContent)).toEqual([
      'Sit-to-stand',
      'Shoulder raise, right arm',
    ]);
    await user.click(screen.getByRole('link', { name: 'Home' }));
    expect(await screen.findByRole('heading', { name: 'Your routines' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open My morning' })).toBeInTheDocument();
  });

  it('duplicates a ready-made routine, edits the copy, and deletes it', async () => {
    serve();
    const user = userEvent.setup();
    at('#/routines/shoulders');
    render(<App deps={traces()} />);
    await screen.findByRole('heading', { level: 1, name: 'Shoulders' });
    expect(screen.queryByRole('link', { name: 'Edit' })).not.toBeInTheDocument(); // ready-made: duplicate only
    await user.click(screen.getByRole('button', { name: 'Duplicate' }));
    expect(h1()).toHaveTextContent('Edit Copy of Shoulders');
    await user.click(screen.getByRole('button', { name: 'Remove set 1, Shoulder raise, left arm' }));
    await user.clear(screen.getByLabelText('Name'));
    await user.type(screen.getByLabelText('Name'), 'Right arm only');
    await user.click(screen.getByRole('button', { name: 'Save routine' }));
    expect(h1()).toHaveTextContent('Right arm only');
    expect(JSON.parse(localStorage.getItem(ROUTINES_KEY)!).items).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete routine' }));
    expect(h1()).toHaveTextContent('Routines');
    expect(JSON.parse(localStorage.getItem(ROUTINES_KEY)!).items).toEqual([]);
    expect(screen.queryByRole('heading', { name: 'Your routines' })).not.toBeInTheDocument();
  });

  it('exports a routine that imports back identical, and refuses an invalid file without changing anything', async () => {
    serve();
    const user = userEvent.setup();
    const files = captureDownloads();
    at('#/routines/knees-and-standing');
    render(<App deps={traces()} />);
    await user.click(await screen.findByRole('button', { name: 'Export' }));
    expect(files[0]!.name).toBe('routine-knees-and-standing.json');
    const exported = await files[0]!.blob.text();

    await user.click(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Routines' }));
    await user.upload(await screen.findByLabelText('Import a routine file'), new File(['{"format": "x"}'], 'bad.json', { type: 'application/json' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/bad\.json was not imported/);
    expect(localStorage.getItem(ROUTINES_KEY)).toBeNull();

    await user.upload(screen.getByLabelText('Import a routine file'), new File([exported], 'routine.json', { type: 'application/json' }));
    await screen.findByRole('heading', { level: 1, name: 'Knees and standing' });
    // The same routine, saved as a new one: its own id, and no ready-made description.
    const saved = JSON.parse(localStorage.getItem(ROUTINES_KEY)!).items[0];
    const original = JSON.parse(exported).routine;
    expect(saved).toEqual({ id: expect.stringMatching(/^my-/), name: original.name, sets: original.sets, restSeconds: original.restSeconds });
  });

  it('shows saved data that cannot be read as an error, and Delete all empties it (AC 50)', async () => {
    localStorage.setItem(ROUTINES_KEY, JSON.stringify({ schemaVersion: 1, items: [{ id: 'my-x', name: '', sets: [], restSeconds: 30 }] }));
    serve();
    const user = userEvent.setup();
    render(<App deps={traces()} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('1 saved routine cannot be read.');
    await user.click(screen.getByRole('link', { name: 'See what is saved on this computer' }));
    expect(h1()).toHaveTextContent('Saved on this computer');
    expect(screen.getByText('A routine that cannot be read')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Delete all' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete all' }));
    expect(localStorage.getItem(ROUTINES_KEY)).toBeNull();
    expect(screen.getByText(/no routines are saved/i)).toBeInTheDocument();
  });
});
