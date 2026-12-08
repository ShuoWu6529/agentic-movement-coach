// Component tests of the settings form (PLANS.md §8 M4): out-of-range and cross-field errors shown at
// the named field, with no way to start (AC 15); an edited value changes behaviour on a trace, and a
// config exported from the form loads back with the same values (AC 14); disclaimer shown (AC 7).

import { readFileSync } from 'node:fs';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { extension, kneeTrace, SETTLE } from '../../fixtures/synthetic/kneeTrace';
import { configHash } from '../core/config/hash';
import { parseConfigText } from '../core/config/load';
import { SessionLogSchema } from '../core/log/schema';
import { openTrace } from '../pose/traceSource';
import { at } from '../../test/fakes';
import { App } from './App';
import type { AppDeps } from './deps';

const fileText = readFileSync('public/config/targets.json', 'utf8');
const fileConfig = JSON.parse(fileText);
const EXERCISE_BUTTONS = [/seated knee extension, left leg/i, /sit-to-stand/i, /shoulder raise, right arm/i];

function serveConfig() {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(fileText, { status: 200 })));
}

const noCamera: AppDeps = {
  openCamera: async () => Promise.reject(new Error('camera not used')),
  openTrace: (t) => openTrace(t, { speed: Infinity }),
};

/** Captures what the app hands to the browser as a download. */
function captureDownloads() {
  const blobs: Blob[] = [];
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn((b: Blob) => (blobs.push(b), 'blob:x')), revokeObjectURL: vi.fn() }));
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  return { blobs, click };
}

async function openSettings(user: UserEvent) {
  await user.click(await screen.findByRole('link', { name: /therapist settings/i }));
  expect(screen.getByRole('heading', { name: /therapist settings/i })).toBeInTheDocument();
}

const section = (name: string) => within(screen.getByRole('group', { name }));

async function setValue(user: UserEvent, input: HTMLElement, value: string) {
  await user.clear(input);
  if (value) await user.type(input, value);
}

function expectNoWayToStart() {
  expect(screen.getByRole('button', { name: /use these settings/i })).toBeDisabled();
  for (const name of EXERCISE_BUTTONS) expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /start set/i })).not.toBeInTheDocument();
}

