import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { configFields } from '../../core/config/fields';
import type { TargetsConfig } from '../../core/config/schema';
import { labelOf, rangeText, rowKeyOf, SECTIONS, sectionOf, UNIT_TEXT, withLabels } from './labels';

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
    expect(range('tracking.minVisibility')).toBe('0–1');
    expect(range('tracking.boundsMargin')).toBe('0–0.2 of the picture size');
    expect(range('exercises.sitToStand.minStandRise')).toBe('0.05–2 trunk lengths');
    expect(range('framing.stableMs')).toBe('0–10000 ms, whole number');
    expect(labelOf('cues.dwellMs.SR-LEAN')).toMatch(/SR-LEAN.*Keep your body upright/);
  });

  it('has display text for every unit the schema uses, so no raw unit name reaches the form', () => {
    const units = new Set(fields.flatMap((f) => (f.kind === 'number' ? [f.unit] : [])));
    expect([...units].filter((u) => !(u in UNIT_TEXT))).toEqual([]);
  });

  it('shows the labels of neighbouring values in a cross-field message, and leaves other words alone', () => {
    const rowKeys = [...new Set(fields.map(rowKeyOf))];
    expect(withLabels('Must be greater than targetFlexionAtMostDeg + toleranceDeg, or an attempt starts inside the target band',
      'exercises.kneeExtension.startFlexionDeg', rowKeys)).toBe(
      'Must be greater than “Target knee angle (at most, from straight)” + “Tolerance around the target angle”, or an attempt starts inside the target band');
    // Only the keys next to the value at fault: shoulder raise's toleranceDeg is its own label.
    expect(withLabels('Must be less than targetElevationDeg − toleranceDeg', 'exercises.shoulderRaise.resetElevationDeg', rowKeys))
      .toBe('Must be less than “Target arm elevation” − “Tolerance below the target elevation”');
    expect(withLabels('Must be less than standFrac, or seated and standing overlap', 'exercises.sitToStand.sitFrac', rowKeys))
      .toBe('Must be less than “Standing is reached at progress”, or seated and standing overlap');
    expect(withLabels('Lower bound must not exceed upper bound', 'exercises.sitToStand.riseMs', rowKeys)).toBe('Lower bound must not exceed upper bound');
  });
});
