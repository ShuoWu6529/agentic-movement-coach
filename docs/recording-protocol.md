# Recording protocol (development and test sets)

Status: v1 draft, written in M7 (2026-12-02) before the first development recording (PLANS.md §10), and updated on 2026-12-06 after M6 closed (video size, and the live-versus-replay check per exercise). No physical therapist is recruited yet (SPEC O-4b). Items marked **(provisional)** are the agent's best guesses, adopted by the owner on 2026-12-06, and a therapist reviews them later. Until then the research team labels development takes (section 6). On 2026-12-07 the owner decided that no therapist can be recruited for the pilot: the test takes' attempts and issues are labeled by an AI labeler under the labeling guide, with a second independent AI pass for agreement (section 6, SPEC R-E5, O-4b). This protocol is for the feasibility pilot only. Nothing recorded under it is clinical evidence (SPEC C-5), and the prototype targets in SPEC 4.5 are project goals, not clinical standards.

How the recordings are scored is in `docs/definitions.md`. The dataset layout and tools are in `eval/README.md`.

## 1. Before any recording

- **Consent first (C-4, O-5).** Each volunteer has a signed consent record before the camera is switched on. The record gets a `consentId`, and the volunteer gets a pseudonymous `subjectId` (for example `S01`). Names, faces in stills, contact details and the consent forms themselves stay in the access-controlled consent store, never in the dataset, a label file, a file name, a commit or an issue.
- **Split assignment before the first take (R-E1, R-E2).** Done (owner, 2026-12-06): which volunteers are development-only, test-only and both is written in the consent store. Fewer volunteers than planned took part (SPEC O-4a), so the same volunteer(s) record both development and test takes, and nobody is test-only. Write the reason in `dataset.json` as `testOnlySubjectReason`, for example `Fewer volunteers than planned (SPEC R-E1, O-4a)` (AC 22). A take is assigned to its split before it is recorded and never moves between splits afterwards. Separation then rests on the takes, not the people: a test take is a new recording that nobody has replayed, scored or watched back to judge thresholds.
- **Test recordings wait for the freeze.** Record and label development takes first. Tune on them, then freeze (section 7). Test takes may be recorded before the freeze. Until the lock is committed, nobody runs `extract`, `replay` or `score.py` on them, opens them in the app, or watches them back to judge thresholds. Being in the room while a test take is recorded is fine. Anyone who has looked at a test take's trace, log or app output must not change thresholds afterwards (R-E9).
- **Existing clips as development takes** (owner, 2026-12-06). The clips recorded for the live-versus-replay checks become development takes: `data/m6-clip/clip.mp4` (shoulder raise, left), `data/m7-compare-live/knee-left/clip.mp4` and `knee-left-v2/clip.mp4` (knee extension, left), and `data/m7-compare-live/sit-to-stand/clip.mp4`. Copy each into `data/eval/dev/<videoId>/video.mp4` (section 4) and label it as any other take. They are never test takes. The spike and manual-check traces (`data/spike-takes/`, `data/m2-manual/` and others) are not used: they have no video to label from, and the spike takes are short tracking-fault scenarios, not sets.
- **Equipment.** Use one of the computers the app is meant for: a laptop or desktop webcam (C-1). Note the computer, browser and webcam in the take sheet (section 5). Use a straight-backed chair without armrests for knee extension and sit-to-stand. No goniometer is needed: reference angles are read from the video afterwards (section 6, SPEC O-3).
- **Software.** Videos are recorded with the computer's camera app, not with the movement-coach app (section 4). The app (`npm run build`, then `npm run preview`) is only used for the separate live sets that measure feedback delay (section 7).

## 2. Camera, framing and lighting

| Exercise | Standard camera position (O-1) | Alternate position (R-E6) | Must be in the picture throughout |
|---|---|---|---|
| Seated knee extension | Side view, the camera level with the knee, about 2–3 m away, facing the moving leg | None: knee extension is recorded at the standard position only (owner, 2026-12-07, SPEC R-E6) | Hip, knee and ankle of the moving leg, with a margin at the edges |
| Sit-to-stand | 45° front-side, about 2.5–3 m away, at about chest height when seated | Front view (`front`) **(provisional)** | Both shoulders and hips, seated and standing, with headroom above the standing shoulders |
| Shoulder raise | Front view, camera at chest height, about 2 m away | 45° front-side (`front-45`) **(provisional)** | Both shoulders and hips and the moving elbow with the arm raised; leave room above the raised arm |

