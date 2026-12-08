// Original diagrams of the set-up for each exercise and camera view (SPEC R-V11, C-8): a view from
// above (laptop, chair, patient, distance, angle) and a view from the side (camera height), following
// docs/recording-protocol.md §2. Schematic on purpose: they show where things go, not a body.

import type { BuiltExerciseId, Side } from '../../core/types';
import styles from './SetupIllustration.module.css';

interface Props {
  exercise: BuiltExerciseId;
  side: Side | null;
  alt: string;
  distance: string;
}

const P = { x: 120, y: 112 }; // the patient, seen from above, facing the top of the picture

/** Where the laptop stands, seen from above. The patient's left is the picture's left. */
function laptopAt(exercise: BuiltExerciseId, side: Side | null): { x: number; y: number } {
  if (exercise === 'kneeExtension') return { x: side === 'right' ? 212 : 28, y: P.y };
  if (exercise === 'sitToStand') return { x: P.x - 67, y: P.y - 67 };
  return { x: P.x, y: 24 };
}

function Laptop({ x, y }: { x: number; y: number }) {
  // Turned so its camera (on the screen edge) faces the patient.
  const a = (Math.atan2(P.x - x, -(P.y - y)) * 180) / Math.PI;
  return (
    <g transform={`translate(${x} ${y}) rotate(${a})`}>
      <rect className={styles.device} x={-13} y={-9} width={26} height={16} rx={2} />
      <line className={styles.screen} x1={-13} y1={8} x2={13} y2={8} />
      <circle className={styles.camera} cx={0} cy={8} r={2.2} />
    </g>
  );
}

export function SetupTopView({ exercise, side, alt, distance }: Props) {
  const L = laptopAt(exercise, side);
  const dx = P.x - L.x;
  const dy = P.y - L.y;
  const len = Math.hypot(dx, dy);
  const ray = (deg: number) => {
    const r = Math.atan2(dy, dx) + (deg * Math.PI) / 180;
    return { x: L.x + Math.cos(r) * len * 1.08, y: L.y + Math.sin(r) * len * 1.08 };
  };
  const c1 = ray(-17);
  const c2 = ray(17);
  return (
    <svg className={styles.figure} viewBox="0 0 240 170" role="img" aria-label={alt}>
      <polygon className={styles.view} points={`${L.x},${L.y} ${c1.x},${c1.y} ${c2.x},${c2.y}`} />
      {/* Chair seat and back, and the patient seen from above: shoulders, head and thighs. */}
      <rect className={styles.chair} x={98} y={100} width={44} height={36} rx={4} />
      <rect className={styles.chair} x={96} y={134} width={48} height={7} rx={2} />
      <rect className={styles.body} x={106} y={80} width={11} height={30} rx={5} />
      <rect className={styles.body} x={123} y={80} width={11} height={30} rx={5} />
      <ellipse className={styles.body} cx={P.x} cy={P.y} rx={23} ry={8.5} />
      <circle className={styles.head} cx={P.x} cy={P.y} r={8} />
      <Laptop x={L.x} y={L.y} />
      {exercise === 'kneeExtension' && (
        <Measure x1={side === 'right' ? 198 : 42} x2={side === 'right' ? 146 : 94} y={148} label={distance} />
      )}
      {exercise === 'sitToStand' && (
        <>
          <line className={styles.guide} x1={P.x} y1={P.y - 12} x2={P.x} y2={22} />
          <path className={styles.guide} d={`M ${P.x} ${P.y - 60} A 60 60 0 0 0 ${P.x - 42.4} ${P.y - 42.4}`} />
          <text className={styles.label} x={P.x - 16} y={44} textAnchor="end">45°</text>
          <text className={styles.label} x={L.x - 4} y={L.y + 26} textAnchor="middle">{distance}</text>
        </>
      )}
      {exercise === 'shoulderRaise' && (
        <>
          <line className={styles.measure} x1={52} y1={34} x2={52} y2={104} />
          <line className={styles.measure} x1={46} y1={34} x2={58} y2={34} />
          <line className={styles.measure} x1={46} y1={104} x2={58} y2={104} />
          <text className={styles.label} x={52} y={24} textAnchor="middle">{distance}</text>
        </>
      )}
      <text className={styles.small} x={P.x} y={164} textAnchor="middle">You, on the chair</text>
    </svg>
  );
}

function Measure({ x1, x2, y, label }: { x1: number; x2: number; y: number; label: string }) {
  return (
    <g>
      <line className={styles.measure} x1={x1} y1={y} x2={x2} y2={y} />
      <line className={styles.measure} x1={x1} y1={y - 6} x2={x1} y2={y + 6} />
      <line className={styles.measure} x1={x2} y1={y - 6} x2={x2} y2={y + 6} />
      <text className={styles.label} x={(x1 + x2) / 2} y={y - 6} textAnchor="middle">{label}</text>
    </g>
  );
}

export function SetupSideView({ exercise, alt, height }: { exercise: BuiltExerciseId; alt: string; height: string }) {
  const camY = exercise === 'kneeExtension' ? 90 : 56;
  const reachX = exercise === 'kneeExtension' ? 130 : 160;
  const tableY = camY + 22;
  return (
    <svg className={styles.figure} viewBox="0 0 240 150" role="img" aria-label={alt}>
      <line className={styles.floor} x1={8} y1={136} x2={232} y2={136} />
      {/* Table and laptop, its camera at the top of the screen. */}
      <line className={styles.limb} x1={16} y1={tableY} x2={64} y2={tableY} />
      <line className={styles.thin} x1={22} y1={tableY} x2={22} y2={136} />
      <line className={styles.thin} x1={58} y1={tableY} x2={58} y2={136} />
      <line className={styles.limb} x1={26} y1={tableY - 2} x2={50} y2={tableY - 2} />
      <line className={styles.limb} x1={50} y1={tableY - 2} x2={55} y2={camY} />
      <circle className={styles.camera} cx={55} cy={camY} r={2.6} />
      <line className={styles.guide} x1={60} y1={camY} x2={reachX} y2={camY} />
      {/* Two lines above the laptop, clear of the person. */}
      <text className={styles.label} x={8} y={camY - 30}>
        <tspan x={8}>{height.split(' at ')[0]} at</tspan>
        <tspan x={8} dy={14}>{height.split(' at ')[1]}</tspan>
      </text>
      {/* Chair, and the patient seated, facing the camera. */}
      <line className={styles.limb} x1={150} y1={96} x2={186} y2={96} />
      <line className={styles.limb} x1={186} y1={96} x2={186} y2={52} />
      <line className={styles.thin} x1={153} y1={96} x2={153} y2={136} />
      <line className={styles.thin} x1={184} y1={96} x2={184} y2={136} />
      <polyline className={styles.person} points="166,90 132,90 132,133 120,133" />
      <line className={styles.person} x1={166} y1={90} x2={169} y2={50} />
      {exercise === 'shoulderRaise' ? (
        <line className={styles.person} x1={168} y1={56} x2={168} y2={84} />
      ) : (
        <polyline className={styles.person} points="168,56 160,76 150,84" />
      )}
      <circle className={styles.headSide} cx={167} cy={37} r={9} />
      {exercise === 'sitToStand' && (
        <>
          <line className={styles.guide} x1={140} y1={18} x2={200} y2={18} />
          <text className={styles.small} x={234} y={11} textAnchor="end">Room to stand up</text>
        </>
      )}
    </svg>
  );
}
