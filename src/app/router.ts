// Hash routes for the application shell (SPEC R-W1, PLANS.md §14.2). The address is the URL hash, so
// Back, Forward, reload and bookmarks work from any static host and any subpath, with no server routes
// and no router dependency. Pages read the route with `useRoute`; `navigate` changes it from code.

import { useSyncExternalStore } from 'react';
import type { Side } from '../core/types';

/** Pages of the library. The set flow runs on the `run` route; everything else is a browse page. */
export type BrowseRoute =
  | { name: 'home' }
  | { name: 'exercises' }
  | { name: 'exercise'; id: string }
  | { name: 'routines' }
  | { name: 'routine'; id: string }
  | { name: 'routineNew' }
  | { name: 'routineEdit'; id: string }
  | { name: 'saved' }
  | { name: 'settings' }
  | { name: 'research' }
  | { name: 'notFound'; path: string };

/**
 * The set flow (navigation hidden). `target` is an exercise id, or `trace` for a research replay.
 * `from` is the page the set was started from, where leaving the set returns.
 */
export interface RunRoute {
  name: 'run';
  target: string;
  side: Side | null;
  from: BrowseRoute | null;
}

export type Route = BrowseRoute | RunRoute;

const SIDES: readonly string[] = ['left', 'right'];

function decode(s: string): string | null {
  try {
    return decodeURIComponent(s);
  } catch {
    return null;
  }
}

/** The path part of a hash, without `#` or the query: `#/routines/x?y` → `/routines/x`. */
function splitHash(hash: string): { path: string; query: URLSearchParams } {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  const q = raw.indexOf('?');
  const path = q < 0 ? raw : raw.slice(0, q);
  return { path: path === '' ? '/' : path, query: new URLSearchParams(q < 0 ? '' : raw.slice(q + 1)) };
}

function parseBrowse(path: string): BrowseRoute {
  const parts = path.split('/').slice(1);
  if (parts.length > 1 && parts[parts.length - 1] === '') parts.pop(); // a trailing slash
  const one = (name: 'exercise' | 'routine'): BrowseRoute => {
    const id = decode(parts[1]!);
    return id ? { name, id } : { name: 'notFound', path };
  };
  if (parts.length === 1 && parts[0] === '') return { name: 'home' };
  if (parts.length === 1) {
    switch (parts[0]) {
      case 'exercises':
        return { name: 'exercises' };
      case 'routines':
        return { name: 'routines' };
      case 'settings':
        return { name: 'settings' };
      case 'research':
        return { name: 'research' };
      case 'saved':
        return { name: 'saved' };
    }
  }
  if (parts.length === 2 && parts[0] === 'routines' && parts[1] === 'new') return { name: 'routineNew' };
  if (parts.length === 3 && parts[0] === 'routines' && parts[1] !== '' && parts[2] === 'edit') {
    const id = decode(parts[1]!);
    return id ? { name: 'routineEdit', id } : { name: 'notFound', path };
  }
  if (parts.length === 2 && parts[1] !== '' && parts[0] === 'exercises') return one('exercise');
  if (parts.length === 2 && parts[1] !== '' && parts[0] === 'routines') return one('routine');
  return { name: 'notFound', path };
}

/** The route a hash names. Anything not understood is `notFound`, never an error. */
export function parseHash(hash: string): Route {
  const { path, query } = splitHash(hash);
  if (!path.startsWith('/')) return { name: 'notFound', path };
  const parts = path.split('/').slice(1);
  if (parts[0] === 'run' && parts.length === 2 && parts[1] !== '') {
    const target = decode(parts[1]!);
    if (!target) return { name: 'notFound', path };
    const side = query.get('side');
    const fromPath = query.get('from');
    const from = fromPath !== null && fromPath.startsWith('/') && !fromPath.startsWith('/run') ? parseBrowse(fromPath) : null;
    return {
      name: 'run',
      target,
      side: side !== null && SIDES.includes(side) ? (side as Side) : null,
      from: from && from.name !== 'notFound' ? from : null,
    };
  }
  return parseBrowse(path);
}

function browsePath(route: BrowseRoute): string {
  switch (route.name) {
    case 'home':
      return '/';
    case 'exercises':
      return '/exercises';
    case 'exercise':
      return `/exercises/${encodeURIComponent(route.id)}`;
    case 'routines':
      return '/routines';
    case 'routine':
      return `/routines/${encodeURIComponent(route.id)}`;
    case 'routineNew':
      return '/routines/new';
    case 'routineEdit':
      return `/routines/${encodeURIComponent(route.id)}/edit`;
    case 'saved':
      return '/saved';
    case 'settings':
      return '/settings';
    case 'research':
      return '/research';
    case 'notFound':
      return route.path;
  }
}

/** The hash for a route, starting with `#`. `parseHash(formatRoute(r))` gives `r` back. */
export function formatRoute(route: Route): string {
  if (route.name !== 'run') return `#${browsePath(route)}`;
  const query = new URLSearchParams();
  if (route.side) query.set('side', route.side);
  if (route.from) query.set('from', browsePath(route.from));
  const q = query.toString();
  return `#/run/${encodeURIComponent(route.target)}${q ? `?${q}` : ''}`;
}

/** A stable key for comparing routes. */
export const routeKey = (route: Route): string => formatRoute(route);

/** Where leaving a set started from this run route goes: the page it came from, else the exercise's page. */
export function returnOf(route: RunRoute): BrowseRoute {
  if (route.from) return route.from;
  return route.target === 'trace' ? { name: 'research' } : { name: 'exercise', id: route.target };
}

// The store: the current route is read from `location.hash` whenever it is asked for, so tests and
// reloads never see a stale value.

const listeners = new Set<() => void>();
let lastHash: string | null = null;
let lastRoute: Route = { name: 'home' };

function snapshot(): Route {
  const hash = typeof window === 'undefined' ? '' : window.location.hash;
  if (hash !== lastHash) {
    lastHash = hash;
    lastRoute = parseHash(hash);
  }
  return lastRoute;
}

function emit() {
  for (const l of listeners) l();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) {
    window.addEventListener('hashchange', emit);
    window.addEventListener('popstate', emit);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      window.removeEventListener('hashchange', emit);
      window.removeEventListener('popstate', emit);
    }
  };
}

/** Goes to a route: a new history entry, or with `replace` in place of the current one. */
export function navigate(route: Route, opts: { replace?: boolean } = {}): void {
  const hash = formatRoute(route);
  if (hash === window.location.hash) return;
  if (opts.replace) window.history.replaceState(window.history.state, '', hash);
  else window.history.pushState(null, '', hash);
  emit();
}

export function useRoute(): Route {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