- Use the `cameraPosition` values above (`standard`, `front`, `front-45`) in labels. The first knee development take was recorded at a former alternate, turned about 30° toward the front, and keeps `side-30`; it stays a development take.
- **No knee-extension alternate.** On the `side-30` development take (2026-12-07) the set never started: with the camera turned toward the front, both legs show separately, and the pose model called the extended near leg the right leg, so the chosen knee was the bent, planted one. The owner then dropped the knee alternate (SPEC R-E6, O-1, AC 26, amended 2026-12-07). Record every knee-extension take, development and test, at `standard`; `validate_dataset.py --complete` refuses a knee test take at any other position.
- **Knee extension:** use a straight-backed chair without armrests or high sides, so the hip and thigh of the moving leg are not hidden. Keep the other foot tucked back under the chair, well behind the moving leg's knee, for the whole take. On the first development takes the pose model put the moving leg's ankle on the other foot when it was planted right under the knee, which broke holds that the video shows were steady (PLANS.md, M7 open point 9). Rest the hands on the chair seat or cross them on the chest, not on the thigh. Have a plain background behind the moving foot, if possible, rather than dark furniture.
- Use one lighting condition, `bright`: the room's normal lighting with daylight or the main light on, and no strong light behind the volunteer (SPEC R-E6, reduced to one lighting condition by the owner on 2026-12-06; the report lists it as a limitation). Set `lighting: "bright"` in every label. A deliberately dim room, which the app is expected to refuse, may be recorded as an extra take with `lighting: "dim"`. It is scored as a set that did not start (`no-log.txt`).
- Only the volunteer is in the picture (C-7). The person taking angle readings stays out of the picture, except for their hands and the instrument while they take a reading.
- The camera does not move during a take. If it is knocked, stop and start a new take.

## 3. What one take contains

One take is one set of one exercise, on one side, at one camera position and in one lighting condition. It is one continuous video.

1. **About 10 s still in the calibration pose** at the start, before any movement. Use seated with the leg relaxed for knee extension, seated for sit-to-stand, and arms relaxed at the sides for shoulder raise. Replay presses Start as soon as framing passes, so this lead-in lets replay and the live app reach the set before the first repetition (M6 open point 3). For sit-to-stand, then stand still for about 3 s and sit down again, as the app's standing calibration asks.
2. **About 4 s** of the same still pose for the countdown.
3. **The set:** the configured number of repetitions (10 for knee extension and shoulder raise, 5 for sit-to-stand in the current config), done as the volunteer normally would. For knee extension, hold each straightened leg for a slow count of four, longer than the configured 3 s hold, except for the planned early let-go. A hold shorter than 3 s is not a repetition, so a take of short holds counts nothing (found in the 2026-12-06 clip check).
4. **Planned variations**, so recall and precision can be measured (R-E5). In each take, the volunteer does some attempts as the researcher asks, and the researcher writes which attempts in the take sheet. The therapist labels what actually happened, not what was planned.
   - Knee extension: one or two attempts that stop short of straight (hold one of them still for about 3 s, for an angle reading, step 5), and one hold that is let go early.
   - Sit-to-stand: one quick rise, one slow sit-down, and one half rise that does not reach standing.
   - Shoulder raise: one or two raises that stop short (hold one of them still for about 3 s, for an angle reading, step 5), and one raise with a sideways lean.

   Nobody is asked to move in a way that is painful or uncomfortable for them. A volunteer can skip any variation or stop the take at any time, and the take is kept or deleted as they choose (R-S3, C-4). **(provisional)** Without a therapist (SPEC O-4b), each volunteer decides which variations they are comfortable doing, and does them within their own comfortable range.
