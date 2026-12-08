# Definitions (v1, draft)

Status: draft, v0 written in M0, extended in M1 (knee attempt end, attempt indices, tracking reliability, cue conditions) and M2 (sit-to-stand calibration, progress, tempo, cue conditions, the last repetition's cue; after the manual set: calibration hold order, recalibration on Resume, the body-size guard) and M3 (shoulder elevation and trunk lean measurement, shoulder raise counting moment, required joints and cue conditions; after review: the set follows the final raise to its end) and M6 (attempt alignment, and how feedback, angle error and counts are scored). These definitions decide what counts in manual counts, therapist labels and scoring, so they must be settled before M7 (PLANS.md §10). Items marked **(provisional)** are working assumptions (PLANS.md §11). No physical therapist is recruited yet (SPEC O-4b). On 2026-12-06 the owner asked the agent to settle them by best guess, and each one gives its reason. They are the definitions used for development labels (`docs/recording-protocol.md` §6) and for tuning. A therapist reviews them before the test labels are made. If the review changes one, the affected development labels are redone and tuning is checked again; after the freeze, that would need a new freeze, so the report states whether the review happened first. Numbers in `code` are config fields in `public/config/targets.json`. Their values are tuned on development data only (R-E9).

## Angle conventions

Clinical goniometer convention. Angles are in degrees, measured in the camera's real (unmirrored) orientation.

| Angle | 0° means | Larger means | Target field |
|---|---|---|---|
| Knee flexion (`kneeFlexion`) | Knee fully straight | More bent | `kneeExtension.targetFlexionAtMostDeg`: the target is met when flexion is **at most** this |
| Shoulder elevation (`shoulderElevation`) | Arm hanging at the side | Arm raised further out to the side (abduction) | `shoulderRaise.targetElevationDeg`: met when elevation is **at least** this |
| Trunk lean (`trunkLean`) | Trunk at the calibrated baseline tilt | Leaning further sideways, either direction | `shoulderRaise.leanToleranceDeg`: a lean cue fires above this |

Worked examples:

- `targetFlexionAtMostDeg: 10`, `toleranceDeg: 5`. A patient whose knee reaches 14° of flexion meets the target (within 10 + 5). At 17° the attempt has an `insufficient_range` issue.
- `targetElevationDeg: 90`, `toleranceDeg: 10`. An arm that reaches 82° meets the target (within 90 − 10). At 75° it does not.
- `leanToleranceDeg: 10`. A patient who sits with 4° of tilt at calibration and leans to 15° during a raise has leaned 11° from baseline, which is beyond tolerance.

Which angle is used (image-plane 2D or world 3D) per exercise is chosen from live testing in M1–M3 (PLANS.md §10). Knee extension and shoulder raise use the image-plane angle; the world angle is logged next to it (`kneeFlexion3d`, `shoulderElevation3d`).

## Attempt and repetition

- An **attempt** is one movement cycle, whether or not it counts. Therapist labels (or, with no therapist, the AI labeler's; SPEC O-4b) and feedback scoring are per attempt (O-8).
- A **repetition** is an attempt that meets the exercise's completion rule below. Only repetitions increase the on-screen counter.
- An attempt in progress when tracking becomes unreliable is discarded: it is neither an attempt nor a repetition. Completed repetitions are kept (PLANS.md §3) **(provisional)**. *Best guess: keep. It is the safe choice (R-S1): a movement the app did not see is never judged, and the patient never loses a repetition they finished.*

### Seated knee extension

- An attempt starts when flexion drops below `startFlexionDeg`. It ends when flexion returns above `startFlexionDeg`, or when flexion is outside the target band and has risen by `reversalDeg` from the best (smallest) value reached. The reversal end applies only outside the band, so a patient who straightens past the target and settles back inside the band keeps holding (M1: without this, with the default 10° target, 5° tolerance and 10° reversal, a knee that reaches 3° and settles at 13° would end its attempt mid-hold).
- It counts as a repetition when flexion stays within the target band (`targetFlexionAtMostDeg` + `toleranceDeg`) continuously for `holdSeconds`. The repetition counter increases at that moment, while the leg is still up (AC 8). The attempt is logged when it ends.
- **Hold break:** flexion leaves the target band before `holdSeconds` have passed. The hold timer resets. If the attempt then ends without a completed hold, it is logged as not counted with a `hold_break` issue **(provisional)**. *Best guess: keep. A hold is meant to be continuous, so letting go restarts it, and a patient who settles back in the band and holds for the full time still gets the repetition. `KE-HOLD-BREAK` is shown when the hold breaks, even if a later hold in the same attempt completes, so labelers mark `hold_break` for any break (`docs/recording-protocol.md` §6). That makes the cue a true positive, although the logged `issues` of a counted attempt don't list it.*
- An attempt that never reaches the target band has an `insufficient_range` issue.
- After an attempt ends by reversal, or after tracking loss, a new attempt can start only once flexion has returned above `startFlexionDeg`.
- **Grace period** (`graceMs`, M7) **(provisional)**: each of the four changes of state below takes effect only once its condition has held on every frame for `graceMs`; a shorter run changes nothing. An attempt still starts on the first frame below `startFlexionDeg`, with no grace period.
  - A hold starts once flexion has stayed in the band for `graceMs`, and its time counts from the first frame of that run, so a completed hold still means `holdSeconds` in the band.
  - A running hold breaks only once flexion has stayed outside the band for `graceMs`. Until then the hold timer keeps running, but the hold completes only on a frame inside the band.
  - An attempt ends by return or reversal only once that condition has held for `graceMs`; the attempt's logged end is the frame where it took effect.
  - After a reversal or tracking loss, flexion must stay at or above `startFlexionDeg` for `graceMs` before the knee counts as back at rest.
  - With `graceMs` 0 every change takes effect on its first frame, as before M7.

  *Best guess: 300 ms. On the M7 development takes the pose model sometimes put the ankle on the other foot for a few frames while the leg was held straight and still (PLANS.md M7 open point 9), so the angle jumped out of the band by up to 50° and back. Without a grace period, one such frame broke the hold or ended the attempt. The cost: a real dip out of the band shorter than `graceMs` is not a hold break, and a hold break or attempt end reaches the display `graceMs` later. Feedback delay still counts from the frame where the condition began (see Latency).*

### Attempt indices and tracking loss

- Each attempt gets the next `index` when it starts. An attempt discarded because of tracking loss is not logged, so it leaves a gap in the indices. Scoring aligns app attempts with labeled attempts by time (`tStart`–`t` of the `attempt` event), not by index.
- If tracking is lost after an attempt's repetition was counted, the repetition is kept and the attempt is logged as counted, ending at the first unreliable frame. The same applies when the set ends mid-attempt.

### Sit-to-stand

- **Shoulder height** is the mean image y of the two shoulders, in pixels. Both shoulders are averaged, so it does not depend on which side faces the camera. Only trunk joints (both shoulders and hips) are required, because the chair can hide the legs (M0.5 S6).
- **Calibration** takes two still holds, each of `calibration.durationMs` (restarted by movement beyond `calibration.maxMotion`). Each records the shoulder height, the **trunk length** (shoulder midpoint to hip midpoint, pixels) and the **shoulder width** (distance between the shoulders, pixels).
  1. The patient is asked to sit still, then to stand still.
  2. The second hold counts only if its shoulder height differs from the first by at least `minStandRise` trunk lengths (of the first hold); a still pose closer than that is ignored.
  3. The lower of the two in the picture is the seated height, the higher the standing height, whichever came first. So a patient who stands still for a moment before sitting down is still calibrated correctly (found in the M2 manual set, 2026-11-28).
  4. Both holds must be at the same distance from the camera. If the larger of the two shoulder widths exceeds the smaller by more than `maxScaleChange` (as a fraction), the newer hold replaces the first, and calibration waits for the other position again. So a hold taken while standing at the laptop, after pressing Start set or Resume, is not used as the standing height (found in review, 2026-11-28). Worked example: with `maxScaleChange: 0.3`, a first hold 150 px wide and a second 105 px wide (150 / 105 = 1.43) do not pair up; the 105 px hold becomes the first.

  An unreliable frame restarts calibration from the first hold. The set starts after the countdown, during which the patient sits down again. **After tracking loss, Resume repeats both holds** before the countdown, because the camera may have moved while the patient was at the laptop (in the M2 manual set, covering the camera tilted the laptop lid and moved the whole body about 45 px in the picture).
- **Progress** is the normalized height of the shoulders between the calibrated seated height (0) and standing height (1): (seated − current) / (seated − standing). It can go below 0 (leaning forward while seated) or above 1.
- **Attempt:** starts when progress rises above `sitFrac` and ends when it returns to `sitFrac` or below. Its `peak` is the highest progress reached.
- **Cycle:** seated (progress at most `sitFrac`), then standing (progress at least `standFrac`), then seated again. One full cycle is one repetition. The counter increases when the patient is seated again (AC 10). A dip below `standFrac` that does not reach `sitFrac` ("double bounce") stays in the same attempt.
- A rise that does not reach `standFrac` before returning to seated is an attempt that does not count. It has no tempo and no issue.
- **Rise time:** from the first frame above `sitFrac` to the first frame at or above `standFrac`. **Lower time:** from the first frame below `standFrac` after the last standing frame, to the first frame at or below `sitFrac`. Outside `riseMs` or `lowerMs` gives a `too_fast` or `too_slow` issue. An attempt lists each category once, even if both the rise and the lower had it.
- When the set starts, and after tracking loss, a new attempt can start only once progress is at or below `sitFrac`, so sitting down after the standing calibration is not a repetition, and a stand made while tracking was lost is never completed.
- **Body-size guard:** during the active set, a frame whose shoulder width differs from the calibrated width (the mean of the seated and standing holds) by more than `maxScaleChange`, as a fraction, is unreliable, exactly as if a required joint were out of view: no measurements, no cue, the attempt in progress discarded, and the set pauses after `tracking.unreliableAfterMs`. When the first unreliable frame of the run that paused the set failed this guard, the paused screen also says to go back to the same distance from the camera, until Resume is offered. It catches the patient walking toward or away from the camera, for example to reach the laptop, which otherwise reads as sitting down (a false repetition in the M2 manual set). Worked example: calibrated widths 155 and 176 px give a reference of 165.5 px; with `maxScaleChange: 0.3`, widths from about 116 to 215 px are accepted.

Worked example: `minStandRise: 0.4`. A patient whose seated trunk length is 120 px must raise the shoulders at least 48 px above the seated height for the standing hold to count. With a seated height of y = 220 and a standing height of y = 124, a shoulder height of y = 140 is progress (220 − 140) / (220 − 124) = 0.83, below `standFrac: 0.85`.

### Shoulder raise (lateral, one arm)

- **Camera and arm:** front-facing camera, one arm per set, the side chosen by the patient (PLANS.md §11). Sides are anatomical, read from the unmirrored landmarks.
- **Shoulder elevation** (`shoulderElevation`) is the image-plane angle at the chosen shoulder between the upper arm (shoulder to elbow) and the trunk midline pointing down (shoulder midpoint to hip midpoint), unsigned, 0–180°. It is measured against the trunk, as a goniometer measures abduction, not against the image vertical, so a sideways lean does not raise it. A front camera cannot tell an arm raised out to the side from one swung across the body; v1 assumes a lateral raise.
- **Trunk tilt** (`trunkTilt`) is the image-plane angle of the trunk midline (hip midpoint to shoulder midpoint) from the image vertical, signed (positive toward the image's right). **Trunk lean** (`trunkLean`) is the absolute difference between this frame's tilt and the tilt recorded at calibration, so leaning either way counts and a patient who sits a little tilted is not cued for it.
- **Calibration** is one still hold of `calibration.durationMs`, arms relaxed at the sides. Its baseline records `trunkTilt` (the reference for lean) and `shoulderElevation` (the resting elevation, logged only). Resume does not recalibrate.
- An attempt starts when elevation rises above `resetElevationDeg` and ends when it falls back below it.
- It counts as a repetition on the frame its elevation first reaches the target (`targetElevationDeg` − `toleranceDeg`), while the arm is still up (AC 12). It counts at most once: an arm that hovers around the target, or dips without going below `resetElevationDeg`, stays in the same attempt. The attempt is logged when it ends; its `peak` is the highest elevation reached.
- **The last repetition:** because the count comes while the arm is still rising, the set does not end on that frame. Counting stops, and the set screen stays up until the final attempt ends (the arm back below `resetElevationDeg`), so its `peak` and any lean during it are recorded in full, as for every other attempt. An unreliable frame or End set ends the set before that; the counted attempt is then logged with the peak reached so far (found in review, M3).
- Peak elevation below the target gives an `insufficient_range` issue. Lean beyond `leanToleranceDeg` from the calibrated baseline on any frame of the attempt gives a `trunk_lean` issue. A lean while the arm is below `resetElevationDeg` is not part of any attempt.
- When the set starts, and after tracking loss, a new attempt can start only once elevation is below `resetElevationDeg`, so an arm still raised after Resume is never counted.

### Config consistency

The config loader rejects values that would make these definitions impossible:

- `startFlexionDeg` must be greater than `targetFlexionAtMostDeg` + `toleranceDeg`.
- `sitFrac` must be less than `standFrac`.
- `minStandRise` is between 0.05 and 2 trunk lengths; `maxScaleChange` between 0.05 and 1.
- `resetElevationDeg` must be less than `targetElevationDeg` − `toleranceDeg`, and at least 1°: elevation is unsigned, so with a 0° threshold no attempt could ever start (found in review, M3).
- `cues.dwellMs` must have an entry for every `advice` rule.

## Tracking reliability

- A frame is **unreliable** if no pose is detected, if any required joint has visibility below `tracking.minVisibility`, or if any required joint lies within `tracking.boundsMargin` of the frame edge. Knee extension requires the chosen side's hip, knee and ankle. Sit-to-stand requires both shoulders and both hips, and during the set its frames must also pass the body-size guard (see Sit-to-stand above). Shoulder raise requires the chosen arm's shoulder and elbow and both shoulders and both hips (the trunk midline); the wrist is not required.
- On an unreliable frame during the set, the cue display clears, the attempt in progress is discarded, and the log row has `trackingOk: false`, no angle and no movement cue. After `tracking.unreliableAfterMs` of unreliable frames the set pauses ("can't see you well").
- **Stalled camera:** if no frame is delivered for more than two frame intervals at `tracking.minFps` (2 × 1000 / `minFps` ms of wall time), the app injects "no pose" frames, so a frozen camera counts as unreliable tracking. With `minFps: 12` that is about 167 ms.

## Whole-body framing (v2)

Added in v2 (SPEC R-V3, O-13). It changes only when a set may start or resume, not how a set counts or cues (SPEC G-2).

- Before calibration, and again before an automatic resume, the framing check passes only when, on every frame for `framing.stableMs`, the whole body is **in the picture** as well as v1's conditions (reliable frames, the side check, `tracking.minFps`, `framing.minLuma`).
- **In the picture** means the landmark's image position lies at least `tracking.boundsMargin` from every edge, the same margin the per-frame gate uses. Positions only: visibility is not checked for these landmarks, because in a side view the far leg is hidden behind the near one and scores low while it is plainly inside the picture. Visibility stays on the exercise's required joints (Tracking reliability above).
- **Whole body**, by landmark: head (the nose), both shoulders, both hips, both knees and both ankles, for seated knee extension and sit-to-stand. For shoulder raise, head to knees: the ankles are not required (O-13), because a front view framed for a raised arm often leaves the feet out.
- Once the set has started, the whole-body check plays no part: the per-frame gate alone decides whether a frame is reliable, as in v1. Calibration also uses the gate alone; losing tracking there restarts calibration in place, as in v1.
- **Message:** the framing message names the parts that are out, head to feet ("Move back from the camera so your feet are in the picture"). A required joint at the edge of the picture is still named on its own, as in v1, and the room-too-dim message comes first.

Worked example: `boundsMargin: 0.02` in a 1280 × 720 picture. The far ankle at y = 708 px (0.983) is out of the picture (below 0.98 of the height is inside), so knee extension does not pass framing, even though the chosen leg's ankle, at 690 px, is reliable.

## Cue conditions (seated knee extension)

Every cue passes through one cue gate (PLANS.md §2). A condition must hold for its `cues.dwellMs` before the cue is shown. Each episode of a condition shows its cue at most once, the same rule is not shown again within `cues.cooldownMs`, and a cue stays up for `cues.displayMs` or until replaced. When a new attempt starts, an advice cue about an earlier attempt is cleared at once, so advice is never on screen during an attempt it does not describe (for example "straighten more" while the next attempt is already at the target, AC 9). Positive feedback is not cleared this way. Advice wins over positive feedback on the same frame.

| Rule ID | Kind | Condition holds | `attemptIndex` |
|---|---|---|---|
| `KE-RANGE-LOW` | advice | From the frame an attempt ends without reaching the target band, until the next attempt starts. Its onset is the frame where the end condition began, `graceMs` before the attempt ends | The attempt that fell short |
| `KE-HOLD-BREAK` | advice | From the frame a running hold breaks, until the knee re-enters the band, the hold completes, or the next attempt starts. Its onset is the frame where the knee left the band, `graceMs` before the hold breaks | The attempt whose hold broke |
| `KE-HOLD-DONE` | positive | The frame a hold completes and the repetition is counted (an event, no dwell) | The counted attempt |

A cue that would commit on the frame that completes the last repetition is not shown or logged, because the summary replaces the set screen on that frame. So the final `KE-HOLD-DONE` of a completed set has no cue event. The exception is advice about the final attempt (M2): if an advice condition holds on that frame, counting stops and the set screen stays up until that cue has been shown for `cues.displayMs`, or until it can no longer be shown (blocked by `cues.cooldownMs`). Shoulder raise also keeps the set screen up while its final attempt is still in progress (see Shoulder raise above). In that window the final attempt's conditions stay live, without counting: a lean that ends before its dwell gives no cue, and a lean beyond tolerance that starts after the count is cued like any other (found in review, M3). The set ends once the final attempt has ended and its advice cue is no longer pending or on screen. An unreliable frame ends the set at once. No knee rule holds on that frame, so knee behaviour is unchanged; for sit-to-stand it lets the last repetition's lower-tempo cue appear (AC 11).

`KE-RANGE-LOW` is tied to the end of the attempt on purpose: it never fires during an attempt that later reaches the target, so per-attempt scoring (O-8) is not penalized for a patient who is still moving. Its feedback delay therefore includes the configured dwell.

## Cue conditions (sit-to-stand)

The same cue gate rules apply as for the knee. Tempo is judged when each part of the cycle completes, never while the patient is still moving.

| Rule ID | Kind | Condition holds | `attemptIndex` |
|---|---|---|---|
| `STS-RISE-FAST` / `STS-RISE-SLOW` | advice | From the frame progress reaches `standFrac` with a rise time below / above `riseMs`, until the next attempt starts | The attempt that rose |
| `STS-LOWER-FAST` / `STS-LOWER-SLOW` | advice | From the frame the repetition counts (seated again) with a lower time below / above `lowerMs`, until the next attempt starts | The counted attempt |
| `STS-TEMPO-GOOD` | positive | The frame a repetition counts with both times in range (an event, no dwell) | The counted attempt |

## Cue conditions (shoulder raise)

The same cue gate rules apply as for the knee.

| Rule ID | Kind | Condition holds | `attemptIndex` |
|---|---|---|---|
| `SR-RANGE-LOW` | advice | From the frame an attempt ends without reaching the target, until the next attempt starts | The attempt that fell short |
| `SR-LEAN` | advice | While trunk lean is beyond `leanToleranceDeg` during an attempt; it ends when the lean returns within tolerance or the attempt ends | The attempt in progress |
| `SR-RANGE-GOOD` | positive | The frame a repetition counts, if the attempt has not leaned beyond tolerance so far (an event, no dwell) | The counted attempt |

`SR-RANGE-GOOD` is left out for an attempt that has leaned, as `STS-TEMPO-GOOD` is for a repetition with a tempo issue, so "good height" never replaces the lean cue while the patient is still leaning (M3). `SR-LEAN` is judged live, so its cue can appear during the raise; a lean shorter than `cues.dwellMs['SR-LEAN']` still gives the attempt its `trunk_lean` issue, but no cue.

## Best angle

Peak extension (smallest flexion) for the knee, peak elevation for the shoulder **(provisional)**. *Best guess: keep. It is what a goniometer reading at the patient's best repetition would show.* Sit-to-stand measures no angle: its summary reports tempo instead (mean and per-repetition rise and lower times against `riseMs` and `lowerMs`; owner decision, 2026-11-27).

## Issue categories

The shared vocabulary of rule IDs (`src/core/rules/registry.ts`) and therapist labels.

| Category | Meaning | Rule IDs |
|---|---|---|
| `insufficient_range` | Target angle not reached in the attempt | `KE-RANGE-LOW`, `SR-RANGE-LOW` |
| `hold_break` | Knee hold broken before it completed | `KE-HOLD-BREAK` |
| `too_fast` | Rise or lower faster than the configured range | `STS-RISE-FAST`, `STS-LOWER-FAST` |
| `too_slow` | Rise or lower slower than the configured range | `STS-RISE-SLOW`, `STS-LOWER-SLOW` |
| `trunk_lean` | Sideways lean beyond tolerance from baseline | `SR-LEAN` |

Rule kinds: `advice` rules carry a category and are scored. `positive` and `status` rules carry none and are not scored. Only `status` messages may show while tracking is unreliable.

## Feedback matching rule (O-8)

For each attempt, the therapist (or, with no therapist, the AI labeler under the labeling guide; SPEC O-4b, decided 2026-12-07) labels the set of issue categories that occurred. For each `advice` cue the app showed, its `attemptIndex` links it to an app attempt (an `attempt` event in the session log). Positive and status cues are not scored.

**Alignment** (settled in M6 by the owner, 2026-11-30) **(provisional)**: each app attempt (`tStart`–`t` of its `attempt` event) is aligned with the labeled attempt (`tStart`–`tEnd` in the label file) it overlaps most in time. There is no extra tolerance: the overlap must be more than 0 ms, so attempts that only touch do not align. A tie goes to the earlier labeled attempt. Several app attempts may align with one labeled attempt. *Best guess: keep. Hand-marked start and end times are rough, and the app starts an attempt at a threshold (for example `startFlexionDeg`) rather than at the first movement, but one movement cycle overlaps its own label far more than a neighbour's.*

- **True positive:** a labeled issue of an attempt, with an advice cue of that category on an app attempt aligned with it. Several such cues count once per labeled attempt and category.
- **False positive:** an advice cue whose category the aligned labeled attempt does not have, or whose app attempt aligns with no labeled attempt. These count once per app attempt and category, like true positives. A cue with no logged attempt (`attemptIndex` null, or an attempt discarded by tracking loss) counts on its own.
- **False negative:** a labeled issue with no such cue. A set with no session log (the set did not start) has every labeled issue as a false negative.
- Precision = TP / (TP + FP). Recall = TP / (TP + FN). Both are per exercise, and pooled over all exercises for the target table. With no cues, precision is not measured; with no labeled issues, recall is not measured.

## Angle error and count accuracy

Settled in M6 by the owner, 2026-11-30 **(provisional)**. *Best guess: keep. Readings are taken at held poses, so the angle barely changes within 100 ms, and at 30 fps the nearest frame is at most about 17 ms away.*

- **Label times** are in ms of video time, the clock of a session log replayed from the video's trace (`extract` writes the video's media time as frame `t`).
- **Angle error** is |app angle − reference| for each reference reading (R-E3): a goniometer or inclinometer reading, or video goniometry, joint centres marked by hand on the video frame (SPEC O-3, `docs/recording-protocol.md` §6). The app angle is the log angle named by the reading's `joint` (`kneeFlexion`, `shoulderElevation` or `trunkLean`), at the reliable frame (`trackingOk`, angle not null) nearest the reading's `tVideo`, within 100 ms; a tie goes to the earlier frame. A reading with no such frame is listed as a tracking failure and left out of the mean. Mean angle error is the mean over an exercise's readings. Sit-to-stand measures no angle.
- **Count accuracy** (R-E4): a set's repetition count is the `rep` of its last log frame (0 with no log), and it is exactly correct when it equals the manual count.

## Latency

Each `cue` event in the session log records three times (PLANS.md §5), all in ms on the frame clock:

- `onsetT`: the frame in which the rule's condition first became true. When an engine waits out a grace period before reporting a condition (knee extension, `graceMs`), `onsetT` is the frame where the underlying condition began, not the frame it was reported, and the dwell counts from there too. So the grace period is part of the measured delay.
- `confirmT`: the frame in which its dwell time (`cues.dwellMs[ruleId]`) was met.
- `shownAt`: the next animation frame after the cue was committed for display.

In a live session, `shownAt` is the frame-clock time of the first animation frame after the commit. Only cues published to the display get one. For a session replayed from a pose trace (`device.clock: 'trace'`) there is no display clock, so `shownAt` equals `confirmT`; delay is not measured from replays (PLANS.md §7).

**Feedback delay** is `shownAt − onsetT`. The report also gives `shownAt − confirmT`. The O-2 target is a median of 300 ms or less, with the worst case reported. Delay is measured in live sessions on target devices, not in replay (PLANS.md §7): `score.py` takes it from live logs only (`device.clock` `captureTime` or `callback`), over every cue and over advice cues alone.

Tracking-loss delay is `tracking_lost.t − firstBadT` (AC 16: within 1 s).

## Video and review (v2)

Added in v2 (SPEC R-V6–R-V8). The review reads the session log; it changes nothing about how a set counts or cues (SPEC G-2), and delay is still the on-screen delay above (AC 21).

- **Recording start** (`recording.startT`, session log v3): the frame-clock time (ms) of the newest camera frame the browser had delivered when the recorder was started, whether or not the pose model had processed it yet. Recording starts on the frame that begins the countdown leading into the set. If that countdown returns to set-up before the set starts, the recording is dropped and the next countdown starts a new one.
- **Video time** of a log time `t`: `(t − recording.startT) / 1000` s.
- **Repetition** on the timeline: the first frame whose `rep` reached that count, as the counter showed it.
- **Cue** on the timeline: the cue event's `shownAt`, with its rule's registry text. Status messages are not listed.
- **Pause** on the timeline: from `tracking_lost.t` (when "can't see you well" was shown) to the next `active` phase event, or to the end of the set if it never resumed; the `tracking_recovered` time is noted inside it. The pause includes the automatic resume's position check and countdown, during which no cue can be shown either.

Worked example: `recording.startT` 16 528 ms and a cue with `shownAt` 31 125 ms: the cue is at 14.60 s of the video, and selecting it starts the video at 12.60 s.

## Spoken cues (v2)

Added in v2 (SPEC R-V10). Speech reads what the set screen shows; it changes nothing about how a set counts or cues (SPEC G-2), and delay is still the on-screen delay above (AC 21).

- **What is spoken:** each cue on the frame it is committed for display, in the rule registry's text; the repetition count when it goes up ("3 of 10."); the calibration prompt (again when its text changes, or when calibration restarts after an interruption); the countdown's opening prompt; "can't see you well" (the `ST-TRACKING-LOST` text, with what to fix when the pause has a specific cause); and the end of the set. A cue and a count on the same frame are one utterance, cue first.
- **Replacing:** each new message replaces the one being spoken. The countdown's later numbers are the exception: one is spoken only when nothing else is being spoken, and skipped otherwise.
- **Stopping (R-S1):** speech of a cue stops on the first frame whose tracking is unreliable, or on the frame the cue is no longer shown (its display time ended, an attempt it does not describe started, or the set paused). While the set is paused only the status message is spoken.
- **`spokenAt`** (cue events, session log v3): the frame-clock time (ms) at which the browser reported that the cue's utterance started to be heard (`SpeechSynthesisUtterance` `start` event). A cue whose utterance was replaced or stopped before it started has no `spokenAt`. **Spoken delay** is `spokenAt − shownAt`; it is logged for information, not an AC 21 result.

## Custom exercises (v3, draft)

Added in v3 (SPEC R-W6–R-W8, O-19, O-20), drafted at W0 for the owner and settled before W3's code. Custom exercises are not evaluated (SPEC G-6): nothing here was checked against labeled data, and none of it changes the three built-in exercises (SPEC G-5). Fields in `code` belong to the exercise's **definition** (stored on the computer, R-W8) unless they are named as `custom.json` fields (the generator's settings) or `targets.json` fields (shared tracking, framing, smoothing, calibration and cue settings, unchanged).

### Measures

Image-plane angles in degrees, unsigned, 0–180°, from image landmarks in the camera's real (unmirrored) orientation with the picture's aspect ratio applied, as the built-in angles are. Sides are anatomical.

| Measure | Angle at | Between | 0° means | Larger means |
|---|---|---|---|---|
| Elbow bend (`elbowFlexion`) | the elbow | the upper arm (elbow to shoulder) and the forearm (elbow to wrist), as 180° minus the inner angle | arm straight | more bent |
| Knee bend (`kneeFlexion`) | the knee | thigh (knee to hip) and shin (knee to ankle), as for knee extension | leg straight | more bent |
| Hip bend (`hipFlexion`) | the hip | trunk (hip to shoulder) and thigh (hip to knee), as 180° minus the inner angle | trunk and thigh in line | more bent |
| Arm elevation (`armElevation`) | the shoulder | upper arm (shoulder to elbow) and the trunk midline pointing down, as `shoulderElevation` | arm at the side | arm raised further |

A measure is computed only on a frame where its three landmarks pass the per-frame gate (`tracking.minVisibility`, `tracking.boundsMargin`), and is smoothed with `targets.json`'s `smoothing`.

**Required joints:** the measure's three landmarks on its side, plus both shoulders and both hips (the trunk; for `armElevation` the trunk midline needs them anyway).

### Direction and zones

The definition holds absolute angles: `restDeg` (where each repetition starts and ends), `targetDeg`, `toleranceDeg`, `startDeg` and `returnDeg`. The movement's **direction** is the sign of `targetDeg − restDeg`: towards larger angles for a push-up (straight arms to bent), towards smaller for a knee extension (bent to straight). **Progress** of an angle `a` is `(a − restDeg) × direction`, so progress grows towards the target either way.

- **Target zone:** progress at least `|targetDeg − restDeg| − toleranceDeg`. Going beyond the target is inside the zone.
- **Start line:** `startDeg`, between rest and target. **Return line:** `returnDeg`, between rest and the start line, so an angle wobbling at the start line cannot start and end attempts on alternate frames.

### Attempt and repetition

- An attempt starts on the first frame whose progress passes the start line. It ends once progress has fallen back below the return line for `graceMs`; the attempt's logged end is the frame that happens.
- **Without a hold** (`holdSeconds` 0): it counts as a repetition on the first frame inside the target zone, while the movement is still going (as shoulder raise counts). It counts at most once: hovering at the target, or dipping without falling below the return line, stays in the same attempt.
- **With a hold:** it counts when progress stays inside the target zone continuously for `holdSeconds` (as knee extension counts). A hold starts once progress has been in the zone for `graceMs`, and its time counts from the first frame of that run. A hold breaks once progress has been outside the zone for `graceMs`; the hold timer resets, and if the attempt ends without a completed hold it is not counted and has a `hold_break` issue.
- An attempt that ends without reaching the target zone has an `insufficient_range` issue.
- **Repetition length** is the attempt's `tEnd − tStart`. A counted attempt whose length is below / above `tempoMs` has a `too_fast` / `too_slow` issue.
- **Peak** is the angle with the greatest progress during the attempt (the smallest for a knee extension, the largest for a push-up).
- **The last repetition:** the set stays open after the last count until that attempt ends, so its peak and length are known and its tempo cue can be shown, as for shoulder raise and sit-to-stand.
- **Tracking loss:** as for the built-in exercises, the attempt in progress is discarded and completed repetitions are kept. After a loss, or when the set starts, a new attempt can start only once progress has been below the return line.
- **Calibration:** one still hold of `calibration.durationMs` in the starting position (`targets.json`). The baseline records the measured angle at rest, logged only; it does not move `restDeg` or any other threshold. Resume does not recalibrate.

### Cue conditions (custom)

The same cue gate rules apply as for the knee, with dwell times from the definition's `dwellMs`.

| Rule ID | Kind | Condition holds | `attemptIndex` |
|---|---|---|---|
| `CU-RANGE-LOW` | advice | From the frame an attempt ends without reaching the target zone, until the next attempt starts. Onset `graceMs` before the end, where the return began | The attempt that fell short |
| `CU-HOLD-BREAK` | advice | Definitions with a hold only: from the frame a running hold breaks, until progress re-enters the zone, the hold completes or the next attempt starts. Onset `graceMs` before the break | The attempt whose hold broke |
| `CU-TOO-FAST` / `CU-TOO-SLOW` | advice | From the frame a counted attempt ends with a length below / above `tempoMs`, until the next attempt starts | The counted attempt |
| `CU-RANGE-GOOD` | positive | The frame a repetition counts (an event, no dwell) | The counted attempt |

### Generator

How a definition is made from a clip's pose trace (PLANS §14.3). Every number named is a `custom.json` field.

1. The clip is refused if it is longer than `clip.maxSeconds`, or if fewer than `clip.minReliableShare` of its frames have a pose.
2. Each of the eight candidates (four measures, two sides) is skipped if it is computed on fewer than `clip.minReliableShare` of frames, or if its **range** (5th to 95th percentile) is under `clip.minRangeDeg`.
3. **Rest** is the level the series holds at the clip's start: the median of its first still stretch (motion under `calibration.maxMotion` for `calibration.durationMs`), or, if there is none, whichever of the series' lowest or highest 10% the first reliable frame is nearer, by median. The far end of the range is the other one.
4. **Repetitions:** with rest at 0 and the far level at 1, a repetition starts above `segment.startFrac` and ends back below `segment.returnFrac`, and must last between `segment.minRepMs` and `segment.maxRepMs`.
5. **Choice:** each candidate scores repetitions × range × (1 − the coefficient of variation of repetition length, floored at 0). The best score wins; within `segment.tieFrac` of it, the side with the higher mean visibility of its three landmarks wins. Fewer than `clip.minReps` repetitions for the winner refuses the clip.
6. **Derived values:** `targetDeg` is the median repetition peak; `toleranceDeg` is the larger of `derive.minToleranceDeg` and `derive.toleranceFrac` × range; `startDeg` and `returnDeg` sit at `segment.startFrac` and `segment.returnFrac` of the way from rest to the target; `holdSeconds` is the median time the peaks stay within the tolerance, rounded down to 0.5 s, if that is at least `derive.holdMinMs`, else 0; `tempoMs` is the median repetition length × (1 − `derive.tempoMargin`) to × (1 + `derive.tempoMargin`); `graceMs` and `dwellMs` are copied from `derive.graceMs` and `cues.dwellMs`; `reps` starts at `derive.defaultReps`.
7. **View:** shoulder width ÷ trunk length (shoulder midpoint to hip midpoint), median over the repetitions: at least `view.frontRatio` is a front view, at most `view.sideRatio` a side view, otherwise angled. A side view gets the framing side check for the chosen side.
8. **Whole-body parts** for framing: head (nose), shoulders, hips, knees and ankles, each pair kept when both are inside the picture margin on at least `framing.minShare` of the repetitions' frames; the measure's own joints are always kept.

Worked example: a side-view clip of eight push-ups, left side nearer the camera. Left `elbowFlexion` holds about 8° at the start, with peaks at 85–95° (range about 84°); `kneeFlexion` and `hipFlexion` barely move. With `startFrac` 0.3, `returnFrac` 0.15, `toleranceFrac` 0.1 and `minToleranceDeg` 5: rest 8°, target 90° (median peak), tolerance 8.4°, start line 32.6°, return line 20.3°. A push-up whose elbow reaches 82° counts (progress 74 ≥ 82 − 8.4 = 73.6); one that reaches 75° ends with `CU-RANGE-LOW`. Right `elbowFlexion` scores almost the same but is less visible, so the exercise is "Elbow bend, left side, camera to the side".
