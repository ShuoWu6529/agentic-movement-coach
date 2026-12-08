// Framing check (R-F6, AC 3, AC 19, PLANS.md §3). It passes only after `framing.stableMs` of
// continuously reliable frames at an effective frame rate of at least `tracking.minFps`. For a
// side-view exercise (knee extension) the chosen side's leg joints must also be more visible than the
// other side's, because the model can swap near and far legs; sit-to-stand (45° front-side) has no
// side check. A measured frame brightness below `framing.minLuma` also blocks the check, even when the
// gate passes: in the M0.5 dim-room take (brightness 17 / 255) every frame passed the gate with 3.8×
// the good-light jitter (docs/spike-notes.md). Brightness never passes the check by itself, and a frame
// whose brightness was not measured (trace replay) is judged by the gate alone.
//
// v2 (SPEC R-V3, O-13; docs/definitions.md "Whole-body framing"): the check also needs the whole body
// in the picture: head, both shoulders, hips, knees and ankles (head to knees for shoulder raise)
// inside `tracking.boundsMargin`. Positions only: visibility stays on the exercise's required joints,
// because in a side view the far leg is hidden by the near one. The per-frame gate is unchanged.

import type { TargetsConfig } from './config/schema';
import { imagePoint, jointLabel, legJoints, LM, otherSide, type PoseFrame } from './pose';
import type { GateResult } from './reliability';
import type { BuiltExerciseId, Side } from './types';

/** Body parts of the whole-body check, head to feet (SPEC R-V3). */
export const BODY_PARTS = ['head', 'shoulders', 'hips', 'knees', 'feet'] as const;
export type BodyPart = (typeof BODY_PARTS)[number];

/** The landmarks that stand for each body part: the nose for the head, the ankles for the feet. */
export const BODY_PART_JOINTS: Readonly<Record<BodyPart, readonly number[]>> = {
  head: [LM.nose],
  shoulders: [LM.leftShoulder, LM.rightShoulder],
  hips: [LM.leftHip, LM.rightHip],
  knees: [LM.leftKnee, LM.rightKnee],
  feet: [LM.leftAnkle, LM.rightAnkle],
};

/** The body parts that must be in the picture before a set starts or resumes (SPEC O-13). */
export function wholeBodyParts(exercise: BuiltExerciseId): readonly BodyPart[] {
  return exercise === 'shoulderRaise' ? BODY_PARTS.filter((p) => p !== 'feet') : BODY_PARTS;
}

/** The parts of `parts` with a landmark outside the frame margin, head to feet; empty when all are in. */
export function partsOutOfPicture(lm: readonly number[], parts: readonly BodyPart[], margin: number): BodyPart[] {
  return parts.filter((part) =>
    BODY_PART_JOINTS[part].some((i) => {
      const p = imagePoint(lm, i);
      return !(p.x >= margin && p.x <= 1 - margin && p.y >= margin && p.y <= 1 - margin); // NaN fails
    }),
  );
}

export type FramingIssue =
  | { kind: 'noPose' }
  | { kind: 'dim' }
  | { kind: 'joint'; joint: number; problem: 'outOfFrame' | 'lowVisibility' }
  | { kind: 'side' }
  /** Part of the whole body is out of the picture (R-V3); `parts` head to feet. */
  | { kind: 'body'; parts: BodyPart[] }
  | { kind: 'slow'; fps: number }
  | { kind: 'distance' }
  | { kind: 'settling' };

export interface FramingStatus {
  passed: boolean;
  issue: FramingIssue | null;
}

const FPS_WINDOW_MS = 1000;

/** Mean visibility of one leg's hip, knee and ankle. */
function legVisibility(lm: readonly number[], side: Side): number {
  const j = legJoints(side);
  return (imagePoint(lm, j.hip).visibility + imagePoint(lm, j.knee).visibility + imagePoint(lm, j.ankle).visibility) / 3;
}

export function chosenSideMoreVisible(lm: readonly number[], side: Side): boolean {
  return legVisibility(lm, side) > legVisibility(lm, otherSide(side));
}

export class FramingCheck {
  private stableSince: number | null = null;
  private times: number[] = [];

  /**
   * `side` is the chosen side for a side-view exercise, or null for no side check. `body` is the
   * exercise's whole-body check (`wholeBodyParts`).
   */
  constructor(
    private readonly config: TargetsConfig,
    private readonly side: Side | null,
    private readonly body: readonly BodyPart[],
  ) {}

  reset(): void {
    this.stableSince = null;
    this.times = [];
  }

