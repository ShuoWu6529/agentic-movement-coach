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
                                   labels.json ──────┴──▶ validate_dataset.py, score.py ──▶ tables
live session logs (Research export) ─────────────────────▶ score.py --live-logs (feedback delay)
```

1. **extract** (`npm run extract -- VIDEO`): decodes the video in Chromium one frame at a time and runs the app's own model file (`full`, VIDEO mode) and brightness measure on each frame. It writes a pose trace (v2) whose frame times are the video's media time in ms, so they line up with the labels. It fails and writes nothing if a frame is skipped. It decodes WebM (VP8, VP9, AV1) and H.264 MP4. Transcode HEVC, for example iPhone `.mov`, first: `ffmpeg -i in.mov -c:v libvpx-vp9 -crf 18 -b:v 0 -an out.webm`. The model runs on the CPU delegate by default, because headless browsers usually have only a slow software GPU and CPU results don't depend on the graphics hardware. The trace records the delegate used.
2. **replay** (`npm run replay -- --dataset DATASET --split dev|test`): runs each video's trace through the app's core in Node and writes `log.json` next to it. If the set does not start, it writes `no-log.txt` with the reason instead. The same trace, config and commit always give a byte-identical log. Start and Resume are pressed as soon as they are offered. Input that cannot be replayed (an invalid or `lite` trace, a wrong exercise or side) is not treated as a set that did not start: nothing is written for that video, and replay exits with status 1, so `score.py` refuses the video until it is fixed. With one trace: `npm run replay -- TRACE --exercise kneeExtension --side left --out log.json`. A missing or invalid config stops it.
3. **validate_dataset.py** `DATASET [--complete]`: layout, labels and consent IDs, and that no video is in both splits (by ID or file content). It also checks for a volunteer who appears only in the test set, or a recorded reason (AC 22, 23). `--complete` adds the finished-dataset checks (M8): at least 2 volunteers with several sets of each exercise, and two lighting conditions and two camera positions per exercise in the test split (AC 22, 26).
4. **validate_logs.py** `LOG_OR_DIR ...`: checks any session log, live or replayed, against the schema, its config hash and the invariants. One of these is that no movement-advice rule ID is attached to a frame with unreliable tracking (AC 18). The invariants are the app's own (`src/core/log/invariants.ts`), and a test keeps the two identical.
5. **score.py** `DATASET --split dev|test [--live-logs PATH ...] [--out tables.md] [--json scores.json]`: the AC 24 table, the AC 25 target table, results by lighting and camera position, every count error, incorrect-feedback case and tracking failure (AC 26), and the feedback delay from live logs (AC 21). It refuses (exit 1, no tables) a dataset with problems, an invalid or mismatched log, or a log recorded live instead of replayed. With `--split test` it also refuses when the freeze lock (`eval/freeze.lock.json`, committed at the M7 freeze) is missing, and any log whose config hash or commit differs from the lock or that was built from uncommitted code (R-E2, R-E9).

The scoring definitions (attempt alignment, matching, angle error, delay) are in `docs/definitions.md`.

## Dataset layout

```
DATASET/                          e.g. data/eval/
  dataset.json                    consents and, if needed, testOnlySubjectReason (schemas/dataset.schema.json)
  dev/<videoId>/                  development recordings: tune on these only (R-E2, R-E9)
    video.webm | .mp4 | .mov      the recording
    labels.json                   schemas/labels.schema.json; all times in ms of video time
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

`npm run compare-live -- CLIP --exercise kneeExtension --side left [--out DIR]` (after `npm run build`) checks that replay matches the live app. It runs the clip through extract and replay. It also plays the clip into the production build as Chrome's fake camera (a `.y4m` that extract writes, with the first and last frames held for padding). The `.y4m` has a constant frame rate, so frames are placed by their own media times: a variable-frame-rate clip keeps its real timing, and extract reports any frames held or left out. Then it compares the two session logs: they must have the same repetition count, and attempt peaks within `--tolerance-deg` (default 2°). The clip must be a recording the team may use (a team member, SPEC O-5), and it should start with about 10 s in the calibration pose. Keep it and the outputs under `data/`. The live browser runs without a GPU by default, so the app uses the model's CPU delegate, as extract does.

## Generated files

`schemas/session-log.schema.json`, `schemas/pose-trace.schema.json` and `schemas/rules.json` are generated from the app's zod schemas and rule registry by `npm run gen:schemas`. A Vitest test and a pytest test fail when they are out of date. `labels`, `dataset` and `freeze-lock` schemas are written by hand.
