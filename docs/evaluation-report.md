# AI Movement Coach pilot: evaluation report

Status: **completed** (M8, 2026-12-07; reviewed and accepted by the owner the same day; notes on sit-to-stand tempo and one count in the limitations corrected after the M8 review, with no number or table changed). A version 2 note was added before the Summary at the v2 release (2026-12-08); nothing else changed. The test split was scored once against the freeze lock. The tables below are pasted unchanged from `eval/score.py --split test`, and `eval/check_report.py` passes on them. The counts of volunteers, takes and live sets come from the dataset (`data/eval/dataset.json` and the label files) and the live session logs, which stay outside this repository.

> This is a small feasibility pilot. Its results are not clinically valid and are not clinical evidence. The app is experimental, supports an existing care plan, and does not diagnose or prescribe exercise. The prototype targets below (5°, 95%, 90%, 85%) are project goals, not clinical standards (SPEC 4.5, C-5).

## Version 2 note (SPEC E-V4)

Everything below this section is the v1 evaluation, unchanged. Version 2 (SPEC §8) was not evaluated on new data: no new volunteer takes were recorded and no new scored evaluation was run (SPEC C-9, G-1), and the test split was not replayed, scored or looked at to build v2 (G-3).

- **What changed in v2:** a new visual design readable from about 2.5 m; a set-up guide per exercise; a hands-free start and resume that wait until the camera sees the whole body (head to feet, or head to knees for shoulder raise); optional video recording with a review of the feedback shown, kept in the browser's memory only; optional spoken cues with on-device voices only; session log v3 (an optional `recording` block and `spokenAt` on cues).
- **What did not change:** the exercise engines, rules and cue text, the cue gate, the per-frame reliability gate, calibration, the attempt and repetition definitions, and the frozen config `1.0.0-frozen` (SPEC G-2). The one intended change in the movement code is the position check before calibration and before a resume, which now also requires the whole body in the picture (R-V3). So this report still describes how v2 counts and cues once a set has started, and the failures reported below (backlit knee tracking, sit-to-stand recalibration after a pause, the tempo definition gap) remain in v2 (SPEC O-16).
- **How "unchanged" was checked** (E-V1, AC 37): every development take and every team-member live trace was replayed with v1 (the `config-1.0.0-frozen` tag) and with v2: 29 replays. 24 give the same attempts, repetition counts and cues per attempt. The other 5 differ only because the whole-body check did not pass: in four the feet (or, for shoulder raise, the knees) were below the picture throughout, so v2 never starts the set; in one live sit-to-stand set the feet stayed at the bottom edge after a pause, so v2 never resumes it (2 repetitions against v1's 5). Each difference was reviewed and accepted by the owner. None of the six development takes is lost. A golden test in CI also checks the current core against v1's results on synthetic sets.
- **What this means for use:** a set framed without the feet (or knees) waits in set-up in v2 where v1 would have started; 4 of the team's 11 own traces were framed that way. The set-up guide asks for the whole body in the picture.
- **v2's new features were checked, not evaluated:** hands-free start and resume, recording and review, and spoken cues were checked by playing development clips into the production build through Chromium's fake camera, and spoken cues with a stand-in voice; the owner then ran them once on the laptop webcam and reported that they work, with no log kept. With recording on, the median cue delay on those clips was 60 ms against 72 ms with it off: a regression check on the build machine, not a new result for AC 21. The feedback delay in this report is v1's, measured on screen; v2 logs when a spoken cue starts, but that is not counted as feedback delay.

## Summary

The pilot tested the browser app on six held-out test sets from one volunteer: two each of seated knee extension, sit-to-stand and shoulder raise, recorded after the config was frozen and scored once. Feedback was judged against labels written by an AI labeler under a written guide, because no physical therapist could be recruited.

- **Not one prototype target is met over all exercises.** Pooled, the mean joint-angle error is 10.5° (target 5° or less), 2 of 6 sets (33.3%) have an exactly correct repetition count (target 95%), feedback precision is 36.4% (target 90%) and recall 57.1% (target 85%).
- **Shoulder raise is closest:** a mean angle error of 2.2° and precision of 100%, both meeting their targets, with 1 of 2 counts exact and recall 66.7%. Its one count error comes from a recording deviation: the volunteer did 12 repetitions in a set of 10.
- **Knee extension failed:** it counted no repetition in either set (0 against 9 and 10), with a mean angle error of 16.0°. In these backlit takes the pose model misread a straight, held leg as bent by about 14–41°, so no hold ever completed and most attempts were wrongly cued as short of the target.
- **Sit-to-stand** counted one set exactly (5 of 5) and the other short (2 of 5), after a brief tracking loss at the top of a quick rise paused the set. Precision 50.0%, recall 57.1%. The app called every one of its 7 attempts too fast; it times only part of each rise and sit-down, against the same limits the labels apply to the whole movement (see Limitations).
- **Feedback delay** from six live sets on the frozen build: median 27 ms from the onset of the movement over all 70 cues (worst 343 ms), which meets the 300 ms target. Over the 30 advice cues alone the median is 321 ms, above it, because advice cues wait out their dwell time.
- The two independent AI labeling passes agree on 97.3% of issue decisions (Cohen's kappa 0.88) and on the repetition count in 5 of 6 takes. That is consistency between two AI passes, not correctness.

## Sample and consent

- **One volunteer** (`S01`) took part, fewer than the 2–3 planned (SPEC R-E1, O-4a). The development split has 6 takes (2 per exercise) and the test split 6 takes (2 per exercise), all from this volunteer.
- **No volunteer is test-only.** The reason recorded in `dataset.json` is: "Fewer volunteers than planned (SPEC R-E1, O-4a): the same volunteer records development and test takes." The test takes are new recordings, made on 2026-12-07 after the freeze, that nobody replayed, scored or watched back to judge thresholds before they were labeled.
- **Consent:** the volunteer has a documented consent record (`consentId` `consent-S01`), kept in the access-controlled consent store, outside this repository (O-5, C-4). This report holds no names or identifying details; videos are referred to by pseudonymous video IDs.

## Method

- **Recordings:** the test takes were recorded on 2026-12-07 with the Windows Camera app on the team's Windows computer and its webcam (H.264 MP4, 1920×1080, about 29.5 fps), in one room in its normal daylight, `bright` (`docs/recording-protocol.md`). The room has a large window behind the volunteer, so every take is strongly backlit (see Limitations). Camera positions: knee extension at its standard side view (`standard`), sit-to-stand at 45° front-side (`standard`) and from the front (`front`), shoulder raise from the front (`standard`) and at 45° front-side (`front-45`), one set at each. The volunteer did planned variations (short lifts, early let-gos, quick rises, short raises, a lean), as far as they were comfortable.
- **Pose traces:** each test video was run through `npm run extract -- --fit 1280x720` (the picture size the live app gets) in Playwright's Chromium, on the model's CPU delegate (`full` model), in a clean worktree at the frozen tag, then through `npm run replay -- --split test` there.
- **Reference angles** (AC 23, R-E3): by video goniometry (SPEC O-3): 10 readings, 3 per knee-extension take and 2 per shoulder-raise take, at still poses (the rest pose before the first attempt, the middle of an early straight hold, and one still short knee lift). SPEC O-3 says a research team member marks the joint centres. Here the owner asked the agent (Claude) to mark them instead, so the readings depart from O-3. For each reading, the exact frame of the raw 1920×1080 video at the still pose was cropped, contrast-enhanced and overlaid with a pixel grid, and the joint centres (knee: hip, knee and ankle of the moving leg; shoulder: both shoulders, the moving elbow and both hips) were placed by eye on the body outline, never from the app's skeleton, trace or log, none of which existed yet. The angle was computed with `markedAngle` in `src/core/videoGoniometry.ts`, the app's own image-plane definition (`docs/definitions.md`), and rounded to 0.5°. The reading's time (`tVideo`) is that frame's media time in the video file, the clock of the replayed log, and each reading is compared with the reliable log frame nearest to it within 100 ms. Moving the knee mark by 10 px changes a straight-leg reading by 3–5°, so each reading is good to about ±5°.
- **Labels:** the manual repetition counts and the per-attempt feedback assessment (O-8) were written by an AI labeler (Claude), not a physical therapist: none could be recruited (SPEC R-E5, O-4b). For each take, a fresh session saw only the written labeling guide (`docs/recording-protocol.md` §6, with the repetition rule stated against the target), the exercise and side, and still frames of the raw video every 0.5 s, with a tool to look closer every 0.1 s and at cropped joints. It saw no code, config tolerances, development labels or app output, and every label was written before any test trace or log existed. **Second pass:** another fresh session per take, with the same inputs and frames starting 50 ms later, and without the first pass's labels, wrote `labels-second.json`. The first pass (`labels.json`) is the one scored. Borderline attempts are listed in each label file's notes.
- **Frozen config and code** (R-E9): `configVersion` `1.0.0-frozen`, config hash `9563abeb9fbb…`, commit `5c859209da7e`, tag `config-1.0.0-frozen` (`eval/freeze.lock.json`). Thresholds were tuned on development recordings only. The test split was scored once, against the lock, and nothing was changed afterwards.
- **Feedback delay:** six live sets (two per exercise) by the same volunteer on the production build from the worktree at the frozen tag, in Microsoft Edge 158 on Windows, camera at 1280×720 and 30 fps, with the camera's capture time as the clock (`device.clock` `captureTime`). Only live logs from the locked config and commit are counted; all six were.
- **Scoring:** `eval/score.py data/eval --split test --live-logs data/eval/live`, with the definitions in `docs/definitions.md`: attempts aligned by time overlap, a true positive is an advice cue matching a labeled issue in the aligned attempt, angle error at the nearest reliable frame within 100 ms, and a set's count is exact when it equals the manual count.

## Results per exercise (AC 24)

| Exercise | Sets | Mean angle error | Readings (missing) | Exact repetition count | Feedback precision | Feedback recall | TP / FP / FN |
|---|---:|---:|---:|---:|---:|---:|---:|
| Seated knee extension | 2 | 16.0° | 6 (0) | 0.0% (0/2) | 16.7% | 50.0% | 2 / 10 / 2 |
| Sit-to-stand | 2 | n/a (no angle) | 0 (0) | 50.0% (1/2) | 50.0% | 57.1% | 4 / 4 / 3 |
| Shoulder raise | 2 | 2.2° | 4 (0) | 50.0% (1/2) | 100.0% | 66.7% | 2 / 0 / 1 |
| All exercises | 6 | 10.5° | 10 (0) | 33.3% (2/6) | 36.4% | 57.1% | 8 / 14 / 6 |

Angle error is |app − reference| at the reliable frame nearest each reading, within 100 ms; readings with no such frame are missing and listed under tracking failures. Precision and recall count advice cues per attempt (docs/definitions.md).

Reference angles by method: video-goniometry 10.

Feedback labels assessed by: ai 6.

Scores come from replays of each video's pose trace at the video's frame rate, which is higher than the live app processes (PLANS.md, M7 open point 4).

## Label agreement (R-E5, O-4b)

The feedback labels are an AI labeler's, and the agreement below is between two independent AI passes over the same takes. It measures consistency, not correctness: two passes of the same model can share the same mistakes, so it overstates how reliable the labels are. The reference angles were marked once and are in the first pass only, so no angle pairs are compared.

| Exercise | Takes labeled twice | Repetition counts agree | Attempts (first / second / paired) | Issue decisions | Issue agreement | Cohen's kappa | Reference-angle pairs | Mean angle difference |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Seated knee extension | 2 | 1/2 | 22 / 22 / 22 | 44 | 100.0% | 1.00 | 0 | n/a |
| Sit-to-stand | 2 | 2/2 | 10 / 10 / 10 | 20 | 90.0% | 0.78 | 0 | n/a |
| Shoulder raise | 2 | 2/2 | 23 / 23 / 23 | 46 | 97.8% | 0.85 | 0 | n/a |
| All exercises | 6 | 5/6 | 55 / 55 / 55 | 110 | 97.3% | 0.88 | 0 | n/a |

Each take's labels against a second, independent labeling pass (labels-second.json). This is consistency between two passes, not correctness: both can agree and be wrong.

### Label disagreements

- test/kneeExtension-S01-left-standard-bright-03: repetition count 10 (first pass) against 9 (second pass)
- test/shoulderRaise-S01-left-front-45-bright-02: trunk_lean only in the second pass, attempt 4 / 4 at 29.50 s
- test/sitToStand-S01-na-front-bright-02: too_fast only in the first pass, attempt 4 / 4 at 55.20 s
- test/sitToStand-S01-na-standard-bright-02: too_fast only in the second pass, attempt 2 / 2 at 41.90 s

## Prototype targets (AC 25)

The targets are project goals, not clinical standards (SPEC 4.5).

| Prototype target (project goal, not a clinical standard) | Target | Seated knee extension | Sit-to-stand | Shoulder raise | All exercises |
|---|---|---|---|---|---|
| Mean joint-angle error | 5° or less | 16.0°, not met | n/a (no angle) | 2.2°, met | 10.5°, not met |
| Repetition counts exactly correct | at least 95% of sets | 0.0%, not met | 50.0%, not met | 50.0%, not met | 33.3%, not met |
| Feedback precision | at least 90% | 16.7%, not met | 50.0%, not met | 100.0%, met | 36.4%, not met |
| Feedback recall | at least 85% | 50.0%, not met | 57.1%, not met | 66.7%, not met | 57.1%, not met |

## Lighting and camera position (AC 26)

One lighting condition was tested: `bright`, the room's normal daylight (SPEC R-E6, amended 2026-12-06), with a window behind the volunteer. Knee extension was tested at its standard side view only (SPEC R-E6, amended 2026-12-07). With one set per camera position for sit-to-stand and shoulder raise, the differences between positions are single sets, not trends.

| Lighting | Exercise | Sets | Mean angle error | Exact repetition count | Feedback precision | Feedback recall |
|---|---|---:|---:|---:|---:|---:|
| bright | Seated knee extension | 2 | 16.0° | 0.0% | 16.7% | 50.0% |
| bright | Sit-to-stand | 2 | n/a | 50.0% | 50.0% | 57.1% |
| bright | Shoulder raise | 2 | 2.2° | 50.0% | 100.0% | 66.7% |

| Camera position | Exercise | Sets | Mean angle error | Exact repetition count | Feedback precision | Feedback recall |
|---|---|---:|---:|---:|---:|---:|
| front | Sit-to-stand | 1 | n/a | 100.0% | 60.0% | 100.0% |
| front-45 | Shoulder raise | 1 | 2.1° | 0.0% | 100.0% | 50.0% |
| standard | Seated knee extension | 2 | 16.0° | 0.0% | 16.7% | 50.0% |
| standard | Sit-to-stand | 1 | n/a | 0.0% | 33.3% | 25.0% |
| standard | Shoulder raise | 1 | 2.4° | 100.0% | 100.0% | 100.0% |

## Failures (AC 26, R-E7)

Every failure `score.py` lists, with a note after each where the cause is known.

### Repetition count errors

- test/kneeExtension-S01-left-standard-bright-02 (Seated knee extension): app 0, manual 9 — the pose model misread the straight, held leg in the backlit silhouette (14–41°, median 26° over one 6 s hold, against about 1° by video goniometry), so no 3 s hold in the target band completed.
- test/kneeExtension-S01-left-standard-bright-03 (Seated knee extension): app 0, manual 10 — the pose model misread the straight, held leg in the backlit silhouette (14–41°, median 26° over one 6 s hold, against about 1° by video goniometry), so no 3 s hold in the target band completed.
- test/shoulderRaise-S01-left-front-45-bright-02 (Shoulder raise): app 10, manual 12 — recording deviation: the volunteer did 12 repetitions in a set of 10, and the app ends the set at its 10th; the owner kept the take.
- test/sitToStand-S01-na-standard-bright-02 (Sit-to-stand): app 2, manual 5 — short runs of unreliable tracking at the top of quick rises discarded the first attempt, and a 0.3 s run at 52.3 s paused the set; after Resume the app needs both calibration holds again, and the volunteer kept doing repetitions, so the rest was not counted.

### Incorrect feedback

- test/kneeExtension-S01-left-standard-bright-02: false positive, hold_break (KE-HOLD-BREAK) on app attempt 0 at 14.42 s–18.05 s, aligned with labeled attempt 0 — labeled as a held repetition (about 3.5 s); the misread knee angle left the band during the hold.
- test/kneeExtension-S01-left-standard-bright-02: false positive, insufficient_range (KE-RANGE-LOW) on app attempt 2 at 29.81 s–31.31 s, aligned with labeled attempt 2 — labeled as reaching straight; the knee angle was misread during the hold (see the count errors).
- test/kneeExtension-S01-left-standard-bright-02: false positive, insufficient_range (KE-RANGE-LOW) on app attempt 4 at 47.86 s–54.00 s, aligned with labeled attempt 4 — labeled as reaching straight; the knee angle was misread during the hold.
- test/kneeExtension-S01-left-standard-bright-03: false positive, insufficient_range (KE-RANGE-LOW) on app attempt 0 at 24.34 s–29.87 s, aligned with labeled attempt 0 — labeled as reaching straight; the knee angle was misread during the hold.
- test/kneeExtension-S01-left-standard-bright-03: false negative, hold_break in labeled attempt 5 at 59.50 s–62.00 s, no matching cue — the app read this short hold as never reaching the band, so it cued range low instead (the false positive below).
- test/kneeExtension-S01-left-standard-bright-03: false positive, insufficient_range (KE-RANGE-LOW) on app attempt 5 at 59.87 s–61.73 s, aligned with labeled attempt 5 — labeled as reaching straight and let go early (hold break); the knee angle was misread.
- test/kneeExtension-S01-left-standard-bright-03: false positive, insufficient_range (KE-RANGE-LOW) on app attempt 8 at 75.02 s–76.96 s, aligned with labeled attempt 8 — labeled as reaching straight; the knee angle was misread during the hold.
- test/kneeExtension-S01-left-standard-bright-03: false positive, insufficient_range (KE-RANGE-LOW) on app attempt 9 at 81.62 s–82.72 s, aligned with labeled attempt 9 — the app split labeled attempt 9 into two attempts; the knee angle was misread during the hold.
- test/kneeExtension-S01-left-standard-bright-03: false positive, insufficient_range (KE-RANGE-LOW) on app attempt 10 at 82.86 s–87.34 s, aligned with labeled attempt 9 — the second half of the split attempt 9; the knee angle was misread during the hold.
- test/kneeExtension-S01-left-standard-bright-03: false negative, hold_break in labeled attempt 10 at 88.40 s–95.20 s, no matching cue — the app read this attempt as never reaching the band, so it cued range low instead (the false positive below).
- test/kneeExtension-S01-left-standard-bright-03: false positive, insufficient_range (KE-RANGE-LOW) on app attempt 11 at 88.70 s–90.32 s, aligned with labeled attempt 10 — labeled as reaching straight with a hold break; the knee angle was misread.
- test/kneeExtension-S01-left-standard-bright-03: false positive, insufficient_range (KE-RANGE-LOW) on app attempt 12 at 95.89 s–97.84 s, aligned with labeled attempt 11 — labeled as reaching straight; the knee angle was misread during the hold.
- test/shoulderRaise-S01-left-front-45-bright-02: false negative, trunk_lean in labeled attempt 12 at 59.40 s–62.30 s, no matching cue — after the set had ended at the app's 10th repetition (recording deviation above); both labeling passes listed this lean as borderline.
- test/sitToStand-S01-na-front-bright-02: false positive, too_fast (STS-LOWER-FAST) on app attempt 2 at 37.02 s–43.03 s, aligned with labeled attempt 2 — both labeling passes timed this sit-down at about 1.8–1.9 s, within range. The app logged 1313 ms, under its 1.5 s limit: it times the lowering only between 85% and 20% of the shoulders' travel (`standFrac`, `sitFrac`), while the labels time the whole sit-down against the same limit (see Limitations).
- test/sitToStand-S01-na-front-bright-02: false positive, too_fast (STS-LOWER-FAST, STS-RISE-FAST) on app attempt 3 at 45.95 s–52.24 s, aligned with labeled attempt 3 — the passes timed the rise at about 1.3–1.4 s and the sit-down at about 1.5–1.85 s, the first pass listing it as borderline. The app logged a rise of 880 ms and a lowering of 816 ms, timed over part of each movement only (see Limitations).
- test/sitToStand-S01-na-standard-bright-02: false negative, too_fast in labeled attempt 0 at 28.40 s–34.60 s, no matching cue — the app attempt was discarded by unreliable tracking at the top of the rise (29.7 s); its cue is the false positive below.
- test/sitToStand-S01-na-standard-bright-02: false positive, too_fast (STS-RISE-FAST) at 29.66 s, a cue for attempt 0, which was not logged (discarded) — the same discarded attempt: its cue counts on its own.
- test/sitToStand-S01-na-standard-bright-02: false positive, too_fast (STS-LOWER-FAST, STS-RISE-FAST) on app attempt 2 at 42.72 s–48.74 s, aligned with labeled attempt 2 — a label disagreement: the first pass timed the rise at about 1.0 s, at the limit, and labeled no issue; the second pass labeled too_fast. The app logged a rise of 544 ms and a lowering of 992 ms, timed over part of each movement only, so it would have cued this attempt either way (see Limitations).
- test/sitToStand-S01-na-standard-bright-02: false negative, too_fast in labeled attempt 3 at 51.10 s–58.30 s, no matching cue — the set paused at 52.3 s during this rise and was not resumed (see the count error).
- test/sitToStand-S01-na-standard-bright-02: false negative, too_fast in labeled attempt 4 at 59.90 s–67.30 s, no matching cue — the set was paused (see the count error).

### Tracking failures

- test/kneeExtension-S01-left-standard-bright-02: tracking lost at 91.73 s, paused after 304 ms — after the last attempt: the volunteer got up to stop the recording.
- test/kneeExtension-S01-left-standard-bright-03: tracking lost at 102.80 s, paused after 304 ms — after the last attempt: the volunteer got up to stop the recording.
- test/shoulderRaise-S01-left-standard-bright-02: tracking lost at 62.91 s, paused after 304 ms — after the last attempt: the volunteer walked toward the camera to stop the recording.
- test/sitToStand-S01-na-standard-bright-02: tracking lost at 52.34 s, paused after 304 ms — during a quick rise, mid-set, with the shoulders near the top of the picture; the log does not record which reliability check failed.

## Feedback delay (AC 21)

From six live session logs of the frozen build, in Microsoft Edge 158 on Windows with the camera at 1280×720 and 30 fps. The median from onset over all cues meets the 300 ms target (O-2) for every exercise. Over advice cues alone, knee extension (326 ms) and shoulder raise (333 ms, a single cue) are above it, because an advice cue is shown only after its dwell time; the time from confirmation to display stays under 40 ms. Tracking loss paused the set within 304 ms each time (AC 16: within 1 s).

| Exercise | Logs | Cues | Median delay from onset | Worst | Median from confirmation | Worst | Advice cues | Advice median from onset | Advice worst | Median at or under 300 ms | Tracking losses | Median loss delay | Worst | Over 1 s |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|---:|---:|---:|
| Seated knee extension | 2 | 36 | 177 ms | 343 ms | 21 ms | 39 ms | 18 | 326 ms | 343 ms | yes | 0 | n/a | n/a | 0 |
| Sit-to-stand | 2 | 15 | 17 ms | 32 ms | 17 ms | 32 ms | 11 | 19 ms | 32 ms | yes | 3 | 304 ms | 304 ms | 0 |
| Shoulder raise | 2 | 19 | 29 ms | 333 ms | 29 ms | 38 ms | 1 | 333 ms | 333 ms | yes | 0 | n/a | n/a | 0 |
| All exercises | 6 | 70 | 27 ms | 343 ms | 21 ms | 39 ms | 30 | 321 ms | 343 ms | yes | 3 | 304 ms | 304 ms | 0 |

From live session logs only (`device.clock` captureTime or callback); replayed logs have no display clock. Delay from onset includes each rule's dwell time. Only live logs from the locked config and commit are counted.

## Limitations (AC 27)

- **Small sample.** One volunteer and six test sets, two per exercise. Each set moves an exercise's exact-count share by 50 percentage points. The numbers have wide uncertainty and may not hold for other people, rooms, cameras or computers.
- **Feasibility pilot.** This is a feasibility pilot, built to see whether the approach is workable. It is not a clinical study.
- **Not clinically valid.** The results are not clinically valid and must not be used as clinical evidence, or to judge the app as safe or effective for patients. The prototype targets are project goals, not clinical standards.
- **No therapist.** No physical therapist took part. The test labels were written by an AI labeler (Claude) applying a written guide to still video frames, so feedback precision and recall measure agreement with that guide, not clinical judgement. The label agreement is between two AI passes and measures consistency, not correctness. No clinician reviewed the definitions, the labeling guide or the cue wording (R-S2, R-S3), and the targets in the config are the research team's, not a therapist's. Tempo, holds and lean were judged from still frames, so calls near the 1 s and 1.5 s tempo limits, the 3 s hold and a 10° lean are uncertain; all four label disagreements are such calls (a knee hold of about 3 s with a slight sag, a lean near 10°, and two sit-to-stand tempo calls near a limit).
- **Fewer volunteers than planned.** One volunteer took part, against 2–3 planned (R-E1, AC 22). The same person appears in the development and test takes, so the test set checks new recordings, not a new body.
- **Reference angles from the video.** The angle error compares the app with joint centres marked on the same image, so it measures pose-model error, not the camera-viewpoint error a goniometer on the body would also show. The joint centres were marked by the AI agent that built the app and tuned its thresholds, not by a research team member as SPEC O-3 says, though before any test trace or log existed; on backlit silhouettes each reading is good to about ±5°.
- **Sit-to-stand tempo is timed over part of the movement.** The app times a rise from the first frame above 20% of the shoulders' travel to the first frame at 85% (`sitFrac`, `standFrac`), and a sit-down over the same span in reverse (`docs/definitions.md`). The labeling guide times the whole rise, from leaving the seat to standing upright, and the whole sit-down (`docs/recording-protocol.md` §6). Both use the same limits, 1–3 s and 1.5–4 s (`riseMs`, `lowerMs`), so the app measures shorter times than the labels for the same movement. In the test takes the app called all 7 of its attempts too fast (rises of 303–1072 ms, sit-downs of 368–1313 ms), against 7 of the 10 labeled attempts. All 4 sit-to-stand false positives are `too_fast` cues, 3 of them on attempts the labels timed as in range or at the limit. Sit-to-stand precision depends on this difference, not only on tracking. It was found after scoring, and the frozen config and definitions are not changed for this test split (R-E9).
- **Scores from replays.** Every test score comes from replaying the video's pose trace at the video's frame rate, about 30 fps. The live app processes fewer frames (about 20 fps on the laptop in M5), and in M6 thinning a trace to about 15 or 10 fps lowered attempt peaks by up to 1° or 2° (PLANS.md, M7 open point 4). Feedback delay is the exception: it comes from live sets.
- **One lighting condition, and it was backlit.** Every take was recorded in the room's normal daylight (SPEC R-E6, amended 2026-12-06), but with a large window behind the volunteer, which the recording protocol advises against. The knee-extension leg is a dark silhouette in both knee takes, and the knee failures above may come largely from that. Dimmer or evenly lit rooms were not tested, apart from the framing check's dim-room refusal (AC 19).
- **Tested setup.** Recorded on one Windows computer with its webcam (the webcam model was not recorded in the take sheet), with the Windows Camera app. Scores come from Playwright's Chromium on the CPU delegate; feedback delay from Microsoft Edge 158 on Windows. Not tested: Chrome, Safari or Firefox, macOS, other webcams, and slower computers (the minimum device spec is deferred, O-6, O-12).
- **One knee-extension camera position.** Knee extension was tested only at its standard side view (SPEC R-E6, amended 2026-12-07). At a camera turned about 30° toward the front, the pose model mistook one leg for the other during development and the set never started, so results at other placements are unknown.
- **Recording deviations and few issue examples.** In the shoulder raise at `front-45` the volunteer did 12 repetitions in a set of 10, so its count could not be exact and a lean on its last attempt came after the set had ended; the owner kept the take and it is reported as is. Several planned variations did not happen (no slow sit-down, no half rise, no lean in the front shoulder take), so each issue category has only a few labeled examples (14 labeled issues in all), and recall rests on them. Every take ends with the volunteer getting up or walking to the camera, which shows as a tracking loss after the set.

## Repository checklist (AC 29)

- [x] Source code (`src/`, `scripts/`).
- [x] Offline scoring script with usage instructions (`eval/score.py`, `eval/README.md`).
- [x] Therapist config files (`public/config/targets.json`, frozen; `eval/freeze.lock.json`).
- [x] This report.
- [x] Labeled test videos provided or referenced as the consent terms allow (O-5). They are not in this repository: they are referred to here by pseudonymous video ID only, and the videos, labels and logs stay in the access-controlled dataset (C-4).
