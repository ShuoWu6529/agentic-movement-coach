// A body outline to sit in during set-up (SPEC §8.3 step 3, PLANS.md §13.2), drawn for the exercise's
// camera view over the live picture: a seated side view for knee extension, a seated 45° view for
// sit-to-stand, a seated front view for shoulder raise. A guide only: it is not measured against, and
// framing passes or fails on the landmarks alone (R-V3). The dashed frame marks the picture margin
// (`tracking.boundsMargin`) the whole body must be inside.

import type { BuiltExerciseId, Side } from '../../core/types';
import styles from './BodyOutline.module.css';

interface Props {
  exercise: BuiltExerciseId;
  side: Side | null;
  /** True when the picture is shown mirrored (the live camera), so the outline faces the same way. */
  mirrored: boolean;
  /** Picture aspect ratio (width / height). */
  aspect: number;
  margin: number;
}

/** Strokes of a seated figure facing the picture's right, in a 100-tall box (head at the top). */
const SIDE_SEATED = 'M 50 30 L 47 58 L 66 59 L 67 84 L 74 85';
const FRONT_SEATED_LEGS = 'M 44 58 L 41 72 L 41 86 M 56 58 L 59 72 L 59 86';

export function BodyOutline({ exercise, side, mirrored, aspect, margin }: Props) {
  const w = 100 * aspect;
  const cx = w / 2;
  const m = margin * 100;
  // Unmirrored, a patient with the left side to the camera faces the picture's left (checked on the
  // development take); the mirrored preview flips it.
  const facesRight = (side === 'left') === mirrored;
  let figure;
  if (exercise === 'kneeExtension') {
    figure = (
      <g transform={`translate(${cx - 55} 0) ${facesRight ? '' : 'translate(110 0) scale(-1 1)'}`}>
        <circle cx={51} cy={21} r={7} />
        <path d={SIDE_SEATED} />
        <path d="M 49 36 L 56 48" />
      </g>
    );
  } else {
    const shoulders = exercise === 'sitToStand' ? 'M 41 33 Q 50 29 59 33' : 'M 38 33 Q 50 29 62 33';
    const arms = exercise === 'shoulderRaise' ? 'M 38 33 L 37 55 M 62 33 L 63 55' : 'M 41 33 L 40 50 L 45 56 M 59 33 L 60 50 L 55 56';
    figure = (
      <g transform={`translate(${cx - 50} 0)`}>
        <circle cx={50} cy={21} r={7} />
        <path d={shoulders} />
        <path d={arms} />
        <path d="M 50 31 L 50 56 M 43 57 L 57 57" />
        <path d={FRONT_SEATED_LEGS} />
      </g>
    );
  }
  return (
    <svg className={styles.outline} viewBox={`0 0 ${w} 100`} preserveAspectRatio="none" aria-hidden="true">
      <rect className={styles.margin} x={w * margin} y={m} width={w * (1 - 2 * margin)} height={100 - 2 * m} rx={2} />
      <g className={styles.figure}>{figure}</g>
    </svg>
  );
}
