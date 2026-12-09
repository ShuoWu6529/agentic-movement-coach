// The application shell (SPEC R-W1, AC 41, 42): every page has an address and is reachable from the
// navigation, Back and Forward move between pages and out of a set, a reload on a set's address shows
// the page it was started from, and every page shows the disclaimer.

import { readFileSync } from 'node:fs';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { at } from '../../test/fakes';
import { App } from './App';
import type { AppDeps } from './deps';

const fileText = readFileSync('public/config/targets.json', 'utf8');
const file = JSON.parse(fileText);
const serveConfig = () => vi.stubGlobal('fetch', vi.fn(async () => new Response(fileText, { status: 200 })));
const pending: AppDeps = { openCamera: () => new Promise(() => {}), openTrace: () => { throw new Error('not used'); } } as unknown as AppDeps;

const nav = () => within(screen.getByRole('navigation', { name: 'Main' }));
const h1 = () => screen.getByRole('heading', { level: 1 });
const disclaimer = () => expect(screen.getByRole('note', { name: /disclaimer/i })).toHaveTextContent(/not clinically validated/i);

/** Back or Forward in the browser: jsdom moves the history and fires popstate a moment later. */
async function historyGo(delta: number) {
  await act(async () => {
    window.history.go(delta);
    await new Promise((r) => setTimeout(r, 20));
  });
}

const PAGES: Array<[string, string, RegExp]> = [
  ['Home', '#/', /^start a session$/i],
  ['Routines', '#/routines', /^routines$/i],
  ['Exercises', '#/exercises', /^exercises$/i],
  ['Therapist settings', '#/settings', /^therapist settings$/i],
  ['Research', '#/research', /^research: replay a recorded pose trace$/i],
];

