<!-- The evaluation report template as it stood before M8 filled it in (docs/evaluation-report.md at 289f4e4).
     Kept so the report checker's tests can fill in a template; the real report is checked as it is. -->
# AI Movement Coach pilot: evaluation report

Status: **template** (M7, 2026-12-02; placeholders marked for M8). It holds no results yet. Sections are filled in at M8 from the test split, scored once against the freeze lock. Every number comes from `score.py` output or from the consent and take records, and the report says which. When it is filled in, change this status line, and run `eval/check_report.py` on the `score.py` tables (`eval/README.md`, "Test split and report").

> This is a small feasibility pilot. Its results are not clinically valid and are not clinical evidence. The app is experimental, supports an existing care plan, and does not diagnose or prescribe exercise. The prototype targets below (5°, 95%, 90%, 85%) are project goals, not clinical standards (SPEC 4.5, C-5).

## Summary

**To fill in (M8):** what was tested, on how many volunteers and sets, and which prototype targets were and were not met. Include the numbers either way.

## Sample and consent

**To fill in (M8)** (AC 22):

- Number of volunteers, and how many sets of each exercise each recorded, per split.
- Which volunteer(s) appear only in the test set, or the reason recorded in `dataset.json` why none does.
- That every volunteer gave documented consent (O-5). No names or identifying details.

## Method

**To fill in (M8):**

- **Recordings:** the computer, webcam and browser, and the camera positions and lighting conditions (`docs/recording-protocol.md`).
- **Reference angles** (AC 23, R-E3): the method (goniometer, inclinometer or video goniometry, SPEC O-3), who took the readings (by role), and how the reading's time was matched to the video.
- **Labels:** manual repetition counts and the per-attempt feedback assessment (O-8), done without seeing the app's output. Say who wrote the assessment: the physical therapist, or, with no therapist (SPEC O-4b), the AI labeler (Claude), applying the written labeling guide (`docs/recording-protocol.md` §6) to still frames of the raw video, in a session that saw only the guide and the frames, before any test trace or log existed. Say how the second, independent labeling pass was made.
- **Frozen config and code** (R-E9): `configVersion`, config hash (at least its first 12 characters), commit and tag from `eval/freeze.lock.json`. Thresholds were tuned on development recordings only; the test split was scored once, against the lock.
- **Feedback delay:** live sets on the frozen build, on which computers and browsers. Only live logs from the locked config and commit are counted.
- **Scoring:** `eval/score.py --split test`, with the definitions in `docs/definitions.md`.

## Results per exercise (AC 24)

**To fill in (M8):** paste the "Accuracy per exercise (AC 24)" table from `score.py --split test` here: mean angle error, share of sets with an exact repetition count, feedback precision and feedback recall, for each exercise.

## Label agreement (R-E5, O-4b)

**To fill in (M8):** paste the "Label agreement (R-E5, O-4b)" table and every label disagreement from `score.py --split test`. With AI labels, say that the agreement is between two AI passes, so it measures consistency, not correctness. With a therapist's labels and no second pass, say so.

## Prototype targets (AC 25)

**To fill in (M8):** paste the target table from `score.py --split test`: for each of the four targets, the test-set value and whether it was met. Give the number whether or not the target was met.

## Lighting and camera position (AC 26)

**To fill in (M8):** paste the results by lighting condition and by camera position from `score.py --split test` (at least two positions for sit-to-stand and for shoulder raise; knee extension at its standard side view only), and state the one lighting condition tested (SPEC R-E6, amended 2026-12-06 and 2026-12-07).

## Failures (AC 26, R-E7)

**To fill in (M8):** paste every count error, incorrect-feedback case (false positive and false negative) and tracking failure that `score.py --split test` lists. Add a short note on each where the cause is known, after the listed text on the same line. Nothing is left out.

## Feedback delay (AC 21)

**To fill in (M8):** from live session logs of the frozen build only (`score.py --live-logs`): paste the delay table (median and worst delay from onset and from confirmation, over all cues and over advice cues alone; whether the median is at or under 300 ms, O-2; and the tracking-loss delay, AC 16). Say which devices and browsers the logs came from.

## Limitations (AC 27)

- **Small sample.** The pilot has only 2–3 volunteers and a few sets of each exercise. The numbers have wide uncertainty and may not hold for other people, rooms, cameras or computers.
- **Feasibility pilot.** This is a feasibility pilot, built to see whether the approach is workable. It is not a clinical study.
- **Not clinically valid.** The results are not clinically valid and must not be used as clinical evidence, or to judge the app as safe or effective for patients. The prototype targets are project goals, not clinical standards.
- **One therapist's assessment.** **To fill in (M8):** keep this line only if a physical therapist labeled the test takes, and delete this instruction: Feedback quality is measured against a single physical therapist's labels.
- **No therapist.** **To fill in (M8):** keep this line if the AI labeler labeled the test takes (SPEC O-4b), and delete this instruction: No physical therapist took part. The test labels were written by an AI labeler (Claude) applying a written guide to still video frames, so feedback precision and recall measure agreement with that guide, not clinical judgement. The label agreement is between two AI passes and measures consistency, not correctness. No clinician reviewed the definitions, the labeling guide or the cue wording (R-S2, R-S3), and the targets in the config are the research team's, not a therapist's.
- **Fewer volunteers than planned.** **To fill in (M8):** state the number of volunteers (R-E1, AC 22). With fewer than 2–3, the same person may appear in development and test takes, so the test set checks new recordings, not a new body.
- **Reference angles from the video.** **To fill in (M8):** if video goniometry was used (SPEC O-3), say that the angle error compares the app with joint centres marked by hand on the same image, so it measures pose-model error, not the camera-viewpoint error a goniometer on the body would also show. Otherwise delete this line.
- **Scores from replays.** Every test score comes from replaying the video's pose trace at the video's frame rate, about 30 fps. The live app processes fewer frames (about 20 fps on the laptop in M5), and in M6 thinning a trace to about 15 or 10 fps lowered attempt peaks by up to 1° or 2° (PLANS.md, M7 open point 4). Feedback delay is the exception: it comes from live sets.
- **One lighting condition.** Every take was recorded in the room's normal lighting (SPEC R-E6, amended 2026-12-06). Dimmer or uneven light, or light behind the person, was not tested beyond the framing check's dim-room refusal (AC 19).
- **Tested setup.** **To fill in (M8):** list the computers, browsers and webcams tested, and any not tested (O-6, O-12).
- **One knee-extension camera position.** Knee extension was tested only at its standard side view (SPEC R-E6, amended 2026-12-07). At a camera turned about 30° toward the front, the pose model mistook one leg for the other during development and the set never started, so results at other placements are unknown.
- **To fill in (M8):** add any further limitations found at M8, or delete this line.

## Repository checklist (AC 29)

- [ ] Source code (`src/`, `scripts/`).
- [ ] Offline scoring script with usage instructions (`eval/score.py`, `eval/README.md`).
- [ ] Therapist config files (`public/config/targets.json`, frozen; `eval/freeze.lock.json`).
- [ ] This report.
- [ ] Labeled test videos provided or referenced as the consent terms allow (O-5). They are not in this repository.