5. **Held poses for angle readings** (R-E3, O-3), for knee extension and shoulder raise only. Take them **within the logged part of the take, never after the set**. Once the configured count is reached the set ends: the live app and replay stop logging at the summary (`src/core/session/replay.ts`), so a reading after the set has no log frame within 100 ms and is scored as a tracking failure (`docs/definitions.md`, Angle error; found in review of PR #30). Take 2–3 readings per take from these still moments:
   - the calibration pose, in the last seconds of steps 1–2, once the app has framed the volunteer (knee seated and relaxed, arm relaxed at the side);
   - the middle of the straightened hold of a counted repetition, **not the last one** (the set ends on the frame the last repetition counts);
   - the rest pose between two repetitions, if the volunteer stays still there for about 3 s;
   - a part-way position: one of the planned short attempts (step 4), held still for about 3 s at a comfortable height.

   Nobody touches the volunteer or stands in front of the joint. The researcher writes the rough video time of each hold in the take sheet, so the frame is easy to find. The angle is read from the video later, by video goniometry (section 6).
6. Stop the recording after the last repetition and a few seconds still, with the volunteer still in the calibration pose. Stop it before they get up or walk out of the picture.

Aim for at least 3 takes per volunteer per exercise in each split they are in. Cover both camera positions of sit-to-stand and of shoulder raise in the test split, and knee extension at `standard` (`validate_dataset.py --complete`, AC 22, 26).

## 4. Video files

- Record with the computer's camera at 30 fps where the camera allows it. Any size works: 1280×720, which the app asks for, or larger. The Windows Camera app's 1920×1080 H.264 MP4 worked in the M6 check. An uneven frame rate is fine, because extract keeps each frame's own time and recovers frames the browser drops in playback. Every take, in both splits, is extracted with `--fit 1280x720` (owner decision, 2026-12-06). That scales a larger video down to the picture size the live app gets, and leaves 1280×720 or smaller as it is. `validate_dataset.py`, and so `score.py` and `tune`, refuse a trace larger than 1280×720. Use a camera app or browser recorder that writes WebM (VP8, VP9 or AV1) or H.264 MP4, so `extract` can read the file. Transcode HEVC first (`eval/README.md`). Don't trim, crop, mirror or re-encode the file after recording, other than an HEVC transcode. Label times are in the file's own media time.
- **Video ID:** `<exercise>-<subjectId>-<side or na>-<cameraPosition>-<lighting>-<nn>`, for example `kneeExtension-S01-left-standard-bright-01`. Use the same ID for the folder name and `labels.json` `videoId`. No names or dates of birth.
- Save development takes to `data/eval/dev/<videoId>/video.webm` (or `.mp4`). Save test takes to `data/test-pending/<videoId>/video.webm` until their labels can be written (M8, after the freeze, by the AI labeler: section 6). Then move each folder to `data/eval/test/<videoId>/`. A folder under `data/eval/test/` with a video but no `labels.json` is a dataset error, and `validate_dataset.py`, `score.py` and `tune` refuse the whole dataset while there is one. `data/` is never committed (`npm run check:data`), and the folder should be on storage the consent allows. Keep a copy only where the consent allows.

## 5. Take sheet

Fill in one row per take, at the time, in a sheet kept with the consent records (not in git):

`videoId`, `subjectId`, `consentId`, split, exercise, side, camera position, lighting, computer, browser and webcam, the planned variations by attempt number, the rough video times of the held poses for angle readings, anything that went wrong (camera knocked, someone walked in, a reading covered the joint), and whether the volunteer asked for the take to be kept.

## 6. Labels

Write one `labels.json` per take (`eval/schemas/labels.schema.json`), with all times in ms of video time:

- `manualRepCount`: repetitions counted by hand from the video, by the definitions in `docs/definitions.md`. It is counted by someone who has not seen the app's count for that take (R-E4).
- `referenceAngles`: 2–3 per take for knee extension and shoulder raise, by video goniometry (below), with `method: "video-goniometry"`. Development takes don't need them. For test takes they are read at M8, after the freeze, with the other test labels.
- `therapistAttempts`: every attempt (one movement cycle, counted or not), with its start and end times and the issues seen in it, using only the categories in `docs/definitions.md` (O-8) and the labeling guide below. For test takes this is the physical therapist's assessment or, since no therapist can be recruited, the AI labeler's (R-E5, AC 23, SPEC O-4b; "AI labeling of test takes" below), and `assessedBy` says which. The field keeps its name whoever writes it. A research team member labels the **development** takes provisionally, writes `"assessedBy": "research-team"`, and writes `Provisional labels by the research team (SPEC O-4b)` in `notes`; `validate_dataset.py` refuses such labels on a test take. The labeler doesn't look at the app's cues or session log for a take before its labels are written.
- `lighting`, `cameraPosition`, `side`, `split`, `subjectId`, `consentId` as above. `notes` must not hold a name or other identifying detail.

### Video goniometry (reference angles, SPEC O-3)

No goniometer is available (owner, 2026-12-06), so reference angles are measured on the video. They come from a person marking joint centres by hand, never from the app's output, its trace or its log.

Use the local tool: `npm run goniometry`, then open the address it prints in Chrome or Edge. It opens the video from disk in the browser and sends it nowhere, runs no pose model, steps frame by frame with the same frame times as `extract`, and computes the angle with the app's own functions. It does steps 1–4 below. By hand, any image tool that gives pixel coordinates works too.

1. Open the take's original video (not the 1280×720 trace), step to a frame in the middle of a still held pose, and note its time in ms of video time. That is `tVideo`.
2. Mark the joint centres by eye, on the skin outline, without looking at the app's skeleton.
   - **Knee** (`kneeFlexion`): the hip (greater trochanter), the knee (centre of the joint, seen from the side) and the ankle (lateral malleolus) of the moving leg.
   - **Shoulder** (`shoulderElevation`): the moving shoulder and elbow centres, plus both shoulders and both hips, for the trunk midline.
3. Compute the angle as `docs/definitions.md` defines it, in the image plane. Knee flexion is 180° minus the angle at the knee between hip and ankle, so a straight leg is 0°. Shoulder elevation is the angle at the shoulder between the upper arm and the line from the shoulder midpoint to the hip midpoint.
4. Write `{ "tVideo": ..., "joint": ..., "deg": ..., "method": "video-goniometry" }`, rounded to 0.5°.

It measures the same image-plane angle as the app, so the angle error shows how well the pose model finds the joints. It does not show the error from the camera's viewpoint that an instrument on the body would. The report says so (`docs/evaluation-report.md`, Method and Limitations). The tool's points and angle are checked by unit tests (`src/core/videoGoniometry.test.ts`).

### AI labeling of test takes (SPEC O-4b)

No physical therapist can be recruited (owner, 2026-12-07). The test takes' `manualRepCount` and `therapistAttempts` are written by an AI labeler (Claude), applying the labeling guide below. It is not a therapist and makes no clinical judgement: the report says that precision and recall measure agreement with this guide. Reference angles are still read by video goniometry (above, SPEC O-3).

1. **After the freeze, before any test trace or log exists.** Move the take to `data/eval/test/<videoId>/` only once its labels are written (section 4).
2. **Frames only.** For each take, export still frames of the original video with nothing drawn on them, each named by its video time in ms: every 0.5 s through the take, and every 0.1 s around each rise, lowering, hold and return (for example with `ffmpeg -i video.mp4 -vf fps=10 -frame_pts 1 frames/%d.png`, then converting frame numbers to ms). Keep them under `data/`, not in git.
3. **A fresh session.** Start a new AI session for the labeling. Give it only this labeling guide, the take's exercise and side, the targets the guide names, and the frames with their times. Don't give it the code, `PLANS.md`, tuning notes, the config's tolerances or detection thresholds, development labels, or any app output (skeleton, trace, log, cue). It writes `labels.json` with `"assessedBy": "ai"`, lists borderline attempts by `index` in `notes` with `AI labels (SPEC O-4b)`, and the research team adds the reference angles, `subjectId`, `consentId` and the other take fields.
4. **A second, independent pass.** Start another fresh session with the same inputs, but frames exported at an offset (for example starting 50 ms later), without the first pass's labels. It writes `labels-second.json` in the same take folder, also `"assessedBy": "ai"`. Do this for every test take: `score.py` reports how well the two passes agree (count, attempts, issues with Cohen's kappa) and lists every disagreement, and `check_report.py` requires that table in the report. Agreement between two AI passes measures consistency, not correctness. `labels.json`, the first pass, is the one scored.
5. **Nothing changes after a look.** The guide below is fixed before test labeling starts. Labels are not edited after anyone has seen a test trace, log or score.

