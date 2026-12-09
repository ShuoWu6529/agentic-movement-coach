// Things saved on this computer (SPEC R-W9): routines in one versioned key, each item checked; an item
// that fails is kept and shown, never repaired or dropped; nothing else in the app touches storage.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readyMade } from '../library/readyMade';
import { parseRoutineFile, routineFile, RoutineSchema, type Routine } from '../library/routineSchema';
import { findRoutine, ROUTINES_KEY, savedRoutines } from './routines';

const mine = (id: string, name = 'Mine'): Routine => ({ id, name, sets: [{ exercise: 'sitToStand', side: null }], restSeconds: 30 });

describe('saved routines', () => {
  it('saves, replaces by id, finds and deletes routines', () => {
    expect(savedRoutines.read()).toEqual({ entries: [], problem: null });
    expect(savedRoutines.put(mine('my-a'))).toBeNull();
    expect(savedRoutines.put(mine('my-b', 'Second'))).toBeNull();
    expect(savedRoutines.put(mine('my-a', 'Renamed'))).toBeNull();
    expect(savedRoutines.read().entries.map((e) => e.ok && e.value.name)).toEqual(['Renamed', 'Second']);
    expect(JSON.parse(localStorage.getItem(ROUTINES_KEY)!)).toEqual({ schemaVersion: 1, items: [mine('my-a', 'Renamed'), mine('my-b', 'Second')] });
    expect(findRoutine('my-b')).toEqual({ routine: mine('my-b', 'Second'), readyMade: false });
    expect(findRoutine('seated-knees')?.readyMade).toBe(true);
    expect(findRoutine('nope')).toBeNull();
    savedRoutines.removeAt(0);
    expect(savedRoutines.read().entries).toHaveLength(1);
    savedRoutines.clear();
    expect(localStorage.getItem(ROUTINES_KEY)).toBeNull();
  });

  it('keeps an item that fails its schema as an error, and keeps it when others are saved', () => {
    const bad = { id: 'my-bad', name: '', sets: [], restSeconds: 7 };
    localStorage.setItem(ROUTINES_KEY, JSON.stringify({ schemaVersion: 1, items: [bad, mine('my-ok')] }));
    const state = savedRoutines.read();
    expect(state.entries[0]).toMatchObject({ ok: false, raw: bad });
    expect((state.entries[0] as { problem: string }).problem).toMatch(/^name: /);
    expect(state.entries[1]).toEqual({ ok: true, value: mine('my-ok') });
    expect(savedRoutines.put(mine('my-new'))).toBeNull();
    expect(JSON.parse(localStorage.getItem(ROUTINES_KEY)!).items[0]).toEqual(bad);
    expect(findRoutine('my-bad')).toBeNull();
  });

  it.each([
    ['broken JSON', '{"schemaVersion": 1,', /not valid JSON/],
    ['another version', JSON.stringify({ schemaVersion: 2, items: [] }), /different version/],
    ['no list', JSON.stringify({ schemaVersion: 1 }), /different version/],
  ])('refuses to write over %s, and says so', (_, text, why) => {
    localStorage.setItem(ROUTINES_KEY, text);
    expect(savedRoutines.read().problem).toMatch(why);
    expect(savedRoutines.put(mine('my-a'))).toMatch(why);
    expect(localStorage.getItem(ROUTINES_KEY)).toBe(text);
    savedRoutines.clear();
    expect(savedRoutines.put(mine('my-a'))).toBeNull();
  });

  it('is the only code in the app that touches browser storage', () => {
    const files = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? files(join(dir, d.name)) : [join(dir, d.name)]));
    const offenders = files('src')
      .filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f) && f !== join('src', 'app', 'storage', 'savedList.ts'))
      .filter((f) => /\b(localStorage|sessionStorage|indexedDB|caches\.open|navigator\.storage)\b/.test(readFileSync(f, 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')));
    expect(offenders).toEqual([]);
  });
});

describe('routine schema and files', () => {
  it('accepts every ready-made routine', () => {
    for (const id of ['seated-knees', 'knees-and-standing', 'shoulders', 'all-three']) expect(RoutineSchema.safeParse(readyMade(id)).success, id).toBe(true);
  });

  it.each([
    ['no sets', { sets: [] }],
    ['13 sets', { sets: Array.from({ length: 13 }, () => ({ exercise: 'sitToStand', side: null })) }],
    ['a side on sit-to-stand', { sets: [{ exercise: 'sitToStand', side: 'left' }] }],
    ['no side on knee extension', { sets: [{ exercise: 'kneeExtension', side: null }] }],
    ['an unknown exercise', { sets: [{ exercise: 'pushUp', side: null }] }],
    ['a rest not on the list', { restSeconds: 20 }],
    ['a blank name', { name: '   ' }],
    ['a target of its own', { reps: 20 }],
  ])('refuses %s', (_, change) => {
    expect(RoutineSchema.safeParse({ ...mine('my-a'), ...change }).success).toBe(false);
  });

  it('exports a routine that imports back the same, and names what is wrong with a bad file', () => {
    const r = mine('my-a', 'Morning');
    expect(parseRoutineFile(JSON.stringify(routineFile(r)))).toEqual({ ok: true, routine: r });
    expect(parseRoutineFile('{')).toEqual({ ok: false, problem: 'The file is not valid JSON.' });
    const wrong = parseRoutineFile(JSON.stringify({ format: 'movement-coach-routine', schemaVersion: 1, routine: { ...r, restSeconds: 5 } }));
    expect(wrong.ok).toBe(false);
    expect((wrong as { problem: string }).problem).toMatch(/routine\.restSeconds/);
    expect(parseRoutineFile(JSON.stringify(r)).ok).toBe(false);
  });
});
