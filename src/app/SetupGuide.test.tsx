// The set-up guide (SPEC R-V11, AC 40): each exercise and side shows its guide before the camera
// starts, with both diagrams and the checklist, and Back returns to the exercise's page.

import { readFileSync } from 'node:fs';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { at } from '../../test/fakes';
import { App } from './App';
import type { AppDeps } from './deps';

const config = JSON.parse(readFileSync('public/config/targets.json', 'utf8'));

const CHOICES = [
  { route: '#/exercises/kneeExtension', button: /seated knee extension, left leg/i, heading: /seated knee extension, left leg/i, place: /to your left side/i, whole: /head to your feet/i },
  { route: '#/exercises/kneeExtension', button: /seated knee extension, right leg/i, heading: /seated knee extension, right leg/i, place: /to your right side/i, whole: /head to your feet/i },
  { route: '#/exercises/sitToStand', button: /^start sit-to-stand/i, heading: /sit-to-stand$/i, place: /turned about 45° to one side/i, whole: /head to your feet/i },
  { route: '#/exercises/shoulderRaise', button: /shoulder raise, left arm/i, heading: /shoulder raise, left arm/i, place: /straight in front of you/i, whole: /head to your knees/i },
  { route: '#/exercises/shoulderRaise', button: /shoulder raise, right arm/i, heading: /shoulder raise, right arm/i, place: /above your right arm/i, whole: /head to your knees/i },
];

describe('set-up guide (AC 40)', () => {
  it.each(CHOICES)('is shown for $button before the camera starts', async (c) => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(config), { status: 200 })));
    const openCamera = vi.fn(() => new Promise<never>(() => {}));
    const user = userEvent.setup();
    at(c.route);
    render(<App deps={{ openCamera, openTrace: () => { throw new Error('not used'); } } as unknown as AppDeps} />);
    await user.click(await screen.findByRole('button', { name: c.button }));

    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading).toHaveTextContent(/how to set up/i);
    expect(heading).toHaveTextContent(c.heading);
    expect(screen.getByRole('img', { name: /seen from above/i })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /seen from the side/i })).toBeInTheDocument();
    expect(screen.getByText(c.place)).toBeInTheDocument();
    const checklist = within(screen.getByRole('list', { name: /set-up checklist/i })).getAllByRole('listitem');
    expect(checklist.map((i) => i.textContent)).toEqual([
      expect.stringMatching(c.whole),
      expect.stringMatching(/no bright window behind you/i),
      expect.stringMatching(/fitted clothing.*knees and ankles/i),
      expect.stringMatching(/clear space.*steady chair/i),
    ]);
    expect(screen.getByRole('note', { name: /disclaimer/i })).toHaveTextContent(/not clinically validated/i);
    expect(openCamera).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /start the camera/i }));
    expect(openCamera).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('heading', { name: /starting the camera/i })).toBeInTheDocument();
  });

  it('goes back to the exercise page without starting the camera', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(config), { status: 200 })));
    const openCamera = vi.fn();
    const user = userEvent.setup();
    at('#/exercises/shoulderRaise');
    render(<App deps={{ openCamera, openTrace: () => { throw new Error('not used'); } } as unknown as AppDeps} />);
    await user.click(await screen.findByRole('button', { name: /shoulder raise, left arm/i }));
    await user.click(screen.getByRole('button', { name: /back to exercises/i }));
    expect(screen.getByRole('heading', { level: 1, name: /^shoulder raise$/i })).toBeInTheDocument();
    expect(window.location.hash).toBe('#/exercises/shoulderRaise');
    expect(openCamera).not.toHaveBeenCalled();
  });
});