  /** Effective frame rate over the last second of frames that carried a pose. */
  fps(): number {
    const n = this.times.length;
    if (n < 2) return 0;
    const span = this.times[n - 1]! - this.times[0]!;
    return span > 0 ? ((n - 1) * 1000) / span : 0;
  }

  step(frame: PoseFrame, gate: GateResult): FramingStatus {
    if (frame.lm) {
      this.times.push(frame.t);
      while (this.times.length > 0 && this.times[0]! < frame.t - FPS_WINDOW_MS) this.times.shift();
    }

    const issue = this.findIssue(frame, gate);
    if (issue) {
      this.stableSince = null;
      return { passed: false, issue };
    }
    this.stableSince ??= frame.t;
    if (frame.t - this.stableSince < this.config.framing.stableMs) {
      return { passed: false, issue: { kind: 'settling' } };
    }
    const fps = this.fps();
    if (fps < this.config.tracking.minFps) return { passed: false, issue: { kind: 'slow', fps } };
    return { passed: true, issue: null };
  }

  /**
   * One issue at a time, in this order: no pose, dim room, a required joint at the edge (named), a body
   * part out of the picture, a required joint not seen clearly, the wrong side facing. The frame rate and
   * "hold still" come after (`step`).
   */
  private findIssue(frame: PoseFrame, gate: GateResult): FramingIssue | null {
    const out = frame.lm ? partsOutOfPicture(frame.lm, this.body, this.config.tracking.boundsMargin) : [];
    if (!gate.ok) {
      if (gate.reason === 'lowVisibility' && out.length > 0 && !isDim(frame, this.config)) return { kind: 'body', parts: out };
      return gateIssue(frame, gate, this.config);
    }
    if (isDim(frame, this.config)) return { kind: 'dim' };
    if (out.length > 0) return { kind: 'body', parts: out };
    if (this.side && frame.lm && !chosenSideMoreVisible(frame.lm, this.side)) return { kind: 'side' };
    return null;
  }
}

/** True when the frame's brightness was measured and is below `framing.minLuma`. */
export function isDim(frame: PoseFrame, config: TargetsConfig): boolean {
  return frame.luma !== undefined && frame.luma < config.framing.minLuma;
}

/** What is wrong with a frame the gate refused, for the framing message (also used in calibration). */
export function gateIssue(frame: PoseFrame, gate: GateResult, config: TargetsConfig): FramingIssue {
  if (isDim(frame, config)) return { kind: 'dim' };
  if (gate.reason === 'scale') return { kind: 'distance' };
  if (gate.reason === 'noPose' || gate.joint === null) return { kind: 'noPose' };
  return { kind: 'joint', joint: gate.joint, problem: gate.reason === 'outOfFrame' ? 'outOfFrame' : 'lowVisibility' };
}

/** What to fix, in plain words (AC 3). */
export function framingMessage(issue: FramingIssue, side: Side | null): string {
  switch (issue.kind) {
    case 'noPose':
      return "We can't see you yet. Sit so your whole body is in the picture.";
    case 'dim':
      return 'The room looks dim. Turn on more light or face a window.';
    case 'joint':
      return issue.problem === 'outOfFrame'
        ? `Your ${jointLabel(issue.joint)} is at the edge of the picture. Move the camera back a little.`
        : `We can't see your ${jointLabel(issue.joint)} clearly. Make sure nothing blocks it and the room is bright enough.`;
    case 'side':
      return side
        ? `Turn so your ${side} side faces the camera, with your ${side} leg nearer to it.`
        : 'Turn so the camera sees you from the front and a little to one side.';
    case 'body':
      return bodyMessage(issue.parts);
    case 'slow':
      return 'Tracking is running slowly on this device. Close other apps or tabs, then try again.';
    case 'distance':
      return 'Go back to where you were when the set started, at the same distance from the camera.';
    case 'settling':
      return 'Good. Hold still for a moment…';
  }
}

const PART_WORDS: Record<BodyPart, string> = { head: 'head', shoulders: 'shoulders', hips: 'hips', knees: 'knees', feet: 'feet' };

/** "Move back from the camera so your knees and feet are in the picture." (R-V3: names what is out.) */
function bodyMessage(parts: readonly BodyPart[]): string {
  if (parts.length === 0) return 'Move so your whole body is in the picture.';
  if (parts.length === 1 && parts[0] === 'head') return 'Tilt the camera up or move back a little, so your head is in the picture.';
  const words = parts.map((p) => PART_WORDS[p]);
  const list = words.length === 1 ? words[0]! : `${words.slice(0, -1).join(', ')} and ${words.at(-1)!}`;
  return `Move back from the camera so your ${list} are in the picture.`;
}
