# AI Movement Coach pilot: build plan

This is the technical plan: architecture, milestone order, the checks for each milestone, and current status. Sections 1–12 and milestones M0–M8 are the approved v1 plan, now done. Section 13 is the v2 plan (2026-12-07), milestones V0–V5, for SPEC §8, all done (V5 on 2026-12-08). Section 14 is the v3 plan (2026-12-08), milestones W0–W6, for SPEC §9; W0 is done. `SPEC.md` holds the requirements and acceptance criteria (AC) and stays the source of truth. Where this plan and `SPEC.md` disagree, `SPEC.md` wins, and this plan is updated.

The plan was reviewed against SPEC sections 3–7 before scaffolding, and the changes from that review are included. Values described as config are tuned during the build (O-7), not fixed here. Sections 1–12 were SPEC §8.1–8.12 in SPEC v0.3, and keep the same numbers.

## Status (2026-12-08)

| Milestone | State | Evidence |
|---|---|---|
| M0 Scaffold and definitions | **Done** | PR #3 (scaffold) and PR #4 (review fixes) merged. CI is green on `main`. 29 Vitest tests. Headless Chromium shows the exercise list and disclaimer from `npm run dev` after a clean `npm ci` and from a production build served at a subpath. |
| M0.5 Tracking-reliability spike | **Done** (2026-11-27) | Passes on the laptop webcam with `full`, the only supported device (phones and `lite` dropped: SPEC C-1, R-F1). At the app's current gate setting (visibility 0.5, margin 0.02), over all eight scenarios: 100% of bad frames caught (457 / 457), 0.32% of good frames flagged (6 / 1,862), worst detection delay 0 ms. Thresholds 0.3–0.8 all pass, so no config change. Results, scoring rule changes, re-takes and limitations are in `docs/spike-notes.md`. One follow-up: dim light (S5) left the gate passing with 3.8× the jitter, so the framing check needs a brightness or jitter term (added to M5). Tool in `spike/` and takes in `data/spike-takes/`, neither committed. |
| M1 Seated knee extension | **Done** (2026-11-27) | Core (`src/core`: gate, framing with side check, calibration, knee engine, cue gate, `SetSession`, summary, log build and invariants), browser edges (`src/pose`: async `PoseEngine`, `CameraSource`, `TraceSource`, watchdog), app shell (phase reducer, `SetRunner`, screens, summary and export). 111 Vitest tests, including the randomized no-cue-on-unreliable-frame test, run on synthetic traces (`fixtures/synthetic/`). Audited against the 2026-11-27 SPEC (webcam only, `full` only): `fetch-models` fetches only `full` and removes any other model file, so builds no longer ship `lite`; `PoseEngine` and the frame sources are `full`-only; trace replay refuses `lite` traces, so the app never writes `'lite'` to a log; the camera-denied help gives desktop Chrome and Safari steps instead of iPhone steps. 3 Playwright tests (fake-camera smoke, permission denied, log download) pass on the production build and are in CI. The owner's manual checks passed on 2026-11-27 on a laptop webcam in desktop Chrome (`device.clock`: `captureTime`); see **M1 manual checks** below. |
| M2 Sit-to-stand | **Done** (2026-11-29) | Core: `SetSession` now runs any `Exercise` (`src/core/exercises/exercise.ts`); knee extension is wrapped unchanged. Sit-to-stand engine with trunk-only required joints (both shoulders and hips), two-stage calibration (seated, then standing), full-cycle counting, rise and lower tempo with the four tempo cues and `STS-TEMPO-GOOD`, and a tempo summary. Config schema v2 adds `sitToStand.minStandRise`. App: sit-to-stand on the exercise list and in trace replay, its calibration and set screens, and its summary. 155 Vitest tests (41 new for M2), including the randomized no-cue-on-unreliable-frame test and log invariants re-run on synthetic sit-to-stand traces (`fixtures/synthetic/sitToStandTrace.ts`); 4 Playwright tests, one new (sit-to-stand log download). The owner's first manual set (2026-11-28) found a false repetition and six missed ones. Both were fixed the same day with the body-size guard (config schema v3), recalibration after Resume and calibration holds in either order; the set now replays to 5 of 5. A review the same day found three follow-ups, now fixed: calibration paired holds taken at different distances, the second calibration prompt assumed a seated first hold, and the guard's distance message never showed. PRs #12, #13 and #14 merged. The owner's live re-check with the fixes passed on 2026-11-29 on the laptop webcam in desktop Chrome; see **M2 manual checks** below. |
| M3 Shoulder raise | **Done** (2026-11-29) | Core: shoulder-raise engine (`src/core/exercises/shoulderRaise.ts`) for one arm with a front camera. Elevation is the image-plane angle between the upper arm and the trunk midline (`shoulderElevation`, world angle logged as `shoulderElevation3d`). Trunk lean is the change in the trunk midline's tilt from the tilt recorded at calibration (`trunkTilt`, `trunkLean`). One count per attempt, on reaching the target; an attempt runs from above to below `resetElevationDeg`. Cues `SR-RANGE-LOW`, `SR-LEAN` and `SR-RANGE-GOOD`. Required joints: the chosen shoulder and elbow and both shoulders and hips. No config shape change (the v3 config already had `shoulderRaise` and its dwell times), so `schemaVersion` stays 3; the log stays v2. App: left or right arm on the exercise list and in trace replay, calibration prompt, elevation readout, summary with best elevation and each raise's peak. 191 Vitest tests (36 new for M3), including hover and reset-threshold counting (AC 12), lean against an already tilted baseline with and without a cue (AC 13), config changes (AC 14), tracking loss (AC 16, 17), and the randomized no-cue-on-unreliable-frame test and log invariants re-run on synthetic front-view traces (`fixtures/synthetic/shoulderRaiseTrace.ts`); 5 Playwright tests, one new (shoulder-raise log download). The owner's first manual set (2026-11-29, left arm) passed on counting, short raises, pausing and the log, and settled the image-plane angle as primary; the owner then reported that the remaining checks (right arm, lean for AC 13, hovering, a mid-raise cover, the elbow message and a config reload) passed live the same day. No log from those checks was reviewed for this record. PR #16 merged. The owner confirmed the M3 decisions on 2026-11-29; see **M3 manual checks** below. After the M3 acceptance review (2026-11-29) the set stays open after the last count until the arm is lowered, so the final raise's peak is recorded in full (196 Vitest tests); not yet re-checked live. |
| M4 Settings form | **Done** (2026-11-29) | Core: `src/core/config/fields.ts` generates the form's fields from the zod schema (min, max, whole-number flag, unit; `cues.dwellMs` keys from the config being edited) and checks a form draft with the same `checkConfig` as the JSON loader, so the form can only produce a config the file loader also accepts. App: a `settings` phase reached from the exercise list ("Therapist settings"), with every value grouped by exercise and a collapsed research section, each with its range, unit and config path. A problem is named at its field (`aria-invalid` and a message) and in a summary, and "Use these settings" stays disabled, so no set can start (AC 15). Export JSON downloads `targets.json` in the file's layout; Import JSON loads a file into the form, or names its problems and leaves the form unchanged; Reset to file restores the loaded `targets.json`. Applied values last until reload, and the exercise list says when they are in use. No config shape, `schemaVersion`, log or rule ID change. 221 Vitest tests (25 new for M4): form → JSON → load round trip with the same values and hash (AC 14); out-of-range, blank, fractional, inverted-range and cross-field values at the named field (AC 15); a shorter hold and fewer reps applied from the form end a replayed knee set at 2 of 2, and the session log records that config and its hash (AC 14); export, reset and import in the app; an invalid import refused. The 5 Playwright tests still pass on the build. The owner confirmed the M4 decisions on 2026-11-29 and reported the same day that the manual checks passed; see **M4 manual checks** below. After the M4 acceptance review (2026-11-29) the form shows readable units in its ranges (for example "0–1" and "0–0.2 of the picture size" instead of the schema's unit names), names neighbouring values by their labels in cross-field messages instead of by config keys, and accepts only decimal number text, so `0x10` is refused instead of applied as 16 (236 Vitest tests). No config, log or rule ID change; not yet re-checked live. |
| M5 Hardening | **Done, except the minimum device spec** (2026-11-29) | PR #21 merged. The owner reported on 2026-11-29 that the on-device checks passed on the laptop (dim room, covered camera and joint out of view for each exercise, README walkthrough); see **M5 manual checks** below. Feedback delay was measured from one M5 live log on 2026-11-29 (shoulder raise, Edge 158): median 22 ms over all cues; the one advice cue took 329 ms because of its dwell. Not done: no lower-end laptop was available, so the minimum device spec (O-6, part of the M5 exit) is not recorded and stays open, and the therapist read-through waits on O-4. Framing now refuses to pass while the measured brightness is below `framing.minLuma`, even when every frame passes the gate, and says the room looks dim (AC 19, M0.5 S5). `minLuma` stays 40 with no config change: in the M0.5 takes (development data) S5 read 12–18 / 255 and every good-light take 101 or more. The same check runs after Resume. Frames with no brightness (trace replay) are judged by the gate alone (owner decision, 2026-11-29). The slow-device path is tested at session and app level (R-F1). `test/patientText.test.ts` reads every patient-facing string and JSX text (not the settings form or config, log and trace messages), plus each cue and framing message, and fails on diagnosis, prescription, target-change, pain, alarming or clinical-claim wording; nothing current is flagged (owner chose all patient text over cue texts only). Five new Playwright tests (owner's choice): a refused config blocks every set (AC 7, 15); tracking loss pauses with no feedback shown, keeps the completed repetition and discards the hold in progress, with `tracking_lost` within 1 s (AC 16–18); form settings change a replayed set and the exported file loads back (AC 14); the build served from a subpath loads everything under it (O-12). 248 Vitest tests (12 new), 10 Playwright tests. A clean clone (`git clone`, `npm ci`, `check:data`, `typecheck`, `lint`, `test`, `build`, `test:e2e` with `CI=1`) passed on 2026-11-29, and `npm run dev` from it served the app, config, model and wasm. Not covered by that run: a fresh `npx playwright install` (the browser was cached). |
| M6 Evaluation tooling | **Done** (2026-12-06) | PR #24 merged on 2026-11-30. The last open check, live versus replay on a real clip, passed on 2026-12-06 on the owner's clip (branch `m6-clip-check`): 10 of 10 repetitions both ways, attempt peaks within 1.1°. The check also found and fixed three problems in `extract` and `compare-live` (see **M6 checks**). **Pose trace v2** (owner decision): frames carry the measured brightness (`luma`), written by the live trace export and by `extract`, so a replayed session refuses a dim room at framing as the live app does (M5 open point 2 closed); v1 traces are still read. **`replay`** (`scripts/replay.mjs`, on the app's core in Node through Vite's module runner): one trace, or a dataset split into `log.json` per video; byte-identical logs for the same trace, config and commit; stops on an invalid config. Your M5 trace replays to the same attempts, cues and count as its live log. **`extract`** (`scripts/extract.mjs`): decodes a video in Playwright's Chromium one frame at a time and runs the app's `PoseEngine` and brightness measure on each frame. Trace `t` is media time; it fails if a frame is skipped; CPU delegate by default; optional padded `.y4m` for the fake camera. **`compare-live`** (`scripts/compare-live.mjs`): the clip live on the production build through Chrome's fake camera against `extract` + `replay`. **Python** (`eval/`): `validate_logs.py` (schema, config hash, the app's log invariants with identical messages), `validate_dataset.py` (layout, labels, consent IDs, dev/test separation by ID and content, test-only volunteer; `--complete` for M8 coverage), `score.py` (AC 24–26 tables, delay from live logs, freeze-lock refusal on the test split). Session-log and trace JSON Schemas and the rule list are generated from the zod schemas (`npm run gen:schemas`, drift-tested). Scoring definitions added to `docs/definitions.md` (owner decision). **Dry run** (`npm run eval:dry-run`): a synthetic dataset with known answers through replay, `validate_dataset.py` and `score.py`, producing the AC 24 table for both splits. 276 Vitest tests (28 new), 61 pytest tests, 14 Playwright tests (4 new); pytest joins CI. See **M6 checks** below. The live-versus-replay check is recorded below. |
| M7 Development recordings, tuning and freeze | **Done** (2026-12-07): config frozen as `1.0.0-frozen` at commit `5c859209da7e`, lock committed. PR #30 merged with a merge commit (`6832585`), so the locked commit is in `main`'s history, and the tag `config-1.0.0-frozen` is pushed and points to it. Still open, not part of the exit: the therapist review (SPEC O-4b, before M8 test labels). | PR #25 merged on 2026-12-04. Updated on 2026-12-06 after M6 closed: every take is extracted with `--fit 1280x720`, and `validate_dataset.py` refuses a larger trace; and an exercise's thresholds are tuned only after a team-member clip of it passes `compare-live` (shoulder raise passed in M6; knee extension and sit-to-stand open). 69 pytest tests (2 new); 288 Vitest tests. Later on 2026-12-06 the owner deferred the therapist and the minimum device spec. SPEC O-4 was split into O-4a (volunteers, recruited and assigned) and O-4b (therapist, still open). The **(confirm)** items became **(provisional)** best guesses, and the research team labels development takes with a provisional labeling guide (`docs/recording-protocol.md` §6). Earlier: O-4 and O-5 resolved by the owner on 2026-12-02 and recorded in SPEC Decided (O-4 corrected on 2026-12-06), which lifts the gate on recording volunteers. Also on 2026-12-06: the owner reduced SPEC R-E6 and AC 26 to one lighting condition (two camera positions still), so there are no lamp takes, and on 2026-12-07 dropped the knee-extension alternate position; and `compare-live` passed for sit-to-stand; knee extension did not MATCH on two clips, and the owner accepted the second on 2026-12-07 (see **M7 progress**). Later the same day the owner amended R-E1, AC 22, R-E3 and O-3: fewer volunteers than planned, the same person in both splits, reference angles by video goniometry (no goniometer), and the owner's check clips reused as development takes. On 2026-12-07 the owner closed the development split at six takes, the thresholds were swept and kept, and the config was frozen as `1.0.0-frozen` (see **M7 progress**). Earlier that day the six development takes were recorded and labeled, the knee engine got a grace period against the model's leg confusion (config v4, `0.5-dev`; see **M7 progress**), and `npm run goniometry` was added for reference angles (open point 8); 302 Vitest tests. Built: **`docs/recording-protocol.md`** (camera positions and alternates, two lighting conditions, the 10 s calibration lead-in, planned variations, held poses for angle readings, naming, take sheet, labels; items for the therapist marked **(confirm)**); **`npm run tune`** (candidate configs replayed and scored on a copy of the development split, `comparison.md`; never opens `test/`, refuses `--split test`); **`npm run freeze`** (CI: `targets.json` must match `eval/freeze.lock.json`, and a frozen `configVersion` needs a lock; `--write` writes the lock once, for a clean commit with a frozen config; `--require-tag` also checks the tag and the config at the locked commit); **`replay --split test`** refused unless the lock names this clean commit and config; **`docs/evaluation-report.md`** template, with its sections and limitations checked by pytest (AC 27). 284 Vitest tests (8 new), 67 pytest tests (6 new). See **M7 progress** below. |
| M8 Test recordings, labels, scoring and report | **Done** (2026-12-07): test split scored once, report written, `check_report.py` passes, report accepted by the owner | PR #26 (`m8-test-prep`) and PR #32 (`m8-ai-labels`, the AI labeler) merged on 2026-12-07. Six test takes recorded on 2026-12-07, labeled by two independent AI passes, with reference angles by video goniometry marked by the agent at the owner's request; they are in `data/eval/test/` and `validate_dataset.py --complete` passes (see **M8 progress**, "Test takes and labels"). No therapist can be recruited (owner, 2026-12-07): SPEC R-E5, AC 23 and O-4b now accept an AI labeler under the written guide, with a second independent AI pass for agreement (see **M8 progress**). Built: on the test split `score.py` counts only live logs from the locked config and commit toward feedback delay, and lists the rest (owner decision, 2026-12-03; M7 open point 3); `validate_dataset.py` refuses a test label with hand-counted repetitions but no therapist attempts, or with the provisional research-team note (AC 23, O-4b); `score.py` lists the reference-angle methods used and says its scores come from replays at the video's frame rate (M7 open point 4); **`eval/check_report.py`** checks the filled-in report against `score.py`'s test-split tables and the committed lock (owner decision, 2026-12-03); the report template's placeholders are marked **To fill in (M8)**, and it gains a fixed limitation on replayed scores; the M8 order is written in `eval/README.md` ("Test split and report") and `docs/recording-protocol.md` §8. 69 → 109 pytest tests. See **M8 progress** below. |

**v2** (SPEC §8, plan in §13):

| Milestone | State | Evidence |
|---|---|---|
| V0 Baseline and guardrails | **Done** (2026-12-07) | SPEC v0.4 and §13 reviewed by the owner and merged (PR #35); O-13, O-15, O-16 and V2-3 (was O-14) decided. Branch `v0-baseline`. **Golden results:** eight synthetic sets in `fixtures/golden/cases.ts` (each exercise and side, counted and uncounted attempts, every cue the generators provoke, tracking loss with the attempt discarded and an automatic resume, a set that never starts); `npm run gen:golden` replays them with the `config-1.0.0-frozen` tag's core and config (commit `5c859209da7e`, temporary git worktree) into `fixtures/golden/synthetic.json`; `test/golden.test.ts` (CI) checks the current core gives the same attempts, counts and cues per attempt, and that the config hash is the frozen one. Checked that it fails when a threshold changes (knee `holdSeconds` 3 → 4: four tests fail). **`npm run equivalence`:** PASS on unchanged code at `9f401ad`: 29 replays of 27 allowed traces (6 development takes, 6 live traces, the M2, M3 and M5 manual traces, the M6 clip's traces (both arms where both were replayed) and the 3 M7 compare-live traces), 0 differences, 29 logs byte-identical apart from the app commit; the tag's dev-take logs are also identical to the M7 logs. Baseline logs and the report in `data/v2-baseline/` (not committed). The test split is never read (guard and unit test). `src/core/`, `fixtures/synthetic/` and the dependencies are unchanged since the tag. Typecheck, lint, 321 Vitest tests, pytest, build and 16 Playwright tests pass. **V0 review fixes (2026-12-07, branch `v0-fixes`):** the frozen-core dependency guard compared the whole `package-lock.json`, so V1's new dev dependency would have stopped `equivalence` and `gen:golden`; it now compares only `zod`, `vite` and `rolldown` (version and integrity). `npm run equivalence` checks the ref and those dependencies before it replaces `data/v2-baseline/`, so a refused run keeps the old baseline. The golden set adds a slow sit-down (`STS-LOWER-SLOW` was missing) and shoulder raises peaking about 78.8° and 81.8°, either side of the 80° count threshold (a 3° threshold shift used to pass it); regenerated from the tag, and the test now checks every advice and positive rule appears. Checked: shifting that threshold by +3°, +2° or −2° fails the golden test; `equivalence` still PASS (29 replays, 0 differences); typecheck, lint, 325 Vitest tests, pytest, build and 16 Playwright tests pass. |
| V1 Design system and shell | **Done** (2026-12-07): the owner approved the screenshots and the four flagged plan differences | Branch `v1-design`, on `main` after the V0 review fixes (PR #38), which V1 needs for their dependency guard. Tokens in `src/app/global.css` (colour, type scale, spacing, radius, focus ring; light and dark schemes; system font stack, no font files), shared controls in `src/app/components/ui.module.css`, a sticky header with the app name and a step indicator (`src/app/components/steps.ts`: Choose, Set up, Calibrate, Exercise, Summary; a started set stays on Exercise through a pause), and the disclaimer as a strip under it on every screen. Every existing screen restyled; the set view puts the counter (112 px), readouts, hold timer, cue (34 px), next step, countdown and "can't see you well" in a panel beside the video, never over it, and the whole panel fits at 1280×720 with the longest cue. Content security policy on the build (see **V1 progress**). No change to `src/core/`, the config, the log, rule IDs or behaviour: all existing Vitest and Playwright tests pass with no selector change. Checks: `e2e/design.spec.ts` (7 new Playwright tests) on every phase (loading, config error, exercise list, settings with and without a problem, camera starting, camera denied, position check through the fake camera, and by trace replay framing, calibration, countdown, the set with no cue, an advice cue and a positive cue, tracking lost, summary): axe (WCAG 2.2 A and AA tags) finds nothing in the light or dark scheme; the disclaimer is in view; every Tab stop shows a focus ring that the sticky header does not cover; at 1280×720 the counter is 112 px (≥ 96) and the cue 34 px (≥ 32), both in view; no CSP violation; keyboard alone reaches settings, an exercise and back; screenshots of each phase at 1280×720 (light, dark) and 1920×1080 in `test-results/screenshots/` (CI uploads them as `design-screenshots`). `test/patientText.test.ts` passes and reads the new text. `npm run equivalence` still PASS (29 replays, 0 differences) and `gen:golden --check` up to date with the new dev dependency. Typecheck, lint, 330 Vitest tests (5 new), 114 pytest, build and 23 Playwright tests pass; `npm run dev` still serves (no CSP there). Exit met: the owner approved the screenshots (2026-12-07). **V1 review fixes (2026-12-07):** the review found the sit-to-stand set panel did not fit at 1280×720: with "Set complete." and a three-line cue it ended at 783 px and End set was off screen, and "Target pace" wrapped with its unit alone on a line. The earlier check only tried the knee panel with one cue. The panel's spacing is now tighter (gaps, line heights of the readouts, side padding; no type size changed): the worst case measured is about 692 px. A readout value stays whole, beside its term when it fits, else on the next line. New check in `e2e/design.spec.ts` (3 Playwright tests): a replay of each exercise with lowered repetition targets is sampled from the position check to the summary; on every sample that shows a cue, each of the exercise's cue texts is put in its place and the whole panel must end within 720 px, through the position check, calibration, countdown, tracking loss, resuming and "Set complete." (sit-to-stand and shoulder raise; a knee set ends on the frame that counts its last repetition). It failed on the old layout (735 and 783 px) and passes now. Typecheck, lint, 330 Vitest tests and 26 Playwright tests pass; `npm run equivalence` PASS (29 replays, 0 differences) before the fix, which touches only CSS and e2e. |
| V2 Hands-free set-up and set-up guide | **Done** (2026-12-08): the owner accepted the five equivalence differences as caused by the whole-body check, and approved the guide's diagrams against `docs/recording-protocol.md` §2 (screenshots `test-results/screenshots/04b-guide-*`, `07b-guide-dialog-*`) | PR #41. Branch `v2-hands-free`, from `main` after V1 (PR #40). **Whole-body framing** (R-V3, O-13) in `src/core/framing.ts`, the one intended core change: head (nose), both shoulders, hips, knees and ankles inside `tracking.boundsMargin` (head to knees for shoulder raise), positions only, before calibration and before an automatic resume; the message names the parts that are out, head to feet; definition in `docs/definitions.md` ("Whole-body framing (v2)"). No config, log, trace or rule ID change; `freeze` and `gen:golden --check` pass, and the golden test passes unchanged. **Hands-free start and resume** (R-V4, R-V5): the live `SetRunner` uses `stepWithAutoAdvance` with start and resume on, as replay does, so a camera set and a replay of its trace start and resume on the same frames (unit test); Start set and Resume are gone, End set stays and Escape ends a started set; Back stays before the set starts; each step says what comes next. **Set-up screen**: a dashed outline of the picture margin and a seated body outline for the exercise's view (facing the way the chosen side faces on the mirrored preview), and "How to set up". **Set-up guide** (R-V11): a phase between choosing and the camera (trace replay skips it), with original diagrams from above and from the side per exercise and side, the placement of `docs/recording-protocol.md` §2 and the R-V11 checklist; text in `src/app/setupGuide.ts`; reopened from set-up as a dialog that never stops the set. **Checks:** typecheck, lint, 356 Vitest tests (new: whole-body framing, resume held while the feet are out, guide per exercise and side, guide reopened while the set starts by itself, hands-free walk with an interrupted calibration and countdown, SetRunner live = replay, patient text of the guide and whole-body messages, y4m clip variants), pytest, `check:data`, `freeze`, build and 27 Playwright tests (design checks extended to the guide, the guide dialog and an interrupted calibration; axe clean in light and dark; the set panel still fits at 1280×720 in every phase); in one of two full runs `extract`'s webm test failed once under the 7-worker load, untouched by V2, and passed alone twice, as in M8's playback interruption). `npm run hands-free` (new, local only) on development clips through the fake camera: see **V2 progress**. `npm run equivalence`: 5 of 29 replays differ, each from the whole-body check (see **V2 progress**). |
| V3 Recording and timestamped review | **Done** (2026-12-08): marked done by the owner. AC 33, 35, 36 and E-V3 met on development clips; AC 34's video alignment is within 3 frames in 2 of 3 runs and 4 frames off in one, and is checked on the laptop webcam in the V5 owner run (owner, **V3 progress**). PR #42 | Branch `v3-recording`. Record choice (off by default), `VideoRecorder` (H.264 MP4 first; memory only), recording indicator, session log v3 (`recording`, `spokenAt`), Review screen with overlay, timeline and event list from the log, download, delete and leave warnings, Review step. Checks: `check:data`, `freeze`, typecheck, lint, 386 Vitest tests, 117 pytest, build, 27 Playwright tests, `gen:golden --check` up to date, `npm run equivalence` the same 5 differences the owner accepted in V2 and no other; local `hands-free --record` runs on three development clips. See **V3 progress**. |
| V4 Spoken cues | **Done, real voices to check in V5** (2026-12-08): AC 39 met with a fake `speechSynthesis` (CI) and a stub on-device voice on three development clips (local) | Branch `v4-spoken-cues`, from `main` after V3 (PR #42). "Speak cues aloud" (off by default, chosen before each set, unavailable with a reason when the browser has no on-device English voice), `CueSpeaker` and `WebSpeech` in `src/app/speech/`, fed by `SetRunner` with each frame's view and cue commit, `spokenAt` on cue events (log v3, merged in when the log is downloaded), the set's step prompts shared with the screen (`src/app/session/prompts.ts`), `hands-free --speak`, "Spoken cues (v2)" in `docs/definitions.md`. No change in `src/core/`, the config, the log schema or rule IDs. Checks: `check:data`, `freeze`, typecheck, lint, 419 Vitest tests (26 new), 117 pytest, build, 28 Playwright tests, `gen:golden --check` up to date, `gen:schemas` no drift, `npm run equivalence` the same 5 differences the owner accepted in V2 and no other. See **V4 progress**. |
| V5 Release | **Done** (2026-12-08): the owner ran the webcam check, reported "everything works" and marked V5 done | PR #45 (branch `v5-release`, from `main` after V4, PR #44), CI green; status in branch `v5-status`. Done: README for v2 (hands-free set-up, guide, recording and review with the privacy note on video, spoken cues, what has been checked); a "Version 2 note" in `docs/evaluation-report.md` (E-V4), v1 results unchanged, `check_report.py` passes; AGENTS.md and this plan updated; `npm run equivalence` final run, the same 5 differences the owner accepted in V2 and no other; clean-clone check (see **V5 progress**). Owner run: reported passed by the owner (see **V5 progress**, "Owner run result"); no log or screen recording was kept, so the agent compared nothing and `RECORDING_START_OFFSET_MS` stays 80 ms. The README and the report's v2 note now say so. Still open, not part of the exit: the SPEC status line (proposed below, waiting for the owner) and SPEC O-12. |

**v3** (SPEC §9, plan in §14; no milestone needs a person in front of a camera, SPEC G-4):

| Milestone | State | Evidence |
|---|---|---|
| W0 Baseline and decisions | **Done** (2026-12-08) | Branch `v3-spec`. SPEC v0.5 §9 and §14 written; the owner accepted O-17 to O-23 (now in SPEC Decided). Baseline on `main` as merged (`4169b07`, no code change since): golden test passes (12 tests), `gen:golden --check` up to date, `npm run equivalence -- --out data/v3-baseline`: 29 replays, the same 5 differences the owner accepted in V2 and no other (live sit-to-stand `20-34-50` never resumes; `m2-manual` sit-to-stand, `m3-manual` and `m5-manual` shoulder raise and the M7 compare-live sit-to-stand never start); report in `data/v3-baseline/report.md` (not committed). `docs/definitions.md` "Custom exercises (v3, draft)": measures, direction and zones, attempt and repetition, CU cue conditions, generator, a worked push-up example; it adds `graceMs` to the definition and `derive.graceMs` to `custom.json` (§14.3). |
| W1 Shell, navigation and Home | **Done** (2026-12-08): the owner approved the screenshots | Branch `w1-shell`, from `v3-spec` (PR #47). **Router** (`src/app/router.ts`, no dependency): `#/`, `#/routines`, `#/routines/:id`, `#/exercises`, `#/exercises/:id`, `#/settings`, `#/research`, Not found, and the set flow at `#/run/<exercise or trace>?side=…&from=…`. `App` keeps the address and the v2 phase machine in step with one layout effect: when only the address changed (a link, Back, Forward, a typed address) the app follows it; otherwise (a set started or left, settings applied or cancelled, the first load) the address follows the phase. Leaving a set goes to the page it started from (`from`), a reload on a set's address shows that page, Back out of a set leaves it (asking first when a video exists, as v2's Back to exercises does), and settings return to the page that opened them. **Shell:** library pages have a sidebar (Home, Routines, Exercises, Therapist settings, Research; `aria-current`), the disclaimer strip at the top of the page, the page title in `document.title`, and focus on the page heading after each navigation; the set flow from the guide to Review keeps v2's header and step indicator, with no sidebar. **Pages:** Home ("Start a session": Ready-made routines first, with "Do only the exercises in your care plan", then Exercises), Routines, a routine's page (its sets in order with the config's repetitions; until W2 each set is started from that page, and leaving returns there), Exercises, an exercise's page (camera, each set from the config, time estimate, the record and speak choices, a start per side with v2's accessible names), Research (the trace replay, now a page), Not found. The four ready-made routines are in `src/app/library/readyMade.ts` (no targets of their own, no repeated set). New tokens `--accent-strong`, `--sidebar-w`. No change in `src/core/` (diff against `origin/main` empty). **Checks:** typecheck, lint, 461 Vitest tests (39 new: router, ready-made routines, `NavigationFlow.test.tsx`: every page from the navigation and by address, `aria-current`, title, focus, Not found, Back and Forward, Back out of a set, reload on a set's address, return from settings and from a set; Home's order and links), existing component tests now open the exercise's page first; build; 28 Playwright tests, `design.spec.ts` extended to Home, Routines, a routine, Exercises, an exercise, Research and Not found (axe clean in light and dark, keyboard focus, screenshots `03-home` to `03f-not-found`), the keyboard walk now goes Home → settings → Cancel → an exercise → guide → camera → back to the exercise's page, the subpath test follows a library link under the subpath. Axe found one problem, fixed: a routine page's Start buttons had names without the word Start. `check:data`, `freeze`, `gen:golden --check` pass. `scripts/hands-free.mjs` opens the exercise's page and expects it after leaving or reloading; run locally on the development take `shoulderRaise-S01-left-standard-bright-01` with `--record --after leave`: **PASS** (started by itself, 4 repetitions, recording indicator throughout, Review lists every logged event, no network request from the first frame to the end of the review, the download plays and matches the set's length, and after leaving with the video deleted the app is back on the exercise's page and the video URL no longer loads; output in `data/v3-checks/w1-hands-free/`, not committed). |
| W2 Routines | **Done** (2026-12-08): the owner approved the screenshots and both choices below | Branch `w2-routines`, from `main` after PR #48. **Log v4** (`src/core/log/schema.ts`): v3 plus an optional `routine` block `{name, index, count}`; v2 and v3 logs still validate; invariant `routine: set i of a routine of n sets` when `index > count`, mirrored in `eval/coach_eval/invariants.py`; `gen:schemas` rerun; pytest on v4 logs with and without the block. **Routines** (`src/app/library/routineSchema.ts`): 1–12 sets, sit-to-stand with no side and the others with one, rest 15–180 s from a fixed list, a name of 1–60 characters, no targets of their own; export file `{format: "movement-coach-routine", schemaVersion: 1, routine}`. **Storage** (`src/app/storage/savedList.ts`, the only code that touches browser storage, checked by a test): `amc.routines.v1` holds `{schemaVersion: 1, items}`; each item is checked on read, one that fails is kept and shown as an error (never repaired or dropped), and a key that is not valid JSON or of another version is never written over until Delete all. **Runner** (`src/app/routine/run.ts`, a reducer above the v2 phase machine): each set is the v2 set flow unchanged, with the routine block in its log; the rest screen shows the last set's repetitions, best angle and one note each, a 1-second rest timer (`role="timer"`) that starts the next set by itself, Start the next set now, Skip the next set and End the routine; the next set's guide shows only when the set-up changes (another exercise, or the other leg for knee extension; left and right shoulder share one set-up); the routine summary lists every set (done or skipped, repetitions, best value, notes) with each set's Review, video download and delete, and each set's session log and pose trace under Research export. Videos are kept in memory until the patient leaves the routine summary (confirm first), at most 30 minutes in all, after which later sets are not recorded and the rest screen says so. Spoken prompts (when chosen): "Rest. Next: <set>." on the same on-device voice. **Pages:** Start routine on a routine's page (replaces W1's per-set starts), with Duplicate, Export, and for your own routines Edit and Delete; the builder at `#/routines/new` and `#/routines/:id/edit` (name, add, move up or down, remove, rest); Your routines on Home and Routines (hidden when none, an error with a link when something cannot be read); Create and Import on Routines (an invalid file is named and changes nothing; an import is saved as a new routine); Saved on this computer at `#/saved` (in the navigation), each item with Delete, and Delete all. **Two choices made in W2, accepted by the owner (2026-12-08):** (1) the camera and the pose model are opened again for each set instead of staying open through the rests (the v2 set flow is reused unchanged; the browser does not ask for permission again); (2) inside a routine the set's own button reads "Skip this set" and skips it, while the browser's Back leaves the whole routine for its page (R-W1), asking first when a video exists. **Checks:** typecheck, lint, 502 Vitest tests (41 new: runner reducer, storage with valid, corrupt and wrong-version data, routine schema and files, `RoutineFlow.test.tsx`: a whole Knees and standing run on synthetic traces with the guide before the right knee and before sit-to-stand, no guide between the shoulders, three valid v4 logs with routine blocks, the rest timer under fake timers, skip and end, targets changed in Therapist settings counted in every set (AC 43), recording per set with Review and Delete from the routine summary and the videos let go on leaving, spoken rest prompts on and off, builder, reload, duplicate, edit, delete, export and import, unreadable saved data and Delete all); `test/patientText.test.ts` scans the new text (it reads all of `src/`); pytest; build; 31 Playwright tests (new `e2e/routines.spec.ts`: builder create and reorder, reload, Your routines, export then import identical, a broken file refused with storage unchanged, duplicate a ready-made routine, Saved on this computer and Delete all, `localStorage` holds only `amc.routines.v1`, axe light and dark on the builder, details, Routines, Saved, the skipped screen and the routine summary; Skip this set, End the routine and browser Back out of a routine; `design.spec.ts` adds screenshots `03g`–`03k`, `15-routine-set-skipped`, `16-routine-summary`). `check:data`, `freeze`, `gen:golden --check` pass; `equivalence` (report in `data/v3-baseline/`): 29 replays, the same five differences the owner accepted in V2 and none new (table identical to `data/v2-baseline/report.md`); `src/core/` differs from `main` only in the log schema and its tests. **Not checked here:** the rest screen with a finished set in a real browser (the fake camera shows no person, so the Playwright run skips sets; finished sets and the timer are covered by the component tests). |
| W3 Custom-exercise core | Not started | |
| W4 Create from video, and custom exercises in the app | Not started | |
| W5 Development-clip checks and hardening (local) | Not started | |
| W6 Release | Not started | |

### V5 progress (2026-12-08)

**Owner run result** (2026-12-08): the owner reported that the run on the laptop webcam passed ("everything works") and marked V5 done. That run covered the hands-free start, recording with Review's alignment (AC 34) and, optionally, spoken cues with a real voice; the owner's report did not break it down by exercise or feature. No session log, video or screen recording from it was saved to `data/v5-owner-run/`, so no log from it was reviewed for this record and the agent made no `recording.startT` comparison. `RECORDING_START_OFFSET_MS` stays 80 ms on the owner's judgement by eye.

**Flagged before editing** (the agent, 2026-12-08; the owner decided all three the same day):

1. **The owner run is part of the exit.** §13.4 V5 calls the webcam run optional, but the V3 decision makes its alignment part (AC 34 on a real webcam) not optional, and the agent cannot do it. **Owner:** prepare everything now and leave V5 waiting for the run; the README's wording on what was checked is finalised after it.
2. **"Release" has no version or tag in the plan.** `package.json` is `0.0.0` (it goes into every log's `app.version`) and the only tag is `config-1.0.0-frozen`. **Owner:** docs and checks only: no version bump, no tag.
3. **SPEC still says "v2 draft (v0.4)"**, and O-12 (hosting, minimum computer and browser) is open, gated "before the demo is shared"; V5 does not plan hosting. **Owner:** the agent proposes the status wording; SPEC is not edited until the owner approves it. O-12 stays open.

Also noticed: `spike/` was never committed (it exists only in the owner's working copy), though AGENTS.md described it as part of the repository; AGENTS.md now says so.

**Proposed SPEC status line** (not applied): "Status: v2 (v0.5, *date*). v1 (draft v0.3) was built and evaluated in M0–M8, and its frozen evaluation (`docs/evaluation-report.md`) stays the evidence for how the app counts and cues. v2 was built in V0–V5 without new data (§8.4) and is described in [section 8](#8-version-2); the report's v2 note says what changed. …" (the rest of the line unchanged).

**Equivalence, final run** (E-V1, AC 37; `npm run equivalence` at `b79fad8`, `main` after V4; V5 changes no code): 29 replays, 24 with the same attempts, counts and cues per attempt, 5 with differences, the same five the owner accepted in V2 (live sit-to-stand `20-34-50` never resumes; `m2-manual` sit-to-stand, `m3-manual` and `m5-manual` shoulder raise and the M7 compare-live sit-to-stand never start), none new. The script exits FAIL on any difference, as since V2. Report in `data/v2-baseline/report.md`.

**Report:** `.venv/bin/python eval/check_report.py data/tables-test.md` passes (0 problems) with the v2 note. The note sits before the Summary as its own section, which the checker allows; no number, table or other section changed.

**Clean clone** (as in M5, plus CI's later steps): on 2026-12-08, `git clone` of `v5-release` at `b65997a` into an empty folder, Node 24.16, npm 11.13: `npm ci`, `check:data`, `freeze`, `typecheck`, `lint`, `test` (419 Vitest tests), a new `.venv` with `eval/requirements.txt` and `pytest eval` (118), `build` (fetches and verifies the model and wasm) and `test:e2e` with `CI=1` (28 Playwright tests) all pass; the Vite dev server from the clone served the app, `config/targets.json`, the model and the wasm. `gen:golden --check` is up to date and `check:data` passes in the working copy. Not covered, as in M5: a fresh `npx playwright install` (the browser was cached). **For the owner:** `npm ci` reports two advisories, both pulled in only by ESLint (a dev tool; nothing in the built app): `cross-spawn` 7.0.6 (critical; command injection on Windows, GHSA-ghv9-86vm-4v8m and two others) and `minimatch` 11.0.9 (low). V5 changes no dependency; updating them is a separate change, within the npm release-age cutoff.

**Owner run** (the laptop webcam; not optional for the alignment, SPEC AC 34; keeps nothing for evaluation). On the `v5-release` build (`npm run build`, then `npm run preview`, so the content security policy applies), in desktop Chrome or Edge, one set per exercise:

1. Tick **Record video for review** (and **Speak cues aloud** for the optional voice check). Start a screen recording of the whole browser window (for example the Windows Snipping Tool's video mode) before choosing the exercise, and keep it running to the end of Review.
2. Follow the guide, get into position, and check the set starts by itself with no click. Do a few repetitions, at least one that gets a tip (for example a short knee lift or a quick sit-to-stand). Optional: cover the camera for about 2 s mid-set to see the pause, the automatic resume and, with speech on, the speech stopping.
3. In Review, select each repetition and tip in the list and play through it. Note for each whether the video shows the moment the app showed it (the hold ending, the top of the raise, standing up) within about 3 frames, or how far early or late it looks.
4. Save the session log (**Research export**) and the screen recording to `data/v5-owner-run/` (never committed). The video download is optional.
5. Voice (optional): which voice the browser used, whether it is clear from about 2.5 m, and whether it lags the screen noticeably.

The agent then compares the screen recording with the log: at each counter change in the screen recording it takes the live preview's picture, finds the same picture in the recorded video, and compares that video time with `(shownAt − recording.startT) / 1000`. If any event is off by more than 100 ms, `RECORDING_START_OFFSET_MS` (80 ms, `src/pose/videoRecorder.ts`) is re-measured or replaced before release, and the result goes here.

### V4 progress (2026-12-08)

**Flagged before editing** (the agent, 2026-12-08; the owner accepted all four proposals the same day):

1. **The Speaker is fed by `SetRunner`, not by a live-store subscription.** §13.2 has it subscribe to the live store, but the store publishes which cue is on screen, not each commit. The frozen config's `cues.cooldownMs` (1000) is shorter than `cues.displayMs` (2500), so the same rule can be committed again while it is still shown (for example `STS-TEMPO-GOOD` after the rise and again after the sit-down), and a subscriber would miss the second one (AC 39: every cue shown). **Owner:** `SetRunner` hands the Speaker each frame's view and that frame's commit, on the same frame. Nothing in `src/core/` changes.
2. **The Playwright speech check cannot run in CI**, as V3's point 2: the fake camera's test pattern never passes framing, and the development clips are in `data/`. **Owner:** CI covers speech with component tests and a fake `speechSynthesis`; `npm run hands-free -- --speak` runs locally on development clips, with a stubbed voice, and checks that the spoken sequence matches the log's shown cues and repetitions; results are recorded here.
3. **Countdown ticks never interrupt speech.** R-V10's "a newer message replaces one still being spoken" would cut sit-to-stand's countdown instruction ("Sit down when you are ready. Counting starts once you are seated.", about 3–4 s) after 1 s. **Owner:** the countdown's opening prompt is spoken when it starts ("Get ready. 3." or, for sit-to-stand, the instruction); a later number is spoken only when nothing else is being spoken, otherwise skipped, so speech still never runs behind. Every other message replaces speech in progress.
4. **English on-device voices only.** All cue and prompt text is English; §13.2 says to prefer the browser's language. **Owner:** only `localService` voices whose language is English, preferring the browser's English variant (for example `en-GB`); with none, the choice is unavailable and says why.

**Choices, no decision needed:** spoken cues are offered for the camera only: a trace replay has no display clock, so it could not give `spokenAt`. `spokenAt` is merged into the cue events when the log is built for download (matched by rule ID and `confirmT`, one commit per rule and frame), so a cue whose speech starts after the last frame is still logged and `SetSession` is unchanged; a cue replaced or stopped before it was heard has none. A cue and a count on the same frame are one utterance, cue first ("Nice steady hold. 1 of 10."), so neither cuts the other off and `spokenAt` is when the cue's own words start. Counts are said as "3 of 10."; the end as "Set complete." or, when ended early, "Set ended.", each followed by "Your summary is on the screen." The calibration prompt is the panel's heading and message. `WebSpeech` always sets the utterance's voice, since the browser's default may be a network voice, and ignores events from an utterance it has replaced, so a cancelled cue is never logged as spoken.

**Found in V4** (fixed before commit, by the new tests): the speaker said the calibration prompt twice at the start, because the stage goes from unset to `seated` on the second frame with the same text; and it could say "Get ready." without a number, on the frame that enters the countdown before the countdown's own snapshot. It now repeats the prompt only when its text changes or calibration restarts, and waits for the first number.

**Checks (CI):** `src/app/speech/cueSpeaker.test.ts` runs a real `SetRunner` on synthetic knee sets with a fake speech engine whose utterances last as long as their text, and records each frame's view, the speech calls on it and what is still being said: the calibration and countdown prompts, every shown cue in its registry text and in order, every count once, and the end, each once; a positive cue and its count as one utterance; `spokenAt` for every cue, and the log validates with its invariants; a cue being said stops on the first unreliable frame and only "can't see you well" is said in the pause; a cue stops on the frame it is cleared; the randomized no-cue test's 25 traces (the same generator as `setSession.test.ts`, random speaking rates) never say a tip or positive cue on an unreliable frame or in a pause, and say every shown cue (over 20 cues in all); leaving mid-set stops speech and nothing follows; the countdown's opening prompt is never cut by a number; newer messages replace older at once; calibration interrupted and restarted; the body-size guard's message with "can't see you well". `webSpeech.test.ts`: the chosen voice is always set; a newer utterance cancels the older and a late start event from it is ignored; English on-device voices only, preferring the browser's variant; reasons for no voice and no speech. `src/app/SpeechFlow.test.tsx` (the app, a camera-like source, a fake `speechSynthesis`): off by default and unticked again for the next set; with it off nothing is spoken and the log has no `spokenAt`; with it on only the on-device voice is used, every shown cue, count, the prompts and "can't see you well" are spoken, every cue in the downloaded log has `spokenAt`, and the log validates; Back mid-set stops speech; the choice is disabled and says why with only network voices, only non-English on-device voices, or no `speechSynthesis`, and becomes available when a voice loads after the page. `test/patientText.test.ts` checks every spoken prompt for each exercise, side and step. Playwright's axe check of the exercise list covers the new choice (disabled in headless Chromium, which has no voices).

**Fake-camera checks** (owner: local; `npm run hands-free -- … --speak`, production build, Chromium headless, CPU delegate, stub voice at 65 ms a character; outputs in `data/v4-speech/`, not committed). Every run: only the on-device voice used; every cue in the log spoken in order in the registry's words, with `spokenAt` (spoken 2–7 ms after shown with the stub, not an AC 21 result); every count in order; calibration and countdown prompts; "can't see you well" at each pause; the end of the set last; no tip or positive cue heard in a pause. `validate_logs.py`: all six logs ok.

| Clip | Run | Result |
|---|---|---|
| knee `standard` | speech on | **PASS**: 4 repetitions, 5 cues, all spoken; 17.0 frames a second in the set (16.4 with speech off on the same build just before, 3 repetitions: the count varies from run to run on this machine, as in V3, whether speech is on or off). |
| knee `standard`, camera black 21.7–23.7 s (timed to fall on a spoken cue) | speech on | **PASS**: "Nice steady hold. 1 of 10." was under way when tracking failed; it was cancelled 77 ms after that frame's capture time (when the app processed it), before "can't see you well" was shown; resumed by itself; 2 repetitions, 3 cues spoken. |
| knee `standard`, camera black 30–32 s | speech on | **PASS**: 2 pauses, 2 cues spoken, none under way at a lost frame; 13.2 frames a second (set-up briefly said tracking was slow as playback started). |
| sit-to-stand `standard` | speech on | **PASS**: 3 repetitions, 7 tempo cues spoken (each tip with its count when on the same frame); the countdown's sit-down instruction said in full, its numbers skipped while it was said (point 3). |
| shoulder raise `standard` | speech on | **PASS**: 4 repetitions, 4 cues spoken with their counts. |

**Not checked:** real voices, how they sound from 2.5 m and the audible delay; the browser's own start-event timing with a real voice. They are for the optional V5 owner run; if it is skipped, the README says spoken cues were checked only with a stubbed voice (§13.4 V4).

### V3 progress (2026-12-08)

**Flagged before editing** (the agent, 2026-12-08; the owner accepted all three proposals the same day):

1. **A tracking-loss period now ends at the resume, not at `tracking_recovered`.** §13.2 shades each span from `tracking_lost` to `tracking_recovered`. Since V2, after `tracking_recovered` the set still has to pass the whole-body check (and, for sit-to-stand, recalibrate) and run the countdown before it is `active` again; the live sit-to-stand trace recovered at 76 s and stayed paused to the end. A set ended during a pause has no `tracking_recovered`. **Owner: one span per pause**, from `tracking_lost.t` to the next `active` phase event (or the end of the set), with the recovery time marked inside it. No advice can be shown anywhere in it (AC 34).
2. **The recording and review Playwright checks cannot run in CI.** The fake camera's test pattern has no person, so framing never passes and no countdown, recording or review is reached; the development clips are in `data/`, never committed (as V2's point 3). **Owner:** CI covers recording and review with component tests and a fake `MediaRecorder`; the Playwright checks (indicator, markers, frame-coded alignment, network, delete and reload, download, axe on Review) run locally on development clips through `npm run hands-free` and are recorded here.
3. **The countdown before the set can return to set-up** (frozen core: tracking lost during the countdown). **Owner:** a recording started at that countdown is dropped, and recording starts again at the next countdown, so the video always begins at the countdown that led into the set.

**Choices, no decision needed:** every new session log is written as v3 (replays too), with `recording` only when a video was recorded; v2 logs still validate. `equivalence` ignores `schemaVersion` when it says whether two logs are identical. `SetRunner` stops the recorder before it stops the camera, so the last chunk is kept. Probe (Playwright's Chromium 159): `MediaRecorder` with `video/mp4` records VP9 in MP4 with a known duration and exact seeking; WebM has no duration. So MP4 first, and the log records the recorder's actual `mimeType`.

**Found in V3, changed from §13.2** (for the owner to note; both within what §13.2 allows):

1. **Format: H.264 MP4 first, not plain `video/mp4`.** With plain `video/mp4` the first fake-camera run never started its set: each countdown fell back to set-up within half a second. A probe on the knee clip's fake camera (Playwright's Chromium 159) measured the camera's frames while a recorder started: plain `video/mp4` (VP9 in MP4) held them for 353 ms when tried first and 120 ms when tried after others, and its start event came 230–450 ms late; `video/mp4;codecs=avc1` and `video/webm;codecs=vp8` held them for no longer than without a recorder (64–72 ms gaps, as before) and started in 30–70 ms. The order is now `video/mp4;codecs=avc1`, `video/mp4`, `video/webm;codecs=vp8`, `video/webm`. Desktop Chrome with a hardware encoder may behave differently; not checked. **Risk for the owner:** if starting the recorder ever stalls the camera long enough to lose tracking in the countdown, point 3 above (drop and restart at the next countdown) repeats on every countdown and the set never starts. That happened only with VP9 here.
2. **Alignment anchor (R-V8): the newest camera frame plus a measured 80 ms**, not the recorder's `start` event. The frame-coded check (below) put the video a median 4 frames early with the start event, and a median 2.5 frames late (0–4) with the newest camera frame's capture time at start. §13.2 allows a measured offset when the error is over 100 ms: `startT` is that capture time plus 80 ms (`RECORDING_START_OFFSET_MS`, ≈ 2.5 frames at 30 fps, from the knee and sit-to-stand clips), and is checked on a third clip (shoulder raise) that was not used to measure it. It is measured on the build machine's headless Chromium with the fake camera; a real webcam's pipeline may differ, so the optional V5 owner run should look at it. **Result, open for the owner:** with the offset, 2 of 3 runs are within 3 frames (sit-to-stand worst 3, shoulder raise 0) and the knee run is 4 frames (133 ms) off at one of 6 events. The recorder's start lag varies by about 0–4 frames from run to run on this machine (the same knee clip gave +2.5 median before the offset and −2 after it, i.e. about +0.4 without it), so no fixed offset keeps every event within 3 frames here. The timeline itself places every event exactly at its logged time; the shortfall is between the video and the log clock. Options: accept it as measured; check it on a real webcam in the V5 owner run; or look for a per-run anchor (none found in the `MediaRecorder` API). **Owner (2026-12-08): check it in the V5 owner run** on the laptop webcam (see V5); the offset stays at 80 ms until then. The definition is in `docs/definitions.md` ("Video and review (v2)").

**Checks:** typecheck, lint, Vitest (new: log v3 schema and invariants, `VideoRecorder` with a fake `MediaRecorder`, `SetRunner` recording (starts at the countdown, dropped on a return to set-up and on leaving, kept through a pause, stopped before the camera, fails and stops at the limit with a note), review timeline from a replayed fixture log, the step indicator, and the app flow: off by default, no `MediaRecorder` constructed when off, indicator from countdown to end, Review lists every repetition, shown cue and pause at its logged time and none of the cues in a pause, seek to 2 s before, download name, delete and leave ask first and revoke the URL, reload asks first while recording or holding a video, a failed recorder leaves a note and no `recording` block), pytest (`validate_logs.py` and `score.py` on v3 logs give the same results as v2), build and the 27 Playwright tests (axe on the exercise list with the new choice). 386 Vitest tests, 117 pytest. `gen:golden --check` up to date. `npm run equivalence`: 29 replays, the same 5 differences the owner accepted in V2 (whole-body check), none new; the only core change is the log schema and builder (v3), which no movement logic reads.

**Fake-camera checks** (E-V2; `npm run hands-free -- … --record`, production build, Chromium headless, CPU delegate; outputs and screenshots in `data/v3-recording/`, not committed):

| Clip | Run | Result |
|---|---|---|
| knee `standard`, camera black 30–32 s | record, frame code, Delete | **Alignment FAIL, all else PASS** (run after the 80 ms offset): set started and resumed by itself; indicator in every sample from the countdown to the end; 3 repetitions, 3 cues and 2 pauses listed as logged; 0 network requests; download 68.24 s for 68.19 s; URL gone after Delete video. Alignment −2, −2, −2, −3, −4, 0 frames (median −2, worst **4**, limit 3). Before the offset, the same clip gave −4 median with the start-event anchor and +2.5 median (0 to 3) with the frame anchor. |
| knee `standard` | record, Reload | **PASS**: indicator in 11 of 11 samples from the countdown to the end; 4 repetitions, 4 cues and 1 pause listed as logged; 0 network requests from the first camera frame to the end of the review (7 same-origin requests before it); download plays from disk, 69.81 s for a 69.93 s recording; reload asked first (beforeunload) and the URL loaded nothing after it. |
| sit-to-stand `standard` | record, Delete | **PASS**: indicator 19 of 19; 3 repetitions, 7 tips, 1 pause listed as logged; 0 network requests; download 36.74 s for 36.71 s; URL gone after Delete video. |
| sit-to-stand `standard` | record, frame code, Leave | **PASS** (after the offset): alignment 2, −3, −1, −2, −2, 1, 0, −2, 1, −1 frames (median −1, worst 3); 3 repetitions and 7 tips listed as logged; 0 network requests; download 30.63 s for 30.62 s; URL gone after leaving for the exercises. Before the offset: 1 to 4 frames, median 2.5, worst 4 (FAIL). |
| shoulder raise `standard` | record, frame code, Reload | **PASS** (after the offset; clip not used to measure it): alignment 0 at all 8 events; 4 repetitions and 4 cues listed as logged; 0 network requests; download 56.31 s for 56.20 s; reload asked first and the URL loaded nothing after it. |

In every run the session log is v3 with `recording` (`video/mp4;codecs=avc1`) and about 0.17 MB: no video in it. axe (WCAG 2.2 A and AA) on Review in light and dark: no violations in any of the five recorded runs; screenshots `data/v3-recording/*/review-light.png` and `review-dark.png` for the owner.

**Review fixes (PR #42 review, 2026-12-08):** (1) after recording stopped at the 10-minute limit, closing the page no longer asked first although the video was still held; it now asks while recording or holding a stopped recording. (2) Review drew the raw trace landmarks, but the live overlay draws the smoothed ones: `SetRunner` now keeps the overlay as drawn live (smoothed landmarks and reliability per frame, recorded sets only) and Review draws that; the exported trace stays raw for replay. (3) The observer note was lost on a visit to Review (it lived in the Summary screen); it is now held with the finished set in `App`. Tests for each: the overlay kept equals the live drawing call for call and differs from the raw trace; the note survives Summary → Review → Summary into the log; the leave warning holds after the limit (fails on the old code). 390 Vitest tests, pytest, build and 27 Playwright tests pass.

**MediaPipe's usage logger (PR #42 CI, 2026-12-08; for the owner, C-2):** CI failed once on a CSP violation: `connect-src https://odml.pa.googleapis.com/v1/log` from the bundled `@mediapipe/tasks-vision` 1.2.3. Every MediaPipe task creates a usage logger that POSTs usage counters (task type, running mode, timing statistics and an API key from the wasm; no images or landmarks, as far as the minified code shows) to that address with `fetch` once a minute, with no option to turn it off. The built app's CSP (V1) blocked it; CI hit it because its position check ran past 60 s. It is not new in V3: the package is unchanged since M1, so **before V1's CSP, and in `npm run dev` and the `extract` page since, any session with the model loaded for over a minute could have sent these counters to Google**, including the M1–M8 live checks and `extract`, `compare-live` and `hands-free` runs. Fix: `src/pose/offSiteGuard.ts`, installed by `createPoseEngine` before the model loads, makes `fetch` refuse any URL on another site, so the logger's first send fails and it stops, with no request made; the CSP stays as the second layer. New `e2e/offsite.spec.ts` keeps the model running for 65 s and fails on any off-site request or CSP report: it failed without the guard (the `odml` request) and passes with it. Unit tests for the guard.

**E-V3** (same build, same clips, recording off then on, no frame code): median cue delay from onset to shown 72.4 ms off and 60.0 ms on (11 cues each: knee `standard` 76.1 → 58.9 ms over 4 cues, sit-to-stand `standard` 62.4 → 60.8 ms over 7); from confirmation 62.4 → 60.0 ms. Recording adds nothing measurable, within the 30 ms limit. The frame rate in the set fell from 17.2 and 16.9 to 14.7 and 14.2 per second, above `tracking.minFps` (12); the framing check passed in every run, including the resume's check while recording (knee, camera black). On this machine the margin is about 2 fps. A regression check on the build machine, not an AC 21 result.

### V2 progress (2026-12-08)

**Flagged before editing** (the agent, 2026-12-07; the owner decided 1 and 2 the same day):

1. **AC 30 and the frozen calibration (G-2).** In the core, losing tracking during calibration restarts calibration in place with a message naming what to fix; only the countdown returns to framing. **Owner: the app shows set-up**: while calibration before the set is interrupted, the screen and the step indicator show Set up ("Get into position", the message, "The still hold starts again by itself"), and calibration restarts by itself once tracking is back. The core is unchanged, so the whole-body check is not repeated there (calibration uses the per-frame gate, as in v1).
2. **`ST-READY-RESUME` says "Press Resume"** (registry text, frozen by G-2). **Owner: leave it unchanged.** With the automatic resume the core resumes on the frame the status is committed, so the text never reaches the screen; it stays the `cue` of that frame's log row, as in every replay since M1.
3. **The development-clip Playwright checks cannot run in CI** (clips are in `data/`, never committed), as with V1's flagged point 1. They run locally with `npm run hands-free` and are recorded here.
4. **Trace replay skips the set-up guide**: it opens no camera to set up. AC 40 is about the camera path.

**Equivalence** (E-V1, AC 37; `npm run equivalence` at `758dde3`, the core change, and again at `ba2573f` with the same result; later commits touch no core file, report in `data/v2-baseline/report.md`): 29 replays, 24 with the same attempts, counts and cues per attempt, 5 with differences. The script exits FAIL on any difference; E-V1 allows those caused by the whole-body check starting or resuming a set at another frame, each listed with its cause. All five are of that kind (out-of-picture parts measured on each trace's own landmarks, margin 0.02). **The owner accepted all five on 2026-12-08**, which meets the V2 exit for AC 37:

| Trace | v1 | v2 | Cause |
|---|---|---|---|
| `live-traces/trace-sit-to-stand-2026-12-07T20-34-50` | 5 reps; started 50.7 s, resumed 4 times | 2 reps; started 50.7 s, never resumed after the first pause (76.4 s) | Feet at the bottom edge (ankle y 0.98–1.07) for the rest of the set, so the resume's framing never passes. The first start is on the same frame. |
| `m2-manual/trace-sit-to-stand-2026-11-28T15-49-10` | 5 reps | did not start | Feet below the picture (ankle y 1.02–1.15) throughout. |
| `m3-manual/trace-shoulder-raise-left-2026-11-29T21-50-03` | 10 reps | did not start | Knees below the picture (knee y 1.17–1.36) throughout. |
| `m5-manual/trace-shoulder-raise-left-2026-11-30T03-22-28` | 10 reps | did not start | Knees below (y 1.17–1.28) and the head above (nose y −0.2) the picture throughout. |
| `m7-compare-live/sit-to-stand/compare-live/trace.json` | 4 reps | did not start | Feet at or below the bottom edge (ankle y 1.00–1.09) throughout, and the head at the top edge for much of it. |

The other 24 differ only in timing, where they differ at all: the framing check passes later, and attempt times move by up to 33 ms where the calibration window moved (sit-to-stand). **Development takes** (PLANS §13.4 V2, "disclose which start later"): framing passes, v1 → v2, and the set starts: knee `standard` 3.17 → 3.17 s, start 10.40 s (same); knee `side-30` never starts in either; shoulder `front-45` 2.93 → 2.93 s, start 14.58 s (same); shoulder `standard` 2.03 → 4.53 s, start 10.37 → 10.22 s (calibration restarted less often); sit-to-stand `front` 3.31 → 4.11 s, start 19.38 s (same); sit-to-stand `standard` 1.46 → 6.14 s, start 18.88 s (same). None of the six development takes is lost. The M6 shoulder clip's traces start 0.2–1.5 s later with the same results. **For the owner:** four of the team's eleven own traces would not start under v2, and one live sit-to-stand set would stay paused, all because the camera framed the feet (or the knees) at or past the bottom edge. That is what R-V3 asks for, and the set-up guide asks for the whole body in the picture, but real sets may sit in set-up more often than v1's did.

**Fake-camera checks** (E-V2; `npm run hands-free`, production build, Chromium headless, CPU delegate, outputs in `data/v2-hands-free/`):

- **AC 30, sit-to-stand `standard` development take:** no click after "Start the camera". Set up (the messages named the hip and shoulder at the edge, then head, knees and feet, then the feet, while the volunteer sat down) → calibration at 17.5 s → countdown → set at 30.2 s; 3 repetitions, as replay counts. No Start set or Resume button at any point. **PASS.**
- **AC 31, the same clip with the bottom 15% cut** (each frame zoomed so the feet leave the picture; trunk joints in view): the set stayed in set-up for the whole clip, never reaching calibration; the message named the feet for 40 s of it (and head and feet, or knees and feet, while the volunteer moved). One 0.4 s "Hold still" while the model briefly placed the ankles inside; `framing.stableMs` kept it from passing. **PASS.**
- **AC 32, knee `standard` with the camera black from 30 to 32 s of clip time** (the second attempt, before its count): no click. Set up → calibration → set at 20.4 s (log clock); 1 repetition; tracking lost at 44.9 s and the attempt in progress discarded; back to the position check by itself at 47.8 s ("Get back into position"), countdown, set again at 51.9 s; the repetition count stayed 1 throughout the pause; the third and fourth attempts counted (3 in all). The fifth attempt was cut off when the run ended at the clip's end. No Resume button at any point. **PASS.** On the way in, set-up briefly said "Tracking is running slowly on this device" (the headless browser's CPU model at the start of playback), then passed.
- Not checked through the fake camera: shoulder raise, and a sit-to-stand resume, which recalibrates (both holds) as in v1; both are covered by the replay tests and `equivalence`.

### V1 progress (2026-12-07)

**Flagged before editing** (the agent, 2026-12-07; where the code or environment differs from §13.4 V1). The owner approved all four with the screenshots (2026-12-07):

1. **Axe "on every phase through the fake camera" cannot be done as written.** Chrome's fake camera shows a test pattern with no person, so it reaches the position check and no further, and the development clips in `data/` are not in CI. The position check is checked through the fake camera with the model loaded; calibration, the countdown, the set, tracking loss and the summary by replaying a synthetic knee trace through the same screen, with a config whose timings are stretched (calibration 10 s, countdown 10 s, cue display 12 s; targets unchanged) so each phase stays up while it is checked; camera starting and camera denied by stubbing `getUserMedia`.
2. **The content security policy is added to the build, not to `index.html`.** In `index.html` it would also apply to `npm run dev`, whose inline React refresh script and HMR websocket it blocks. A Vite plugin (`contentSecurityPolicy` in `vite.config.ts`, build only) puts it first in `dist/index.html`, so `preview` and every Playwright test run under it. It is §13.2's policy plus `object-src 'none'`, `base-uri 'self'` and `form-action 'none'`.
3. **The step indicator has no Review step yet.** Review is built in V3 and is shown only for a recorded set, so it joins the list then.
4. **Start set and Resume stay until V2**, restyled; so does the `ST-READY-RESUME` text "Press Resume" (registry text, G-2).

**Found in V1:** zod 4 checks whether `eval` is allowed by calling `new Function('')` on its first parse. Under the policy the call is blocked and reported as a violation, and zod falls back to the same validation without its compiled fast path. `src/zodSetup.ts` sets `jitless` and is the first import of `src/main.tsx` (it must run before any module that parses), so no violation is reported. Node replay does not load it and is unchanged; `equivalence` still passes.

**Other choices, no decision needed:** the system font stack (no font files to host); the countdown moves from over the video into the panel (R-V2: nothing over the body); cue boxes carry a text label ("Tip" for advice, "Going well" for positive, "Paused" for can't see you), so colour is never the only signal; on the exercise list, sit-to-stand gets a "Start sit-to-stand" button like the other cards; on the summary, Back to exercises moves above the research export. MediaPipe's wasm and model load under the policy (fake-camera tests).

### M1 manual checks (passed 2026-11-27)

Run by the owner with the live camera, not a trace replay: a laptop webcam in desktop Chrome, using `npm run dev` (and `npm run preview` for the config check). Safari was not tested.

- [x] **Laptop set (M1 exit).** Complete one full knee-extension set on a laptop webcam. You reach the summary, and the downloaded session log is valid JSON.
- [x] **Permission prompts (AC 2).** Allow, and separately deny, camera access. The app says access was denied and how to allow it, with no Start button. Passed in desktop Chrome; desktop Safari not tested.
- [x] **Overlay (AC 5).** The skeleton lines up with your body. The preview is mirrored like a mirror, and choosing the left leg tracks your actual left leg.
- [x] **Cover the camera mid-set (AC 16, 17).** Within about 1 second the cue clears and "Can't see you well" appears. Uncover it, press Resume, and check that completed reps were kept and no rep was counted while covered.
- [x] **Config reload (AC 14, 15).** Edit `public/config/targets.json` (for example `holdSeconds` or `reps`) and reload, under both `npm run dev` and `npm run preview` (after `npm run build`). The new value takes effect. Then break the file on purpose: the app shows the config error and offers no way to start.
- [x] **Clock per device.** `device.clock` from the session log:
  - Laptop webcam, desktop Chrome: `captureTime`. Feedback delay from this setup is measured from the camera's capture time.

Owner decisions recorded with M1:

- [x] The **Decisions made in M1** listed below are confirmed (2026-11-27).
- [x] SPEC O-5 records that team members may record themselves (2026-11-27).

**Settled before M2.** M0.5 passed on 2026-11-27 (`docs/spike-notes.md`), which also satisfies the M5 gate measurement and the M0.5 requirement before M7. Settled on 2026-11-24, updated 2026-11-27:

- M0.5 was deferred on 2026-11-24, resumed by the owner on 2026-11-27 with the spike tool rather than the app's trace export, and passed the same day.
- `lite` was dropped on 2026-11-27 (SPEC R-F1, O-6). The app runs `full` only, and a device too slow for it fails framing.
- Phones and tablets were dropped on 2026-11-27 (SPEC C-1). v1 runs on a laptop or desktop webcam, and `npm run dev:https` was removed.
- O-5: the owner confirmed that team members may record themselves, both for the spike and for the traces exported during M1–M5 manual checks. Volunteer recording is still gated. Recorded in SPEC O-5 on 2026-11-27.
- `spike/` stays local and is not committed. Its takes go in `data/spike-takes/`, outside the folder the spike's dev server serves, and stay out of git (`data/` is ignored and checked by `check:data`).

### M8 progress (2026-12-03, updated 2026-12-07)

**Decisions made in M8** (by the owner, 2026-12-03, when the agent flagged them before editing):

- **Live logs for delay on the test split come from the frozen build.** Before, `score.py` measured delay from any valid live log, so the report's delay could have mixed pre-freeze dwell and grace times (M7 open point 3; the knee `graceMs` added to `KE-HOLD-BREAK`'s delay in M7). Now, with `--split test`, a live log whose config hash or `app.gitSha` differs from the lock, or that was built from uncommitted code, is left out of the delay table and listed with the reason; it is not refused, so development live logs can stay in `data/eval/live/`. Live sets for the report therefore run on a build from the worktree at `config-1.0.0-frozen` (its `app.gitSha` is the locked `5c859209da7e`); a build from a later `main` commit is left out even though the app code is unchanged. The dev split is unchanged.
- **The report review is a checker script, not auto-filled sections.** `eval/check_report.py TABLES.md` compares `docs/evaluation-report.md` with the tables `score.py --split test` wrote and with `eval/freeze.lock.json`. It fails on: a **To fill in (M8)** placeholder, the template status or a missing section; tables that are not the real test split (dev split, the synthetic dry run, no lock line, or a lock other than the committed one); a row of the per-exercise (AC 24), target (AC 25), lighting and camera-position (AC 26) or delay (AC 21) table that is missing or differs cell for cell; a count error, incorrect-feedback case or tracking failure that is not listed (a note may follow it on the same line, AC 26, R-E7); no delay table, or one with no measured cue (0 cues, median "not measured"; PR #26 review); Method without each reference-angle method the test labels used (AC 23, SPEC O-3) or without the frozen config version, hash, commit and tag (R-E9); with video goniometry, a deleted "Reference angles from the video" limitation; limitations without "small sample", "feasibility pilot", "not clinically valid" (AC 27) and the replayed frame rate (M7 open point 4); the targets not framed as project goals; an unticked checklist box (AC 29). The summary and other prose, the notes on failures and the consent records stay a human review.

**Changes after M6 and M7 closed** (2026-12-07; no decision needed, they follow decisions already recorded):

- Rebased onto `main` (freeze `1.0.0-frozen`, SPEC R-E1, R-E3, R-E6, AC 22, 26, O-3 and O-4b as amended 2026-12-06 and 2026-12-07). The coverage checks of `validate_dataset.py --complete` on `main` already follow the amended SPEC; the M8 docs now do too (camera positions, one lighting condition, no minimum number of volunteers).
- **Reference-angle method in the report (AC 23, SPEC O-3).** `score.py`'s tables and JSON now give the readings per method (`Reference angles by method: video-goniometry 6.` on the development split). `check_report.py` accepts video goniometry, requires Method to name every method used, and keeps the video-goniometry limitation when that method was used. Before, it required "goniometer" or "inclinometer", so a report on video-goniometry labels could not pass.
- **Scores from replays (M7 open point 4: "the report must say that its scores come from replays at the video's frame rate").** The tables say so, the template has a fixed limitation saying so, and `check_report.py` fails if it is deleted.
- **No provisional labels on a test take (SPEC O-4b, R-E5, AC 23).** Test `therapistAttempts` must be the therapist's assessment. `validate_dataset.py` (and so `score.py`) refuses a test label whose `notes` carry the research team's provisional note (`docs/recording-protocol.md` §6). It catches labels copied or written by the team's convention; it cannot prove who wrote a label.
- **Tables kept outside the dataset.** The commands in `eval/README.md` wrote `tables-test.md` and `scores-test.json` into `data/eval/`, where any extra file makes `score.py` refuse the dataset (M7 found this on the dev split). They now go to `data/`.

Also in M8, not needing a decision:

- `validate_dataset.py` (and so `score.py`) refuses a test label file with `manualRepCount` above 0 and no `therapistAttempts`: the therapist's assessment AC 23 requires is missing. Development labels may still be in progress.
- The report template's sections are unchanged; its placeholders are marked, including the two limitation placeholders added in M7. A pytest test keeps every placeholder marked while the status line says template, and allows none once it doesn't, the same rule as `check_report.py`, so the completed report passes CI (PR #26 review, 2026-12-07). `HEADINGS` moved to `eval/coach_eval/report_check.py`.
- The M8 order is written down: labels (by the AI labeler since 2026-12-07, O-4b) before any test trace or log, live delay sets on the frozen build, `validate_dataset.py --complete`, score once, fill the report, `check_report.py`, human review.

**AI labeler in place of the therapist** (owner, 2026-12-07, when the agent proposed it; SPEC R-E5, AC 23, O-8 and O-4b amended):

- **No physical therapist can be recruited.** The owner asked whether the agent could stand in. The agent said it can label, but is not a therapist and cannot give a therapist's assessment, and proposed the SPEC change; the owner approved it. The test takes' attempts, issues and repetition counts are written by an AI labeler (Claude) applying the written labeling guide (`docs/recording-protocol.md` §6) to still frames of the raw video, in a fresh session that sees only the guide, the targets it names and the frames: no code, `PLANS.md`, tuning notes, tolerances, development labels or app output, and before any test trace or log exists. Reference angles stay video goniometry by a research team member (O-3).
- **What it means for the results.** Precision and recall measure agreement with the guide, not clinical judgement. No clinician reviewed the provisional definitions, the guide or the cue wording (R-S2, R-S3). The report says so in Method and in a "No therapist" limitation, which `check_report.py` requires when the test labels are `ai`.
- **The agreement check: a second independent AI pass** (owner: "go with the best estimate you can come up with"; no person re-labels takes). Every test take gets `labels-second.json` from another fresh session, with frames exported at an offset and without the first labels. `score.py` reports repetition-count agreement, attempts paired one to one by largest overlap, pooled issue agreement and Cohen's kappa over the paired attempts, reference-angle differences, and every disagreement. This is the best estimate available without a second person, and it is limited: it measures how consistent two AI passes are, not whether they are right. Two passes of the same model can share the same mistakes, so agreement overstates reliability. The report says so.
- **`assessedBy`** on labels (`therapist`, `research-team`, `ai`, and `synthetic` for the dry run only), an additive field, so labels stay `schemaVersion` 1, as with `video-goniometry`. Test labels must be `therapist` or `ai`. `labels.json` stays the scored label set; `therapistAttempts` keeps its name.
- **Bias guard.** The agent built the app and tuned its thresholds, so the labeling runs in a fresh session with only the guide and frames, and the guide is fixed before test labeling starts.

**Test takes and labels** (2026-12-07):

- **Six test takes**, recorded by the owner on 2026-12-07 with volunteer S01 in the room's normal light, after the freeze, and never opened in the app: knee extension at `standard` (2 takes), sit-to-stand at `standard` and `front`, shoulder raise at `standard` and `front-45` (1 each). This is the minimum `validate_dataset.py --complete` accepts. Video IDs end in `-02` and `-03`, after the development takes' `-01`.
- **Labels.** Twelve fresh AI sessions, one per take per pass, each given only the labeling guide (copied to `data/test-frames/LABELING-GUIDE.md`: the guide of `docs/recording-protocol.md` §6 with the repetition rule stated against the target, no config tolerances), the exercise and side, and still frames of the raw video every 0.5 s (pass 2 offset by 50 ms), with a tool for 0.1 s and cropped close-ups. Pass 1 is `labels.json`, pass 2 `labels-second.json`, both `"assessedBy": "ai"`, with borderline attempts in `notes`. The frames and drafts are in `data/test-frames/`, not in git.
- **The passes agree on every attempt boundary** (same number of attempts in each take) and differ in four places, all near a limit: one knee take's count (10 against 9, a hold of about 3 s with a slight sag), one shoulder lean near 10°, and two sit-to-stand `too_fast` calls on sit-downs of about 1.3–1.5 s. `score.py` reports kappa once the takes are scored.
- **Planned variations only partly happened.** The labelers found no slow sit-down and no half rise in either sit-to-stand take, no lean in the front shoulder take and no stop-short attempt in one knee take. Each issue category still appears at least once, so recall can be measured, on few examples.
- **Shoulder raise at `front-45`: 13 attempts, 12 repetitions** (both passes). The set asks for 10, and the app ends the set at its 10th repetition, so this take's count cannot match the hand count, and an issue labeled after the set's end (a lean on the last attempt in both passes) scores as a false negative. **Owner decision (2026-12-07): keep the take in the test split and report it** as a recording deviation, rather than re-recording it or dropping it. The labels' `notes` say so. The report lists its count error and missed lean under Failures with that note.
- **Reference angles marked by the agent** (owner, 2026-12-07: "do the reference angle for me"). SPEC O-3 says a research team member marks the joint centres; the owner asked the agent to do it instead, so this departs from O-3 as written. The owner chose to leave SPEC O-3 unchanged (2026-12-07); the report's Method and Limitations state the departure. Method: for each reading, the exact frame at a still pose (rest before the first attempt, the middle of an early straight hold, and for one knee take the still part of a short lift), cropped from the raw 1920×1080 video, contrast-enhanced, with a pixel grid labelled in frame coordinates; the joint centres (knee: hip, knee, ankle of the moving leg; shoulder: both shoulders, the moving elbow, both hips) placed by eye on the outline, never from the app's skeleton, trace or log, none of which exists yet; the angle computed by `markedAngle` in `src/core/videoGoniometry.ts`, the goniometry page's own function, and rounded to 0.5°. Readings: knee rest 74.5° and 76.5°, knee holds 1°, 3.5° and 7°, a short knee lift 18.5°, shoulder rest 11.5° and 8°, shoulder holds 91.5° and 109.5°. **Precision:** the takes are backlit, so the leg is a silhouette; moving the knee mark by 10 px changes a straight-leg reading by 3–5°, so each reading is good to about ±5°. The report states this with the angle error. The agent built the app, but no test trace or log existed when it marked the points, and the readings are not changed after scoring. The second-pass label files carry no reference angles (no second marking was made), so the agreement table shows no angle differences.
- In both sit-to-stand takes the head leaves the top of the picture while standing; shoulders and hips, which the app needs, stay in view. Any tracking failure from it is reported as a result.

**Checks run** (WSL2, Node 24.16, Python in `.venv`, 2026-12-07):

- [x] AI labeler tooling (2026-12-07): `pytest eval` 109 passed on the clean commit. New: agreement with known answers (pairing, pooled agreement 75%, kappa 0.50, angle difference, every disagreement) and through `score.py` (3 + 2); who may label a test take, and a second pass that labels a different take or is invalid (2); `check_report.py` with AI labels needs Method, the "No therapist" limitation, the second pass's table and every disagreement, and refuses the therapist limitation (1). The dry run writes `assessedBy: "synthetic"`.
- [x] `pytest eval`: 101 passed on the clean commit (on a tree with uncommitted changes the dry run's test split is refused, as it must be, and that one test is skipped). New since M7: the live-log lock filter (3); a test video with counted repetitions and no therapist attempts, and provisional team labels on a test take (2); `check_report.py` on the real template filled from `score.py` tables of a hand-built test split (a count error, a false positive, a false negative, a tracking loss and a missing reading), passing, and naming each shortfall, including the video-goniometry method and limitation and the replay limitation (23); every template placeholder marked (1).
- [x] `score.py --split dev` on the real development split still runs, and its tables now say `Reference angles by method: video-goniometry 6.` and that the scores come from replays; `validate_dataset.py data/eval`: 0 problems (6 dev, 0 test videos).
- [x] Vitest, `typecheck`, `lint`, `check:data` and `freeze` pass; no app code, config or schema changed.
- [x] ~~**Therapist recruited** (SPEC O-4b).~~ None can be recruited; AI labeler instead (owner, 2026-12-07).
- [x] **Test labels by the AI labeler and its second pass** (2026-12-07), after the freeze and before any test trace or log (`docs/recording-protocol.md` §6). See "Test takes and labels" below.
- [x] **Reference angles by video goniometry** (2026-12-07) for the two knee-extension and two shoulder-raise test takes: 10 readings, 3 per knee take and 2 per shoulder take, marked by the agent at the owner's request (see "Test takes and labels"). In `labels.json` only.
- [x] **`validate_dataset.py --complete` on the real dataset** (AC 22, 23, 26), 2026-12-07: 0 problems, 6 dev and 6 test videos, 1 volunteer.
- [x] **`score.py --split test` produces the per-exercise table** (AC 24), 2026-12-07, **scored once**. In the worktree at `config-1.0.0-frozen` (clean, `5c859209da7e`): `extract --fit 1280x720` on the six test videos (one run stopped at about 20 s with a Chromium playback error, "play() request was interrupted by a call to pause()", and wrote nothing, as extract does when it cannot check a gap; run again, it completed), then `replay --split test --lock` (6 logs, every set started), then `score.py --split test --live-logs data/eval/live` from this checkout: every log matched the lock. Tables in `data/tables-test.md`, scores in `data/scores-test.json`. See "Test results" below. Nothing is tuned or rescored after this (R-E9).
- [x] **Live sets for feedback delay on the frozen build** (AC 21), 2026-12-07: six sets by the owner (two per exercise) in Microsoft Edge 158 on Windows, camera 1280×720 at 30 fps, `device.clock` `captureTime`, built from the worktree at `config-1.0.0-frozen`. All six logs carry the locked commit `5c859209da7e` and config hash, and `validate_logs.py` passes them. Session logs in `data/eval/live/`; the app's pose traces of the same sets in `data/live-traces/` (not scored). They include `KE-HOLD-BREAK` with the 300 ms grace period (M7). No `SR-LEAN` cue appeared in the two shoulder sets. The delay itself is read from `score.py --split test` with the test tables.
- [x] **Report written and checked** (2026-12-07): `docs/evaluation-report.md` filled in from `data/tables-test.md`, every table pasted unchanged and every failure listed with a note; `check_report.py` passes (0 problems). The template is kept as `eval/tests/fixtures/evaluation-report-template.md`, so `check_report.py`'s tests still fill in a template, and the template tests run on both; `pytest eval` passes. The report corrects the template's lighting limitation: the takes were backlit by a window, which the protocol advises against.
- [x] **Human review of the report** (AC 22, 25–27, 29): the owner reviewed the report and accepted it as written (2026-12-07: "the report is good"), including the prose, the notes on each failure, the consent statement, the webcam model left as not recorded, and the AC 29 item that refers to the test videos by pseudonymous video ID only. M8 is done.

**Test results** (2026-12-07; reported as results, thresholds unchanged, R-E9):

- **Pooled:** mean angle error 10.5° (10 readings), exact repetition count 2 of 6 sets, feedback precision 36.4% and recall 57.1% (8 TP, 14 FP, 6 FN). Not one AC 25 target is met pooled; shoulder raise meets the angle (2.2°) and precision (100%) targets. Feedback delay from the six frozen live sets: median 27 ms from onset over 70 cues, 321 ms over the 30 advice cues, worst 343 ms; tracking-loss pause 304 ms.
- **Knee extension counted 0 of 9 and 0 of 10.** During straight-leg holds that both labeling passes and video goniometry put at about 1–7°, the app's knee flexion jumped between about 14° and 41° (median 26° over one 6 s hold), so no 3 s hold in the band ever completed, and most attempts got `KE-RANGE-LOW` (9 of the 10 knee false positives). On the 24.0 s frame of one take, the pose model put the moving leg's ankle on the lower edge of the loose trouser leg, below the ankle, and the far leg's knee and ankle on the raised leg too (visibility 0.29 and 0.42). Both knee takes are strongly backlit (a window behind the volunteer), so the leg is a dark silhouette. Knee mean angle error 16.0°. This is the M7 open point 9 failure in a new form; the 300 ms grace period does not cover a misplacement that lasts the whole hold.
- **Sit-to-stand at `standard` counted 2 of 5.** Short runs of unreliable tracking at the top of quick rises (29.7 s, 37.0 s, 42.6 s; shoulders about 90–110 px from the top of the 720 px picture) discarded one attempt, and at 52.3 s a 0.3 s run paused the set. After Resume the app needs both calibration holds again; the volunteer kept doing repetitions, so the rest of the take stayed in calibration. The log does not record which reliability check failed.
- **Shoulder raise at `front-45` counted 10 against 12:** the recording deviation decided earlier (the set ends at 10). Its missed lean is on the last attempt, after the set's end.
- Of the four tracking losses, three (91.7 s, 102.8 s, 62.9 s) are the volunteer getting up or walking to the camera after the set; the fourth is the sit-to-stand one above.

**Open points found in M8:**

1. ~~AC 29 asks for the labeled test videos to be "provided or referenced".~~ Settled for this pilot: the owner accepted the report, which references the test videos by pseudonymous video ID only and keeps the videos in the access-controlled dataset (2026-12-07). Publishing the videos or their hashes would still need the consent terms to allow it (O-5). The report can reference them by pseudonymous video ID, but whether a list of video IDs (or file hashes) may be published is a consent question (O-5); the template says only that they are not in this repository.
2. Nothing records when a label was written relative to the first test log, and `assessedBy` is declared, not proven; the protocol's order and the fresh-session rule rely on people (as for `extract` on test videos, M7 open point 1).
3. ~~If no therapist can be recruited, AC 23 and R-E5 cannot be met as written.~~ Settled by the SPEC change above (owner, 2026-12-07).
4. The AI labeler judges tempo, holds and lean from still frames, so calls near the 1 s / 3 s tempo limits, short hold breaks and leans near 10° are uncertain; borderline attempts are listed in `notes`, and the second pass's disagreements show where.
5. **Sit-to-stand tempo is defined differently for the app and the labels** (found in the M8 review, 2026-12-07, after scoring). `docs/definitions.md` times a rise or sit-down between `sitFrac` and `standFrac` of the shoulders' travel (20% to 85%); the labeling guide (`docs/recording-protocol.md` §6) times the whole movement. Both use `riseMs` and `lowerMs`, so the app's times are shorter for the same movement: on the test split it called all 7 of its attempts too fast (rises 303–1072 ms, sit-downs 368–1313 ms) against 7 of 10 labeled. The report states this in its notes and limitations; nothing is changed for the frozen test split (R-E9). For a later version, either the definitions or the guide must change (and the limits be re-tuned on development data), which needs a new freeze.

### M7 progress (2026-12-02, updated 2026-12-06)

**Decisions made in M7** (by the owner, 2026-12-02, when the agent flagged them before editing):

- **Preparation and tooling first.** No development recordings exist, so this step builds what the recordings, tuning and freeze need. `targets.json` stays `0.4-dev`; freezing untuned defaults was declined (R-E9, O-7).
- **Freeze flow: a worktree at the tag.** The lock names the commit holding the frozen config (merged to `main` with a merge commit, tagged `config-1.0.0-frozen`). It is committed afterwards, so it can never name its own commit. Test-split traces and logs are made in `git worktree add … config-1.0.0-frozen`, and `score.py` runs from any later commit with the lock (`eval/README.md`, "Freezing the config"). The M6 lock schema is unchanged.
- **O-4 and O-5 recorded as resolved** in SPEC Decided, with the details kept in the access-controlled consent records. Volunteer data stays out of git unless SPEC later records that the consent terms allow publishing it (AC 29).

**Deferrals and best guesses** (owner, 2026-12-06):

- **No therapist yet.** SPEC O-4 had recorded a therapist as recruited (2026-12-02); that was wrong. It is now O-4a (volunteers: recruited and assigned to the splits; a research team member takes the goniometer readings) in Decided, and O-4b (therapist) back in Still open. O-4b gates the therapist's test labels (R-E5, AC 23), the review of definitions, and the cue-wording read-through. Recording, including test takes, goes ahead.
- **Minimum device spec deferred** (O-6, M5 open point 5). Takes are recorded on whatever computer the team uses, noted in the take sheet; the app is only used there to check the room's light.
- **Definitions settled by best guess.** Each **(confirm)** item in `docs/definitions.md` and `docs/recording-protocol.md` is now **(provisional)**, with its reason. No definition changed, so no code changes. The hold-break note makes explicit that a labeler marks `hold_break` for any break, even one followed by a completed hold, because that is when `KE-HOLD-BREAK` is shown.
- **Development labels by the research team**, following a provisional labeling guide (`docs/recording-protocol.md` §6): attempt boundaries per exercise, and when to mark each issue, judged against the therapist targets in the config rather than the tolerances being tuned. Borderline attempts are listed in `notes`. Test `therapistAttempts` wait for the therapist.

**Decisions made after M6 closed** (by the owner, 2026-12-06, when the agent flagged them before editing):

- **Every take is extracted with `--fit 1280x720`**, in both splits. The owner's M6 clip was 1920×1080 from the Windows Camera app, while the live app asks the camera for 1280×720. Extracting at the video's own size (the M6 rule) would let the model see sharper pictures than the live app gets. `--fit` scales down only, so a 1280×720 or smaller video is extracted as it is. `validate_dataset.py` refuses a trace larger than 1280×720, so `score.py` and `tune` refuse it too. A pytest test keeps that size in step with `src/pose/camera.ts` and `compare-live`. The protocol now accepts any recording size, and an uneven frame rate.
- **Replay must match the live app for an exercise before its thresholds are tuned.** A team-member clip of that exercise must pass `compare-live` with MATCH; INCONCLUSIVE and NO MATCH don't count. Shoulder raise passed in M6 (2026-12-06), sit-to-stand on 2026-12-06 (below). Knee extension: the owner accepted the v2 clip on 2026-12-07 without a MATCH (next point). Recording volunteers does not wait for this (`docs/recording-protocol.md` §7).
- **Knee extension's v2 clip accepted as the gate without a MATCH** (owner, 2026-12-07, an exception to the rule above). On v2, live and replay counted the same 3 of 3 repetitions and the slow, held attempts agreed within 0.5°. Only fast partial attempts, under a second each, differed (8–17°). Knee-extension thresholds may now be tuned, with one caution: replay can judge a fast partial attempt differently from the live app (open point 4). When tuning moves `toleranceDeg`, `reversalDeg` or `startFlexionDeg`, compare the counts and issues of the development takes' quick partial attempts with and without the change, and don't tune on them alone. **Correction (2026-12-07):** the agent's explanation was wrong. Frame-by-frame checks of the video show no fast partial attempts in v2. At 38.9–41 s, 47.4–49 s, 50.6–52.8 s and 55.2–57 s the leg rises slowly and is then held straight and still. The replayed knee angle jumped by up to 40° within a few frames there because the model put the ankle on the other foot (open point 9), which split those holds into short attempts. So the live and replay runs differed on a tracking fault, not on fast movement, and v2 holds more full repetitions than either run counted. The acceptance above was based on the wrong explanation; the owner should confirm or withdraw it.
- **Fewer volunteers, same person in both splits** (owner, 2026-12-06, amending SPEC R-E1, AC 22 and O-4a). Fewer than the 2–3 planned volunteers took part. Development and test takes come from the same person, `dataset.json` gives `testOnlySubjectReason`, and the report states the number as a limitation. `validate_dataset.py --complete` no longer asks for two volunteers (pytest). Separation now rests on the takes: test takes are new recordings, assigned before recording and not looked at before the freeze.
- **Reference angles by video goniometry** (owner, 2026-12-06, amending SPEC R-E3 and O-3). There is no goniometer. A team member marks joint centres by hand on a still frame of each held pose, and the angle is computed as `docs/definitions.md` defines it (`docs/recording-protocol.md` §6). `labels.json` accepts `method: "video-goniometry"`; the change is additive, so labels stay `schemaVersion` 1. The owner also suggested taking the reference from the app's own output; the agent did not adopt that, because the angle error would then compare the app with itself. Video goniometry measures the same image-plane angle as the app, so it shows pose-model error, not camera-viewpoint error; the report template says so.
- **Existing clips become development takes** (owner, 2026-12-06): the M6 shoulder clip and the M7 knee (v1, v2) and sit-to-stand clips. The spike and manual-check traces are not used: they have no video to label from, and the spike takes are 20–25 s tracking-fault scenarios, not sets.
- **One lighting condition** (owner, 2026-12-06, amending SPEC R-E6 and AC 26). Every take is recorded in the room's normal lighting (`bright`); the `lamp` condition is dropped. Two camera positions per exercise were still required; on 2026-12-07 knee extension was reduced to one (below). `validate_dataset.py --complete` no longer asks for two lighting conditions (pytest), `score.py` still reports results by lighting, and the report template lists the single condition as a limitation. The dim-room framing check (AC 19) is unchanged.
- **No knee-extension alternate camera position** (owner, 2026-12-07, amending SPEC R-E6, AC 26 and O-1). Knee extension is recorded and tested at its standard side view only; sit-to-stand and shoulder raise keep two positions each. Why: on the `side-30` development take the pose model labeled the extended near leg as the right leg and the set never started (open point 9). The agent proposed a raised side view (`side-high`) first; the owner chose no alternate. `validate_dataset.py --complete` now asks for two test positions for sit-to-stand and shoulder raise and refuses a knee test take at any position other than `standard` (pytest). The report template lists the single knee position as a limitation.
- **No more development takes; tune and freeze now** (owner, 2026-12-07). The six development takes from 2026-12-07 are the whole development split. The owner confirmed the remaining open items ("I can confirm everything else"): the knee v2 `compare-live` acceptance (with its corrected explanation), the agent's provisional development labels, and the consent IDs as written. Tuning therefore rests on one take per exercise and position, with no planned variations, so the development numbers can show false cues and count errors but hardly any missed issues (the only labeled issues are sit-to-stand `too_fast`).
- **Reference angles estimated by the agent** (owner request, 2026-12-07). Six `video-goniometry` readings on the development takes: knee 7°, 82.5° and 6° (`standard`), shoulder 85° and 8° (`standard`) and 92.5° (`front-45`). The agent marked joint centres by eye on a pixel grid of raw frames (no skeleton, trace or log) and computed the angles with `src/core/videoGoniometry.ts`. The knee's hip is hidden by the chair side and was placed at the seat by eye, so expect several degrees of marking error. They give a first look at angle error; they are not instrument readings.

Also in M7, not needing a decision:

- `replay --dataset … --split test` is refused unless the freeze lock (default `eval/freeze.lock.json`, or `--lock`) names this clean commit and the config's hash. Before, the test split could be replayed and looked at before the freeze; `score.py` would have refused the logs, but the numbers would already have been seen. The M6 bad-input test moved to the dev split. `tune` never opens `test/` (a pytest test makes it unreadable).
- CI runs `npm run freeze` after `check:data`. Until the freeze it only checks that no config claims a frozen version without a lock.

**First development takes (2026-12-07).** The volunteer recorded six development takes, one per exercise and camera position, all left side, in `data/eval/dev/` (not committed). At the owner's request the agent labeled them. It drew contact sheets of the raw video frames (every 0.5 s, and every 0.1–0.25 s around sit-to-stand rises), without the app's skeleton, and wrote `labels.json` before any trace was extracted, so the labels never saw the app's output. They are provisional team labels (SPEC O-4b), with borderline attempts listed in `notes`, and the owner should review them. `consentId` is the placeholder `consent-S01`: set the real consent record ID in `dataset.json` and every `labels.json`. These were first attempts, and they show it: 4–5 repetitions instead of 10 or 5, none of the planned variations, the volunteer walking out at the end instead of staying still, and the sit-to-stand `standard` view nearer 20° than 45°. Replayed with config `0.4-dev` and scored (`data/tables-dev.md`):

- **Shoulder raise:** 4 of 4 counted on both takes, no cues, no labeled issues.
- **Sit-to-stand:** counts exact on both takes (4 and 3, since a repetition counts when seated again and the last rise walked out). 7 TP, 2 FP, 2 FN: every rise took about 0.6–1.0 s and every sit-down about 0.75–1.25 s, so every attempt is `too_fast`, and the app said so. The two FP and FN are the last rise on each take: its cue was shown, then tracking was lost when the volunteer walked out, so the attempt was discarded.
- **Knee extension, `standard`:** app 2 against 5 by hand; 4 false cues (`KE-HOLD-BREAK` ×2, `KE-RANGE-LOW` ×2). The video shows a straight, still leg, but the model's knee angle jumps between about 8° and 51° within half a second at visibility around 0.9. The model swaps the near and far ankles for a few frames, and the far foot is planted with the knee bent. The reliability gate doesn't catch it, so the hold breaks.
- **Knee extension, `side-30`:** no log. Framing passed at 3.6 s, but calibration never finished. The left-ankle landmark jumps to the right ankle about once a second, which restarts the 2 s still-hold every time.

**Knee grace period (2026-12-07, config v4, `0.5-dev`).** At the owner's request ("keep trying code") the knee engine got a grace period, `exercises.kneeExtension.graceMs`. Each change of state (hold start, hold break, attempt end, back to rest) takes effect only once its condition has held for that long (`docs/definitions.md`). Config `schemaVersion` 3 → 4; v3 is kept so earlier session logs still validate, and the log stays v2. The cue gate takes a condition's `since` frame, so `KE-HOLD-BREAK` and `KE-RANGE-LOW` keep the onset where the knee left the band or the end condition began, and measured feedback delay includes the grace period. `npm run tune` on the development split (`data/tuning/run3/`):

| `graceMs` | `standard` take: count (5 by hand) | Knee false cues | All exercises: exact counts, precision, recall |
|---|---|---|---|
| 0 (before) | 2 | 4 | 4 / 6, 53.8%, 77.8% |
| 200 | 4 | 1 | 4 / 6, 70.0%, 77.8% |
| **300 (chosen)** | **5** | **0** | **5 / 6, 77.8%, 77.8%** |
| 500 | 5 | 0 | 5 / 6, 77.8%, 77.8% |

At 300 ms the five app attempts line up with the five labeled ones. 300 is the smallest value that does this, and it keeps the added delay smallest; 500 adds 200 ms for nothing on this take. Cautions: this is one take from one volunteer, so the value may be fitted to its faults; a real dip out of the band shorter than 300 ms is no longer a hold break; and `KE-HOLD-BREAK`'s delay rises from its 200 ms dwell to about 300 ms, at the O-2 median target, so its delay needs a live check (open point 3). `side-30` still gives no log: the fault there lasts seconds, not frames.

**Tuning (2026-12-07, `data/tuning/run4/`).** A one-at-a-time sweep of the detection thresholds on the development split, against the current config (`0.5-dev`, knee `graceMs` 300). The therapist's targets were not tuned: target angles, tolerances, hold time, tempo ranges, lean tolerance and repetitions are the prescription, not detection settings. Values tried: smoothing `alpha` 0.3 and 0.7 (0.5 now); `minVisibility` 0.3 and 0.7 (0.5); knee `startFlexionDeg` 50 and 70 (60) and `reversalDeg` 15 (10); sit-to-stand `standFrac` 0.8 and 0.9 (0.85) and `sitFrac` 0.15 and 0.3 (0.2); shoulder `resetElevationDeg` 20 and 40 (30).

| Config | Exact counts | Mean angle error (knee / shoulder) | TP / FP / FN |
|---|---|---|---|
| **current (kept)** | **5 / 6** | **4.3° / 2.4°** | **7 / 2 / 2** |
| `alpha` 0.3 | 4 / 6 | 4.3° / 2.4° | 7 / 7 / 2 |
| `alpha` 0.7 | 5 / 6 | 4.3° / 2.3° | 7 / 4 / 2 |
| every other candidate | 5 / 6 | 4.3° / 2.4° | 7 / 2 / 2 |

Only smoothing changes anything: less smoothing lets the knee glitches through (5 false knee cues, one repetition lost), more adds two false knee cues. Nothing else moves within the ranges tried, so the current values are kept and frozen as they are. What remains is not tunable: the knee `side-30` take never starts (that position is dropped), and sit-to-stand's 2 FP and 2 FN are the last rise of each take, whose cue was shown before the volunteer walked out and the attempt was discarded. The angle errors use the agent's estimated reference angles (above). These are development numbers for choosing thresholds, not results (R-E9), and with one take per exercise and position they say little about missed issues.

**Freeze (2026-12-07).** `configVersion` `1.0.0-frozen`, the `0.5-dev` values unchanged. At the owner's request the freeze was made on `m7-provisional`, not on `main` (`eval/README.md`, "Freezing the config", step 2): the pull request must be merged with a merge commit, not squashed or rebased, so the locked commit stays in `main`'s history, and the tag `config-1.0.0-frozen` must be pushed. The test split is untouched (no test take exists yet).

Freeze checks (2026-12-07): `npm run freeze -- --write` wrote `eval/freeze.lock.json` (config hash `9563abeb9fbb…`, commit `5c859209da7e`); the tag was made on that commit and the lock committed after it; `npm run freeze -- --require-tag` passes. `replay --split dev` with the frozen config wrote 5 logs (the `side-30` take does not start) and `score.py --split dev` ran: 5 of 6 exact counts, mean angle error 4.3° knee and 2.4° shoulder, 7 TP / 2 FP / 2 FN. CI's set passes: `check:data`, `freeze`, typecheck, lint, 302 Vitest tests, pytest, build, 16 Playwright tests.

**Checks run** (WSL2, Node 24.16, Python in `.venv`):

- [x] `freeze` (Vitest, in a throwaway repository): refuses a dev version, an uncommitted frozen config and a second freeze; writes the lock for the frozen commit; `--require-tag` fails before tagging and passes after; a moved tag and a frozen threshold edited later are caught. Test replay is refused at the lock commit and runs in a worktree at the tag, and its log carries the locked commit and config hash.
- [x] `tune` (pytest, on the dry-run dataset with `test/` unreadable): the current config gives the dry run's dev answers (5 TP, 1 FP, 2 FN). A candidate with a 25° knee tolerance and a 3° lean tolerance gives 4 TP, 3 FN and 2 of 3 exact counts. The dataset's own folder gets no logs. `--split test` and an invalid candidate are refused with nothing written.
- [x] The report template has every section for AC 21 and 24–27 and 29, and its limitations say small sample, feasibility pilot and not clinically valid (pytest).
- [x] A trace larger than 1280×720 is refused in either split, and 1280×720 or smaller passes; the size matches `src/pose/camera.ts` and `compare-live` (pytest, 2026-12-06).
- [x] **`compare-live` MATCH for sit-to-stand** (2026-12-06). The owner recorded team-member clips of sit-to-stand and left-leg knee extension (Windows Camera app MP4), kept in `data/m7-compare-live/`. The agent ran `compare-live` on clean `c5a999a` with config `0.4-dev`, CPU delegate both ways, at 1280×720. Sit-to-stand: **MATCH**, 4 of 4 attempts counted both ways (the clip has 4 rises), standing-progress peaks identical; live median 15.5 fps, replay 31.2 fps.
- [x] **`compare-live` for knee extension: v2 accepted by the owner without a MATCH** (2026-12-07; see the decision above). The 2026-12-06 left-leg clip gave **NO MATCH**, and it cannot be the gate even if re-run: no repetition counted, live or replayed. Five attempts straightened the knee fully (peaks 0–0.3° both ways) but held 1.1–2.3 s against the configured 3 s, so both runs marked `hold_break` and showed `KE-HOLD-BREAK`. That is the app doing what it should. Two attempts stopped short (peaks 54–55°, and 52° live against 35° replayed). Live and replay agreed within 1.1° on attempts 0–5. They differed only in the last second, where the angle jumped from 70° to 17° within 0.1 s and the volunteer left the picture: live made one attempt more there. Needed: a new clip with holds for a slow count of four and a still finish (protocol §3 and §7, updated). **v2 clip (2026-12-06): NO MATCH again, for a different reason.** Live 15.6 fps, replay 31.2 fps, 3 of 3 repetitions counted both ways, and the counted, slowly held attempts agreed within 0.5°. The disagreement is in four short partial attempts in the middle, each lasting under a second, with the knee moving up to 40° in 0.2 s: peaks differed by 8–17°, live made one attempt where replay made two, and the report, which pairs attempts by index, then pairs every later attempt wrongly. At about 15 fps the live app sees half the frames of such a flick, and the fake camera's timing drifts by up to 0.5 s against the video there. That is open point 4, much larger for fast movements than the 1–2° measured on slow raises. Shoulder raise passed in M6, before the `VideoFrame` fix to extract; a conclusive re-run on the current code is still recommended (M6 open point 9).
- [x] **`validate_dataset.py` on the development set** (AC 22: separate splits, a consent ID for every subject; 2026-12-07): 0 problems, 6 dev and 0 test videos, 1 volunteer with `testOnlySubjectReason`. `--complete` fails only on the missing test videos (M8). A dev video copied into `test/` is refused by `validate_dataset.py` and by `score.py --split test` (R-E2). The consent ID is the placeholder `consent-S01`, confirmed as written by the owner; it is not checked against the access-controlled consent records here.
- [x] **Thresholds tuned on development data only** (2026-12-07). The knee grace period was chosen and the detection thresholds swept with `npm run tune` on the development split only (**Tuning** above); no test take exists. Swept: smoothing `alpha`, `minVisibility`, knee `startFlexionDeg` and `reversalDeg`, sit-to-stand `standFrac` and `sitFrac`, shoulder `resetElevationDeg`. Not swept, frozen at their build-time values: the advice-cue dwells (M5 open point 3, M1 open point 1), `maxScaleChange` and the standing-calibration size check (M2 open points 1 and 4), `cues.cooldownMs` (M2) and hysteresis at `resetElevationDeg` (M3 open point 1), since the six takes, with no planned variations, give nothing to tune them on. The therapist's targets, including the lean tolerance (M3 open point 3), were not tuned. 2D stays the primary angle (§10).
- [x] **`docs/definitions.md` and the rule IDs settled before labeling**, provisionally: best guesses for every former **(confirm)** item, and a labeling guide (2026-12-06). The rule IDs are unchanged. The knee grace period (`graceMs`) was added to the definitions after the development labels were written (2026-12-07). Labels judge the video against the targets, not the app's detection, so they were not redone.
- [ ] **Therapist review** of the provisional items and the cue wording (SPEC O-4b). Deferred; needed before the test labels (M8).
- [x] **The lock file and tag match the frozen config** (2026-12-07): `npm run freeze` and `npm run freeze -- --require-tag` pass after the merge; the tag on GitHub points to `5c859209da7e`, which is in `main`'s history through the merge commit `6832585`; `targets.json` and the code under `src/`, `scripts/` and `public/` are unchanged since the locked commit.
- [x] **`score.py --split dev` runs** on the real development split (M7 exit, 2026-12-07): replayed with the frozen config, 5 logs (the `side-30` knee take does not start); 5 of 6 exact counts, mean angle error 4.3° knee and 2.4° shoulder, 7 TP / 2 FP / 2 FN. A re-run at `272d21d` gave the same tables, and logs that differ from the freeze run only in `app.gitSha`. `replay --split test` at that commit is refused (not the locked commit).

**Before the first volunteer recording:**

1. ~~The M6 live-versus-replay check on a real team-member clip.~~ Passed for shoulder raise (M6) and sit-to-stand (M7), both 2026-12-06. The knee-extension clip gates tuning of that exercise, not recording (decision above).
2. ~~The minimum device spec (M5 open point 5, O-6).~~ Deferred by the owner (2026-12-06).
3. ~~A therapist read-through of `docs/recording-protocol.md`.~~ Deferred with the therapist (SPEC O-4b, 2026-12-06); the alternate positions and variations are provisional, and each volunteer chooses which variations they do.
4. ~~Assign volunteers to the splits.~~ Done (owner, 2026-12-06).

**Open points found in M7:**

1. Nothing stops `extract` from running on test videos, or anyone from watching them, before the freeze; only `replay` and `score.py` are guarded. The protocol says test takes are not processed until the lock is committed.
2. `tune` hashes every development video once per candidate (`validate_dataset.py`, M6 open point 5), so a sweep over many candidates on a large set is slow.
3. Feedback delay is measured from live sets, which run with the config of the day. Delay figures for a tuned dwell need live sets after the change (or after the freeze, for the report). For the report, M8 makes `score.py --split test` count only live logs from the frozen build (M8 decisions).
4. **Replay sees more frames than the live app.** Replay processes every frame of the video (about 30 fps), but the live app processed about 20 fps on the laptop (M5 log), and 10.5–15.5 fps on the fake camera (M6). In M6, thinning a trace to about 15 fps lowered attempt peaks by up to 1.0°, and to about 10 fps by up to 2.1°. Thresholds tuned on replays, especially tolerances near the target, can therefore be slightly more generous to replayed peaks than the live app would be. The report must say that its scores come from replays at the video's frame rate. Tuning should look at attempts whose peak lies within about 2° of a threshold.
5. The trace-size check reads every `trace.json` in full on each run of `validate_dataset.py`, as the video hash does for videos (M6 open point 5).
6. **Development labels come from the research team, not a therapist.** The team designed the planned variations, so its labels may follow the plan more than an independent assessor's would. The guide says to label what happened. Thresholds tuned against team labels may need re-checking once a therapist labels, and the report must say which labels tuning used.
7. **The freeze may come before the therapist review.** If the review then changes a definition, a re-freeze is possible only while the test split is untouched (`npm run freeze` refuses a second lock; removing it is a recorded, manual step). If tuning finishes before a therapist is found, decide then whether to wait or to freeze and state in the report that the definitions were not therapist-reviewed.
8. ~~**No tool for video goniometry yet.**~~ Closed on 2026-12-07: `npm run goniometry` serves a local page (`scripts/goniometry/`). It opens a take's video from disk in the browser and uploads nothing, loads no pose model, steps frame by frame with `extract`'s frame times, and computes `kneeFlexion` or `shoulderElevation` from the marked points with the app's own geometry functions (`src/core/videoGoniometry.ts`, 5 Vitest tests). A Playwright smoke run on a development take stepped to the same frame times as its trace, read a marked right angle as 90°, and made no requests beyond the local server and the video's blob URL. No reference angle has been read with it yet.
9. **The model confuses the two legs in knee extension** (development takes and the v2 clip, 2026-12-07). In the `standard` take the chosen ankle jumps onto the planted far foot for a few frames at a time. Within the labeled holds the knee angle leaves the target band for runs of up to 0.7 s, at up to 51°, while the video shows a straight, still leg. In the `side-30` take the model labels the planted foot as the left ankle for seconds at a time, and the knees are mixed up too. Two code fixes were tried on the development takes and dropped, and nothing was committed: (a) a per-landmark jump filter in smoothing (hold a landmark that jumps more than 0.03–0.05 of the frame for 200–500 ms), which made `side-30` calibrate but left the `standard` holds broken and raised false knee cues from 4 to 9–12; (b) using whichever ankle gives the straighter leg, which kept only 830 of 934 `standard` hold frames and 187 of 829 `side-30` hold frames in the band. A grace period long enough to bridge 0.7 s would also hide real hold breaks. The likely cause is the setup: the chair's high sides hide the hip and thigh, and the far foot is planted right under the moving knee. **Partly addressed (2026-12-07):** a 300 ms grace period (above) recovers all five `standard` repetitions without false cues. In the replayed log the grace period bridged 13 out-of-band runs inside holds, the longest 0.27 s and the highest 51°; the 0.7 s stretches above were several such runs with in-band frames between them. It does nothing for `side-30`, where the model doesn't find the extended foot at all for seconds at a time. Next: re-record with a straight-backed chair without armrests and the far foot tucked back. **Knee alternate dropped (owner, 2026-12-07):** see the decision above. The agent had proposed `side-high` (the side view with the camera at table height, tilted down about 20°); the owner chose no alternate instead. The `side-30` take stays a development take.
10. **Angle readings after the set are never logged** (Codex review of PR #30, 2026-12-07). The protocol had the volunteer hold the reading poses after the set. For a take that reaches the configured count, the session ends at the summary, replay stops there (`src/core/session/replay.ts`) and the live app stops logging, so those readings would have had no log frame within 100 ms and been scored as tracking failures. The replay code is frozen, so the protocol changed instead (§3 step 5): readings come from the calibration pose before the set, the hold of a counted repetition other than the last, and a planned short attempt held still. The six development readings already follow this: they are holds of counted repetitions and the rest pose between repetitions, all inside the set. No test take was recorded with the old wording.

### M6 checks (2026-11-30)

The checks in §8 M6, run on the WSL2 development machine (Node 24.16, Python 3.15 in `.venv`, Playwright Chromium 159):

- [x] **`pytest eval/` passes** (M6 exit): 61 tests. On a tree with uncommitted changes the dry run's test split is refused (as it must be) and that one test is skipped; on a clean commit it is scored.
- [x] **Logs with known delays (AC 21):** hand-built live logs with known `onsetT`, `confirmT`, `shownAt` and tracking-loss times give the expected medians and worst cases, over all cues and advice cues alone; replayed logs are left out of the delay table.
- [x] **Dataset with known answers (AC 24):** a hand-built dataset gives the expected angle errors (including the 100 ms window and its tie rule), exact-count shares, TP / FP / FN per exercise and pooled, the target table, the lighting and camera-position tables and every failure line.
- [x] **Dry run** (M6 exit): `npm run eval:dry-run` builds 3 dev and 6 test synthetic sets with labels written from the generators' movement plan. It produces the AC 24 table for both splits with the designed answers: test split 7 TP, 1 FP, 1 FN, 5 of 6 counts exact, and the covered-camera reading listed as a tracking failure. Mean angle error is about 1°, from the generators' noise and the readings' offsets.
- [x] **`replay` twice gives byte-identical logs:** Vitest, both in-process and through the CLI. Also checked by hand on the owner's M5 trace, with the logged config: two runs gave identical bytes, and the same attempts, cues and repetition count as the live log.
- [x] **`score.py --split test` refuses** a missing or invalid lock, a log whose config hash or `app.gitSha` differs from the lock, and a log built from uncommitted code (pytest).
- [x] **`validate_logs.py` flags an advice rule ID on an unreliable frame (AC 18)**, and gives the same problems as `src/core/log/invariants.ts` on 12 tampered logs (pytest runs both). The owner's M3 and M5 live logs pass.
- [x] **`extract` is frame-accurate:** on synthetic WebM (VP9) and H.264 MP4 clips whose frames are distinct grey levels, every frame comes back once, in order, at its media time (Playwright). A 300-frame clip gave byte-identical traces on three runs; on the owner's 1080p clip this held only after the 2026-12-06 review fix (below). An undecodable file is refused with nothing written. The `.y4m` it writes plays into the app through Chrome's fake camera (Playwright).
- [x] **Live fake-camera run versus replay of the same clip** (same repetition count, angles within 1–2°). *Passed on 2026-12-06.* The owner recorded a team-member clip (SPEC O-5 as amended 2026-11-30): a left-arm shoulder raise, 59.7 s, 1920×1080 H.264 MP4 from the Windows Camera app, with an uneven frame rate (median interval 32 ms, mean 34 ms). It is kept in `data/m6-clip/` and not committed. The agent ran `npm run compare-live -- data/m6-clip/clip.mp4 --exercise shoulderRaise --side left` on the WSL2 machine. Both runs used the CPU delegate, both at 1280×720, with config `0.4-dev` and build `10c304d9aeb2-dirty` (the fixes below, uncommitted at the time).
  - Live: 10 of 10 counted from 10 attempts, processing frames at a median 15.5 fps on the fake camera. Replay: 10 of 10 from 10 attempts, at 31.2 fps.
  - Attempt peaks differed by 0.0–1.1° (median about 0.4°): live 95.4, 91.9, 101.1, 99.0, 95.4, 91.9, 94.3, 97.8, 102.2 and 99.7°, against replay 96.5, 92.1, 101.2, 98.4, 95.9, 92.3, 94.3, 98.7, 103.1 and 99.9°.
  - Not covered: knee extension and sit-to-stand; the GPU delegate live (open point 1); a laptop webcam (the input was the fake camera).

**Decisions made in M6** (by the owner, 2026-11-30, when the agent flagged them before editing):

- **Browser decoding for `extract`**, not ffmpeg: the video is decoded in Playwright's Chromium, stepping frame by frame with `requestVideoFrameCallback` and failing on any skipped frame. The agent's question said that Playwright's Chromium cannot decode H.264. That was wrong: Chromium 159 decodes WebM (VP8, VP9, AV1) and H.264 MP4 frame by frame here. HEVC is not supported and is transcoded first (`eval/README.md`).
- **The live-versus-replay clip** is a team-member clip in `data/`, never committed. SPEC O-5 now records this. CI tests only the mechanics, on clips with no person.
- **Pose trace v2 with optional per-frame `luma`** (trace `schemaVersion` 1 → 2, v1 still read). The session log and config are unchanged.
- **Scoring definitions** (`docs/definitions.md`, marked **(confirm)** for the therapist): an app attempt aligns with the labeled attempt it overlaps most (more than 0 ms, no extra tolerance, a tie to the earlier); false positives are counted once per app attempt and category, like true positives; angle error is taken at the nearest reliable frame within 100 ms, and a reading with none is listed as a tracking failure and left out of the mean; label times are in ms of video time.

Also in M6, not needing a decision:

- **`extract` uses the model's CPU delegate by default.** Headless Chromium here has only a software GPU, at 460 ms per frame against 33 ms on CPU, and CPU results don't depend on the graphics hardware. The trace records the delegate. ~~`compare-live` runs the live browser without WebGL, so the app falls back to the CPU delegate too.~~ Wrong, found on 2026-12-06: the model needs WebGL even on its CPU delegate, to read video frames, so without WebGL every frame failed and the page crashed. `compare-live` now opens the app with `?delegate=cpu` instead (below). `--gpu` lets the app try the GPU first, for a hardware GPU.
- **Dataset layout** (`eval/README.md`): `DATASET/{dev,test}/<videoId>/` with `labels.json`, the video, `trace.json` and `log.json` (or `no-log.txt` when the set did not start), `dataset.json` for the consent register and any `testOnlySubjectReason`, and optional `live/` logs for delay. Labels carry `schemaVersion: 1`. A dataset marked `synthetic` (the dry run only) needs no video files, and its tables say **SYNTHETIC DRY RUN**.
- **Freeze lock format** (`eval/schemas/freeze-lock.schema.json`; file `eval/freeze.lock.json`, written at M7): `configVersion`, `configHash`, a clean 12-character `gitSha` (never `-dirty`) and the tag. `score.py` also checks each log's config hash against its embedded config.
- **Dataset logs must be replays** (`device.clock: 'trace'`), so every scored number can be rebuilt from the trace; live logs are used only for delay.
- **Both log invariants now also flag a cue of another exercise** (a frame or cue event whose rule belongs to a different exercise). Real and replayed logs pass.
- `PoseEngine.detect` accepts a canvas as well as the video element, and takes an optional delegate; the app's behaviour is unchanged (GPU, then CPU). The camera's brightness measure is exported for `extract`.
- The build and `replay` share `scripts/lib/build-info.mjs` for `app.version` and `app.gitSha`.

- **Review follow-ups** (PR #24, 2026-11-30):
  - `replay` now separates input it cannot use (an invalid or `lite` trace, a wrong exercise or side) from a valid trace on which the set did not start. Before, both were written as `no-log.txt`, so `score.py` scored a bad trace as zero repetitions and missed issues. Now only a set that did not start gets `no-log.txt`. For bad input nothing is written (an old log is removed too), and the batch exits with status 1, so `score.py` refuses that video. The dry run applies the same rule.
  - The fake-camera `.y4m` is resampled onto its constant frame rate by each frame's own media time (the nearest frame at each tick). Before, it wrote every decoded frame once at the median rate, so a variable-frame-rate clip played faster or slower live than in replay. Extract reports frames held or left out.

**Fixes found by the live-versus-replay check** (2026-12-06; the owner chose the URL switch and a separate branch, `m6-clip-check`):

- **`extract` missed frames that playback dropped.** On the 1080p clip, two runs gave 1,767 and 1,755 frames, and each lacked frames the other had. The browser had dropped frames during playback without `presentedFrames` showing a gap, so the skip check never fired. Now any interval longer than 1.5 × the recent median is checked. Extract seeks to just before the frame that ended the interval: a frame there that it never processed is processed in order, and the gap is otherwise kept as part of the recording. Since the fix, every run gives the same 1,768 frames: the union of the two earlier runs, with nothing missing and nothing new. For example, one run recovered 96 dropped frames and confirmed 18 longer intervals as part of the recording. A dropped last frame is caught by a final seek to just before the end. A gap it cannot check still makes extract fail.
- **The live app could not run in a headless browser.** Chromium there has only a software GPU, so the app's GPU-first choice ran at roughly 0.5–2.5 s per frame, far below `tracking.minFps`. Switching WebGL off crashed the model instead. A research-only URL switch, `?delegate=cpu` (`src/app/deps.ts`), now makes the app use the CPU delegate. `compare-live` uses it; patients never see it. The delegate is logged in `model.delegate` as always, and a device too slow on either delegate is still refused at the position check (R-F1).
- **Fake-camera frames that Chrome scales are misread in the headless browser.** With a 1920×1080 `.y4m`, Chrome scaled the frames to the 1280×720 the app asks for, and the model then drew a skeleton smaller than the person and shifted away from them. The position check kept saying the left hip was at the edge, so no set started. `compare-live` now makes the clip at the app's camera size: `extract --fit 1280x720` scales frames down before both the model and the `.y4m` see them, so the live and replayed runs get the same pictures. The evaluation itself still extracts at the video's own size. *(Changed in M7, 2026-12-06: every evaluation take is now extracted with `--fit 1280x720` too; see **M7 progress**.)*

**Fixes from the M6 review** (2026-12-06, branch `m6-compare-fixes`; the agent reviewed the clip-check branch against the M6 checks, and the owner chose both fixes):

- **`compare-live` matched two empty runs.** The left-arm clip run with `--side right` made no attempt live or in replay, and the tool printed **MATCH** (0 against 0) and exited 0. Now a comparison in which neither run made an attempt fails, with a hint to check `--exercise` and `--side` (Vitest).
- **`extract` sometimes stored the next frame's picture under a frame's time.** Three extracts of the clip agreed on every frame time but differed in 3–5 of the 1,768 pictures each, and attempt peaks replayed from them moved by up to 0.8°. A run with per-frame thumbnails showed the cause: on a busy machine the video sometimes moved on to frame N+1 before the frame callback for N ran, so N's time got N+1's picture, and N+1 then looked dropped and was recovered by seeking back, giving the same picture twice. A paused seek did not fix it either: in a check that sought to every frame, 88 seeks landed on another frame and 67 showed the previous picture. Extract now takes each picture as a `VideoFrame` and stores it under that frame's own timestamp; a later frame in playback is then timed right and the frame it skipped is recovered by the gap check, and a seek-back check whose picture is not yet the frame the seek reached is tried again (and fails extract if it never is). Two runs in parallel then gave byte-identical traces, although they saw different trouble (300 and 321 frames recovered, 4 and 1 pictures taken after the video moved on). The new trace differs from each earlier run only at that run's odd frames, with every frame time unchanged.
- **`compare-live` after the fix, and what the check is sensitive to.** On clean `a70e258` (before the fix) the check passed again: 10 of 10 both ways, peaks within 1.4°. After the fix, `compare-live` made the same trace as the two runs above and replay counted 10 of 10 again, but one live peak was 2.1° below replay (tolerance 2°), so it reported NO MATCH. The live app processed a median 10.5 fps on both runs that day, against 15.5 fps on the first pass and below `tracking.minFps` (12). Live peaks sit below replay on almost every attempt, because the live app catches the top of a raise less often. Replaying the same trace thinned to every third frame (about 10 fps) leaves peaks 1.2° short on average and up to 2.0–2.1°; every second frame (about 15 fps), 1.0° at most. The tolerance therefore holds only when the live run keeps up a frame rate near the clip's (open point 8, now closed by the next fix).
- **`compare-live` now calls a slow live run inconclusive** (owner's choice of the two options in open point 8). When the live log's median frame rate is below its config's `tracking.minFps`, the report says **INCONCLUSIVE** with the reason and exits 3, instead of judging peaks and counts that the frame rate alone can move (Vitest). Re-judged, the four runs on the clip come out as expected: the owner's 15.5 fps pass is still a match, both 10.5 fps runs are inconclusive, and the wrong-arm run is no match. A last run with both fixes was inconclusive too (10.7 fps live; 10 of 10 both ways, peaks within 1.6°; exit 3), and its trace was byte-identical to the two extracts above, the third run to give the same bytes.

**Open points found in M6:**

1. ~~The live-versus-replay check on a real clip is open.~~ Passed on 2026-12-06 (above). Still open: the same check with the GPU delegate live (`--gpu --channel chrome --headed` on a laptop with a hardware GPU), which would show how far GPU and CPU landmarks differ, and a knee-extension or sit-to-stand clip. Since 2026-12-06 a passing clip of each exercise is required before that exercise's thresholds are tuned (M7).
2. `-dirty` reflects changes to tracked files only (`git diff HEAD`), as in the build since M0. An untracked file can only change behaviour if a tracked file imports it, which marks the build dirty, so the lock still catches code changes.
3. Replay presses Start as soon as framing passes. The recording protocol (M7, `docs/recording-protocol.md`) should open every clip with about 10 s still in the calibration pose, so replay and the live app reach the set before the first repetition.
4. A video that starts mid-movement, or a volunteer who moves during calibration, gives a replay that starts later than a live session would have; such sets show up as count errors and are listed, not hidden.
5. `validate_dataset.py` hashes every video on each run to catch the same file in both splits; on a large dataset this takes a while.
6. The misread of scaled camera frames (fixes above) was seen only in a headless browser with software WebGL. The M1–M5 live sessions on the laptop's real GPU drew the skeleton correctly, but the camera resolution was not recorded. Check the overlay on a laptop whose webcam delivers more than 1280×720, where Chrome must scale.
7. Extract treats an interval up to 1.5 × the recent median as normal. A dropped frame could go unseen only in a recording whose own intervals vary by more than that around the drop; such a clip would show as the uneven frame times extract reports for the `.y4m`.
8. ~~`compare-live` judges the live run whatever frame rate it reached.~~ Closed in the M6 review: a live run below `tracking.minFps` is now inconclusive (above).
9. No conclusive live-versus-replay run since the `VideoFrame` fix to extract: the three live runs on the evening of 2026-12-06 all processed 10.5–10.7 fps on the WSL2 machine, against 15.5 fps on the first pass that afternoon. The cause of the slowdown is not known. The fix changed about 3–5 replayed pictures out of 1,768, so a match is expected, but it needs a run that keeps up at least `tracking.minFps`, on this machine when it is faster or with `--gpu --channel chrome --headed` on a laptop. In the headless browser on the WSL2 machine the live app ran at 10.5–15.5 fps on the same clip on the same day, and at 10.5 fps the frame rate alone can move a peak by 2° (fixes from the M6 review, above).

### M5 manual checks (passed 2026-11-29 on the laptop; lower-end laptop not run)

Planned for each target computer, in desktop Chrome, with `npm run preview` after `npm run build` (the build the README gives reviewers). Team members may record themselves (SPEC O-5). The owner reported on 2026-11-29 that every check below that could be run passed, on the one laptop. Which browser each check used was not recorded. One session log and its pose trace from a later live set (shoulder raise, left arm) were reviewed for the feedback-delay check below (`data/m5-manual/`, not committed); no other log from these checks was reviewed. No lower-end laptop was available.

- [x] **Dim room (AC 19, M5 exit).** Sit in place with the room as dim as M0.5 S5 (one lamp off, curtains drawn): the position check says "The room looks dim" and Start set stays disabled, even though the skeleton tracks you. Turn the light on: the message clears and Start set is enabled after about a second. Repeat after a Resume.
- [x] **Covered camera and joint out of view (AC 16, 17).** Mid-set, for each exercise: cover the camera, then separately move a required joint out of the picture. "Can't see you well" appears within about 1 second, with no cue. Completed repetitions are kept, the one in progress is not counted, and Resume continues the set.
- [x] **Feedback delay (AC 21, O-2).** From the session logs, the median and worst `shownAt − onsetT` over every cue, and over advice cues alone. *M5 log (2026-11-29, laptop, Microsoft Edge 158, `full` on GPU, `captureTime`, build `bb77cbf`; one shoulder-raise set, left arm, 10 of 10 counted from 11 attempts): 10 cues, median 22 ms, worst 329 ms. The 9 positive cues (`SR-RANGE-GOOD`) took 18–23 ms. The one advice cue (`SR-RANGE-LOW`) took 329 ms, of which 304 ms was its dwell (open point 3); from confirmation to display it took 25 ms. Effective frame rate 19.8 fps during calibration and the set (camera 30 fps), longest gap in the set 65 ms; all 142 unreliable frames fell in framing. The log and trace pass their schemas and the log invariants, and replaying the trace with the logged config reproduces the live attempts and cues exactly. Not covered by this log, and accepted by the owner (2026-11-29): tracking-loss delay (no `tracking_lost` in the set), knee extension and sit-to-stand, and desktop Chrome; the advice-cue figure rests on one cue.* *First data point (the M3 first-set log, 2026-11-29, laptop, `captureTime`; its user agent reports Microsoft Edge 158, not Chrome, so record which browser each check used): 12 cues, median about 24–31 ms, worst 378 ms. The 3 advice cues (`SR-RANGE-LOW`) took 320–378 ms, because their 300 ms dwell counts toward the delay (M1 open point 1). Tracking-loss delay was 304 ms twice.*
- [ ] **Lower-end laptop (O-6, R-F1).** *Not run: no lower-end laptop was available (owner, 2026-11-29).* Run one set of each exercise on an older or slower laptop. Note the computer, browser, `model.delegate` and the frame rate from the log. If it falls below `tracking.minFps`, the position check says tracking is running slowly and no set can start.
- [ ] **Minimum device spec (O-6).** *Open: depends on the lower-end run.* From the runs above, record the slowest computer that passed in SPEC O-6 and in the README. Until then the README says only the one laptop has been tested, and a computer too slow for `full` is refused at framing (R-F1).
- [x] **README walkthrough (AC 28).** On a machine that has not run the project, follow the README from `git clone` to one complete set of each exercise.
- [ ] **Cue wording (R-S2, R-S3).** A therapist reads every cue and summary note. Waits on O-4 (left undecided by the owner, 2026-11-29); the automated check above is in place until then. *Deferred with the therapist (SPEC O-4b, 2026-12-06).*

**Decisions made in M5** (by the owner, 2026-11-29, when the agent flagged them before editing):

- **No brightness, no block.** A frame whose brightness was not measured (trace replay, since traces carry none, or a camera frame the canvas could not read) is judged by the reliability gate alone. The pose trace format is unchanged.
- **The text check covers all patient text**, not only the cue texts.
- **The remaining Playwright tests** are the four listed in Status: config error, tracking loss, settings round trip, subpath build.

**Open points found in M5:**

1. Brightness is checked only by the framing check (at the start and after Resume), not during calibration or the set. If the room darkens mid-set, only the gate protects the set, and M0.5 S5 showed the gate does not trip in dim light.
2. ~~Pose traces carry no brightness, so a replayed session cannot show whether the room was dim.~~ Closed in M6: pose trace v2 carries per-frame `luma`.
3. With the 300 ms dwell on `KE-RANGE-LOW`, `SR-RANGE-LOW` and `SR-LEAN`, advice cues cannot meet the 300 ms median on their own (M1 open point 1; the first live data point above agrees). The dwell is tuned on development data (M7, O-7).
4. The text check is a word list: it catches the wording it lists, not every possible problem. The therapist read-through stays required.
5. The minimum device spec (O-6) is not recorded, because no lower-end laptop was available. It is part of the M5 exit and should be settled before the demo is shared (O-12) or volunteers record (M7), since a slower computer may be refused at framing.

### M4 manual checks (passed 2026-11-29)

Run on the laptop in desktop Chrome, with `npm run dev`, and once with `npm run preview` after `npm run build`. The owner reported on 2026-11-29 that all the checks below passed. Which server each check ran under was not recorded, and no session log or exported file from them was reviewed for this record.

- [x] **Edit and use (AC 14).** Open Therapist settings, change knee extension `Hold time` and `Repetitions per set`, press "Use these settings", and run a knee set: the hold timer and the counter total follow the new values. The exercise list says edited settings are in use.
- [x] **Out of range (AC 15).** Enter a value outside its range (for example a visibility of 1.5) and a cross-field conflict (a knee start angle of 12°): each is named at its field and in the summary, and "Use these settings" stays disabled.
- [x] **Export and load back (AC 14).** Export JSON, replace `public/config/targets.json` with the downloaded file and reload: the app loads it, and the settings form shows the edited values. Restore the original file afterwards.
- [x] **Import and Reset.** Import the exported file into the form after a reload: the values appear and apply. Import a broken file: the problem is named and the form is unchanged. Reset to file restores `targets.json`.
- [x] **Reload.** Reload the page after applying edits: the file's values are back and the edited-settings notice is gone.

**Decisions made in M4** (by the agent, from the plan and AC 14, 15; confirmed by the owner on 2026-11-29):

- **A settings phase, entered from the exercise list.** The form is its own screen, so no exercise can be started from it. "Use these settings" applies a valid draft and returns to the list; Cancel discards it. The reducer checks the config again on apply and ignores anything the loader would refuse. The config-error state (bad `targets.json` at load) stays blocking, with no way into the form, as AC 15 requires.
- **Explicit apply rather than live editing.** A draft with any problem can't reach a set, because the config in use only changes on apply.
- **Every config value is in the form.** Exercise targets are always shown; tracking, framing, calibration, smoothing, cue timing, countdown and `configVersion` sit under a collapsed "research team" heading, which opens by itself if a value there has a problem. `schemaVersion` and `smoothing.kind` are fixed by the schema and shown read-only. The form edits the dwell times present in the config; it cannot add or remove rule IDs.
- **Labels live in the app** (`src/app/settings/labels.ts`), not in schema metadata, so `src/core/config/schema.ts` is unchanged; a test fails if any config field has no label. Ranges and units come only from the schema.
- **Reset** returns to the `targets.json` loaded at start-up, not to built-in defaults (there are none).
- **The session log** embeds the config the set actually used and its hash, as before. A set run with form edits therefore has a different `config.hash` from the file's, and the M7 freeze lock will refuse it for the test split.
- **Exported file:** named `targets.json`, two-space JSON in the same key order as the shipped file, so it can replace the file directly.

**Open points found in M4:**

1. The schema runs an exercise's cross-field check (for example the knee start angle against the target band) only once each of that exercise's values is valid, so while another value in the same exercise is blank, the conflict is not shown. The form stays blocked throughout, and the conflict appears as soon as the other value is fixed.
2. Anyone at the computer can open Therapist settings; there are no accounts in v1 (SPEC §6). The link sits below the exercise list, and the page says it is for the therapist or research team.

### M3 manual checks (passed 2026-11-29)

Run with the live camera facing you (SPEC O-1), on the laptop webcam in desktop Chrome, using `npm run dev`. Team members may record themselves for these checks (SPEC O-5). Keep the pose trace and session log of at least one set in `data/m3-manual/` (not committed), so the set can be replayed.

**First set, 2026-11-29.** The owner recorded one left-arm set on the merged M3 code (log `app.gitSha` c142bbc) and kept its session log and pose trace in `data/m3-manual/`. What the log shows:

- The set completed 10 of 10 in 13 attempts. Each counted raise counted on the way up, at 80.5–82.3° (target 90° − tolerance 10°), with peaks of 80.9–109.1°. Three short raises (peaks 30.7°, 38.8° and 76.4°) did not count, and each showed `SR-RANGE-LOW` about 300 ms after the arm went back below 30° (its dwell). The two lowest were deliberate small raises from about 7°, not jitter at the reset threshold (open point 1).
- No counted raise dipped below the target and came back above it, so the log does not show hovering or a partial lowering.
- The camera was covered twice, both times with the arm down. "Can't see you well" appeared 304 ms after the first bad frame each time, and the completed repetitions (4, then 5) were kept after Resume. No raise was in progress, so discarding one is not shown.
- The calibrated tilt was −0.2° (upright), and trunk lean stayed at or below 5.4° during the set, under the 10° tolerance. There was no `SR-LEAN`, so AC 13 is not shown by this set.
- The log is valid (schema v2, `exercise: "shoulderRaise"`, `side: "left"`), has no invariant problems, and has no advice cue on an unreliable frame.
- Replaying the trace through the core gives the same attempts, peaks and issues, plus one extra short raise (peak 71.3°, 109.4–110.2 s). The replay presses Resume as soon as it is offered (101.2 s), but the owner pressed it at 107.8 s. The extra raise happened while the live set was still in its framing check and countdown, so it is a replay artefact.

**Remaining live checks, 2026-11-29.** The owner reported that the checks the first set did not show passed live. No log or trace from them was reviewed for this record.

- [x] **Real sets (AC 12, M3 exit).** Complete one set with each arm. The "Arm raise" readout follows the arm as it moves. Each raise to the target adds exactly one, on the way up. Hovering near the target, or lowering only part way and raising again, adds nothing. A raise that stops short adds nothing and shows "Try lifting your arm a little higher" after you lower it. *First set: left arm passed on counting and short raises; right arm, and hovering or partial lowering, not shown.* *Live check: passed.*
- [x] **Lean (AC 13).** Sit slightly tilted during calibration and keep that tilt while raising: no lean cue. Then lean further sideways, past the tolerance, during a raise: "Keep your body upright as you lift" appears while you lean. Note roughly how far you leaned (the log has `trunkLean`). *First set: not shown (upright calibration, lean at most 5.4°).* *Live check: passed.*
- [x] **Left and right.** With the mirrored preview, choosing the left arm tracks your actual left arm, and raising the other arm does not count. *Not shown by the first set.* *Live check: passed.*
- [x] **Cover the camera (AC 16, 17).** Mid-raise, cover the camera: within about 1 second the cue clears and "Can't see you well" appears. Uncover, press Resume, and check that completed reps were kept and the raise in progress was not counted. Also raise the arm out of the picture: the paused screen or framing names the elbow. *First set: 304 ms both times and completed reps kept, but both covers were with the arm down; mid-raise and the elbow message not shown.* *Live check: passed.*
- [x] **Config reload (AC 14).** Change `shoulderRaise.targetElevationDeg`, `reps` or `leanToleranceDeg` in `public/config/targets.json` and reload; the new value takes effect. *Not shown by the first set.* *Live check: passed.*
- [x] **Session log.** The downloaded log is valid JSON, with `exercise: "shoulderRaise"` and the chosen `side`. *First set: passed.*
- [x] **2D or 3D (§10).** From the kept log, compare `shoulderElevation` with `shoulderElevation3d` at the top of a few raises, to settle the primary angle. *First set:*
  - At the 2D peak of each counted raise, the world angle read 1.6–7.0° lower (median about 3°); on the short raises the two agreed within 1.2°.
  - The world angle was also noisier: on one raise it peaked at 100.6° on another frame while the image angle peaked at 95.4°.
  - With the world angle, the last raise (2D 80.9°, 3D 78.8°) had not reached the target by the frame where the image angle counted it. The set ended on that frame, so the recording stops there and does not show whether the world angle would have reached it later (corrected in the M3 review).
  - The image-plane angle stays primary for shoulder raise, as for the knee. Development data only confirms or changes this (§10).

**Decisions made in M3** (by the agent from `docs/definitions.md` and AC 12; confirmed by the owner on 2026-11-29; each is recorded where it applies):

- **Counting moment:** a raise counts on the frame it first reaches `targetElevationDeg` − `toleranceDeg`, while the arm is still up, as the knee counts when its hold completes. The definitions said only "when peak elevation reaches the target". The attempt is still logged when the arm drops below `resetElevationDeg`.
- **Elevation reference:** elevation is measured against the trunk midline, not the image vertical, as a goniometer measures abduction. So leaning sideways cannot make a raise reach the target. It is unsigned, so an arm swung across the body would also read as elevation (a front camera can't tell them apart; v1 assumes a lateral raise).
- **Lean cue is live:** `SR-LEAN` holds while the lean is beyond tolerance during an attempt and the dwell is met, so the cue can appear mid-raise. The `trunk_lean` issue is recorded for a lean on any frame of the attempt, as the definitions say, even one too short to be cued.
- **No "good height" after a lean:** `SR-RANGE-GOOD` is left out for an attempt that has already leaned beyond tolerance, as `STS-TEMPO-GOOD` is for a repetition with a tempo issue. Without this, the positive cue replaced the lean cue while the patient was still leaning.
- **Calibration and Resume:** one still hold, arms relaxed; the baseline records `trunkTilt` and the resting `shoulderElevation`. Resume does not recalibrate (unlike sit-to-stand): angles don't depend on distance, and a laptop lid tilt does not rotate the picture.
- **Required joints:** the chosen shoulder and elbow plus both shoulders and hips; not the wrist, so a hand leaving the top of the picture does not pause the set. There is no framing side check, which is for side-view exercises.
- `Exercise.step` now also receives the frame's measures, because shoulder raise needs both elevation and lean. Knee extension and sit-to-stand ignore it.
- **Review follow-ups** (PR #16, 2026-11-29):
  - After the last repetition, while its advice cue waits, the session now keeps re-checking live conditions through `Exercise.refresh` (no counting). Before, the conditions were frozen, so a lean shorter than its dwell that overlapped the final count was still shown as `SR-LEAN`. Knee extension and sit-to-stand are unchanged (their conditions are fixed once an attempt ends).
  - `resetElevationDeg` must be at least 1° (was 0°). Elevation is unsigned, so with 0° no attempt could ever start and the set counted nothing without a config error. This tightens a range check only: the config shape and `schemaVersion` are unchanged, and the default (30°) is unaffected.
- **M3 acceptance review** (2026-11-29, owner chose the fix): the set ended on the frame that counted the last raise, while the arm was still rising, so the final attempt's `peak` was its elevation on that frame (about 80–82°), not the highest reached as `docs/definitions.md` says. The summary's "Each raise" and "Best arm raise" under-reported the last raise, and the logged peak was wrong for per-attempt scoring. The owner's first set shows it: its last attempt is logged at 80.9°, on the frame that counted it. Now the set stays open after the last count, without counting, until the arm is back below `resetElevationDeg`; the final attempt then ends and is logged as any other. In that window its lean is followed live, so a lean that starts after the count is cued (`SR-LEAN`) and marks the attempt. An unreliable frame or End set still ends the set at once, keeping the counted repetition. `Exercise.refresh` became `Exercise.follow` (returns the attempt when it ends) plus `Exercise.finalAttemptOpen`; knee extension and sit-to-stand return false and null, so their behaviour is unchanged. No config, log or rule ID change. The kept log from the first set predates this and still shows the truncated last peak.

**Open points found in M3:**

1. With no hysteresis at `resetElevationDeg`, an arm lowered very slowly through 30° with jitter could start and end a short attempt that never reaches the target, and so show `SR-RANGE-LOW`. The knee's `startFlexionDeg` has the same shape and passed M1's manual set. Check on the manual set and development data; fixing it needs a config field (a `schemaVersion` bump).
2. Nothing checks before the set that the raised arm will fit in the picture. A raised elbow at the edge pauses the set, which fails safe. The exercise list now says to leave room to raise the arm.
3. The lean tolerance and target are build-time defaults (O-7); tune them on development data.

### M2 manual checks (passed 2026-11-29)

Run with the live camera at the 45° front-side position (SPEC O-1), on the laptop webcam in desktop Chrome, using `npm run dev`. Team members may record themselves for these checks (SPEC O-5).

**First set, 2026-11-28.** The owner recorded one set and kept its pose trace (`data/m2-manual/`, not committed). The owner saw the app working. Replaying the trace through the core (a valid log, no invariant problems) found two counting failures, both confirmed by the owner:

1. **False repetition.** At about 1:07 the owner stood up quickly, then walked toward the laptop to cover the camera. The body grew in the picture, and the shoulders dropped 240 px within a frame while every joint was still visible, so it read as sitting down and counted.
2. **Six missed repetitions.** Covering the camera at about 2:06 tilted the laptop lid. Afterwards the whole body sat about 45 px lower in the picture at the same distance. Resume did not recalibrate, so the full stands peaked at 0.72–0.84 of standing and none counted.

Fixed on 2026-11-28 by owner decision (see **Decisions** below): the body-size guard, recalibration after Resume and calibration holds accepted in either order. Replaying the same trace with the fixes gives 5 of 5 repetitions with a valid log. That replay is not a live check, because the owner was following the old prompts.

**Live re-check, 2026-11-29.** The owner ran the checks below again, live with the fixes (PRs #13 and #14), and reported that they all passed. No log or trace from the re-check was reviewed for this record.

- [x] **Real sets (AC 10, M2 exit).** Complete at least two sit-to-stand sets with the fixes. Each full sit, stand and sit cycle adds exactly one to the counter. A deliberate half rise adds nothing. Walking up to the laptop while standing pauses the set instead of counting. *First set: failed on both counting points above.* *Live re-check: passed.*
- [x] **Tempo (AC 11).** Stand up quickly once and sit down slowly once. The matching tempo cue appears, and the summary shows the average rise and lower times against the configured ranges. *First set: the fast rise and fast lower cues fired (rise 0.6 s, lower 0.8 s); no slow sit-down was recorded.* *Live re-check: passed.*
- [x] **Resume at the laptop.** Walk to the laptop mid-set: the set pauses and says to go back to the same distance. Press Resume there and read the prompt standing still, then go back to the chair and follow the prompts. Calibration completes at the chair, and later full stands count. *Live re-check: passed.*
- [x] **Calibration headroom.** With the camera too close, standing during calibration names a shoulder at the edge of the picture and calibration does not finish. Move the camera back and it completes. *Not shown by the trace.* *Live re-check: passed.*
- [x] **Cover the camera (AC 16, 17).** "Can't see you well" appeared 303 and 304 ms after the first bad frame. Completed reps were kept, and the rise in progress at the second cover was discarded. *First set.* After Resume, sit-to-stand now also repeats both calibration holds.
- [x] **Config reload (AC 14).** Change `sitToStand.reps` or `riseMs` in `public/config/targets.json` and reload; the new value takes effect. *Not shown by the trace.* *Live re-check: passed.*
- [x] **Session log.** The downloaded log is valid JSON, has `exercise: "sitToStand"` and no `side`. *First set: only the pose trace was downloaded; a log rebuilt from it by replay validates.* *Live re-check: passed.*

**Decisions made in M2** (owner, 2026-11-27; each is recorded where it applies):

- **Standing calibration** (`docs/definitions.md`): sit-to-stand calibrates seated, then standing, because the seated pose alone gives no standing height. The standing hold also checks before the set that standing fits in the frame (M0.5 S6's only false alarms were shoulders at the top edge). A new config field, `sitToStand.minStandRise`, sets the minimum shoulder rise, in seated trunk lengths, for the standing hold. Config `schemaVersion` goes from 1 to 2.
- **Sit-to-stand summary** (AC 6): sit-to-stand measures no angle, so its summary shows tempo in place of "best angle": mean and per-repetition rise and lower times against the configured ranges.
- **Last repetition's advice cue** (`docs/definitions.md`): if an advice condition about the final attempt holds on the frame that completes the set, counting stops and the cue is shown for `cues.displayMs` before the summary. An unreliable frame ends the set at once. Knee behaviour is unchanged.
- **Body-size guard** (2026-11-28, from the first manual set): during the active set, a sit-to-stand frame whose shoulder width is more than `sitToStand.maxScaleChange` (default 0.3) from the calibrated width is unreliable, with gate reason `scale`. Config `schemaVersion` goes from 2 to 3 (`configVersion` 0.4-dev). Frames log `shoulderWidthPx`.
- **Recalibration after Resume** (2026-11-28, from the first manual set): for sit-to-stand, Resume runs the short framing check and then both calibration holds again before the countdown. A resumed set can be ended during that recalibration. Knee extension is unchanged.

Also in M2, not needing a decision:

- Sit-to-stand has no side and no framing side check (the side check is for side-view exercises, §3). Its logs omit `side`.
- Tempo cues fire when each part of the cycle completes: the rise cue on reaching `standFrac`, the lower cue when seated again. A partial rise has no tempo and no issue.
- When tracking fails during calibration, the calibration screen names the joint to fix, using the framing messages.
- The session log stays v2: its fields are unchanged, and it embeds the config with the config's own `schemaVersion`. The log schema validates the embedded config against the version it declares (v2, or v1 for logs recorded in M1), so the M1 manual-check log still validates and keeps its invariants. The app itself loads only config v2 (AC 15).
- **Cue cooldown** lowered from 3000 to 1000 ms (`configVersion` 0.3-dev). Each condition episode already commits once and advice is cleared when the next attempt starts, so the cooldown only damps repeats of one rule. At 3 s it skipped the tempo cue of fast sit-to-stand reps about 2.5 s apart (a scored false negative, and AC 11 says the cue appears); 1 s is below any plausible gap between two attempts' cues and still damps a hold break that flickers within one attempt. This is a build-time default chosen without recordings (O-7); M7 tunes it on development data.
- **SPEC §3 step 4** now says calibration is "seated and then standing" for sit-to-stand (owner approval, 2026-11-27).
- **Calibration hold order** (2026-11-28, found by replaying the first manual set with recalibration): the first stage accepted any still pose, so a patient standing still before sitting was recorded as "seated" and calibration could never finish. The two holds are now accepted in either order, and the lower one is seated.
- The log keeps the calibration the set started with. A recalibration after Resume shows as a `calibration` phase event; its baseline is not logged, and replaying the pose trace reproduces it. The log schema is unchanged.
- The app reducer now records whether the set has started, so only a started set reaches the summary (calibration may now go to summary, for a resumed set).
- **Review follow-ups** (2026-11-28, `docs/definitions.md`):
  - Calibration pairs two holds only if the larger shoulder width exceeds the smaller by at most `maxScaleChange`; otherwise the newer hold replaces the first. Without this, a hold taken standing at the laptop after Start set or Resume became the standing height, and no later stand counted (0 of 3 in a synthetic replay at 1.5× size). Holds closer in size than about 1.3× still pair (open point 4).
  - The second calibration prompt says to change position: stand up, or sit down if already standing. With trunk-only joints the app can't tell which position the first hold was.
  - A pause caused by the body-size guard shows "go back to the same distance from the camera" under "Can't see you well" until Resume is offered. The session log is unchanged.

**Open points found in M2:**

1. `maxScaleChange` 0.3 is a default chosen from one manual set: normal standing was about 1.13× the seated shoulder width, and the walk to the laptop passed 1.3× as the patient reached standing. Tune it on development data (O-7). Turning to face the camera from the 45° position also widens the shoulders and may trip it.
2. A camera moved during the set without a pause (no tracking loss) is not detected. Only a size change is, and a tilt shifts the picture without changing size.
3. ~~The post-fix behaviour has been checked by replaying a recording only.~~ Closed on 2026-11-29: the owner's live re-check passed.
4. The calibration size check catches a hold taken about 1.3× or more nearer than the other, not less. In synthetic replays after the fix, a standing hold at 1.15× still counted 3 of 3 (peak progress 0.85, exactly `standFrac`), but at 1.2× and 1.25× nothing counted (peaks 0.81 and 0.77), with no pause or message; at 1.3× it is borderline. A tighter tolerance is not available from body size: in the owner's set, shoulder width is 1.15× larger standing than seated (151 to 174 px) and trunk length 1.4× (197 to 275 px), so a hold about 20% nearer looks like a change of posture. A patient who steps toward the screen and stands still during calibration can still get a short standing height. Options: a plausibility check on the standing rise (for example, an upper bound in trunk lengths), or a check during the set that warns when no stand reaches `standFrac` for several attempts. The live re-check passed, but no log from it was reviewed here, so this stays open for development data (M7, O-7).

**Versions recorded at scaffold:** Node 24.16 and npm 11.13 (CI uses Node 24), React 19.3, Vite 8.3, Vitest 5.1, zod 4.6, `@mediapipe/tasks-vision` 1.2.3. TypeScript is pinned to 6.0.x because typescript-eslint supports versions below 6.1 only. Added in M1: `@playwright/test` 1.65.1 (Chromium build 1255). The permission-denied test uses full Chromium in headless mode (`channel: 'chromium'`), because the headless shell answers every camera prompt with `NotSupportedError`.

**Decisions made in M1** (confirmed by the owner on 2026-11-27; each is recorded where it applies):

- **Session log v2** (§5): `attempt` events carry `tStart`, so scoring can align attempts by time overlap, and `device.clock` gains `'trace'` for sessions replayed from a pose trace. No v1 log was ever recorded.
- **Knee attempt end** (`docs/definitions.md`): the `reversalDeg` end applies only outside the target band. Otherwise a patient who over-reaches and settles back into the band would end the attempt mid-hold.
- **Watchdog stall threshold:** no frame for 2 × 1000 / `tracking.minFps` ms of wall time. It is derived from existing config, so the config shape is unchanged.
- **Knee cue conditions** (`docs/definitions.md`): `KE-RANGE-LOW` fires when an attempt ends short of the band; `KE-HOLD-BREAK` fires live when a hold breaks; `KE-HOLD-DONE` fires when a repetition counts.
- **In-app trace replay** (research): a pose trace file can be replayed through the set from the exercise screen, with Start and Resume pressed automatically. The Playwright log test uses it.
- **Primary knee angle:** image-plane (2D) for the side view; the world-landmark angle is logged as `kneeFlexion3d` for the M1–M3 comparison (§10).

**Open points found in M1:**

1. With the draft `cues.dwellMs['KE-RANGE-LOW']` of 300 ms, the delay from onset to display is at least 300 ms by construction, so the O-2 median target (300 ms or less) cannot be met for that cue. The dwell is a config value to tune on development data (O-7). The latency definition (from `onsetT`) is unchanged.
2. ~~SPEC R-E5 and O-8 said feedback is scored "per repetition".~~ Resolved on 2026-11-24: the owner approved per-attempt scoring, and SPEC R-E5 and O-8 now say per attempt.

**Open decisions carried from M0.** These need the owner's call. They are not yet reflected in the sections below.

1. ~~The clock-free core, async `PoseEngine` and `FrameSource` boundary did not exist after M0.~~ Built as the first step of M1.
2. Proposed plan edits from PR #3:
   - ~~In §1, record CI staging: Playwright from M1, pytest from M6.~~ Playwright is in CI from M1.
   - ~~Record the versions above.~~
   - In §5, add the `exercise` field that the rule registry already carries.
3. `docs/definitions.md` items marked **(confirm)** need therapist review (O-4). *Since 2026-12-06 they are marked **(provisional)**, settled by the agent's best guess, with the therapist's review deferred (SPEC O-4b).* These include the attempt start and end thresholds, hold-break handling, and the alignment tolerance for scoring.
4. The pose trace rejects repeated frame timestamps (`t` must strictly increase). Revisit if replay needs repeats.

## 1. Stack

| Concern | Choice | Notes |
|---|---|---|
| App | React 19 + Vite + TypeScript (strict), npm, Node ≥ 22 LTS | Versions recorded in Status. |
| Pose | `@mediapipe/tasks-vision` PoseLandmarker, `full` variant only, `VIDEO` running mode | Gives 33 image and 33 world landmarks. The `lite` fallback was dropped on 2026-11-27 (SPEC R-F1, O-6). The log and trace schemas still accept `'lite'`, so their versions don't change; the app writes only `'full'`. |
| Model and wasm | Self-hosted under `public/`. A `predev`/`prebuild` script downloads the models and checks pinned sha256 sums, and copies the wasm from the npm package. Every asset URL uses `import.meta.env.BASE_URL`. | No third-party requests at runtime (C-2). A clean clone runs with `npm ci && npm run dev` (AC 28). Works from any static host or subpath (O-12). |
| Config validation | zod is the single source of truth for the config schema, the settings-form metadata (min, max, unit) and the generated log JSON Schema | |
| UI state | A `useReducer` phase machine, plus a small external store (`useSyncExternalStore`) for live values | Per-frame work stays out of React renders. |
| Styling | CSS modules, no UI kit | C-8. |
| Tests | Vitest and React Testing Library. Playwright on the production build: fake-camera smoke test, permission denied, log download per exercise, and (M5) config error, tracking loss, settings round trip and a subpath build, and (M6) `extract` frame accuracy and the `.y4m` fake camera. pytest for `eval/` (M6) | |
| Scoring script | Python ≥ 3.11, standard library plus `jsonschema` and `pytest` | Pinned in `eval/requirements.txt` (jsonschema 4.26.0, pytest 9.2.0, M6). Installed into `.venv/`. CI uses Python 3.12. |
| CI | GitHub Actions: typecheck, lint, Vitest, build, Playwright smoke, pytest, and a check that nothing under `data/` is tracked | |

Not used in v1: a backend, a database, a router, a state library. Inference runs on the main thread behind an async interface (§2), so it can move to a worker if M5 shows that is needed.

## 2. Architecture principles

1. **Pure core, thin browser edges.** `src/core/` imports no DOM, React or MediaPipe code. It takes pose frames and the config and returns state, events and cues. R-F2, R-F4, R-F6 to R-F9 and R-S1 are implemented there and unit-tested without a browser.
2. **Clock-free core.** The core gets time only from each frame's timestamp `t`. A watchdog in the browser adapter injects a "no frame" tick when frames stop arriving (camera stall, background tab, muted track, orientation change), so the reliability gate still runs.
3. **One `FrameSource` interface** with two implementations: `CameraSource` (live) and `TraceSource` (a recorded pose trace, §5). Tests, the demo replay and offline evaluation all run the same pipeline on traces.
4. **`PoseEngine.detect` is async from day one**, so moving inference to a worker is a swap, not a rewrite.
5. **One choke point for cues.** Every cue goes through `CueGate`. Nothing else writes to the cue display or the log's `cue` field.
6. **Per-frame loop outside React.** Only discrete events (rep counted, cue changed, phase changed) and a throttled live readout touch React state.
7. **Unmirrored data, mirrored display.** Landmarks and logs keep the camera's real orientation. The preview mirrors the video and the overlay together with CSS, which avoids left/right mistakes when the patient chooses a side.
8. **Every threshold is config** (R-E9), including smoothing, cue dwell and display times, and calibration settings.

## 3. Reliability gating (R-F8, R-S1)

Gating has two layers.

- **Per-frame gate, fail closed.** A frame is unreliable if no pose is detected, if any required joint scores below `tracking.minVisibility`, or if any required joint lies closer than `tracking.boundsMargin` to the frame edge. On a single unreliable frame:
  - the cue gate closes and any visible cue is cleared at once;
  - the exercise engine discards the attempt in progress, so no repetition can span missing frames;
  - the log row is written with `trackingOk: false` and no cue.
- **Debounced phase change.** If frames stay unreliable for `tracking.unreliableAfterMs` (target 500 ms or less), the app shows the "can't see you well" state, where only `status` messages appear. After `tracking.recoverAfterMs` of reliable frames it shows "Ready to continue — press Resume", then a short framing check and countdown. Completed repetitions are kept.
- **Scope.** The gate runs from the framing check through the end of the set. Losing tracking during calibration restarts calibration. Losing it during the countdown returns to the framing check.
- **Framing pass** needs reliable frames continuously for `framing.stableMs` (about 1 s) and an effective frame rate of at least `tracking.minFps`. For side-view exercises, the chosen side's joints must also be the more visible ones, because the model can swap the near and far legs. Since M5, a measured mean brightness below `framing.minLuma` also blocks the pass, even when every frame passes the gate, and shows "the room looks dim" (AC 19). Brightness never lets a set start by itself. Frames with no brightness measurement (trace replay; traces carry none) are judged by the gate alone. The same check runs after Resume. Brightness is not checked during calibration or the set, where the gate alone applies.

M0.5 measured this signal on 2026-11-27 (`docs/spike-notes.md`). The gate above, at `minVisibility` 0.5 and `boundsMargin` 0.02, passed on the laptop webcam. It caught every bad frame within 0 ms and flagged 0.32% of good frames. Visibility alone was not enough: an off-frame knee kept visibility 0.80, and only the bounds check caught it. Dim light did not trip the gate, so in M5 framing refuses to pass below `framing.minLuma` (see above). The framing side check stays mandatory.

## 4. Project structure

```
src/
  app/        React shell: session/ (phase reducer, SetRunner, live store), screens/, components/
  core/       Pure logic: types, geometry, smoothing, reliability, framing, calibration,
              exercises/ (kneeExtension, sitToStand, shoulderRaise), rules/ (registry, cueGate),
              summary, config/ (schema, load, hash), log/ (schema, recorder, invariants, export), trace/
  pose/       Browser adapters: PoseEngine, camera (also measures brightness), frameSource, watchdog
public/config/targets.json    Therapist config, fetched at runtime without caching
public/models/, public/wasm/  Fetched by script, not committed
scripts/                      fetch-models, extract (video to trace, in Playwright's Chromium), replay (trace to session log, in Node),
                              compare-live (live fake camera against replay), eval-dry-run, gen-eval-schemas, tune and freeze (M7);
                              lib/ loads the TS core into Node
fixtures/synthetic/           Generator, with a noise model from real team-member traces (M1 onward), and generated sequences
docs/                         definitions.md, recording-protocol.md, evaluation-report.md
eval/                         score.py, validate_dataset.py, validate_logs.py, check_report.py (M8), coach_eval/, schemas/ (generated and hand-written), tests/, README.md
data/                         Not committed: videos, traces, raw logs, consent records (C-4)
spike/                        M0.5 throwaway tool, separate package.json, outside root lint and tests
```

Traces of real people are committed only if the consent terms (O-5) allow publishing derived skeleton data. Otherwise they stay in `data/`.

## 5. Data formats

Three formats are long-lived: the session log, the pose trace and the targets config. Each carries a `schemaVersion`. An unknown version is rejected; the pilot has no migrations. All three exist as zod schemas in `src/core/` since M0.

**Session log (R-F10, R-F11).** Shared with the scoring script.

```ts
interface SessionLog {
  schemaVersion: 2 | 3;                              // v2 since M1: attempt tStart, clock 'trace'; v3 (v2 app, V3): recording, spokenAt
  app: { version: string; gitSha: string };
  config: { hash: string; value: TargetsConfig };   // the full effective config, checked against its own schemaVersion (v1 or v2)
  exercise: 'kneeExtension' | 'sitToStand' | 'shoulderRaise';
  side?: 'left' | 'right';                           // anatomical, not mirrored
  device: { userAgent: string; camera: { w: number; h: number; fps: number }; clock: 'captureTime' | 'callback' | 'trace' };
  model: { variant: 'full' | 'lite'; delegate: 'GPU' | 'CPU' };
  calibration: { t: number; baseline: Record<string, number> };
  frames: FrameRow[];
  events: LogEvent[];
  observerNote: string;
  recording?: { startT: number; mimeType: string };  // v3 only: video recorded (R-V8); startT on the log clock
}
interface FrameRow {
  t: number;                                 // ms from session start, frame capture time
  angles: Record<string, number | null>;     // open-keyed, e.g. { kneeFlexion: 41.2 }
  state: string;                             // exercise engine state
  trackingOk: boolean;                       // per-frame gate result
  conf: number;                              // lowest score over required joints
  cue: string | null;                        // rule ID shown this frame
  rep: number;                               // repetitions counted so far
}
type LogEvent =
  | { type: 'phase'; t: number; phase: string }
  | { type: 'attempt'; t: number; tStart: number; index: number; counted: boolean; peak: number;
      holdMs?: number; riseMs?: number; lowerMs?: number; issues: string[] }
  | { type: 'cue'; ruleId: string; attemptIndex: number | null; onsetT: number; confirmT: number; shownAt: number; spokenAt?: number }  // spokenAt: v3 only
  | { type: 'tracking_lost'; t: number; firstBadT: number }
  | { type: 'tracking_recovered'; t: number };
```

- An **attempt** is one movement cycle, whether or not it counts as a repetition. A knee extension that never reaches the target is an attempt with `counted: false` and an insufficient-range issue. Therapist labels and feedback scoring (O-8) use attempts.
- **Cue timing:** `onsetT` is the frame in which the rule's condition first became true, `confirmT` the frame in which its dwell time was met, and `shownAt` the next animation frame after the cue was committed. The report gives the delay from onset and from confirmation (AC 21).
- **Timestamps:** `t` uses the `requestVideoFrameCallback` `captureTime` where the browser provides it, and the callback time otherwise. `device.clock` records which, or `'trace'` for a session replayed from a pose trace.
- **Angles:** knee extension logs `kneeFlexion` (image-plane, primary) and `kneeFlexion3d` (world landmarks), both null on unreliable frames. Sit-to-stand logs `standProgress` (0 seated, 1 standing) and `shoulderY` (pixels) in the same open-keyed field, also null on unreliable frames; its calibration baseline holds `seatedShoulderY`, `standingShoulderY` and `trunkPx`. Shoulder raise logs `shoulderElevation` (image-plane, primary), `shoulderElevation3d`, `trunkTilt` and `trunkLean`, all null on unreliable frames; its calibration baseline holds `trunkTilt` and `shoulderElevation`.
- **Attempt `peak`:** the smallest knee flexion, the highest sit-to-stand progress, or the highest shoulder elevation. Sit-to-stand attempts that count carry `riseMs` and `lowerMs`.

**Pose trace.** One format for recorded landmark sequences, used by `TraceSource`, tests, fixtures and offline replay. It holds `schemaVersion`, the model variant and delegate, the video size and, per frame, `t` plus 33 image landmarks (x, y, z, visibility, presence) and 33 world landmarks (x, y, z), or null when no pose was found. It can be exported next to the session log for research use. v2 (M6) adds an optional per-frame `luma` (mean brightness, 0–255) where it was measured, so replay applies the dim-room framing check; v1 traces are still read.

**Targets config (R-F3).**

```ts
interface TargetsConfig {
  schemaVersion: 4;                // v2 (M2): sitToStand.minStandRise; v3 (M2 manual set): maxScaleChange; v4 (M7): kneeExtension.graceMs
  configVersion: string;           // "0.x-dev" while tuning; "1.0.0-frozen" once locked (R-E9)
  tracking:    { minVisibility: number; boundsMargin: number; unreliableAfterMs: number; recoverAfterMs: number; minFps: number };
  framing:     { stableMs: number; minLuma: number };
  calibration: { durationMs: number; maxMotion: number };
  smoothing:   { kind: 'ema'; alpha: number };
  cues:        { displayMs: number; cooldownMs: number; dwellMs: Record<string, number> };   // dwell per rule ID
  countdownSeconds: number;
  exercises: {
    kneeExtension: { targetFlexionAtMostDeg: number; toleranceDeg: number; holdSeconds: number; reps: number;
                     startFlexionDeg: number; reversalDeg: number; graceMs: number };
    sitToStand:    { reps: number; riseMs: [number, number]; lowerMs: [number, number]; standFrac: number; sitFrac: number;
                     minStandRise: number; maxScaleChange: number };
    shoulderRaise: { targetElevationDeg: number; toleranceDeg: number; reps: number; leanToleranceDeg: number;
                     resetElevationDeg: number };
  };
}
```

- **Angle convention:** clinical goniometer convention. For the knee, 0° is fully straight, so less extension is a larger flexion number. For the shoulder, 0° is the arm at the side. Field names say which direction meets the target, and `docs/definitions.md` gives a worked example for each field.
- **Shared validation:** the schema carries min, max and unit for each field. The settings form renders from it, and the JSON loader checks the same ranges (AC 14, 15).
- **Form edits** last for the session only. Export and import carry them between sessions.

**Rule registry (R-F4).** Each rule is `{ ruleId, category, kind, text }`, for example `{ ruleId: 'KE-RANGE-LOW', category: 'insufficient_range', kind: 'advice' }`. `kind` is `advice`, `positive` or `status`. `category` is the vocabulary the therapist's labels use. Only `status` messages may show while tracking is unreliable. Feedback precision and recall (R-E5) count `advice` cues only.

**Evaluation labels (one file per video).** `{ videoId, subjectId (pseudonymous), consentId, split: 'dev' | 'test', exercise, side, lighting, cameraPosition, manualRepCount, referenceAngles: [{ tVideo, joint, deg, method }], therapistAttempts: [{ index, tStart, tEnd, issues: [category] }] }`, validated against `eval/labels.schema.json`.

## 6. Flow, phases and per-frame pipeline

Phases: `loading → select → permission → framing → calibration → countdown → active ⇄ trackingLost → summary`, plus a blocking config-error state. The disclaimer sits above every phase, including error states (AC 7). M0 implements `loading → select` and the config-error state.

| Flow step (SPEC §3) | Implementation | ACs |
|---|---|---|
| Load | Fetch `targets.json` without caching and validate it. On failure, show the field path at fault and offer no way to start. | 14, 15 |
| 1 Choose exercise | Exercise list. Side choice for knee extension and shoulder raise, with where to place the camera. | 1 |
| 2 Start camera | `getUserMedia`. Each error type maps to a message that says how to allow access. A loading state covers the model load. | 2 |
| 3 Framing check | Gate stable for `framing.stableMs`, frame-rate floor and side check (§3). Names what to fix, e.g. "move back so your feet are visible". "Start set" begins calibration. | 3, 19 |
| 4 Calibration | Averages stable frames into a baseline: trunk tilt, seated shoulder height, and the knee resting angle (logged only). Sit-to-stand then asks the patient to stand still for a standing height (M2), and repeats both holds after Resume. Restarts if tracking drops or the patient moves. | 4 |
| 5 Countdown and set | `SetRunner` runs the per-frame pipeline below. | 5, 8–13 |
| 6 Tracking loss | As in §3. | 16–18 |
| 7 Summary | Repetitions, hold durations or tempo, best angle, and at least one went-well or adjust note, including for a zero-repetition set. | 6, 11 |
| 8 Export | Session log download with an observer note; optional pose trace. | 20, 21 |

Per frame, `SetRunner` runs: frame source → `PoseEngine.detect` → smoothing → per-frame gate. A bad frame closes the cue gate, discards the current attempt and is logged. A good frame goes on through `Exercise.computeMetrics` → `Exercise.step` → rule evaluation → `CueGate` → live store → drawing. Every frame is then appended to the log.

A set ends when the configured repetition count is reached or the patient presses "End set".

## 7. Offline evaluation

Test recordings are scored by replaying them through the same core logic the app uses:

1. **`extract`** turns a video into a pose trace, using the same model file, `VIDEO` running mode and brightness measure as the app, with frame-accurate decoding in Playwright's Chromium (M6: one frame at a time, failing on a skipped frame; WebM and H.264 MP4). Every evaluation take is extracted with `--fit 1280x720`, the picture size the live app asks the camera for, and `validate_dataset.py` refuses a larger trace (M7). Phone footage that it cannot read (for example HEVC `.mov` from an iPhone) is transcoded first. The model runs on the CPU delegate by default, and the trace records it.
2. **`replay`** runs the trace through the core in Node and writes a session log. It is deterministic: the same trace always produces a byte-identical log. `t` equals the video's media time, so logs line up with the therapist's timestamps.
3. **`score.py`** computes angle error, the share of sets with an exact count, per-attempt precision and recall, and delay statistics, per exercise (AC 24).

Feedback delay (AC 21) is measured in live sessions on the target devices, not in replay. The report states which numbers came from which path. On the test split, only live logs from the frozen config and commit are counted (M8).

**Threshold freeze (R-E9).** At M7 the config is cut as `1.0.0-frozen`. Its hash and the git commit are written to a committed lock file (`eval/freeze.lock.json`, schema `eval/schemas/freeze-lock.schema.json`, M6), and the commit is tagged. `score.py --split test` refuses any log whose config hash or `app.gitSha` does not match the lock, or that was built from uncommitted code, so code changes after the freeze are caught as well as config changes. The refusal is built and tested in M6. The lock itself is written at M7 by `npm run freeze -- --write`, and CI checks the config against it (`npm run freeze`). The lock can't name the commit it is committed in, so test-split traces and logs are made in a worktree at the frozen tag, and `replay --split test` refuses any other commit or config (M7).

## 8. Milestones

Order: **M0 → M1 → M2 → M3 → M4 → M5 → M6 → M7 → M8.** M0.5 was deferred after M0 and done after M1 (2026-11-27). Each milestone ends with something that can be demonstrated. O-4 and O-5 gate M7 and M8 and take time, so they start on day one. M6 can start once the log schema is stable at the end of M1.

The exercise order in SPEC 4.1 holds: each exercise works end to end before the next is started. The settings form comes after the three exercises because the config shape settles during them; until then, tuning is done by editing the JSON file.

Every milestone keeps CI green: `npm ci`, `check:data`, `typecheck`, `lint`, `test` and `build`. Playwright joined CI in M1, pytest in M6. The checks below come in addition.

### M0 — Scaffold and definitions (done)

**Scope:** Vite, TypeScript, Vitest, ESLint and CI; model fetch script; disclaimer; zod config schema and default `targets.json`; config hashing; log and trace schemas v1; draft rule registry. `docs/definitions.md` v0 covers attempt and repetition, hold break, sit-to-stand cycle, angle conventions, latency, issue categories, and the O-8 matching rule.

**Exit:** `npm ci && npm run dev` shows the exercise list and disclaimer. CI passes.

**Checks:**
- Component tests: the disclaimer is shown on every M0 screen (AC 7). A missing file, broken JSON, an HTML fallback page, an out-of-range value, a cross-field conflict or an unknown `schemaVersion` each shows a config error naming the field, and no exercise can start (AC 15).
- Unit tests: config schema ranges and cross-field rules, a stable canonical hash, log and trace schemas, rule registry consistency.
- ESLint enforces the purity of `src/core/`.
- Headless browser: the dev server after `npm ci`, and the production build served from a subpath.

### M0.5 — Tracking-reliability spike (done)

**Done on 2026-11-27:** passes on the laptop webcam with `full`. See `docs/spike-notes.md`. The deferral note below is kept as history.

**Deferred on 2026-11-24 (superseded: resumed and passed on 2026-11-27).** The owner can't record the takes now. The spike tooling stays in `spike/` (local, not committed), and the plan below is kept as the specification of the measurement. What moved where:

- **Gate measurement (Pass criteria below):** M5, on real traces exported by the app, recorded in the same eight scenarios on the laptop webcam with the `full` model. It must pass before M7 starts.
- **Framing side check:** mandatory from M1 rather than conditional on finding left/right swaps.
- **Dim-light jitter term:** decided from the M5 dim-room runs.
- **Timestamp metadata:** the `device.clock` fallback (§5) already covers browsers without `captureTime`. The value seen on each target device is recorded in M1.
- **Video decoding for replay:** checked in M6, where `extract` needs it.
- **Primary angle (2D or 3D):** chosen from M1–M3 live testing (§10).
- **Noise model for synthetic tests:** hand-written noise until real team-member traces exist.

**Scope:** test the riskiest assumption in the design: that "no pose, a visibility threshold and an in-frame check on the required joints" reliably signals unreliable tracking. AC 16–19 and R-S1 depend on it. A scratch page records landmark traces (no video) of a team member, on a laptop webcam with the `full` model (phones and `lite` were dropped on 2026-11-27, SPEC C-1 and R-F1), in eight scenarios:
- normal knee extension;
- sitting still in good light;
- lower legs out of frame;
- camera covered mid-set;
- sitting still in dim light;
- sit-to-stand with the chair hiding the legs;
- side view with the legs overlapping;
- a required joint moved out of view mid-set. Since 2026-11-27 this one is scripted: the image given to the model slides down so the legs leave the frame, because human BAD/GOOD timing was too coarse for the 500 ms criterion.

It also records inference time, frame rate, whether timestamp metadata is available, and which video formats decode in the browsers used for replay.

**Exit:** the pass criteria are met, or secondary signals are chosen and measured again. The results are written up in `docs/spike-notes.md`.

**Checks:**
- **Pass:** one gate setting catches at least 99% of bad frames, flags fewer than 2% of good frames, and detects every bad episode within 500 ms of its onset, on every device tested.
- **If it fails:** add secondary signals (bone-length stability, jitter, presence score) before writing the reliability module.
- **Left/right swaps** in the side-view scenario make the framing side check mandatory.
- **Dim-light jitter** well above the good-light baseline means the framing check needs a jitter or brightness term.
- **Analyzer correctness:** `npm test` in `spike/` checks the analyzer against synthetic takes with known answers.

**Reuse:** the traces become the noise model for synthetic tests (jitter, dropouts, visibility dips, single-frame spikes).

### M1 — Seated knee extension, end to end (done)

**Scope, in order:**
1. Camera, `PoseEngine`, overlay and trace export.
2. Core logic, tested on synthetic traces (and real team-member traces once recorded).
3. The app shell on `TraceSource`.
4. Gating, latency timestamps and log export.


**Exit:** a person completes a set on a laptop webcam and gets a summary and a valid log. Covers AC 1–9, 14 and 15 for the JSON file, 16–18 and 20.

**Checks:**
- Unit tests:
  - phase reducer rejects illegal transitions (AC 4);
  - framing fails when the chosen side's joints are not the more visible ones (side check mandatory);
  - framing with missing joints (AC 3);
  - hold completes, hold breaks, target never reached (AC 8);
  - below target and at target ± tolerance (AC 9);
  - one trace under two configs gives different counts, hold lengths and cue timing (AC 14);
  - the phase change happens within `unreliableAfterMs` (AC 16);
  - a randomized test shows no cue on any frame whose gate failed, including during the debounce (AC 16, R-S1);
  - the watchdog fires when no frames arrive;
  - a dropout mid-hold discards the attempt (AC 17);
  - log invariants hold on fixture sessions (AC 18);
  - logs validate against the schema (AC 20).
- Component tests on `TraceSource`: a full phase walk; framing switches from bad to good frames; overlay drawing and the counter per repetition (AC 5); Resume flow (AC 17); summary including zero repetitions (AC 6); disclaimer in every phase (AC 7).
- Playwright: fake-camera smoke test with a non-blank canvas; camera permission denied shows a message and no start (AC 1, 2); log download validates (AC 20).
- Manual:
  - one real set on a laptop webcam;
  - Chrome and Safari permission prompts;
  - overlay alignment and mirroring;
  - cover the camera mid-set;
  - edit `targets.json` and reload under `dev` and `preview`.

### M2 — Sit-to-stand (done)

**Scope:** trunk-only required joints, normalized seated shoulder height, full-cycle counting, tempo and tempo cue. Added in M2 by owner decision: a standing calibration hold, and a tempo summary in place of best angle (see Status).

**Exit:** AC 10 and 11. The M1 gating and log checks are re-run for this exercise.

**Checks:**
- Unit tests: full cycle, partial rise, double bounce, and real sit-to-stand traces when available (AC 10); fast, slow and in-range tempo (AC 11).
- Component test: tempo shown in the summary.
- The M1 gating, randomized-cue and log-invariant tests are re-run for sit-to-stand.
- Manual: real sets at the 45° front-side camera position.

### M3 — Shoulder raise (lateral, one arm) (done)

**Scope:** elevation angle, repetition at target with a reset threshold, trunk lean relative to the baseline.

**Exit:** AC 12 and 13.

**Checks:**
- Unit tests: reset-threshold behavior so a hovering arm cannot double-count (AC 12); lean relative to a baseline that is already tilted, and no lean cue within tolerance (AC 13).
- The M1 gating and log checks are re-run for this exercise.
- Manual: real sets with a front camera.

### M4 — Settings form (done)

**Scope:** a form generated from the schema metadata, with export, import and reset.

**Exit:** AC 14 and 15 for the form.

**Checks:**
- Unit test: a form → JSON → load round trip returns the same values (AC 14).
- Component tests: out-of-range and cross-field errors shown at the named field, with no way to start (AC 15). An edited value changes behavior on a trace (AC 14).

### M5 — Hardening (done)

**Scope:**
- performance on a lower-end laptop;
- dim-light and covered-camera runs on each device;
- ~~the deferred M0.5 gate measurement~~: satisfied by M0.5 on 2026-11-27 (`docs/spike-notes.md`). Re-measure only if the gate logic, smoothing, model file or thresholds change;
- a framing term for dim light, from M0.5 S5. In a room at brightness 17 / 255 the gate passed every frame with 3.8× the good-light jitter, so framing must refuse to start there. Simplest: block on the existing `framing.minLuma`, a behaviour change with no config shape change. A jitter term needs a new config field and a `schemaVersion` bump. Tune on development data only;
- cue-text check (R-S2, R-S3);
- README tested on a clean clone;
- remaining Playwright tests.

**Exit:** AC 16–19 verified on device; the dim-light framing term in place, with a dim room refused at framing (AC 19); AC 28; minimum device spec recorded (O-6).

**Checks:**
- A device below `tracking.minFps` with `full` fails framing with the slow-device message and cannot start a set (R-F1, no fallback).
- Dim-light framing: a unit test that framing does not pass below the dim threshold even with reliable frames, and a manual dim-room run (AC 19). The M0.5 gate measurement itself is already done (2026-11-27).
- Automated cue-text check for banned words, then a therapist read-through of every cue.
- Manual on each target device: dim room (AC 19), covered camera and joint out of view (AC 16, 17), and median feedback delay measured from live logs.
- Clean-machine walkthrough of the README, one set per exercise (AC 28).

### M6 — Evaluation tooling (done)

**Scope:** `extract`, `replay`, `score.py`, `validate_dataset.py`, `validate_logs.py` and report tables, built on synthetic data first.

**Exit:** `pytest eval/` passes. A dry run produces the AC 24 table.

**Checks:**
- pytest on logs with known delays (AC 21) and on a dataset with known answers (AC 24).
- `replay` run twice on one trace gives byte-identical logs.
- A live fake-camera run and a replay of the same clip match in repetition count, with angles within 1–2°.
- `score.py --split test` refuses a log whose config hash or git commit differs from the lock.
- `validate_logs.py` flags an advice rule ID on an unreliable frame (AC 18).

### M7 — Development recordings, tuning and freeze (done)

Gated on O-4 and O-5. The M0.5 gate measurement it also required passed on 2026-11-27. O-4a (volunteers) and O-5 are resolved. The therapist (O-4b) is deferred to before the M8 test labels; M7 uses provisional definitions and team labels (2026-12-06).

**Exit:** the frozen config and lock file are committed. `score.py --split dev` runs. The test split is untouched.

**Tooling (2026-12-02):** `docs/recording-protocol.md`, `npm run tune` (dev split only), `npm run freeze` (lock writer and CI check), `replay --split test` guarded by the lock, and the report template. See **M7 progress** in Status.

**Checks:**
- `validate_dataset.py` shows that the development and test sets are separate and every subject has a consent ID (AC 22).
- Thresholds are tuned on development data only.
- The lock file and tag match the frozen config.
- `docs/definitions.md` and the rule IDs are final before labeling starts.

### M8 — Test recordings, labels, scoring and report (done)

Gated on O-4 and O-5. Since 2026-12-06: the therapist (SPEC O-4b) must be recruited before the test labels are made (R-E5, AC 23). Since 2026-12-07: no therapist can be recruited, so an AI labeler writes the test labels under the written guide, with a second independent AI pass (SPEC O-4b decided).

**Exit:** AC 22–27 and 29.

**Tooling (2026-12-03, updated 2026-12-07):** frozen-build live logs only for the test-split delay; label checks for the therapist's test attempts (AC 23, O-4b); reference-angle methods and the replay frame rate in the tables; `eval/check_report.py`; marked report placeholders; the M8 order in `eval/README.md` and `docs/recording-protocol.md` §8. See **M8 progress** in Status.

**Checks:**
- `validate_dataset.py` (all of these, plus label-file validity):
  - a label file per test video, with the therapist's attempts and no provisional team labels (AC 23, O-4b);
  - camera-position coverage: two positions for sit-to-stand and for shoulder raise, knee extension at `standard` only, one lighting condition (AC 26, R-E6 as amended);
  - a test-only volunteer, or a recorded reason (AC 22).
- `score.py --split test` produces the per-exercise table (AC 24).
- Review of the report (`check_report.py`, then a human review of the prose and consent records):
  - the target table (AC 25);
  - every failure listed (AC 26);
  - the limitations section (AC 27);
  - the repository checklist (AC 29).

## 9. Acceptance-criteria verification

**U** unit test, **C** component test with `TraceSource`, **E** Playwright, **S** script check, **M** manual, **D** document review.

| AC | How it is checked |
|---|---|
| 1 | C: three options; selecting one requests the camera. E: smoke test. |
| 2 | U/C: each camera error type shows a message and no start action. E: camera permission denied. M: Chrome and Safari prompts. |
| 3 | U: framing with missing joints. C: trace switching from bad to good frames. M. |
| 4 | U: the phase reducer rejects illegal transitions. C: full phase walk. |
| 5 | C: overlay drawing and counter per repetition. E: canvas not blank. M: overlay alignment and mirroring. |
| 6 | U: summary, including zero repetitions. C. |
| 7 | C: disclaimer present in every phase, including error states. |
| 8 | U: hold completes, hold breaks, target never reached. M. |
| 9 | U: below target, and at target ± tolerance. |
| 10 | U: full cycle, partial rise, double bounce; real traces when available. M. |
| 11 | U: fast, slow and in-range tempo. C: tempo in the summary. |
| 12 | U: reset threshold behavior. |
| 13 | U: lean relative to a baseline that is already tilted. |
| 14 | U: one trace under two configs gives different counts, hold length and cue timing. U: form → JSON → load round trip. E: form settings change a replayed set; the exported file loads back. M: edit `targets.json` and reload under `dev` and `preview`. |
| 15 | U: missing file, malformed JSON, wrong type, out-of-range value, unknown `schemaVersion`. C: the error names the field and no set can start. E: out-of-range and broken file on the build. |
| 16 | U: phase change within `unreliableAfterMs`. U: randomized test that no cue appears on any frame whose gate failed, including during the debounce. U: watchdog with no frames. E: replayed tracking loss, no feedback shown, `tracking_lost` within 1 s. M: cover the camera. S: `tracking_lost.t − firstBadT` from logs. |
| 17 | U: dropout mid-hold and mid-rise discards the attempt. C: Resume flow. E: replayed dropout mid-hold, Resume, completed repetitions kept. M. |
| 18 | U: log invariants on fixture sessions. S: `validate_logs.py` on every real log. |
| 19 | U: framing never passes without `stableMs` of reliable frames, nor below `framing.minLuma` with reliable frames (M5). C: Start set stays disabled in a dim room. M: dim room on each target device. |
| 20 | U: logs validate against the schema. E: download and validate. |
| 21 | U: pytest on logs with known delays. M: live sessions on target devices. |
| 22 | S: `validate_dataset.py` checks consent IDs, separate splits, and a test-only volunteer or a recorded reason. D: consent records. |
| 23 | S: every test video has a label file that validates against `labels.schema.json`, with `assessedBy` `therapist` or `ai` (SPEC O-4b) and attempts whenever repetitions were counted; with AI labels, a second pass whose agreement `score.py` reports. |
| 24 | U: pytest on a dataset with known answers. S: real test set. |
| 25 | S: `score.py` emits the target table; `check_report.py` checks the report has it unchanged. D. |
| 26 | S: camera-position coverage and the one lighting condition (R-E6, amended 2026-12-06); `check_report.py` checks the report has the condition tables and lists every count error, false positive, false negative and tracking failure. D. |
| 27 | D: report headings and limitations, also checked in CI; `check_report.py` on the filled report. |
| 28 | M: walkthrough on a clean machine. CI: `npm ci`, build and preview, at the root and under a subpath. |
| 29 | D: repository checklist; `check_report.py` fails while a box is unticked. |

Requirements without a numbered criterion:
- R-S1: randomized gate test, plus AC 16 and 18.
- R-S2 and R-S3: automated check of cue text for banned words, then a therapist read-through of every cue.
- R-F1: the variant and delegate are logged. With no fallback, a device below `tracking.minFps` fails framing (unit test of the slow-framing path, plus a manual run on a slow device).
- R-E2 and R-E9: freeze lock (§7).

## 10. Decisions that are expensive to change

| Decision | What depends on it | Settle by |
|---|---|---|
| Session log schema | Scoring script, every recorded session | End of M1 (v2); no breaking changes after M7 starts |
| Pose trace format | Fixtures, replay, spike traces | M0 (drafted from M0.5) |
| Attempt and repetition definitions, hold break, sit-to-stand cycle | Manual counts, labels, scoring | `docs/definitions.md`, before M7 |
| Rule IDs and issue categories | Therapist labels, precision and recall | Before M7 |
| Angle conventions and config field names | Config, form, logs, goniometer comparison | M0 |
| Primary angle per exercise (image-plane 2D or world 3D) | Exercise engines | First choice from M1–M3 live testing (M0.5 deferred); development data only confirms or changes it |
| Latency definition (onset, confirmation, shown) | AC 21, report | M0 |
| Pure clock-free core, async `PoseEngine`, `FrameSource` boundary | Testability, performance | Built in M1 |
| Config shape and versioning | JSON file, form, logs | M0 (values stay tunable) |
| Freeze lock (config hash plus git commit) | Credibility of the test results | M7; it cannot be added credibly after test data has been seen |
| Self-hosted assets and `BASE_URL` | Hosting (O-12) | M0 |
| Minimum supported computers and browsers | README, delegate choice (`full` only) | After a lower-end laptop run; not done in M5 (no device available), so still open |
| Recording protocol: camera positions, lighting, naming, file formats | All recordings | Before the first development recording |
| Consent wording, including derived skeleton data | What can be published (AC 29) | With O-5 |

## 11. Working assumptions

These fill gaps in SPEC sections 3–7. Confirm them with the therapist once one is recruited (SPEC O-4b; deferred on 2026-12-06).

- Shoulder raise is lateral (abduction), one arm per set, with the side chosen by the patient. A front-facing camera cannot measure forward elevation.
- A broken knee hold resets the hold timer. The attempt is logged as not counted, with a hold-break issue.
- "Best angle" is the peak extension for the knee (smallest flexion value) and the peak elevation for the shoulder.
- After tracking loss, the partial attempt is discarded and completed repetitions are kept.
- `advice` and `positive` cues are both suppressed while tracking is unreliable.

## 12. Deferred within v1

These are not needed for any acceptance criterion before the milestone shown:

- Settings form: M4 (done 2026-11-29).
- Full Playwright suite: M5 (added 2026-11-29).
- Report template and freeze lock: M7 (template and lock tooling done 2026-12-02; the lock is written at the freeze).
- Contrast measure: dropped; mean brightness only.
- World-landmark angles: only for exercises where live testing shows image-plane angles fail.
- One-Euro smoothing filter: an exponential moving average unless development data needs more.

## 13. Version 2 plan (2026-12-07; as built in V0–V5)

For SPEC §8. Nothing here changes sections 1–12 for v1; where v2 changes a v1 design point, this section says so.

### 13.1 What changes and what stays

| Area | v2 change | Where |
|---|---|---|
| Movement logic (engines, rules, cue gate, per-frame gate, calibration) | **None** (SPEC G-2). | `src/core/exercises`, `rules`, `reliability.ts`, `calibration.ts` untouched |
| Framing | Whole-body condition added to the pass (R-V3): head (nose), both shoulders, hips, knees and ankles inside `tracking.boundsMargin`, for `framing.stableMs`; for shoulder raise, head to knees without the ankles (SPEC O-13). Positions only; visibility stays on the required joints. Message names the lowest missing part. | `src/core/framing.ts`, new "Whole-body framing" section in `docs/definitions.md` |
| Start and resume | Live `SetRunner` calls the same `stepWithAutoAdvance` (`src/core/session/replay.ts`) that replay uses, with `{ start: true, resume: true }`. The Start set and Resume buttons go. Live and replay then start and resume on the same frame by construction. | `src/app/session/setRunner.ts`, `SessionScreen.tsx` |
| Config | **None.** `targets.json` stays `schemaVersion` 4, `1.0.0-frozen`, and `npm run freeze` keeps passing. Recording, voice and similar choices are app preferences, not therapist targets, so they are not in `targets.json`. | |
| Session log | v3: optional `recording: { startT: number; mimeType: string }` (`startT` on the log clock, ms), and an optional `spokenAt` on `cue` events (log clock, ms) when cues are spoken. v2 logs still validate. No field removed or renamed; frame rows, events, rule IDs and delay timestamps unchanged. | `src/core/log`, `npm run gen:schemas`, `eval/coach_eval` (accept v3) |
| Pose trace | None. The in-memory trace the app already keeps (`SetRunner.traceFrames`) draws the review overlay. | |
| Video | New `VideoRecorder` edge around `MediaRecorder` on the camera's `MediaStream`. | `src/pose/videoRecorder.ts` |
| Speech | New `Speaker` edge around `speechSynthesis`, driven by the shown cue and phase changes the live store already publishes. *(V4: `CueSpeaker`, fed by `SetRunner` with each frame's view and cue commit; see **V4 progress**.)* It reads, never decides: nothing in `src/core/` changes for it. | `src/app/speech/` |
| Set-up guide | Per-exercise guide component with original SVG illustrations and the checklist; text in one module so the patient-text check reads it. | `src/app/screens/SetupGuide.tsx` |
| UI | Design tokens, app shell with step indicator, Set-up screen, far-readable set view, Review screen, record and speak choices. | `src/app/` |

### 13.2 Design notes

**Visual design (R-V1, R-V2).** CSS custom properties in `src/app/global.css` for colour, type scale, spacing, radius and focus ring; CSS modules keep using them (no UI kit, C-8). A neutral, calm palette with one accent; status colours (good, adjust, can't see you) are never the only signal and keep text labels. Self-hosted variable font or the system font stack; no CDN. One app shell: header (app name, step indicator), main area, and the disclaimer as a fixed, legible strip, not small print. The set view puts counter, hold timer and cue in a side panel beside the video at 1280×720 (counter ≥ 96 px, cue ≥ 32 px), so nothing covers the body. Original illustrations only (C-8). A content security policy on the built `index.html` (V1: added by a build-only Vite plugin, since the dev server needs inline scripts) (`default-src 'self'`; `media-src 'self' blob:`; `img-src 'self' blob: data:`; `script-src 'self' 'wasm-unsafe-eval'`; `connect-src 'self'`) backs up C-2 and AC 35; check that MediaPipe's wasm and model loading still work under it.

**Set-up screen (R-V3).** The mirrored live picture with a body outline drawn for the exercise's camera view, and one message at a time in priority order (camera too slow, room too dim, head or feet out of the picture, required joint not visible, wrong side facing, hold still). When framing passes, the screen says "Great — hold still" and calibration starts by itself.

**Hands-free start and resume (R-V4, R-V5).** No new timers: calibration already needs a still hold of `calibration.durationMs`, and the countdown is `countdownSeconds`, so the patient has time to settle. The whole-body check also stops a patient sitting at the laptop from starting by accident, since head to ankles cannot be in the picture from there. End set gets a key (Escape) besides the button.

**Set-up guide (R-V11).** Shown after the exercise and side are chosen, before the camera starts, with a "How to set up" link on the Set-up screen. One illustration per exercise and camera view: a top-down sketch (laptop, chair, patient, distance about 2–3 m, angle) and a side sketch (camera height), matching `docs/recording-protocol.md` §2. The checklist comes from what went wrong in v1: backlit knee takes (M8), loose trousers moving the ankle landmark (M8), shoulder takes framed without the feet, and the head leaving the picture when standing up from the chair. No measurement drives it, so it adds no threshold and cannot block a set.

**Spoken cues (R-V10).** A `Speaker` subscribes to the live store. *(V4: `SetRunner` hands it each frame's view and cue commit instead, so a rule committed again while still shown is spoken too; English on-device voices only; countdown numbers never interrupt. See **V4 progress**.)* On a newly shown cue it speaks the registry text; on a repetition, the count; on phase changes, the calibration, countdown, "can't see you well" and set-complete prompts. Each new utterance cancels the one in progress (`speechSynthesis.cancel()`), so speech never lags the screen. When the shown cue is cleared, or the phase becomes `trackingLost`, it cancels at once, and while tracking is unreliable it speaks only status messages (R-S1). Voices: `getVoices()` filtered to `localService: true`, preferring the browser's language; with none, the choice is disabled with an explanation. `spokenAt` is the utterance's `start` event mapped to the log clock. The phase prompts are new patient text, checked by `test/patientText.test.ts`. Speaking happens outside the frame loop, so it adds no per-frame work.

**Recording (R-V6).** `MediaRecorder` on the same `MediaStream` the pose engine reads, started at the countdown and stopped at the set's end (or End set, or leaving). Format: `video/mp4` if `MediaRecorder.isTypeSupported` says so (desktop Chrome supports it), else `video/webm`. *(V3: `video/mp4;codecs=avc1` first, then `video/mp4`, `video/webm;codecs=vp8`, `video/webm`; plain `video/mp4` is VP9 in Chromium, whose encoder stalled the camera at start. See **V3 progress**.)* `videoBitsPerSecond` 2.5 Mbps, about 19 MB a minute; recording stops with a message at 10 minutes. Chunks are kept in memory and joined into one `Blob` at the end; an object URL serves the review and the download, and is revoked on delete. Leaving the summary or review, starting another set or reloading asks first (`beforeunload` while a video exists) and then drops the blob. Nothing touches IndexedDB, OPFS, Cache Storage or `localStorage`. The download's file name carries the exercise, side and time, like the session log's, and no personal details.

**Alignment (R-V8, AC 34).** The log clock is the session's (`requestVideoFrameCallback` `captureTime`, ms from session start). `recording.startT` is the log-clock time of the recorder's `start` event. *(V3: the capture time of the newest camera frame when the recorder starts, which the check measured as closer; see **V3 progress** and `docs/definitions.md`.)* An event at log time `t` is at video time `(t − startT) / 1000` s. The error is the encoder's start latency, which the V3 check measures; if it is over 100 ms, correct it with the first chunk's timing or a measured offset, and record which.

**Review (R-V7).** A `<video>` element (mirrored like the live view) with the overlay canvas drawn from the in-memory trace frame nearest the video time. Timeline under the video: repetition ticks from `attempt` events with `counted: true`, cue markers from `cue` events at `shownAt` with the registry text, shaded tracking-loss spans from `tracking_lost` to `tracking_recovered` *(V3: to the next `active` phase event, or the end of the set, with the recovery marked inside; see **V3 progress**)*. Beside it, the same events as a list with times; selecting one seeks to 2 s before it. Positive cues and advice cues are styled differently; status messages are not listed. Everything comes from the session log; the review runs no exercise logic.

### 13.3 Data rules for v2

- **Allowed:** development videos, traces, labels and logs in `data/eval/dev/`; the team's own live traces and logs (`data/live-traces/`, `data/eval/live/` (logs only; their traces are in `data/live-traces/`), `data/m2-manual/`, `data/m3-manual/`, `data/m5-manual/`, `data/m6-clip/`, `data/m7-compare-live/`); synthetic traces.
- **Not allowed:** anything in `data/eval/test/` or `data/test-frames/` for design, tuning, debugging or demos (SPEC G-3). The one look on 2026-12-07 is recorded in SPEC O-13.
- Nothing new goes into `data/` except v2 check outputs (equivalence reports, fake-camera logs, recorded check videos of team-member clips), and none of it is committed (C-4, `check:data`).

### 13.4 Milestones

Order: **V0 → V1 → V2 → V3 → V4 → V5.** The design system comes first so the new Set-up, guide and Review screens are built in it once. If time runs out, cut in this order: the review overlay (keep video, timeline and list), the set-up body outline (keep the messages), then V4; and draw the guide's illustrations as simple diagrams rather than drop the guide. The safety, privacy and equivalence checks are never cut. Every milestone keeps CI green as in §8.

#### V0 — Baseline and guardrails (done)

**Scope:** SPEC v0.4 and this plan reviewed by the owner; O-13 to O-16 decided (2026-12-07). Golden results for the synthetic fixtures (attempts, counts, cues per attempt) generated at the `config-1.0.0-frozen` tag and committed under `fixtures/golden/`, with a Vitest test that the current core matches them (runs in CI). `npm run equivalence` (`scripts/equivalence.mjs`): replays the allowed traces (§13.3) with the tag's core (from a worktree) and the current core, and writes a table of differences (E-V1). v2 baseline logs go to `data/v2-baseline/`.

**Exit:** the golden test and `npm run equivalence` pass on unchanged code (zero differences).

#### V1 — Design system and shell (done)

**Scope:** R-V1, R-V2, R-V9 for existing screens. Tokens, app shell, step indicator, every existing screen restyled, set view laid out for distance, keyboard and focus, CSP.

**Exit:** AC 38 on existing screens; owner approves screenshots.

**Checks:**
- Playwright with `@axe-core/playwright` (new dev dependency, pinned) on every phase through the fake camera: no contrast or keyboard violations; the disclaimer visible.
- Playwright screenshots of each phase at 1280×720 and 1920×1080, saved as artifacts for the owner's review (not compared pixel for pixel).
- Size check of counter and cue text at 1280×720.
- `test/patientText.test.ts` still passes, and covers any new text.
- All existing Vitest and Playwright tests pass with updated selectors only; no behaviour change.

#### V2 — Hands-free set-up and set-up guide (done)

Follows SPEC O-13 (whole-body joints) and O-16 (no movement-logic fixes).

**Scope:** R-V3, R-V4, R-V5, R-V11. Whole-body framing and its definition, Set-up screen, set-up guide, auto start and resume in `SetRunner`, buttons removed, Escape ends the set.

**Exit:** AC 30, 31, 32, 37 and 40.

**Checks:**
- Unit: framing does not pass with the head or the feet (the knees for shoulder raise) out of the picture, and shoulder raise passes with the ankles out, and the required joints visible; passes with the far leg hidden by the near one but inside the frame; names the missing part; the same check before resume.
- Session and component: a trace reaches the set with no input; no Start or Resume button; leaving before the set returns to set-up; auto resume keeps completed repetitions and discards the attempt (re-run of the AC 16–18 tests and the randomized no-cue test).
- `npm run equivalence` on all allowed traces: every difference listed with its cause; any difference not caused by the start or resume frame blocks the milestone.
- Playwright: a development clip through the fake camera (`.y4m` from `extract`) reaches the active phase with no click; a clip cut so the feet leave the picture stays in set-up.
- Disclose which development takes start later (or not at all) under the whole-body rule, with times.
- Set-up guide: component test that each exercise and side shows its guide before the camera starts, that it opens again from set-up, and that a set starts with the guide never opened (AC 40); the guide's text passes the patient-text check; the owner checks the illustrations against `docs/recording-protocol.md` §2.

#### V3 — Recording and timestamped review (done)

Follows SPEC O-15 (memory only, optional download).

**Scope:** R-V6, R-V7, R-V8. Record choice, `VideoRecorder`, recording indicator, log v3 and its consumers, Review screen, download and delete, leave warnings.

**Exit:** AC 33–36; E-V3 within limits.

**Checks:**
- Unit: video-time mapping; log v3 schema, generated JSON Schema, invariants unchanged; v2 logs still validate. pytest: `validate_logs.py` and `score.py` accept v3 logs.
- Component: recording off by default; with it off, no `MediaRecorder` is constructed (spy); timeline built from a fixture log places every cue, repetition and tracking-loss span, and none of the advice markers falls in a tracking-loss span.
- Playwright on the build, fake camera, development clip:
  - recording on: indicator visible from countdown to end; Review plays; markers equal the log's events;
  - alignment: a clip with a frame number coded in a corner block; at each cue marker, the review's frame and the frame the app processed at `shownAt` differ by 3 frames or fewer (100 ms at 30 fps);
  - network: from the first frame to the end of the review, no request at all; before that, only same-origin static files;
  - reload or delete: the object URL no longer loads;
  - download: the file plays in Chromium, and its duration matches the set's within 1 s.
- E-V3: median cue delay (onset to shown) on the same clip with recording on and off; recording on adds no more than 30 ms to the median and the framing frame-rate check still passes. Reported in the V3 status, not as an AC 21 result.

#### V4 — Spoken cues (done)

Chosen by the owner (SPEC V2-3).

**Scope:** R-V10. Speak choice on the exercise list, `Speaker`, on-device voice selection, `spokenAt` in the log (v3, with V3's schema change; if V3 is cut, V4 makes the v3 change itself).

**Exit:** AC 39.

**Checks:**
- Unit and component, with a fake `speechSynthesis`: off by default; each shown cue, repetition and phase prompt speaks once with the registry text; a newer message cancels the older one; on `trackingLost` or a cleared cue the speech is cancelled in the same frame; the randomized no-cue-on-unreliable-frame test extended to assert that no advice or positive cue is spoken on an unreliable frame (R-S1); with only network voices, the choice is disabled and says why; `spokenAt` is logged and the log validates.
- `test/patientText.test.ts` covers the new spoken prompts.
- Playwright, fake camera with a stubbed `speechSynthesis` (headless Chromium has no voices): the spoken sequence for a development clip matches the log's shown cues and repetitions in order.
- Real voices and audible delay are not checked automatically. The optional V5 owner run checks them; if it is skipped, the README says spoken cues were checked only with a stubbed voice.

#### V5 — Release (done)

**Scope:** README for v2 (hands-free set-up, recording and review, privacy note on video), v2 note in `docs/evaluation-report.md` (E-V4; `check_report.py` still passes), AGENTS.md and this plan updated, `npm run equivalence` final run, clean-clone check as in M5.

**Exit:** CI green; owner sign-off. **Optional, if time allows:** the owner runs one set per exercise on the laptop webcam to see hands-free start, spoken cues and review live, keeping nothing for evaluation. If skipped, the README and the report's v2 note say the v2 features were checked only through the fake camera.

**Alignment check (owner, 2026-12-08, from V3):** in the owner run, record at least one set per exercise and check AC 34's video alignment on the real webcam: at each cue and repetition in Review, the video should show the moment the app showed it, within 3 frames (100 ms). A recorded webcam set has no frame code, so the owner judges it by eye (for example the counter changing in a screen recording, or the movement at a held repetition) and the agent compares the session log's `recording.startT` against the video if the owner keeps a screen recording. If it is off by more than 100 ms, `RECORDING_START_OFFSET_MS` (80 ms, `src/pose/videoRecorder.ts`) is re-measured or replaced before release; the result goes in the V5 status. This part of the owner run is not optional.

### 13.5 Acceptance-criteria verification (v2)

| AC | How it is checked |
|---|---|
| 30 | U: session reaches active with no input. C: no Start button. E: fake-camera clip reaches active with no click. |
| 31 | U: framing with head or feet (knees for shoulder raise) out and required joints in; shoulder raise passes with the ankles out. E: clip with the feet cut. |
| 32 | U: auto resume keeps repetitions, discards the attempt. C: no Resume button. E: replayed dropout resumes with no click. |
| 33 | C: off by default; no `MediaRecorder` when off. |
| 34 | C: timeline from a fixture log. E: markers and frame-coded alignment. |
| 35 | E: request log during set and review; reload and delete. D: code review against the CSP and C-2. |
| 36 | E: download plays and matches duration. U/S: log v3 validates (`validate_logs.py`). |
| 37 | U: golden synthetic results in CI. S: `npm run equivalence` on the allowed traces. |
| 38 | E: axe on every phase; text size check. C: disclaimer in every phase, including Set up and Review. |
| 39 | U/C: fake `speechSynthesis`: off by default, speaks shown cues and counts, cancels on tracking loss, nothing advice spoken on unreliable frames, no on-device voice disables the choice. E: stubbed voice sequence matches the log. M (optional): real voice in the V5 owner run. |
| 40 | C: guide per exercise before the camera, reopened from set-up, never blocks. D: illustrations against the recording protocol. |

### 13.6 Candidate extra features (SPEC V2-3, was O-14)

The owner chose 1 and 2 on 2026-12-07 (V4 and V2). 3–5 are not in v2. None needs new recordings. In order of value for a patient alone at a laptop, given the time:

| # | Feature | Why it helps | Cost | Notes |
|---|---|---|---|---|
| 1 | **Spoken cues and counts** (optional) — chosen | The patient is 2–3 m away and looking at their own body, not the screen. | S–M | Changes SPEC C-6. Web Speech API with on-device voices only (`localService: true`); some Chrome voices are network voices and would send cue text off the device. Same rule IDs and gate: nothing is spoken while tracking is unreliable. Spoken delay is logged but not an AC 21 result. |
| 2 | **Set-up guide per exercise** — chosen | Most v1 failures were set-up: backlit knee takes, shoulder takes framed without feet, head leaving the picture on sit-to-stand. | S | An illustration of camera height, distance and angle, and a short checklist ("no bright window behind you"). Advice only: it never blocks a set, so it adds no threshold. |
| 3 | **Remember my choices** | Fewer clicks each time. | S | Exercise, side, record and voice choices in `localStorage`; no results or personal data, so C-7 still holds. |
| 4 | **Session plan** | One start for a whole routine, e.g. left knee then right knee, with a rest timer and hands-free moves between sets. | M | One session log per set as now; a combined summary at the end. |
| 5 | **Printable summary** | Something to show the therapist. | S | Print stylesheet ("Save as PDF"); same wording rules and disclaimer. |

Not recommended for v2: gesture controls (new detection logic with no data to check false triggers), history across sessions (C-7, privacy), and fixes to the movement logic (SPEC G-2, O-16).

### 13.7 Decisions that are expensive to change (v2)

| Decision | What depends on it | Settle by |
|---|---|---|
| Whole-body joint list per exercise (O-13) | AC 31, the equivalence differences | Decided 2026-12-07 |
| Session log v3 `recording` block | Review, `validate_logs.py` | Before V3 |
| Video kept in memory only (O-15) | Privacy statement, README | Decided 2026-12-07 |
| Movement logic frozen (G-2, O-16) | Whether v1's report describes v2 | Decided 2026-12-07 |

## 14. Version 3 plan (2026-12-08)

For SPEC §9. Nothing here changes sections 1–13; where v3 changes a v1 or v2 design point, this section says so. The owner accepted SPEC O-17 to O-23 on 2026-12-08 (W0).

### 14.1 What changes and what stays

| Area | v3 change | Where |
|---|---|---|
| Built-in movement logic (engines, rules, cue text, cue gate, per-frame gate, calibration, framing) | **None** (SPEC G-5). The golden test and `npm run equivalence` guard it, with the five accepted V2 differences only. | `src/core/exercises/{kneeExtension,sitToStand,shoulderRaise}.ts`, `rules`, `reliability.ts`, `calibration.ts`, `framing.ts` untouched apart from widening types |
| Exercise types | `Exercise.id` widens from `BuiltExerciseId` to `BuiltExerciseId \| 'custom'`; `SetSession` runs a custom exercise as it runs any `Exercise`. Framing takes the whole-body parts from the exercise instead of a per-exercise table (the built-ins return their O-13 parts, unchanged). | `src/core/types.ts`, `src/core/exercises/exercise.ts`, `src/core/framing.ts` (signature only) |
| Custom exercises | New: measures, generator (trace → definition), generic engine, definition schema. Pure, in `src/core/` like the built-ins. | `src/core/custom/` (`measures.ts`, `generator.ts`, `definition.ts`, `config.ts`), `src/core/exercises/custom.ts` |
| Rule registry | New rule IDs `CU-RANGE-LOW` (`insufficient_range`), `CU-HOLD-BREAK` (`hold_break`), `CU-TOO-FAST` (`too_fast`), `CU-TOO-SLOW` (`too_slow`), all `advice`, and `CU-RANGE-GOOD` (`positive`), with `exercise: 'custom'`. No ID renamed or removed; no new issue category. | `src/core/rules/registry.ts`, `npm run gen:schemas` (`rules.json`) |
| Config | `targets.json` **unchanged** (schema 4, `1.0.0-frozen`; `npm run freeze` keeps passing). New `public/config/custom.json` (schema 1, `0.1-dev`) for the generator and custom cue dwell times, fetched with `cache: 'no-store'` like `targets.json` (O-19). | `public/config/custom.json`, `src/core/custom/config.ts` |
| Session log | v4: optional `routine: { name, index, count }`; `exercise` may be `'custom'`, and then `custom: { definition, hash, configHash }` is required. v2 and v3 still validate. No field removed or renamed. | `src/core/log`, `eval/coach_eval`, `npm run gen:schemas` |
| Pose trace | None. A clip's trace is the same format, built in memory. | |
| Video files | New `VideoFileSource`: the frame-stepping and gap checks from `scripts/extract/page.ts`, moved into `src/pose/videoFile.ts` and used by both `extract` and the Create page, so the app and the evaluation read video the same way. | `src/pose/videoFile.ts`, `scripts/extract/page.ts` |
| Storage | New `src/app/storage/`: versioned `localStorage` keys `amc.routines.v1` and `amc.customExercises.v1`, each a zod-checked list; nothing else stored (O-18, R-W9). | `src/app/storage/` |
| Navigation | New hash router, no dependency (§14.3). The phase machine stays, and runs inside the run pages. | `src/app/router.ts`, `src/app/App.tsx` |
| UI | Application shell with a sidebar, Home, routine and exercise pages, routine builder, Create from video, result page, Saved on this computer, Not found. Set flow screens reused as they are. | `src/app/pages/`, `src/app/components/` |

### 14.2 Pages and ready-made routines

**Routes** (hash, so any static host and subpath works, O-12):

| Route | Page |
|---|---|
| `#/` | Home (R-W2) |
| `#/routines`, `#/routines/:id`, `#/routines/new`, `#/routines/:id/edit` | All routines, a routine's details, the builder |
| `#/exercises`, `#/exercises/:id`, `#/exercises/:id/edit` | All exercises, an exercise's details (built-in ids, or `custom-<uuid>`), custom exercise edit |
| `#/create` | Create from video, then its result in the same page (the clip is never in the URL) |
| `#/run/exercise/:id?side=…`, `#/run/routine/:id` | The set flow (navigation hidden). A reload here goes to the details page (AC 41), after the v2 warning when a video exists. |
| `#/settings`, `#/saved`, `#/research` | Therapist settings (as M4), Saved on this computer, trace replay (as v1, extended to custom exercises and to creating from a trace) |
| anything else | Not found, with a link to Home |

**Ready-made routines** (in code, `src/app/library/readyMade.ts`, so the patient-text check reads them; reps from `targets.json`):

| Name | Sets | Rest |
|---|---|---|
| Seated knees | knee extension left, knee extension right | 30 s |
| Knees and standing | knee extension left, knee extension right, sit-to-stand | 60 s |
| Shoulders | shoulder raise left, shoulder raise right | 30 s |
| All three exercises | knee extension left and right, sit-to-stand, shoulder raise left and right | 60 s |

No routine repeats an exercise, so none suggests doing more than a single set of each (R-S2). Duration on cards is a display estimate (reps × a nominal seconds-per-repetition per exercise in the same module, plus rests and about 30 s of set-up per set), labelled "about".

### 14.3 Design notes

**Shell (R-W1).** A left sidebar (about 232 px) with the app name and the navigation, the disclaimer strip across the top of the main area, and the page below. Cards in a responsive grid (3 across at 1280 px). The step indicator shows only on run pages, where the sidebar hides. Tokens from `global.css`; any new colour, size or radius becomes a token first. Focus moves to the page heading on every route change, and the document title follows the page, so screen readers announce the change. `e2e/design.spec.ts` extends to every route in both schemes.

**Router.** `src/app/router.ts`: parses `location.hash` into a typed route, listens to `hashchange`, and offers `navigate(route)` and `<Link>`. About 100 lines, unit-tested; no `react-router` (one fewer dependency, and nothing a static host has to rewrite).

**Routine runner (R-W4).** A routine reducer above the existing phase machine: `details → set(i) → rest(i) → set(i+1) … → routineSummary`, with `skip` and `end`. Each set is the v2 flow, started with the routine's record and speak choices. The camera stream and the pose engine stay open between sets, so there is no second permission prompt or model load; during the rest no frames are processed. "Same set-up" means the same exercise camera view and, for a side view, the same side towards the camera; shoulder raise left then right is the same set-up. When it differs, the rest ends on the next set's guide (R-V11) with a Continue button. Rest uses the browser clock (it is outside the core and logs nothing). Recording: each set's video stays in memory until the patient leaves the routine summary, which offers Review for each set; a routine stops recording (with a message) once its videos total 30 minutes, an app limit like v2's 10 minutes per set, not a movement threshold. Spoken prompts for rest and the next set ("Rest. Next: sit-to-stand.") go through `CueSpeaker` and the patient-text check.

**Storage (R-W9).** `src/app/storage/` reads each key once at start, checks it with its zod schema item by item, and keeps bad items as errors to show (never dropped or repaired). Writes are whole-list replacements. A test asserts that nothing else in `src/` touches `localStorage`, `sessionStorage`, IndexedDB, OPFS or Cache Storage (extends the v2 video rule).

**Measures (R-W7, O-20).** Image-plane angles in degrees, from image landmarks with the picture's aspect ratio applied, as the built-ins compute theirs (`src/core/geometry.ts`):

| Measure | Landmarks (per side) | 0° means |
|---|---|---|
| `elbowFlexion` | shoulder, elbow, wrist | arm straight |
| `kneeFlexion` | hip, knee, ankle | leg straight |
| `hipFlexion` | shoulder, hip, knee | trunk and thigh in line |
| `armElevation` | the trunk midline and the shoulder–elbow line | arm at the side (as `shoulderElevation`) |

A measure is null on a frame where any of its landmarks fails the gate's visibility or margin, using `targets.json`'s tracking settings. Smoothing is `targets.json`'s EMA.

**Generator (R-W6).** Pure: `generate(trace, customConfig, trackingConfig) → { ok: definition, evidence } | { refused: reason }`.

1. Refuse at once if the clip is longer than `clip.maxSeconds`, or if a pose is found on fewer than `clip.minReliableShare` of frames ("We couldn't see a person in most of the video").
2. For each of the eight candidates (four measures × two sides), build the smoothed series. Skip a candidate reliable on less than `clip.minReliableShare` of frames, or whose range (5th to 95th percentile) is under `clip.minRangeDeg`.
3. Rest is the level the series holds at the clip's start (the median of the first still stretch, or of the series' lower or upper 10%, whichever the start is nearer); the far level is the other end. Normalize to 0 at rest and 1 at the far level, and cut repetitions with hysteresis: a repetition starts above `segment.startFrac` and ends back below `segment.returnFrac`, and lasts between `segment.minRepMs` and `segment.maxRepMs`.
4. Score each candidate by repetitions found × range × regularity (1 − the coefficient of variation of repetition length); on a near tie (within `segment.tieFrac`), prefer the side with higher mean visibility, which is the side nearer the camera in a side view. Refuse if the best has fewer than `clip.minReps` repetitions ("We found fewer than 3 repetitions of one movement").
5. Derive: `restDeg`; `targetDeg` = the median repetition peak; `toleranceDeg` = max(`derive.minToleranceDeg`, `derive.toleranceFrac` × range); `startDeg` and `returnDeg` from the same fractions as step 3; `holdSeconds` = the median time each peak stays within tolerance, rounded down to 0.5 s, if at least `derive.holdMinMs`, else 0; `tempoMs` = the median repetition length × (1 ∓ `derive.tempoMargin`); `graceMs` from `derive.graceMs` (as knee extension's, against brief landmark glitches); `reps` = `derive.defaultReps`; `dwellMs` from `cues.dwellMs`.
6. View: front when shoulder width ÷ trunk length ≥ `view.frontRatio`, side when ≤ `view.sideRatio`, else angled; side views get the framing side check. Framing parts: head, shoulders, hips, knees and ankles, each kept if inside the picture margin on at least `framing.minShare` of frames in repetitions; the measure's own joints always.
7. `evidence` (series, repetitions, peaks) feeds the result page's chart and timeline and is never stored.

The self-check on the result page runs the custom engine alone over the clip's frames, from the first reliable frame at rest, with the per-frame gate but no framing, calibration or countdown (a clip need not start with a still hold), and shows "counted N of the M found". A difference is shown, not hidden.

**Custom engine (R-W7).** `src/core/exercises/custom.ts` implements `Exercise` from a definition. Direction comes from the sign of `targetDeg − restDeg`, so push-ups (straight to bent) and knee extensions (bent to straight) use the same code. Attempt: starts past `startDeg`, ends back past `returnDeg`; counted on reaching `targetDeg` within `toleranceDeg` (and, with a hold, holding it for `holdSeconds`, the hold timer as in knee extension); one count per attempt. Issues: `insufficient_range` when an attempt ends without reaching the target zone; `hold_break` when a hold is left early; `too_fast` or `too_slow` when a repetition's length is outside `tempoMs`. Calibration: one stage, a still hold at the start position (`calibration.durationMs` and `maxMotion` from `targets.json`), the baseline logged as `restDeg`. `recalibrateOnResume` false; `finalAttemptOpen` true until the angle returns, as shoulder raise, so the last peak is recorded. Required joints: the measure's three landmarks plus both shoulders and hips. Defined in `docs/definitions.md` ("Custom exercises (v3, draft)", written at W0), settled before W3's code.

**Definition schema (R-W8).** `{ schemaVersion: 1, id, name, createdAt, source: { generatorVersion, configHash, clipSeconds, repsFound, repsCounted }, measure, side, view, framingParts, restDeg, targetDeg, toleranceDeg, startDeg, returnDeg, holdSeconds, tempoMs: [min, max], graceMs, reps, dwellMs }`, with ranges and cross-field rules (start between rest and target, return between rest and start, tolerance under half the range, tempo min < max) in zod; the edit form is generated from it as M4's form is from the config schema. Its hash is the canonical-JSON hash used for configs.

**`custom.json`** (schema 1): `clip { maxSeconds, fit, minReliableShare, minReps, minRangeDeg }`, `segment { startFrac, returnFrac, minRepMs, maxRepMs, tieFrac }`, `derive { toleranceFrac, minToleranceDeg, holdMinMs, tempoMargin, graceMs, defaultReps }`, `view { frontRatio, sideRatio }`, `framing { minShare }`, `cues { dwellMs }` for the five CU rules. Starting values are set from the synthetic fixtures in W3 and checked on the development takes in W5 (development split only).

**Create page (R-W6, R-W12).** A file input (and drop zone) reads the file into an object URL; the duration is checked from metadata before any processing. `VideoFileSource` decodes it frame by frame at `clip.fit`, running `createPoseEngine` (GPU, falling back to CPU), and yields trace frames; progress shows the share of media time done, and Cancel stops it and drops everything. Processing yields to the page between frames, so the page stays responsive. The result page plays the clip from the same object URL with the overlay drawn from the in-memory trace, as Review does. Save writes only the definition; Save, Discard, leaving the route or reloading revokes the URL and drops the trace.

**Synthetic fixtures (E-W2).** `fixtures/synthetic/customTrace.ts`: a 2D stick figure posed from joint angles over time (side, front or angled views, either side nearer), producing 33 image and world landmarks with visibility, so any movement can be scripted: push-ups and squats from the side, a biceps curl from the side, a front arm raise, a standing leg raise, plus holds, partial repetitions, irregular pace, dropouts, low visibility, and clips with no repeated movement or two movements at once. Noise from the existing generators' model. No person is involved.

**Synthetic videos (E-W4).** `scripts/lib/test-video.mjs` already writes person-free grey videos; W4 adds an over-long one and a short one in each container. A video with a person exists only in `data/` (E-W3).

### 14.4 Milestones

Order: **W0 → W1 → W2 → W3 → W4 → W5 → W6.** W3 (the core) can start in parallel with W2, since it touches no page. No milestone needs a person in front of a camera (SPEC G-4). If time runs out, cut in this order: the chart and overlay on the result page (keep the words and the list of repetitions), routine export and import, copy for the other side, spoken rest prompts, card duration estimates. The safety, privacy, labelling, refusal and equivalence checks are never cut. Every milestone keeps CI green as in §8.

#### W0 — Baseline and decisions (done)

**Scope:** the owner reviews SPEC v0.5 §9 and this section and confirms or changes O-17 to O-23. The golden test and `npm run equivalence` run on `main` as it is (the five accepted differences, none other) and the report is kept in `data/v3-baseline/`. `docs/definitions.md` gets a "Custom exercises (v3)" section draft for the owner with the generator and engine definitions above.

**Exit:** owner confirmation; baseline recorded.

#### W1 — Shell, navigation and Home

**Scope:** R-W1, R-W2 (built-in exercises and the ready-made routines' cards; a routine's Start works from W2), router, sidebar, pages for exercises, settings, research and Not found; the v2 set flow on the run route. No change in `src/core/`.

**Exit:** AC 41 and 42 for built-in exercises; owner approves screenshots.

**Checks:**
- Unit: router parse and build for every route, unknown routes, encoded ids; title per route.
- Component: Home order (AC 42); every page shows the disclaimer; focus moves to the heading on navigation; a run started from a details page returns there.
- Playwright on the build: navigation by sidebar and by typed hash; Back and Forward; reload on each page; the subpath build; axe on every route in light and dark; keyboard-only from Home to a set's set-up and back; screenshots of every page at 1280×720 and 1920×1080; the existing 28 tests pass with selector changes only.
- `npm run equivalence` and `gen:golden --check` unchanged.

#### W2 — Routines

**Scope:** R-W3, R-W4, R-W5, R-W9 for routines, log v4's `routine` block (schema, `gen:schemas`, invariants and the Python mirror), Saved on this computer (routines), spoken rest prompts.

**Exit:** AC 43, 44, 45; AC 50 and 52 for routines.

**Checks:**
- Unit: routine schema (1–12 sets, rest values, missing custom exercise); runner reducer (sets in order, rest, skip, end, same or changed set-up); storage with valid, corrupt and wrong-version data; log v4 with and without `routine`, v2 and v3 still valid; pytest on v4 logs.
- Component (camera-like source playing synthetic traces, fake timers, fake `MediaRecorder` and `speechSynthesis`): a whole "Knees and standing" run with rests skipped and timed, the guide shown before sit-to-stand and before the right knee, no guide between left and right shoulder; three valid logs with routine blocks; targets changed in Therapist settings change the routine's counts (AC 43); recording per set and Review from the routine summary; rest prompts spoken, none during a set's tracking loss.
- Playwright: builder create, reorder, duplicate a ready-made routine, reload persists, export then import identical, an invalid file named and nothing changed; axe on builder and details; `localStorage` holds only the routines key.
- `test/patientText.test.ts` reads the ready-made routines, the builder, rest and summary text.

#### W3 — Custom-exercise core

**Scope:** R-W7, R-W8 (schemas and engine), R-W10 `custom` block, `custom.json`, measures, generator, engine, CU rules, the synthetic stick-figure generator, `docs/definitions.md` "Custom exercises (v3)". No page yet.

**Exit:** AC 48, 52 and 53 by unit tests; E-W2 passes.

**Checks:**
- Generator on synthetic traces: picks the scripted measure and side for each movement and view (push-up side view: `elbowFlexion` on the near side; squat: `kneeFlexion`; curl: `elbowFlexion`; front raise: `armElevation`; leg raise: `hipFlexion`); finds the repetitions exactly; target within `toleranceDeg` of the scripted peak; detects a scripted hold and no hold where there is none; refuses each refusal case with its reason (AC 47).
- Engine: counts scripted repetitions exactly in both directions; a partial movement and a hold broken early do not count; each CU cue fires on its condition and not otherwise; tracking loss keeps counts and discards the attempt; the randomized no-cue-on-unreliable-frame test over custom traces; the final attempt closes when the angle returns.
- Round trip: generate, then replay the same synthetic clip through `SetSession` with framing and calibration: the count equals the repetitions found.
- Definition and `custom.json` schemas: ranges, cross-field rules, unknown versions refused, hash stable; a missing or invalid `custom.json` blocks custom exercises only.
- Log v4 `custom` block; TypeScript and Python invariants agree on custom logs; `gen:schemas` no drift.
- Golden test unchanged and `npm run equivalence` the same five differences only (G-5).

#### W4 — Create from video, and custom exercises in the app

**Scope:** R-W6, R-W8 (edit, copy for the other side, delete), R-W9 (custom), R-W11, R-W12. `VideoFileSource` shared with `extract`; Create page with progress, Cancel and refusals; result page with clip, overlay, timeline, chart, words and self-check; Save; custom exercises on Home, their details, the builder, the research replay and the run route; generic set-up guide; the "Made from your video" label everywhere it is required.

**Exit:** AC 46, 47, 49, 51 and 54.

**Checks:**
- `extract`'s existing Playwright tests pass unchanged on the shared `VideoFileSource` (frame accuracy, gaps, both containers), and a trace re-extracted from the grey test video is byte-identical to before.
- Component (fake pose engine yielding a synthetic push-up per decoded frame): progress, Cancel, result in words, chart and timeline from the evidence, self-check count, Save adds to Home and the builder, edit within ranges and an out-of-range value refused at its field, copy for the other side, delete with a routine that uses it showing the missing set; a custom set run hands-free with recording and Review and spoken cues (AC 49) with the label on every screen (AC 54).
- Playwright on the build: the grey video gives "no person" with the real model; the over-long video is refused before processing; Cancel mid-way leaves nothing; Research "create from a pose trace" with a synthetic push-up trace → result → Save → run by replaying the same trace → summary; no request other than same-origin static files during processing and result, and none after (extends `e2e/offsite.spec.ts`); the clip's object URL fails to load after Save, Discard and reload (AC 51); axe on Create, result and a custom exercise's pages; `localStorage` holds only the two keys and no landmark arrays.
- `test/patientText.test.ts` reads the CU cue text, generator messages, result and edit pages and the generic guide.

#### W5 — Development-clip checks and hardening (local)

**Scope:** E-W3 and performance, without new data. `npm run create-check -- <clip>` (new, local only, like `hands-free`): loads a clip through the Create page of the production build in Playwright's Chromium and writes the definition, the evidence summary and the self-check count to `data/v3-checks/` (not committed).

**Exit:** E-W3 results recorded in the W5 progress note; each take where the generator chose an unexpected measure or count explained, and `custom.json` changes (development split only) recorded with their reason.

**Checks:**
- The six development takes: knee extension expected `kneeFlexion` on the chosen side; sit-to-stand `kneeFlexion` or `hipFlexion`; shoulder raise `armElevation` on the chosen side; repetitions found and counted against the labeled count. Not an accuracy result (SPEC E-W3).
- Processing speed (seconds per minute of clip, GPU and CPU) on the build machine, and that the page stays responsive (no task over 200 ms) while processing.
- Replay a custom exercise's set and a built-in set: per-frame time in `SetRunner` within 1 ms of each other, so the frame loop's delay target is not affected.
- `npm run equivalence` again after any shared-code change in W4.

#### W6 — Release

**Scope:** README for v3 (pages, routines, creating an exercise from a video with the privacy note, the "not checked by a therapist" and G-6 statements, what was not checked on camera, §14.7); AGENTS.md (v3 pointers, `custom.json`, storage keys, the new script); a "Version 3 note" in `docs/evaluation-report.md` (E-W5; `check_report.py` still passes); this plan's status; `npm run equivalence` final run; clean-clone check as in V5.

**Exit:** CI green; AC 55; owner sign-off on documents and screenshots. No webcam run (SPEC C-10).

### 14.5 Data rules for v3

- **Allowed:** everything §13.3 allows. Development takes may be loaded into the Create page locally (W5).
- **Not allowed:** anything in `data/eval/test/` or `data/test-frames/` (SPEC G-3), including as a clip for the Create page.
- Check outputs go to `data/v3-baseline/` and `data/v3-checks/`, never committed (C-4, `check:data`).

### 14.6 Acceptance-criteria verification (v3)

**U** unit, **C** component, **E** Playwright on the build, **S** script, **D** document review. No **M**: nothing needs a manual run (SPEC G-4).

| AC | How it is checked |
|---|---|
| 41 | U: routes. E: sidebar and typed hash, Back and Forward, reload, subpath; axe on every route in both schemes; keyboard walk. C: disclaimer on every page. |
| 42 | C: Home order and Start on each card. E: screenshot set. |
| 43 | C: routine counts follow changed targets. U/C: patient-text check on routine text. |
| 44 | U: runner reducer. C: full routine run with rests, guides, skip, end, logs with `routine`. |
| 45 | E: builder, reload, export and import round trip, invalid file. U: routine schema. |
| 46 | C: fake-engine clip to result and Save. E: pose-trace path to result, Save and a replayed set. S: E-W3 (local). |
| 47 | U: each refusal on synthetic traces. E: grey video (no person), over-long video. |
| 48 | U: engine tests and randomized no-cue test on synthetic custom traces. |
| 49 | C: custom set hands-free with recording, Review and spoken cues (fakes as in V3 and V4). |
| 50 | U: storage schemas and corrupt data. E: `localStorage` contents; Delete all. U: no other storage API in `src/`. |
| 51 | E: request log during processing and result; object URL after Save, Discard and reload. D: CSP and C-2 review. |
| 52 | U: log v4 schema and invariants. S: `validate_logs.py` on v2, v3 and v4 logs (pytest). |
| 53 | U: golden test (CI). S: `npm run equivalence`. |
| 54 | C: label on card, details, set screen, summary and Review of a custom exercise. |
| 55 | D: this table and the README's "What has been checked". |

### 14.7 Not checked in v3

Stated in the README at W6:

- A custom exercise run live by a person in front of a camera; push-ups and other floor exercises with the real pose model on any clip (G-4, O-22).
- How well custom exercises count or cue: no labeled data, no scoring (G-6). The development-take checks reuse the clip that made the exercise.
- Clips from other cameras or phones (for example HEVC `.mov`, which Chromium may not decode), people in loose clothing, poor light or partly out of the picture, beyond the refusal rules.
- New spoken prompts with a real voice; long recorded routines on a lower-end computer.

### 14.8 Decisions that are expensive to change (v3)

| Decision | What depends on it | Settle by |
|---|---|---|
| Hash routes and their shapes | Bookmarks, links, tests | W1 |
| Storage keys and routine and definition schemas (v1) | Everything patients have saved; export files | Before W2 and W3 end; later changes need a version and a migration or a clear refusal |
| Measure list and angle conventions for custom exercises (O-20) | Definitions, engine, generator, `docs/definitions.md` | W0 |
| CU rule IDs and categories | Logs, speech, Review | W3 |
| Session log v4 `routine` and `custom` blocks (O-23) | Python tools, replay of custom sets | W2 (`routine`), W3 (`custom`) |
| `custom.json` shape | Generator, definitions' `configHash` | W3 |
| Built-in movement logic frozen (G-5) | Whether v1's report still describes the built-in exercises | Decided 2026-12-08 |
