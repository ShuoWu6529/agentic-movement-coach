// Hash routes (SPEC R-W1, PLANS.md §14.2): every page parses from and formats to its address, unknown
// addresses are Not found, and leaving a set returns to the page it started from.

import { describe, expect, it } from 'vitest';
import { formatRoute, navigate, parseHash, returnOf, type Route } from './router';

const ROUTES: Array<[string, Route]> = [
  ['#/', { name: 'home' }],
  ['#/exercises', { name: 'exercises' }],
  ['#/exercises/kneeExtension', { name: 'exercise', id: 'kneeExtension' }],
  ['#/routines', { name: 'routines' }],
  ['#/routines/seated-knees', { name: 'routine', id: 'seated-knees' }],
  ['#/routines/new', { name: 'routineNew' }],
  ['#/routines/my-1/edit', { name: 'routineEdit', id: 'my-1' }],
  ['#/saved', { name: 'saved' }],
  ['#/settings', { name: 'settings' }],
  ['#/research', { name: 'research' }],
  ['#/run/kneeExtension?side=left&from=%2Froutines%2Fseated-knees', { name: 'run', target: 'kneeExtension', side: 'left', from: { name: 'routine', id: 'seated-knees' } }],
  ['#/run/sitToStand', { name: 'run', target: 'sitToStand', side: null, from: null }],
  ['#/run/trace?from=%2Fresearch', { name: 'run', target: 'trace', side: null, from: { name: 'research' } }],
];

describe('hash routes', () => {
  it.each(ROUTES)('%s parses and formats back', (hash, route) => {
    expect(parseHash(hash)).toEqual(route);
    expect(formatRoute(route)).toBe(hash);
  });

  it('treats an empty hash, a bare # and a trailing slash as the page', () => {
    expect(parseHash('')).toEqual({ name: 'home' });
    expect(parseHash('#')).toEqual({ name: 'home' });
    expect(parseHash('#/routines/')).toEqual({ name: 'routines' });
    expect(parseHash('#/exercises/kneeExtension/')).toEqual({ name: 'exercise', id: 'kneeExtension' });
  });

  it('encodes and decodes ids', () => {
    const route: Route = { name: 'routine', id: 'my routine/1' };
    expect(formatRoute(route)).toBe('#/routines/my%20routine%2F1');
    expect(parseHash(formatRoute(route))).toEqual(route);
  });

  it.each(['#/nope', '#exercises', '#/exercises/a/b', '#/routines/%E0%A4%A', '#/run', '#/run/', '#/settings/x', '#/routines/x/edit/more', '#/saved/x'])('%s is Not found', (hash) => {
    expect(parseHash(hash).name).toBe('notFound');
  });

  it('drops a side or origin it does not understand from a run address', () => {
    expect(parseHash('#/run/kneeExtension?side=middle&from=%2Frun%2Fx')).toEqual({ name: 'run', target: 'kneeExtension', side: null, from: null });
    expect(parseHash('#/run/kneeExtension?from=%2Fnope')).toMatchObject({ from: null });
    expect(parseHash('#/run/kneeExtension?from=https%3A%2F%2Fexample.org')).toMatchObject({ from: null });
  });

  it('returns from a set to the page it started from, else the exercise or research page', () => {
    expect(returnOf({ name: 'run', target: 'kneeExtension', side: 'left', from: { name: 'home' } })).toEqual({ name: 'home' });
    expect(returnOf({ name: 'run', target: 'kneeExtension', side: 'left', from: null })).toEqual({ name: 'exercise', id: 'kneeExtension' });
    expect(returnOf({ name: 'run', target: 'trace', side: null, from: null })).toEqual({ name: 'research' });
  });

  it('navigate pushes a history entry, or replaces the current one', () => {
    window.history.replaceState(null, '', '/');
    const before = window.history.length;
    navigate({ name: 'routines' });
    expect(window.location.hash).toBe('#/routines');
    expect(window.history.length).toBe(before + 1);
    navigate({ name: 'research' }, { replace: true });
    expect(window.location.hash).toBe('#/research');
    expect(window.history.length).toBe(before + 1);
  });
});
