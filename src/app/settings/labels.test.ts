import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { configFields } from '../../core/config/fields';
import type { TargetsConfig } from '../../core/config/schema';
import { labelOf, rangeText, rowKeyOf, SECTIONS, sectionOf } from './labels';

const config: TargetsConfig = JSON.parse(readFileSync('public/config/targets.json', 'utf8'));
const fields = configFields(config);

describe('settings form labels', () => {
  it('names every config field, so a new schema field cannot appear unlabelled', () => {
    const missing = fields.map(rowKeyOf).filter((k) => !labelOf(k));
    expect(missing).toEqual([]);
  });

  it('puts every field in a section, and every section has fields', () => {
    const used = new Set(fields.map((f) => sectionOf(f).id));
    expect([...used].sort()).toEqual(SECTIONS.map((s) => s.id).sort());
    expect(sectionOf(fields.find((f) => f.key === 'countdownSeconds')!).id).toBe('general');
    expect(sectionOf(fields.find((f) => f.key === 'exercises.sitToStand.riseMs.0')!).id).toBe('exercises.sitToStand');
  });

  it('shows ranges with their units', () => {
    const range = (key: string) => rangeText(fields.find((f) => f.key === key) as never);
    expect(range('exercises.kneeExtension.reps')).toBe('1–50, whole number');
    expect(range('exercises.shoulderRaise.targetElevationDeg')).toBe('0–180°');
    expect(range('tracking.minVisibility')).toBe('0–1 score');
    expect(labelOf('cues.dwellMs.SR-LEAN')).toMatch(/SR-LEAN.*Keep your body upright/);
  });
});
