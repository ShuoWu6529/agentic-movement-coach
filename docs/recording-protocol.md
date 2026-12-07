# Recording protocol (development and test sets)

Status: v1 draft, written in M7 (2026-12-02) before the first development recording (PLANS.md §10), and updated on 2026-12-06 after M6 closed (video size, and the live-versus-replay check per exercise). Items marked **(confirm)** need the physical therapist's agreement before labeling starts (O-4). This protocol is for the feasibility pilot only. Nothing recorded under it is clinical evidence (SPEC C-5), and the prototype targets in SPEC 4.5 are project goals, not clinical standards.

How the recordings are scored is in `docs/definitions.md`. The dataset layout and tools are in `eval/README.md`.

## 1. Before any recording

- **Consent first (C-4, O-5).** Each volunteer has a signed consent record before the camera is switched on. The record gets a `consentId`, and the volunteer gets a pseudonymous `subjectId` (for example `S01`). Names, faces in stills, contact details and the consent forms themselves stay in the access-controlled consent store, never in the dataset, a label file, a file name, a commit or an issue.
- **Split assignment before the first take (R-E1, R-E2).** Decide which volunteers are development-only, test-only and both, and write it in the consent store. At least one volunteer should appear in the test set only. If that isn't possible, write the reason in `dataset.json` as `testOnlySubjectReason` (AC 22). A take never moves between splits after it is recorded.
- **Test recordings wait for the freeze.** Record and label development takes first. Tune on them, then freeze (section 7). Test takes may be recorded before the freeze, but nobody runs `extract`, `replay` or `score.py` on them, views their logs, or watches them to judge thresholds until the lock is committed. Anyone who has seen a test take must not change thresholds afterwards (R-E9).
- **Equipment.** Use one of the computers the app is meant for: a laptop or desktop webcam (C-1). Note the computer, browser and webcam in the take sheet (section 5). Use a straight-backed chair without armrests for knee extension and sit-to-stand, and put a goniometer and/or an inclinometer within reach (O-3).
- **Software.** Use the frozen build for test takes, and the current development build for development takes. Run `npm run build` and `npm run preview`.

## 2. Camera, framing and lighting

| Exercise | Standard camera position (O-1) | Alternate position (R-E6) | Must be in the picture throughout |
|---|---|---|---|
| Seated knee extension | Side view, the camera level with the knee, about 2–3 m away, facing the moving leg | Turned about 30° toward the front (`side-30`) **(confirm)** | Hip, knee and ankle of the moving leg, with a margin at the edges |
| Sit-to-stand | 45° front-side, about 2.5–3 m away, at about chest height when seated | Front view (`front`) **(confirm)** | Both shoulders and hips, seated and standing, with headroom above the standing shoulders |
| Shoulder raise | Front view, camera at chest height, about 2 m away | 45° front-side (`front-45`) **(confirm)** | Both shoulders and hips and the moving elbow with the arm raised; leave room above the raised arm |

- Use the `cameraPosition` values above (`standard`, `side-30`, `front`, `front-45`) in labels.
- Use two lighting conditions per exercise (R-E6, AC 26). `bright`: the room's normal lighting with daylight or the main light on. `lamp`: one lamp, the main light off, and no strong light behind the volunteer. The `lamp` room must still let the app's framing check pass. Check this once with the app before the take; if the app says the room looks dim, add light until it passes. A deliberately dim room, which the app is expected to refuse, may be recorded as an extra take with `lighting: "dim"`. It is scored as a set that did not start (`no-log.txt`).
- Only the volunteer is in the picture (C-7). The person taking angle readings stays out of the picture, except for their hands and the instrument while they take a reading.
- The camera does not move during a take. If it is knocked, stop and start a new take.

## 3. What one take contains

One take is one set of one exercise, on one side, at one camera position and in one lighting condition. It is one continuous video.

1. **About 10 s still in the calibration pose** at the start, before any movement. Use seated with the leg relaxed for knee extension, seated for sit-to-stand, and arms relaxed at the sides for shoulder raise. Replay presses Start as soon as framing passes, so this lead-in lets replay and the live app reach the set before the first repetition (M6 open point 3). For sit-to-stand, then stand still for about 3 s and sit down again, as the app's standing calibration asks.
2. **About 4 s** of the same still pose for the countdown.
3. **The set:** the configured number of repetitions (10 for knee extension and shoulder raise, 5 for sit-to-stand in the current config), done as the volunteer normally would.
4. **Planned variations**, so recall and precision can be measured (R-E5). In each take, the volunteer does some attempts as the researcher asks, and the researcher writes which attempts in the take sheet. The therapist labels what actually happened, not what was planned.
   - Knee extension: one or two attempts that stop short of straight, and one hold that is let go early.
   - Sit-to-stand: one quick rise, one slow sit-down, and one half rise that does not reach standing.
   - Shoulder raise: one or two raises that stop short, and one raise with a sideways lean.

   Nobody is asked to move in a way that is painful or uncomfortable for them. A volunteer can skip any variation or stop the take at any time, and the take is kept or deleted as they choose (R-S3, C-4). **(confirm)** with the therapist which variations are suitable for each volunteer.