### Labeling guide (provisional)

Best guesses made without a therapist (SPEC O-4b, 2026-12-06), for development labels by the research team and for test labels by the AI labeler (decided 2026-12-07). Label what actually happened, not what was planned in the take sheet. Judge against the therapist's target in the config (`targetFlexionAtMostDeg`, `targetElevationDeg`, `riseMs`, `lowerMs`), not against the tolerances being tuned. If you can't decide, use the held-pose reading if there is one; otherwise choose, and list the attempt `index` as borderline in `notes`, so tuning can look at it separately.

Find the times by stepping through frames in a player that shows the time to the millisecond, and give them in ms of video time.

| Exercise | One attempt runs from | to |
|---|---|---|
| Knee extension | the foot starting to rise from rest | the leg back down at rest |
| Sit-to-stand | starting to lean forward to rise, or the bottom leaving the seat, whichever is first | seated again; a rise that never reaches standing is still an attempt |
| Shoulder raise | the arm starting to move away from the side | the arm back at the side |

An attempt can have no issue, or more than one.

| Issue | Label it when |
|---|---|
| `insufficient_range` | Knee: at its straightest point the knee is visibly short of the target (currently straight to within 10°). Shoulder: at its highest the arm is visibly below the target (currently shoulder height, 90°). |
| `hold_break` | Knee only: the leg reached the target position and dropped out of it before the hold time (currently 3 s), even if it then went back up and held for the full time in the same attempt. |
| `too_fast` / `too_slow` | Sit-to-stand only. Time the rise from leaving the seat to standing upright, and the sit-down from starting to lower to seated. A rise outside 1–3 s or a sit-down outside 1.5–4 s (the current `riseMs` and `lowerMs`) is too fast or too slow. |
| `trunk_lean` | Shoulder raise only: during the raise the trunk tilts sideways visibly more than about 10° compared with how the volunteer sat at the start (the current `leanToleranceDeg`). |

