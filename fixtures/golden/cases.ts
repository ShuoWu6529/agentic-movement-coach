// The synthetic sets whose results are pinned in fixtures/golden/synthetic.json (PLANS.md §13.4 V0,
// SPEC E-V1, AC 37). The results were generated with v1's frozen core (`npm run gen:golden`, from the
// `config-1.0.0-frozen` tag), and test/golden.test.ts checks in CI that the current core still gives
// the same attempts, repetition count and cues per attempt. No person is involved: every trace comes
// from the generators in fixtures/synthetic/.
//
// The sets cover each exercise and side, counted and uncounted attempts, every advice and positive rule
// in the registry (test/golden.test.ts checks this), shoulder-raise attempts either side of the count
// threshold, tracking loss with the attempt discarded and an automatic resume, and a set that never
// starts. Changing a case changes the golden file: regenerate it from the tag.

import type { PoseTrace } from '../../src/core/trace/schema';
import type { BuiltExerciseId, Side } from '../../src/core/types';
import { extension, kneeTrace, SETTLE, type Segment } from '../synthetic/kneeTrace';
import { raise, shoulderRaiseTrace, SR_SETTLE, type SrSegment } from '../synthetic/shoulderRaiseTrace';
import { cycle, sitToStandTrace, STS_RESUME, STS_SETTLE, type StsSegment } from '../synthetic/sitToStandTrace';

export interface GoldenCase {
  id: string;
  exercise: BuiltExerciseId;
  side: Side | null;
  trace: () => PoseTrace;
}

const knee = (side: Side, segments: Segment[], seed = 1) => () => kneeTrace({ side, segments, seed });
const sts = (segments: StsSegment[], seed = 1) => () => sitToStandTrace({ segments, seed });
const sr = (side: Side, segments: SrSegment[], seed = 1) => () => shoulderRaiseTrace({ side, segments, seed });

const KNEE_REST: Segment = { ms: 1500, flexion: 90 };
const STS_SIT: StsSegment = { ms: 1500, p: 0 };
const SR_REST: SrSegment = { ms: 1500, elevation: 5 };

export const GOLDEN_CASES: GoldenCase[] = [
  {
    // Full hold; short of the target; hold broken early; just outside and inside the target band.
    id: 'knee-left-mixed',
    exercise: 'kneeExtension',
    side: 'left',
    trace: knee('left', [...SETTLE, ...extension(5, 3500), ...extension(25, 1500), ...extension(5, 1500), ...extension(18, 3500), ...extension(12, 3500), KNEE_REST]),
  },
  {
    id: 'knee-right-good',
    exercise: 'kneeExtension',
    side: 'right',
    trace: knee('right', [...SETTLE, ...extension(5, 3500), ...extension(5, 3500), ...extension(8, 3500), KNEE_REST], 7),
  },
  {
    // The camera is covered mid-hold: the attempt is discarded, the set pauses and resumes by itself.
    id: 'knee-left-dropout',
    exercise: 'kneeExtension',
    side: 'left',
    trace: knee('left', [
      ...SETTLE,
      ...extension(5, 3500),
      { ms: 1200, from: 90, to: 5 },
      { ms: 1500, flexion: 5 },
      { ms: 800, noPose: true, flexion: 5 },
      { ms: 2000, flexion: 5 },
      { ms: 1200, from: 5, to: 90 },
      { ms: 5000, flexion: 90 },
      ...extension(5, 3500),
      ...extension(25, 1500),
      KNEE_REST,
    ], 3),
  },
  {
    // The chosen leg is never seen well: framing never passes, so the set does not start.
    id: 'knee-left-never-framed',
    exercise: 'kneeExtension',
    side: 'left',
    trace: knee('left', [{ ms: 8000, lowVisibility: true, flexion: 90 }]),
  },
  {
    // Normal; rise too fast; a partial rise; lower too fast; rise too slow; lower too slow.
    id: 'sts-mixed',
    exercise: 'sitToStand',
    side: null,
    trace: sts([...STS_SETTLE, ...cycle(), ...cycle({ up: 1000 }), ...cycle({ peak: 0.6 }), ...cycle({ down: 1500 }), ...cycle({ up: 6000 }), ...cycle({ down: 8000 }), STS_SIT]),
  },
  {
    // Covered mid-rise: the attempt is discarded; recalibration and an automatic resume follow.
    id: 'sts-dropout',
    exercise: 'sitToStand',
    side: null,
    trace: sts([...STS_SETTLE, ...cycle(), { ms: 1500, from: 0, to: 0.7 }, { ms: 1500, noPose: true }, ...STS_RESUME, ...cycle(), STS_SIT], 5),
  },
  {
    // Full raise; short; with trunk lean; just under the target; well short; then either side of the
    // count threshold (target − tolerance, 80°): peaks about 78.8° (not counted) and 81.8° (counted), so
    // a shift of the threshold by 2° either way changes the result.
    id: 'sr-right-mixed',
    exercise: 'shoulderRaise',
    side: 'right',
    trace: sr('right', [...SR_SETTLE, ...raise(95), ...raise(60), ...raise(95, { lean: 15 }), ...raise(85), ...raise(40), ...raise(78), ...raise(81), SR_REST]),
  },
  {
    // The elbow drops out of view during a raise: the attempt is discarded, and the set resumes by itself.
    id: 'sr-left-dropout',
    exercise: 'shoulderRaise',
    side: 'left',
    trace: sr('left', [
      ...SR_SETTLE,
      ...raise(95),
      { ms: 1000, from: 5, to: 80 },
      { ms: 1000, lowVisibility: true, elevation: 80 },
      { ms: 1000, from: 80, to: 5 },
      { ms: 5000, elevation: 5 },
      ...raise(95),
      ...raise(95, { lean: 12 }),
      SR_REST,
    ], 11),
  },
];
