# Offline evaluation tools

Tools for the pilot's evaluation (SPEC R-E1 to R-E9, AC 21–26; design in `PLANS.md` §7). They turn consented, labeled videos into the tables of the evaluation report. **The pilot is a small feasibility study. Its numbers are not clinically valid, and the prototype targets are project goals, not clinical standards (SPEC 4.5, C-5).**

Everything runs on this computer. Videos, traces, labels, logs and consent records stay out of git, under `data/` (C-4; `npm run check:data` fails if any of it is tracked).

## Setup

Node 22 or later with `npm ci` done, and Python 3.11 or later:

```bash
python3 -m venv .venv
.venv/bin/pip install -r eval/requirements.txt
npm run fetch-models
```

`extract` also needs Playwright's Chromium: `npx playwright install chromium`. Activate the environment (`source .venv/bin/activate`) or call `.venv/bin/python` in the commands below.

## Pipeline

```
video ──extract──▶ trace.json ──replay──▶ log.json ──┐
                                   labels.json ──────┴──▶ validate_dataset.py, score.py ──▶ tables ──┐
live session logs (Research export) ─────────────────────▶ score.py --live-logs (feedback delay)  │
                                   docs/evaluation-report.md ─────────────────────▶ check_report.py ◀┘
```

1. **extract** (`npm run extract -- VIDEO`): decodes the video in Chromium one frame at a time and runs the app's own model file (`full`, VIDEO mode) and brightness measure on each frame. It writes a pose trace (v2) whose frame times are the video's media time in ms, so they line up with the labels. Browsers sometimes drop a frame during playback. Extract checks every interval longer than 1.5 × the recent median by seeking back: a dropped frame is processed in order, and a gap in the recording itself is kept. It fails and writes nothing if it cannot check a gap. `--fit WxH` scales frames down (never up) before the model sees them. The evaluation extracts every take with `--fit 1280x720`, the picture size the live app asks the camera for (M7, owner decision 2026-12-06), and `validate_dataset.py` refuses a larger trace. It decodes WebM (VP8, VP9, AV1) and H.264 MP4. Transcode HEVC, for example iPhone `.mov`, first: `ffmpeg -i in.mov -c:v libvpx-vp9 -crf 18 -b:v 0 -an out.webm`. The model runs on the CPU delegate by default, because headless browsers usually have only a slow software GPU and CPU results don't depend on the graphics hardware. The trace records the delegate used.
2. **replay** (`npm run replay -- --dataset DATASET --split dev|test`): runs each video's trace through the app's core in Node and writes `log.json` next to it. If the set does not start, it writes `no-log.txt` with the reason instead. The same trace, config and commit always give a byte-identical log. Start and Resume are pressed as soon as they are offered. Input that cannot be replayed (an invalid or `lite` trace, a wrong exercise or side) is not treated as a set that did not start: nothing is written for that video, and replay exits with status 1, so `score.py` refuses the video until it is fixed. `--split test` is refused unless the freeze lock (default `eval/freeze.lock.json`, or `--lock FILE`) names this clean commit and its config, so test logs can only be made after the freeze, in a worktree at the frozen tag (see "Freezing the config"). With one trace: `npm run replay -- TRACE --exercise kneeExtension --side left --out log.json`. A missing or invalid config stops it.
3. **validate_dataset.py** `DATASET [--complete]`: layout, labels and consent IDs, that no video is in both splits (by ID or file content), and that no trace is larger than the app's camera size, 1280×720 (extract with `--fit 1280x720`). It also checks for a volunteer who appears only in the test set, or a recorded reason (AC 22, 23). `--complete` adds the finished-dataset checks (M8): several sets of each exercise from every volunteer (no minimum number of volunteers: SPEC R-E1 and AC 22 as amended 2026-12-06), and in the test split two camera positions for sit-to-stand and for shoulder raise, and knee extension at its standard position only; one lighting condition is enough (AC 22, 26; SPEC R-E6 as amended 2026-12-06 and 2026-12-07).
4. **validate_logs.py** `LOG_OR_DIR ...`: checks any session log (v2, or v3 from the v2 app, which may add a `recording` block and `spokenAt` on cue events; neither changes scoring), live or replayed, against the schema, its config hash and the invariants. One of these is that no movement-advice rule ID is attached to a frame with unreliable tracking (AC 18). The invariants are the app's own (`src/core/log/invariants.ts`), and a test keeps the two identical.
5. **score.py** `DATASET --split dev|test [--live-logs PATH ...] [--out tables.md] [--json scores.json]`: the AC 24 table, the AC 25 target table, results by lighting and camera position, every count error, incorrect-feedback case and tracking failure (AC 26), and the feedback delay from live logs (AC 21). It also says who assessed the labels (`assessedBy`) and, for takes with a `labels-second.json`, how well the two labeling passes agree: repetition counts, attempts paired one to one by largest overlap, pooled issue agreement and Cohen's kappa over the paired attempts, reference-angle differences within 100 ms, and every disagreement (SPEC R-E5, O-4b). Agreement measures consistency between the passes, not correctness. It refuses (exit 1, no tables) a dataset with problems, an invalid or mismatched log, or a log recorded live instead of replayed. With `--split test` it also refuses when the freeze lock (`eval/freeze.lock.json`, committed at the M7 freeze) is missing, and any log whose config hash or commit differs from the lock or that was built from uncommitted code (R-E2, R-E9). With `--split test`, only live logs from the locked config and commit count toward the delay table. Any other live log (an older config, another commit, uncommitted code) is left out and listed with the reason, because a pre-freeze dwell time changes the delay.
6. **check_report.py** `TABLES.md [--report docs/evaluation-report.md] [--lock eval/freeze.lock.json]` (M8): checks the filled-in report against the tables `score.py --split test` wrote. It fails on a template placeholder or missing section; tables that are not the real test split scored against the committed lock; a row of the per-exercise, target, lighting, camera-position or delay table that is missing or differs from the tables; a count error, incorrect-feedback case or tracking failure the report doesn't list (a note may follow it on the same line); no delay from frozen live logs; and a method, limitations section, target framing or repository checklist that falls short of AC 23, 25–27 and 29. With AI labels it also requires Method to say so, the "No therapist" limitation, and the label-agreement table and every disagreement from a second pass (SPEC O-4b). It does not judge the prose or the consent records.