describe('settings form', () => {
  it('names an out-of-range value at its field and in the summary, and cannot be applied (AC 15, AC 7)', async () => {
    serveConfig();
    const user = userEvent.setup();
    render(<App deps={noCamera} />);
    await openSettings(user);
    expect(screen.getByRole('note', { name: /disclaimer/i })).toHaveTextContent(/not clinically validated/i);

    await user.click(screen.getByText(/tracking, timing and cues/i));
    const visibility = section('Tracking reliability').getByLabelText('Minimum joint visibility');
    expect(visibility).toHaveValue('0.5');
    expect(visibility).toHaveAccessibleDescription('0–1 · tracking.minVisibility');
    await setValue(user, visibility, '1.5');

    expect(visibility).toHaveAttribute('aria-invalid', 'true');
    expect(visibility).toHaveAccessibleDescription('0–1 · tracking.minVisibility Must be 0–1');
    const summary = screen.getByRole('alert', { name: /settings problems/i });
    expect(summary).toHaveTextContent('Minimum joint visibility');
    expect(summary).toHaveTextContent('tracking.minVisibility');
    expect(summary).toHaveTextContent(/no set can start/i);
    expectNoWayToStart();
    expect(screen.getByRole('button', { name: /export json/i })).toBeDisabled();

    // Cancel discards the edit: the set uses the file's values, and nothing says otherwise.
    await user.click(screen.getByRole('button', { name: /cancel/i }));
    // Back on the page that opened the settings (Home), which offers every exercise again.
    expect(screen.getByRole('heading', { level: 1, name: /start a session/i })).toBeInTheDocument();
    for (const name of [/open seated knee extension/i, /open sit-to-stand/i, /open shoulder raise/i]) expect(screen.getByRole('link', { name })).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    await openSettings(user);
    expect(screen.getByLabelText('Minimum joint visibility')).toHaveValue('0.5');
  });

  it('names a cross-field conflict, a blank value and a fraction in a whole-number field at their fields (AC 15)', async () => {
    serveConfig();
    const user = userEvent.setup();
    render(<App deps={noCamera} />);
    await openSettings(user);
    const knee = section('Seated knee extension');

    const start = knee.getByLabelText('An attempt starts below this knee angle');
    await setValue(user, start, '12'); // inside target 10° + tolerance 5°
    expect(start).toHaveAttribute('aria-invalid', 'true');
    // The neighbouring values are named by their labels, as on the form, not by their config keys.
    expect(start).toHaveAccessibleDescription(/must be greater than “Target knee angle \(at most, from straight\)” \+ “Tolerance around the target angle”/i);
    expect(start).not.toHaveAccessibleDescription(/targetFlexionAtMostDeg/);

    const hold = knee.getByLabelText('Hold time');
    await setValue(user, hold, '');
    expect(hold).toHaveAccessibleDescription(/enter a number/i);

    const reps = section('Shoulder raise').getByLabelText('Repetitions per set');
    await setValue(user, reps, '2.5');
    expect(reps).toHaveAccessibleDescription(/must be a whole number/i);

    const riseFrom = section('Sit-to-stand').getByLabelText('Rise time, from');
    await setValue(user, riseFrom, '4000'); // above the upper bound, 3000
    expect(riseFrom).toHaveAttribute('aria-invalid', 'true');
    expect(section('Sit-to-stand').getByLabelText('Rise time, to')).toHaveAccessibleDescription(/lower bound must not exceed upper bound/i);

    const summary = screen.getByRole('alert', { name: /settings problems/i });
    expect(summary).toHaveTextContent(/3 values need fixing/);
    for (const path of ['exercises.kneeExtension.holdSeconds', 'exercises.shoulderRaise.reps', 'exercises.sitToStand.riseMs']) {
      expect(summary).toHaveTextContent(path);
    }
    // The schema runs an exercise's cross-field check only once each of its values is valid, so the
    // start-angle conflict is back as soon as the hold time is a number again. The form stays blocked throughout.
    expect(start).not.toHaveAttribute('aria-invalid');
    expectNoWayToStart();
    await setValue(user, hold, '3');
    expect(start).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert', { name: /settings problems/i })).toHaveTextContent('exercises.kneeExtension.startFlexionDeg');
    expectNoWayToStart();

    // Fixing every value clears the problems and allows the settings to be used.
    await setValue(user, start, '70');
    await setValue(user, reps, '10');
    await setValue(user, riseFrom, '1000');
    expect(screen.queryByRole('alert', { name: /settings problems/i })).not.toBeInTheDocument();
    expect(start).not.toHaveAttribute('aria-invalid');
    expect(screen.getByRole('button', { name: /use these settings/i })).toBeEnabled();
  });

  it('changes behaviour on a trace: shorter hold and fewer reps end the set at 2 of 2 (AC 14)', async () => {
    // Two 2-second holds at the target, then rest. With the file's 3 s hold neither counts.
    const trace = kneeTrace({ side: 'left', segments: [...SETTLE, ...extension(5, 2000), ...extension(5, 2000), { ms: 1500, flexion: 90 }] });
    const replay: AppDeps = { openCamera: async () => openTrace(trace, { speed: Infinity }), openTrace: noCamera.openTrace };

    serveConfig();
    const user = userEvent.setup();
    at('#/exercises/kneeExtension');
    const first = render(<App deps={replay} />);
    await user.click(await screen.findByRole('button', { name: /seated knee extension, left leg/i }));
    await user.click(await screen.findByRole('button', { name: /start the camera/i }));
    expect(await screen.findByLabelText('Repetitions completed')).toHaveTextContent(`0 / ${fileConfig.exercises.kneeExtension.reps}`);
    first.unmount();

    serveConfig();
    at('#/exercises/kneeExtension');
    render(<App deps={replay} />);
    await openSettings(user);
    const knee = section('Seated knee extension');
    await setValue(user, knee.getByLabelText('Hold time'), '1.5');
    await setValue(user, knee.getByLabelText('Repetitions per set'), '2');
    await user.click(screen.getByRole('button', { name: /use these settings/i }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/using settings changed on the settings page/i));

    await user.click(screen.getByRole('button', { name: /seated knee extension, left leg/i }));
    await user.click(await screen.findByRole('button', { name: /start the camera/i }));
    expect(await screen.findByLabelText('Repetitions completed')).toHaveTextContent('2 / 2');

    // The session log records the config the set actually used, with its own hash.
    const { blobs } = captureDownloads();
    await user.click(screen.getByText(/research export/i));
    await user.click(screen.getByRole('button', { name: /download session log/i }));
    const log = JSON.parse(await blobs[0]!.text());
    expect(SessionLogSchema.safeParse(log).success).toBe(true);
    expect(log.config.value.exercises.kneeExtension).toMatchObject({ holdSeconds: 1.5, reps: 2 });
    expect(log.config.hash).toBe(await configHash(log.config.value));
    expect(log.config.hash).not.toBe(await configHash(fileConfig));

    // Back on the list the edited values are still in use until reload.
    await user.click(screen.getByRole('button', { name: /back to exercises/i }));
    expect(screen.getByRole('status')).toHaveTextContent(/using settings changed/i);
  });

  it('exports a config that loads back with the same values; Reset returns to the file (AC 14)', async () => {
    serveConfig();
    const user = userEvent.setup();
    render(<App deps={noCamera} />);
    await openSettings(user);
    const target = section('Shoulder raise').getByLabelText('Target arm elevation');
    await setValue(user, target, '100');
    await setValue(user, section('Sit-to-stand').getByLabelText('Lowering time, to'), '5000');

    const { blobs, click } = captureDownloads();
    await user.click(screen.getByRole('button', { name: /export json/i }));
    expect(click).toHaveBeenCalledTimes(1);
    expect((click.mock.contexts[0] as HTMLAnchorElement).download).toBe('targets.json');
    const exported = await blobs[0]!.text();
    const loaded = parseConfigText(exported);
    if (!loaded.ok) throw new Error(loaded.problems.join('\n'));
    expect(loaded.config.exercises.shoulderRaise.targetElevationDeg).toBe(100);
    expect(loaded.config.exercises.sitToStand.lowerMs).toEqual([fileConfig.exercises.sitToStand.lowerMs[0], 5000]);
    // Everything else is the file's, in the file's layout.
    const expected = structuredClone(fileConfig);
    expected.exercises.shoulderRaise.targetElevationDeg = 100;
    expected.exercises.sitToStand.lowerMs[1] = 5000;
    expect(loaded.config).toEqual(expected);
    expect(exported).toBe(`${JSON.stringify(expected, null, 2)}\n`);

    await user.click(screen.getByRole('button', { name: /reset to file/i }));
    expect(target).toHaveValue('90');
    expect(screen.getByRole('status')).toHaveTextContent(/reset to the values in config\/targets\.json/i);

    await user.upload(screen.getByLabelText(/import settings file/i), new File([exported], 'targets.json', { type: 'application/json' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/loaded targets\.json/i));
    expect(section('Shoulder raise').getByLabelText('Target arm elevation')).toHaveValue('100');
    expect(section('Sit-to-stand').getByLabelText('Lowering time, to')).toHaveValue('5000');

    await user.click(screen.getByRole('button', { name: /use these settings/i }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/using settings changed/i));

    // Reset and apply again: the file's values are back in use, and the notice goes.
    await openSettings(user);
    expect(screen.getByLabelText('Target arm elevation')).toHaveValue('100');
    await user.click(screen.getByRole('button', { name: /reset to file/i }));
    await user.click(screen.getByRole('button', { name: /use these settings/i }));
    expect(await screen.findByRole('link', { name: /open sit-to-stand/i })).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('refuses an invalid file on import, naming the problem, and leaves the form unchanged (AC 15)', async () => {
    serveConfig();
    const user = userEvent.setup();
    render(<App deps={noCamera} />);
    await openSettings(user);
    const target = section('Shoulder raise').getByLabelText('Target arm elevation');
    await setValue(user, target, '95');

    const bad = structuredClone(fileConfig);
    bad.tracking.minVisibility = 2;
    bad.exercises.shoulderRaise.targetElevationDeg = 120;
    await user.upload(screen.getByLabelText(/import settings file/i), new File([JSON.stringify(bad)], 'bad.json', { type: 'application/json' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/could not be loaded, so the form is unchanged/i);
    expect(alert).toHaveTextContent('tracking.minVisibility');
    expect(target).toHaveValue('95');

    await user.upload(screen.getByLabelText(/import settings file/i), new File(['{ "schemaVersion": 3,'], 'broken.json', { type: 'application/json' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/not valid JSON/i);
    expect(target).toHaveValue('95');

    await user.upload(screen.getByLabelText(/import settings file/i), new File([JSON.stringify({ ...fileConfig, schemaVersion: 2 })], 'old.json', { type: 'application/json' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('schemaVersion');
  });
});