Then run, for the development split:

```bash
npm run extract -- data/eval/dev/<videoId>/video.webm --fit 1280x720 --out data/eval/dev/<videoId>/trace.json
.venv/bin/python eval/validate_dataset.py data/eval
```

## 7. Tuning and the freeze (M7)

0. **Replay must match the live app for the exercise first** (owner decision, 2026-12-06). Before tuning any threshold of an exercise, a team-member clip of that exercise must pass `npm run compare-live`. It has to say MATCH: INCONCLUSIVE (live frame rate below `tracking.minFps`) and NO MATCH don't count. Shoulder raise passed in M6, and sit-to-stand on 2026-12-06. For knee extension the owner accepted the v2 clip on 2026-12-07 without a MATCH: the counted repetitions agreed, and only fast partial attempts differed (PLANS.md, M7 progress). When tuning knee thresholds, check the effect on quick partial attempts separately. Recording volunteers does not wait for this.
1. Replay and score the development split with the current config: `npm run replay -- --dataset data/eval --split dev`, then `.venv/bin/python eval/score.py data/eval --split dev --out data/tables-dev.md`. Keep the tables outside `data/eval/`: any extra file at the top of the dataset makes `score.py` refuse it.
2. To compare candidate configs without touching the dataset's own logs, use `npm run tune -- --dataset data/eval --config candidate-a.json --config candidate-b.json --out data/tuning/<date>`. It replays and scores the development split only, and it never reads the test split. Keep candidate configs and tuning outputs under `data/`.
3. Record each change and the development numbers that motivated it in `PLANS.md` (M7 decisions), then edit `public/config/targets.json`. A change to a config field's shape needs a `schemaVersion` bump (AGENTS.md). A change to how a measure is defined needs a matching change to `docs/definitions.md`.
4. Freeze, following `eval/README.md` ("Freezing the config"): set `configVersion` to `1.0.0-frozen`, commit, run `npm run freeze -- --write`, tag the commit, and commit the lock. From then on, `npm run freeze` (in CI) fails if `targets.json` differs from the lock.

Feedback delay (AC 21) is measured in separate live sets on the app, not in these videos: download the session log after each set into `data/eval/live/` as `session-<anything>.json` (PLANS.md §7). Live sets during development measure the development config. The delay in the report comes from live sets on the frozen build (section 8).

## 8. Test split and report (M8)

After the lock is committed (section 7, step 4):

1. **Label every test take** (section 6, "AI labeling of test takes") before any test trace or log exists: reference angles by video goniometry, then the AI labeler's count and attempts (`labels.json`, `"assessedBy": "ai"`) and the second independent AI pass (`labels-second.json`). Nobody labeling a take has seen the app's output for it. A test label file needs `assessedBy` (`therapist` or `ai`), attempts whenever repetitions were counted, and reference angles for knee extension and shoulder raise, and must not carry the provisional research-team note (AC 23; `validate_dataset.py` checks all of these).
2. **Live sets for delay** on the frozen build, on each computer and browser the report names: a few sets of each exercise, with the session log saved to `data/eval/live/` as above. Logs from other builds are left out of the test-split delay table and listed.
3. **Coverage check:** `.venv/bin/python eval/validate_dataset.py data/eval --complete`. If an exercise or camera position is short (two positions for sit-to-stand and for shoulder raise, `standard` only for knee extension, section 2), record more test takes under this protocol, label them, and run the check again. Don't look at test results while doing this.
4. **Score once**, extract and replay in the frozen worktree, then `score.py --split test`, as in `eval/README.md` ("Freezing the config", step 5, and "Test split and report").
5. **Report**: fill in `docs/evaluation-report.md` from the tables, then run `eval/check_report.py` on them. Keep the tables in `data/`, outside `data/eval/`. Every count error, incorrect-feedback case and tracking failure is listed in the report, including those that miss a target (R-E7). If the test results show a threshold problem, it is reported as a result. Thresholds are not changed and the test split is not rescored (R-E9).