5. **Held poses for angle readings** (R-E3, O-3), for knee extension and shoulder raise only. Take 2–3 readings per take, each at a held position the volunteer can keep comfortably for about 3 s: for example, at the top of a counted repetition and at a part-way position. The reader places the instrument, reads it, and says the value aloud. The researcher writes the value and the video time of the moment it was read in the take sheet. Hands and the instrument may cover the joint briefly. Note it in the take sheet, because a reading with no reliable frame within 100 ms is listed as a tracking failure (`docs/definitions.md`). Readings of `trunkLean` with an inclinometer are optional.
6. Stop the recording after the last repetition and a few seconds still.

Aim for at least 3 takes per volunteer per exercise in each split they are in. Cover both lighting conditions and both camera positions for every exercise in the test split (`validate_dataset.py --complete`, AC 22, 26).

## 4. Video files

- Record with the computer's camera at 30 fps where the camera allows it. Any size works: 1280×720, which the app asks for, or larger. The Windows Camera app's 1920×1080 H.264 MP4 worked in the M6 check. An uneven frame rate is fine, because extract keeps each frame's own time and recovers frames the browser drops in playback. Every take, in both splits, is extracted with `--fit 1280x720` (owner decision, 2026-12-06). That scales a larger video down to the picture size the live app gets, and leaves 1280×720 or smaller as it is. `validate_dataset.py`, and so `score.py` and `tune`, refuse a trace larger than 1280×720. Use a camera app or browser recorder that writes WebM (VP8, VP9 or AV1) or H.264 MP4, so `extract` can read the file. Transcode HEVC first (`eval/README.md`). Don't trim, crop, mirror or re-encode the file after recording, other than an HEVC transcode. Label times are in the file's own media time.
- **Video ID:** `<exercise>-<subjectId>-<side or na>-<cameraPosition>-<lighting>-<nn>`, for example `kneeExtension-S01-left-standard-bright-01`. Use the same ID for the folder name and `labels.json` `videoId`. No names or dates of birth.
- Save to `data/eval/<split>/<videoId>/video.webm` (or `.mp4`). `data/` is never committed (`npm run check:data`), and the folder should be on storage the consent allows. Keep a copy only where the consent allows.

## 5. Take sheet

Fill in one row per take, at the time, in a sheet kept with the consent records (not in git):

`videoId`, `subjectId`, `consentId`, split, exercise, side, camera position, lighting, computer, browser and webcam, the planned variations by attempt number, the angle readings (video time, joint, degrees, instrument), anything that went wrong (camera knocked, someone walked in, a reading covered the joint), and whether the volunteer asked for the take to be kept.

## 6. Labels

Write one `labels.json` per take (`eval/schemas/labels.schema.json`), with all times in ms of video time:

- `manualRepCount`: repetitions counted by hand from the video, by the definitions in `docs/definitions.md`. It is counted by someone who has not seen the app's count for that take (R-E4).
- `referenceAngles`: from the take sheet.
- `therapistAttempts`: the physical therapist watches the video and marks every attempt (one movement cycle, counted or not), with its start and end times and the issues they saw in it, using only the categories in `docs/definitions.md` (O-8). The therapist labels without seeing the app's cues or session log for that take. In development takes, they may see them once their own labels are written.
- `lighting`, `cameraPosition`, `side`, `split`, `subjectId`, `consentId` as above. `notes` must not hold a name or other identifying detail.

Then run, for the development split:

```bash
npm run extract -- data/eval/dev/<videoId>/video.webm --fit 1280x720 --out data/eval/dev/<videoId>/trace.json
.venv/bin/python eval/validate_dataset.py data/eval
```

## 7. Tuning and the freeze (M7)

0. **Replay must match the live app for the exercise first** (owner decision, 2026-12-06). Before tuning any threshold of an exercise, a team-member clip of that exercise must pass `npm run compare-live`. It has to say MATCH: INCONCLUSIVE (live frame rate below `tracking.minFps`) and NO MATCH don't count. Shoulder raise passed in M6 (2026-12-06). Knee extension and sit-to-stand still need their clips: about 10 s still in the calibration pose, then a few repetitions, kept in `data/`. Recording volunteers does not wait for this.
1. Replay and score the development split with the current config: `npm run replay -- --dataset data/eval --split dev`, then `.venv/bin/python eval/score.py data/eval --split dev --out data/eval/tables-dev.md`.
2. To compare candidate configs without touching the dataset's own logs, use `npm run tune -- --dataset data/eval --config candidate-a.json --config candidate-b.json --out data/tuning/<date>`. It replays and scores the development split only, and it never reads the test split. Keep candidate configs and tuning outputs under `data/`.
3. Record each change and the development numbers that motivated it in `PLANS.md` (M7 decisions), then edit `public/config/targets.json`. A change to a config field's shape needs a `schemaVersion` bump (AGENTS.md). A change to how a measure is defined needs a matching change to `docs/definitions.md`.
4. Freeze, following `eval/README.md` ("Freezing the config"): set `configVersion` to `1.0.0-frozen`, commit, run `npm run freeze -- --write`, tag the commit, and commit the lock. From then on, `npm run freeze` (in CI) fails if `targets.json` differs from the lock.

Feedback delay (AC 21) is measured in separate live sets on the app, not in these videos: download the session log after each set into `data/eval/live/` (PLANS.md §7).