The scoring definitions (attempt alignment, matching, angle error, delay) are in `docs/definitions.md`.

How videos are recorded, named and labeled is in `docs/recording-protocol.md`.

## Tuning on the development split (M7)

```bash
npm run tune -- --dataset data/eval --config data/tuning/a.json [--config data/tuning/b.json ...] --out data/tuning/2026-12-10
```

For the current `public/config/targets.json` and each candidate config, `tune` copies the development split to `OUT/<name>/dataset/`. Labels are copied, and the video and trace are linked, not changed. It then replays every trace with that config, scores it with `score.py --split dev`, and writes `OUT/comparison.md`: exact counts, mean angle error, precision, recall and TP / FP / FN per exercise and pooled for each config, and the values each candidate changes. It reads only `dataset.json` and `dev/`. It never opens `test/`, it refuses `--split test`, and it leaves the dataset's own logs alone. An invalid candidate stops the run before anything is written. The numbers choose thresholds; they are not results (R-E9). Tune an exercise's thresholds only once a team-member clip of that exercise has passed `compare-live` with MATCH (M7, owner decision 2026-12-06; see "Live versus replay" below).

## Freezing the config (M7)

The freeze lock (`eval/freeze.lock.json`) names the commit that holds the frozen config. The lock is committed after that commit, so it can never name the commit it is in. Test-split traces and logs are therefore made in a clean worktree at the frozen tag, and `score.py` runs from any later commit with the lock.

1. Tuning is finished on the development split, each change is recorded in `PLANS.md`, and `docs/definitions.md` and the rule IDs are final. Ideally a therapist has reviewed the **(provisional)** items first (SPEC O-4b); if not, the report says so.
2. Set `configVersion` in `public/config/targets.json` to `1.0.0-frozen` and merge that change to `main` with a merge commit (not squash or rebase, which would change the commit).
3. On a clean checkout of that commit on `main`: `npm run freeze -- --write`. It refuses a tree with uncommitted changes to tracked files, a config whose version is not frozen, and a second freeze. It writes the lock (config hash, the 12-character commit and the tag `config-1.0.0-frozen`) and prints the next commands.
4. Tag the locked commit, `git tag -a config-1.0.0-frozen <sha> -m "Frozen thresholds 1.0.0-frozen (R-E9)"`, and push the tag. Commit the lock in its own pull request. From then on CI runs `npm run freeze`, which fails if `targets.json` differs from the lock. In a full clone, `npm run freeze -- --require-tag` also checks that the tag points to the locked commit and that the config there has the locked hash.
5. Test split, once the lock is on `main`:

   ```bash
   git worktree add ../coach-frozen config-1.0.0-frozen
   cd ../coach-frozen && npm ci && npm run fetch-models
   npm run extract -- /path/to/data/eval/test/<videoId>/video.webm --fit 1280x720 --out /path/to/data/eval/test/<videoId>/trace.json   # each test video
   npm run replay -- --dataset /path/to/data/eval --split test --lock /path/to/main/eval/freeze.lock.json   # the tag predates the lock
   cd - && .venv/bin/python eval/score.py data/eval --split test --live-logs data/eval/live --out data/tables-test.md --json data/scores-test.json
   ```

   Every test log then carries the locked commit and config hash. `score.py` refuses a log from any other commit, from uncommitted code or with another config.

## Test split and report (M8)

In this order, so nothing about the test split is seen before the labels and the freeze are fixed (R-E2, R-E9). The recording side is in `docs/recording-protocol.md`, section 8.