describe('application shell (AC 41)', () => {
  it('reaches every page from the navigation, marks the current one, names it in the title and moves focus to its heading', async () => {
    serveConfig();
    const user = userEvent.setup();
    render(<App deps={pending} />);
    await screen.findByRole('heading', { level: 1, name: /start a session/i });
    for (const [label, hash, heading] of [...PAGES.slice(1), PAGES[0]!]) {
      await user.click(nav().getByRole('link', { name: label }));
      await waitFor(() => expect(h1()).toHaveTextContent(heading));
      expect(window.location.hash).toBe(hash);
      expect(nav().getByRole('link', { name: label })).toHaveAttribute('aria-current', 'page');
      expect(nav().getAllByRole('link').filter((l) => l.getAttribute('aria-current') === 'page')).toHaveLength(1);
      expect(document.title).toBe(`${label} · Movement Coach`);
      expect(h1()).toHaveFocus();
      disclaimer();
    }
  });

  it.each(PAGES)('opens %s directly from its address', async (_label, hash, heading) => {
    serveConfig();
    at(hash);
    render(<App deps={pending} />);
    expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument();
    disclaimer();
  });

  it('shows Not found for an unknown address, an unknown exercise or routine, with a way home', async () => {
    for (const hash of ['#/nowhere', '#/exercises/pushUp', '#/routines/nope']) {
      serveConfig();
      at(hash);
      const view = render(<App deps={pending} />);
      expect(await screen.findByRole('heading', { level: 1, name: /page not found/i })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /go to home/i })).toHaveAttribute('href', '#/');
      disclaimer();
      view.unmount();
    }
  });

  it('goes Back and Forward between pages', async () => {
    serveConfig();
    const user = userEvent.setup();
    render(<App deps={pending} />);
    await screen.findByRole('heading', { level: 1, name: /start a session/i });
    await user.click(screen.getByRole('link', { name: /open sit-to-stand/i }));
    await waitFor(() => expect(h1()).toHaveTextContent(/^sit-to-stand$/i));
    await historyGo(-1);
    await waitFor(() => expect(h1()).toHaveTextContent(/start a session/i));
    await historyGo(1);
    await waitFor(() => expect(h1()).toHaveTextContent(/^sit-to-stand$/i));
  });

  it('hides the navigation during a set and returns to the page the set started from', async () => {
    serveConfig();
    const user = userEvent.setup();
    at('#/exercises/shoulderRaise');
    render(<App deps={pending} />);
    await screen.findByRole('heading', { level: 1, name: /^shoulder raise$/i });
    await user.click(screen.getByRole('button', { name: /shoulder raise, right arm/i }));
    expect(h1()).toHaveTextContent(/how to set up: shoulder raise, right arm/i);
    expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Steps' })).toBeInTheDocument();
    expect(window.location.hash).toBe('#/run/shoulderRaise?side=right&from=%2Fexercises%2FshoulderRaise');
    expect(document.title).toBe('Shoulder raise, right arm · Movement Coach');
    disclaimer();

    await user.click(screen.getByRole('button', { name: /back to exercises/i }));
    expect(h1()).toHaveTextContent(/^shoulder raise$/i);
    expect(window.location.hash).toBe('#/exercises/shoulderRaise');
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
  });

  it("leaves a set with the browser's Back button", async () => {
    serveConfig();
    const user = userEvent.setup();
    const openCamera = vi.fn(() => new Promise<never>(() => {}));
    render(<App deps={{ ...pending, openCamera }} />);
    await screen.findByRole('heading', { level: 1, name: /start a session/i });
    await user.click(screen.getByRole('link', { name: /open seated knee extension/i }));
    await user.click(await screen.findByRole('button', { name: /seated knee extension, left leg/i }));
    await user.click(screen.getByRole('button', { name: /start the camera/i }));
    expect(h1()).toHaveTextContent(/starting the camera/i);
    await historyGo(-1);
    await waitFor(() => expect(h1()).toHaveTextContent(/^seated knee extension$/i));
    expect(window.location.hash).toBe('#/exercises/kneeExtension');
  });

  it("shows a set's page, not the set, after a reload on the set's address", async () => {
    serveConfig();
    at('#/run/kneeExtension?side=left&from=%2Froutines%2Fseated-knees');
    render(<App deps={pending} />);
    expect(await screen.findByRole('heading', { level: 1, name: /^seated knees$/i })).toBeInTheDocument();
    expect(window.location.hash).toBe('#/routines/seated-knees');

    serveConfig();
    at('#/run/sitToStand');
    render(<App deps={pending} />);
    await waitFor(() => expect(window.location.hash).toBe('#/exercises/sitToStand'));
  });

  it('returns from Therapist settings to the page that opened it', async () => {
    serveConfig();
    const user = userEvent.setup();
    at('#/exercises/shoulderRaise');
    render(<App deps={pending} />);
    await screen.findByRole('heading', { level: 1, name: /^shoulder raise$/i });
    await user.click(nav().getByRole('link', { name: 'Therapist settings' }));
    await screen.findByRole('heading', { level: 1, name: /therapist settings/i });
    await user.click(screen.getByRole('button', { name: /cancel/i }));
    expect(h1()).toHaveTextContent(/^shoulder raise$/i);
    expect(window.location.hash).toBe('#/exercises/shoulderRaise');
  });
});

describe('Home and details pages (AC 42)', () => {
  it("shows each ready-made routine's sets in order, with the config's repetitions and a care-plan note", async () => {
    serveConfig();
    const user = userEvent.setup();
    render(<App deps={pending} />);
    await user.click(await screen.findByRole('link', { name: /open knees and standing/i }));
    await screen.findByRole('heading', { level: 1, name: /^knees and standing$/i });
    const rows = within(screen.getByRole('list', { name: /sets, in order/i })).getAllByRole('listitem');
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining(`Seated knee extension, left leg${file.exercises.kneeExtension.reps} repetitions per set, each held for ${file.exercises.kneeExtension.holdSeconds} s`),
      expect.stringContaining('Seated knee extension, right leg'),
      expect.stringContaining(`Sit-to-stand${file.exercises.sitToStand.reps} repetitions per set`),
    ]);
    expect(screen.getByText(/do only the exercises in your care plan/i)).toBeInTheDocument();
  });
});
