// Things saved on this computer (SPEC R-W9, O-18; PLANS.md §14.3): routines now, custom exercises in
// W4. Each kind is one versioned `localStorage` key holding `{ schemaVersion: 1, items: [...] }`. Items
// are checked one by one with their zod schema; one that fails is kept as it was and shown as an
// error, never repaired or dropped without the patient deleting it. Nothing else is stored: no
// results, logs, video, pictures or landmarks. This module is the only code that touches browser
// storage (a test checks), so nothing else can be kept between visits.

import { useSyncExternalStore } from 'react';
import type { z } from 'zod';

export type Entry<T> = { ok: true; value: T } | { ok: false; raw: unknown; problem: string };

export interface ListState<T> {
  entries: readonly Entry<T>[];
  /** Why the whole key could not be read (broken JSON, an unknown version); writes are refused then. */
  problem: string | null;
}

export interface SavedList<T extends { id: string }> {
  key: string;
  read(): ListState<T>;
  /** Adds an item, or replaces the one with the same id. Returns a reason when it cannot be saved. */
  put(value: T): string | null;
  /** Removes the entry at this position (a good or a bad one). */
  removeAt(index: number): void;
  /** Empties the key (Delete all), including anything unreadable in it. */
  clear(): void;
  subscribe(listener: () => void): () => void;
}

const storage = (): Storage | null => {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null; // storage blocked by the browser's settings
  }
};

export function savedList<T extends { id: string }>(key: string, schema: z.ZodType<T>, describe: (issue: z.ZodError) => string): SavedList<T> {
  const listeners = new Set<() => void>();
  let lastText: string | null | undefined;
  let lastState: ListState<T> = { entries: [], problem: null };

  const parse = (text: string | null): ListState<T> => {
    if (text === null) return { entries: [], problem: null };
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      return { entries: [], problem: 'What is saved here is not valid JSON.' };
    }
    if (typeof value !== 'object' || value === null || (value as { schemaVersion?: unknown }).schemaVersion !== 1 || !Array.isArray((value as { items?: unknown }).items)) {
      return { entries: [], problem: 'What is saved here was written by a different version of the app.' };
    }
    const entries = (value as { items: unknown[] }).items.map((raw): Entry<T> => {
      const r = schema.safeParse(raw);
      return r.success ? { ok: true, value: r.data } : { ok: false, raw, problem: describe(r.error) };
    });
    return { entries, problem: null };
  };

  const read = (): ListState<T> => {
    const text = storage()?.getItem(key) ?? null;
    if (text !== lastText) {
      lastText = text;
      lastState = parse(text);
    }
    return lastState;
  };

  const emit = () => listeners.forEach((l) => l());

  const write = (entries: readonly Entry<T>[]): string | null => {
    const s = storage();
    if (!s) return 'This browser does not allow saving on this computer.';
    try {
      s.setItem(key, JSON.stringify({ schemaVersion: 1, items: entries.map((e) => (e.ok ? e.value : e.raw)) }));
    } catch {
      return 'There is no room left to save on this computer.';
    }
    emit();
    return null;
  };

  const onStorage = (e: StorageEvent) => {
    if (e.key === key || e.key === null) emit();
  };

  return {
    key,
    read,
    put(value) {
      const state = read();
      if (state.problem) return `${state.problem} Delete what is saved before saving again.`;
      const i = state.entries.findIndex((e) => e.ok && e.value.id === value.id);
      const entry: Entry<T> = { ok: true, value };
      const next = i < 0 ? [...state.entries, entry] : state.entries.map((e, j) => (j === i ? entry : e));
      return write(next);
    },
    removeAt(index) {
      const state = read();
      if (state.problem || index < 0 || index >= state.entries.length) return;
      write(state.entries.filter((_, j) => j !== index));
    },
    clear() {
      storage()?.removeItem(key);
      emit();
    },
    subscribe(listener) {
      listeners.add(listener);
      if (listeners.size === 1) window.addEventListener('storage', onStorage);
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) window.removeEventListener('storage', onStorage);
      };
    },
  };
}

export function useSavedList<T extends { id: string }>(list: SavedList<T>): ListState<T> {
  return useSyncExternalStore(list.subscribe, list.read, list.read);
}
