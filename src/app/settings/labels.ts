// Human-readable names for the settings form (M4). Ranges and units come from the schema
// (src/core/config/fields.ts); only the wording lives here. A test checks every config field has one.
// These are names for the therapist or research team, not cues: they describe a value and never
// suggest one (R-S2).

import type { ConfigField } from '../../core/config/fields';
import { getRule } from '../../core/rules/registry';

export interface Section {
  id: string;
  title: string;
  /** Research-team thresholds, shown under a collapsed heading; exercise targets are always shown. */
  advanced: boolean;
}

export const SECTIONS: readonly Section[] = [
  { id: 'exercises.kneeExtension', title: 'Seated knee extension', advanced: false },
  { id: 'exercises.sitToStand', title: 'Sit-to-stand', advanced: false },
  { id: 'exercises.shoulderRaise', title: 'Shoulder raise', advanced: false },
  { id: 'tracking', title: 'Tracking reliability', advanced: true },
  { id: 'framing', title: 'Framing check', advanced: true },
  { id: 'calibration', title: 'Calibration', advanced: true },
  { id: 'smoothing', title: 'Smoothing', advanced: true },
  { id: 'cues', title: 'Cues', advanced: true },
  { id: 'general', title: 'Countdown and versions', advanced: true },
];

export function sectionOf(field: ConfigField): Section {
  const [first, second] = field.path;
  const id = first === 'exercises' ? `${first}.${second}` : field.path.length > 1 ? first! : 'general';
  return SECTIONS.find((s) => s.id === id) ?? SECTIONS.at(-1)!;
}

const LABELS: Record<string, string> = {
  'exercises.kneeExtension.targetFlexionAtMostDeg': 'Target knee angle (at most, from straight)',
  'exercises.kneeExtension.toleranceDeg': 'Tolerance around the target angle',
  'exercises.kneeExtension.holdSeconds': 'Hold time',
  'exercises.kneeExtension.reps': 'Repetitions per set',
  'exercises.kneeExtension.startFlexionDeg': 'An attempt starts below this knee angle',
  'exercises.kneeExtension.reversalDeg': 'An attempt ends after bending back by',
  'exercises.sitToStand.reps': 'Repetitions per set',
  'exercises.sitToStand.riseMs': 'Rise time',
  'exercises.sitToStand.lowerMs': 'Lowering time',
  'exercises.sitToStand.standFrac': 'Standing is reached at progress',
  'exercises.sitToStand.sitFrac': 'Seated again at progress',
  'exercises.sitToStand.minStandRise': 'Minimum shoulder rise for the standing calibration hold',
  'exercises.sitToStand.maxScaleChange': 'Body-size change that pauses the set',
  'exercises.shoulderRaise.targetElevationDeg': 'Target arm elevation',
  'exercises.shoulderRaise.toleranceDeg': 'Tolerance below the target elevation',
  'exercises.shoulderRaise.reps': 'Repetitions per set',
  'exercises.shoulderRaise.leanToleranceDeg': 'Sideways trunk lean tolerance',
  'exercises.shoulderRaise.resetElevationDeg': 'A raise ends when the arm is below',
  'tracking.minVisibility': 'Minimum joint visibility',
  'tracking.boundsMargin': 'Margin from the picture edge',
  'tracking.unreliableAfterMs': 'Pause after unreliable tracking for',
  'tracking.recoverAfterMs': 'Offer Resume after reliable tracking for',
  'tracking.minFps': 'Minimum frame rate',
  'framing.stableMs': 'Reliable tracking needed before Start',
  'framing.minLuma': 'Dim-light brightness threshold',
  'calibration.durationMs': 'Calibration hold',
  'calibration.maxMotion': 'Maximum movement during calibration',
  'smoothing.kind': 'Filter',
  'smoothing.alpha': 'Smoothing factor (EMA alpha)',
  'cues.displayMs': 'How long a cue stays up',
  'cues.cooldownMs': 'Before the same cue can show again',
  countdownSeconds: 'Countdown before the set',
  configVersion: 'Config version',
  schemaVersion: 'Schema version',
};

/** The row a field belongs to: a range's two bounds share one row, keyed by the range's path. */
export function rowKeyOf(field: ConfigField): string {
  return /^\d+$/.test(field.path.at(-1)!) ? field.path.slice(0, -1).join('.') : field.key;
}

export function labelOf(rowKey: string): string | undefined {
  const dwell = /^cues\.dwellMs\.(.+)$/.exec(rowKey);
  if (dwell) {
    const text = getRule(dwell[1]!)?.text;
    return `Delay before showing ${dwell[1]}${text ? ` (“${text}”)` : ''}`;
  }
  return LABELS[rowKey];
}

const UNITS: Record<string, string> = { deg: '°', ms: ' ms', s: ' s', fps: ' fps', luma: ' / 255' };

/** "1–50", "0–90°", "100–20000 ms". */
export function rangeText(field: ConfigField & { kind: 'number' }): string {
  const unit = UNITS[field.unit] ?? (field.unit && field.unit !== 'reps' ? ` ${field.unit}` : '');
  return `${field.min}–${field.max}${unit}${field.int ? ', whole number' : ''}`;
}