1. **Labels first.** Every test take has its `labels.json` (manual count, reference angles by `npm run goniometry`, and the attempts with their issues) before any test trace or log exists. No physical therapist can be recruited (SPEC O-4b, decided 2026-12-07), so the attempts and count are written by an AI labeler in a fresh session that sees only the labeling guide and still frames of the raw video (`"assessedBy": "ai"`), and a second, independent AI pass writes `labels-second.json` (`docs/recording-protocol.md` §6, "AI labeling of test takes"). `validate_dataset.py` refuses a test label without `assessedBy` `therapist` or `ai`, or marked as provisional research-team labels.
2. **Live sets for feedback delay** on the frozen build: in the worktree at the frozen tag, `npm run build && npm run preview`, do live sets of each exercise on each computer and browser to be reported, and save each Research export as `data/eval/live/session-<anything>.json`. Live logs from earlier builds can stay in that folder: on the test split `score.py` counts only those from the locked config and commit, and lists the rest.
3. **Check the finished dataset:** `.venv/bin/python eval/validate_dataset.py data/eval --complete` (AC 22, 23, 26: several sets of each exercise from every volunteer, a test-only volunteer or the reason in `dataset.json`, a label file per test video with the therapist's attempts and no provisional research-team labels, reference angles for knee extension and shoulder raise, and in the test split two camera positions for sit-to-stand and for shoulder raise and knee extension at `standard` only).
4. **Extract, replay and score the test split once**, as in step 5 of "Freezing the config" above.
5. **Write the report** (`docs/evaluation-report.md`): replace every **To fill in (M8)** placeholder, paste the tables from `tables-test.md` unchanged, list every failure (a note on the cause may follow each one on the same line), state the frozen config version, hash, commit and tag in Method, tick the repository checklist and change the status line.
6. **Check it:** `.venv/bin/python eval/check_report.py data/tables-test.md`. Then a human review of the prose and the consent records (AC 22, 29).

The tables and scores go in `data/`, outside `data/eval/` (an extra file at the top of the dataset makes `score.py` refuse it), and stay out of git with the dataset. Only the report, with its aggregated numbers and pseudonymous video IDs, is committed.


## Dataset layout

```
DATASET/                          e.g. data/eval/
  dataset.json                    consents and, if needed, testOnlySubjectReason (schemas/dataset.schema.json)
  dev/<videoId>/                  development recordings: tune on these only (R-E2, R-E9)
    video.webm | .mp4 | .mov      the recording
    labels.json                   schemas/labels.schema.json; all times in ms of video time; `assessedBy` says who wrote the attempts
    labels-second.json            optional: a second, independent labeling pass of the same take, for label agreement (SPEC O-4b)
    trace.json                    from extract
    log.json | no-log.txt         from replay
  test/<videoId>/                 held-out test recordings, same files; scored once, against the lock
  live/                           optional: live session logs, for feedback delay
```

A label file holds pseudonymous IDs only (`subjectId`, `consentId`), never a name. The consent records themselves stay access-controlled outside the dataset (C-4).

## Checks and the dry run

```bash
.venv/bin/python -m pytest eval      # also in CI
npm run eval:dry-run -- --out /tmp/dry-run
```

The dry run builds a synthetic dataset with no real people: traces from `fixtures/synthetic/`, and labels written from the generators' movement plan, with a few disagreements on purpose. It then runs replay, `validate_dataset.py` and `score.py` on both splits. Its tables are marked **SYNTHETIC DRY RUN**. On a tree with uncommitted changes the test split is refused, as it must be, and the dry run shows that refusal.

## Live versus replay

`npm run compare-live -- CLIP --exercise kneeExtension --side left [--out DIR]` (after `npm run build`) checks that replay matches the live app. It runs the clip through extract and replay. It also plays the clip into the production build as Chrome's fake camera (a `.y4m` that extract writes, with the first and last frames held for padding). The `.y4m` has a constant frame rate, so frames are placed by their own media times: a variable-frame-rate clip keeps its real timing, and extract reports any frames held or left out. Then it compares the two session logs: they must have the same repetition count, and attempt peaks within `--tolerance-deg` (default 2°). It exits 0 on a match and 1 when they differ, or when neither run made an attempt (a wrong `--side`, or a clip with no movement). When the live run processed a median frame rate below the config's `tracking.minFps` the result is **INCONCLUSIVE** (exit 3): at about 10 fps the live app catches the top of a movement less often, which alone can move a peak by 2°, so run it again on a less busy machine. The clip must be a recording the team may use (a team member, SPEC O-5), and it should start with about 10 s in the calibration pose. Keep it and the outputs under `data/`. The clip is made at the camera size the app asks for (1280×720, `extract --fit`), so the live and replayed runs see the same pictures. Scaled fake-camera frames are misread in a headless browser. The live app is opened with its research switch `?delegate=cpu` so it uses the model's CPU delegate, as extract does: a headless browser has only a software GPU, far too slow for a live set, and the model can't run with WebGL switched off. `--gpu` lets the app try the GPU first, which only helps with a hardware GPU (`--channel chrome --headed`).

## Generated files

`schemas/session-log.schema.json`, `schemas/pose-trace.schema.json` and `schemas/rules.json` are generated from the app's zod schemas and rule registry by `npm run gen:schemas`. A Vitest test and a pytest test fail when they are out of date. `labels`, `dataset` and `freeze-lock` schemas are written by hand.
