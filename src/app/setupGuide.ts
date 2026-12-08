// The set-up guide's text (SPEC R-V11, AC 40), in one module so the patient-text check reads it
// (test/patientText.test.ts). Placement follows the camera positions in docs/recording-protocol.md §2;
// the checklist follows what went wrong in v1 (PLANS.md §13.2): backlit knee takes, loose trousers
// moving the ankle landmark, shoulder takes framed without the knees, and the head leaving the
// picture when standing up. It is advice only: it never blocks a set and adds no threshold (G-2).

import type { BuiltExerciseId, Side } from '../core/types';

export interface SetupGuideText {
  /** Where the laptop and chair go, for the exercise's camera view. */
  camera: string[];
  chair: string[];
  /** The checklist of R-V11. */
  checklist: string[];
  /** Short description of each illustration, for screen readers. */
  topAlt: string;
  sideAlt: string;
  /** Labels drawn in the illustrations. */
  distance: string;
  height: string;
}

const CHECKLIST_COMMON = [
  'Light in front of you or above you, and no bright window behind you.',
  'Fitted clothing that shows the shape of your knees and ankles.',
  'A clear space around you, and a steady chair that does not slide.',
];

export function setupGuideText(exercise: BuiltExerciseId, side: Side | null): SetupGuideText {
  const s = side ?? 'left';
  switch (exercise) {
    case 'kneeExtension':
      return {
        camera: [
          `Put the laptop to your ${s} side, so the camera sees your ${s} leg side-on.`,
          'About 2 to 3 m away: two or three big steps.',
          'Camera at about knee height: a low table, a box or a stack of books works.',
        ],
        chair: [
          'A straight-backed chair without armrests, so your hip and thigh stay in view.',
          `Tuck your other foot back under the chair, behind your ${s} knee.`,
          'Rest your hands on the seat or cross them on your chest.',
        ],
        checklist: ['Your whole body in the picture, from your head to your feet.', ...CHECKLIST_COMMON],
        topAlt: `Seen from above: you sit on a chair, and the laptop stands 2 to 3 m away at your ${s} side, its camera facing your ${s} leg.`,
        sideAlt: 'Seen from the side: the laptop camera is at about the height of your knee.',
        distance: '2–3 m',
        height: 'Camera at knee height',
      };
    case 'sitToStand':
      return {
        camera: [
          'Put the laptop in front of you, turned about 45° to one side.',
          'About 2.5 to 3 m away.',
          'Camera at about chest height while you are seated.',
          'Leave room above your head for when you stand up.',
        ],
        chair: [
          'A steady chair without wheels, with its back against a wall if you can.',
          'Sit where you can stand up without bumping into anything.',
        ],
        checklist: ['Your whole body in the picture, from your head to your feet, while you sit.', ...CHECKLIST_COMMON],
        topAlt: 'Seen from above: you sit on a chair, and the laptop stands 2.5 to 3 m away, in front of you and about 45° to one side.',
        sideAlt: 'Seen from the side: the laptop camera is at about the height of your chest while you sit, with room above your head.',
        distance: '2.5–3 m',
        height: 'Camera at chest height',
      };
    case 'shoulderRaise':
      return {
        camera: [
          'Put the laptop straight in front of you, facing you.',
          'About 2 m away.',
          'Camera at about chest height.',
          `Leave room beside you and above your ${s} arm, to raise it out to the side.`,
        ],
        chair: [
          'Sit upright on a chair without armrests, so your arm can move freely.',
          'Keep both arms relaxed at your sides when you start.',
        ],
        checklist: ['Your body in the picture, from your head to your knees.', ...CHECKLIST_COMMON],
        topAlt: 'Seen from above: you sit on a chair facing the laptop, which stands about 2 m in front of you.',
        sideAlt: 'Seen from the side: the laptop camera is at about the height of your chest.',
        distance: 'about 2 m',
        height: 'Camera at chest height',
      };
  }
}
