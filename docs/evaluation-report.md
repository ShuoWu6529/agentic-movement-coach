# AI Movement Coach pilot: evaluation report

Status: **template** (M7, 2026-12-02). It holds no results yet. Sections are filled in at M8 from the test split, scored once against the freeze lock. Every number comes from `score.py` output or from the consent and take records, and the report says which.

> This is a small feasibility pilot. Its results are not clinically valid and are not clinical evidence. The app is experimental, supports an existing care plan, and does not diagnose or prescribe exercise. The prototype targets below (5°, 95%, 90%, 85%) are project goals, not clinical standards (SPEC 4.5, C-5).

## Summary

_To be filled in at M8: what was tested, on how many volunteers and sets, and which prototype targets were and were not met. Include the numbers either way._

## Sample and consent

_To be filled in at M8 (AC 22):_

- Number of volunteers, and how many sets of each exercise each recorded, per split.
- Which volunteer(s) appear only in the test set, or the reason recorded in `dataset.json` why none does.
- That every volunteer gave documented consent (O-5). No names or identifying details.

## Method

_To be filled in at M8:_

- **Recordings:** the computer, webcam and browser, and the camera positions and lighting conditions (`docs/recording-protocol.md`).
- **Reference angles** (AC 23, R-E3): the method (goniometer, inclinometer or video goniometry, SPEC O-3), who took the readings (by role), and how the reading's time was matched to the video.
- **Labels:** manual repetition counts and the physical therapist's per-attempt assessment (O-8), done without seeing the app's output.
- **Frozen config and code** (R-E9): `configVersion`, config hash, commit and tag from `eval/freeze.lock.json`. Thresholds were tuned on development recordings only; the test split was scored once, against the lock.
- **Scoring:** `eval/score.py --split test`, with the definitions in `docs/definitions.md`.

## Results per exercise (AC 24)

_Paste the "Accuracy per exercise (AC 24)" table from `score.py --split test` here: mean angle error, share of sets with an exact repetition count, feedback precision and feedback recall, for each exercise._

## Prototype targets (AC 25)

_Paste the target table from `score.py --split test`: for each of the four targets, the test-set value and whether it was met. Give the number whether or not the target was met._

## Lighting and camera position (AC 26)

_Paste the results by camera position from `score.py --split test` (at least two positions for sit-to-stand and for shoulder raise; knee extension at its standard side view only), and state the one lighting condition tested (SPEC R-E6, amended 2026-12-06 and 2026-12-07)._

## Failures (AC 26, R-E7)

_Paste every count error, incorrect-feedback case (false positive and false negative) and tracking failure that `score.py --split test` lists, with a short note on each where the cause is known. Nothing is left out._

## Feedback delay (AC 21)

_From live session logs only (`score.py --live-logs`): median and worst delay from onset and from confirmation, over all cues and over advice cues alone, per device; whether the median is at or under 300 ms (O-2); and the tracking-loss delay (AC 16). Say which devices and browsers the logs came from._

## Limitations (AC 27)

- **Small sample.** The pilot has only 2–3 volunteers and a few sets of each exercise. The numbers have wide uncertainty and may not hold for other people, rooms, cameras or computers.
- **Feasibility pilot.** This is a feasibility pilot, built to see whether the approach is workable. It is not a clinical study.
- **Not clinically valid.** The results are not clinically valid and must not be used as clinical evidence, or to judge the app as safe or effective for patients. The prototype targets are project goals, not clinical standards.
- **One therapist's assessment.** Feedback quality is measured against a single physical therapist's labels.
- **Fewer volunteers than planned.** _State the number of volunteers (R-E1, AC 22). With fewer than 2–3, the same person may appear in development and test takes, so the test set checks new recordings, not a new body._
- **Reference angles from the video.** _If video goniometry was used (SPEC O-3), say that the angle error compares the app with joint centres marked by hand on the same image, so it measures pose-model error, not the camera-viewpoint error a goniometer on the body would also show._
- **One lighting condition.** Every take was recorded in the room's normal lighting (SPEC R-E6, amended 2026-12-06). Dimmer or uneven light, or light behind the person, was not tested beyond the framing check's dim-room refusal (AC 19).
- **Tested setup.** _List the computers, browsers and webcams tested, and any not tested (O-6, O-12)._
- **One knee-extension camera position.** Knee extension was tested only at its standard side view (SPEC R-E6, amended 2026-12-07). At a camera turned about 30° toward the front, the pose model mistook one leg for the other during development and the set never started, so results at other placements are unknown.
- _Add any further limitations found at M8._

## Repository checklist (AC 29)

- [ ] Source code (`src/`, `scripts/`).
- [ ] Offline scoring script with usage instructions (`eval/score.py`, `eval/README.md`).
- [ ] Therapist config files (`public/config/targets.json`, frozen; `eval/freeze.lock.json`).
- [ ] This report.
- [ ] Labeled test videos provided or referenced as the consent terms allow (O-5). They are not in this repository.
