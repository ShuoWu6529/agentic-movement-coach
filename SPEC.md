# AI Movement Coach for Physical Therapy: Specification

Status: v3 draft (v0.5, 2026-12-08). v1 (draft v0.3) was built and evaluated in M0–M8, and its frozen evaluation (`docs/evaluation-report.md`) stays the evidence for how the app counts and cues the three built-in exercises. v2 (v0.4) was built in V0–V5 without new data and is described in [section 8](#8-version-2); the report's v2 note says what changed. Sections 1–7 describe v1, with v2 and v3 changes marked; [section 9](#9-version-3) holds the v3 scope, requirements and acceptance criteria. Decisions agreed in planning and in the open-decisions review are recorded in [Decided](#decided); v3 proposals waiting for the owner are in [Proposed for v3](#proposed-for-v3-confirm-at-w0); items still open are in [Still open](#still-open). The technical design, milestone order and current build status are in [PLANS.md](PLANS.md).

Reference proof-of-concept study: https://www.nature.com/articles/s41598-026-55431-x
A separate sample POC (https://ashehu.github.io/nabi-movement-coach/) was reviewed for behavioral ideas only. No design, UI or code from it is reused.

## 1. Goal

Build a browser app that gives a patient real-time feedback while they do physical therapy exercises on their own, by tracking their movement with an existing pose-estimation model and comparing it with therapist-defined targets.

This is a small feasibility pilot. It is **not** a clinically validated product, and no result from it may be presented as clinical evidence.

## 2. Target users

| User | Role in v1 |
|---|---|
| **Patient at home** (primary) | Does prescribed exercises alone in front of a laptop or desktop webcam and receives live feedback. |
| **Therapist** (secondary) | Sets per-exercise targets in a config file or simple settings form. Does not use a portal. Also assesses recorded sets for the evaluation. No therapist could be recruited for the pilot (O-4b), so an AI labeler stands in for the evaluation labels only. |
| **Research team** (evaluation) | Records consented test videos, labels them, runs the offline scoring script and writes the report. |

**Problem:** without supervision, patients cannot tell whether their form, range of motion, tempo, repetitions and holds are correct.

## 3. Main user flow

1. **Choose exercise:** the patient picks seated knee extension, sit-to-stand, or shoulder raise.
2. **Start camera:** the browser asks for camera permission; the pose model loads on-device.
3. **Framing check:** the app confirms the body parts required for that exercise are visible and lighting is adequate, and tells the patient how to fix it if not. The set cannot start until the check passes.
4. **Neutral calibration:** the patient holds a resting pose briefly (for sit-to-stand, seated and then standing) so the app records their baseline posture.
5. **Countdown, then set:** the patient performs the prescribed set. The app shows a skeleton overlay, a live rep counter, a hold timer where relevant, and short text cues.
6. **Tracking loss:** if tracking becomes unreliable mid-set, the app pauses, shows a "can't see you well" state, gives no movement advice, and resumes only after tracking recovers.
7. **Summary:** at the end of the set the app shows reps completed, hold durations, best angle (or elevation), and a short list of what went well and what to adjust.
8. **Export (research use):** a timestamped JSON log of the session can be downloaded.

v2 makes steps 3–6 hands-free, adds a whole-body check to step 3, and adds an optional video review after the summary (§8.3). v3 puts this flow inside a browser application with a library of routines and exercises, runs routines of several sets, and adds exercises generated from a video the patient loads (§9.3).

## 4. Requirements

### 4.1 Exercises

| ID | Exercise | Measures | Notes |
|---|---|---|---|
| R-EX1 | Seated knee extension | Knee angle, repetition count, hold duration | Side-view camera. One leg per set; the patient chooses the side. |
| R-EX2 | Sit-to-stand | Completed repetition count, movement tempo (e.g. rise and lower durations) | 45° front-side camera. Chair may partly occlude the legs. |
| R-EX3 | Shoulder raises | Arm elevation angle, sideways trunk lean | Front-facing camera. Optional in the original brief; included in v1 by decision. |

Build order: R-EX1, then R-EX2, then R-EX3. Each must work end to end before the next is started.

### 4.2 Functional requirements

- **R-F1 Pose tracking.** Run an existing pose-estimation model (MediaPipe pose landmarker, "full" variant) in the browser on live camera input, and log the variant and delegate used. There is no fallback to a lighter variant: on a device too slow for "full", the framing check fails on frame rate and no set can start. No custom model training.
- **R-F2 Metrics.** Compute joint angles, repetition counts, hold durations, tempo and trunk lean from landmarks.
- **R-F3 Therapist targets.** Read per-exercise targets from a JSON config: target angle, hold seconds, repetition count, tempo range, and tolerances. A simple in-app settings form edits the same values, and the form and the JSON file stay interchangeable (the form can load and export the JSON). Changing targets changes the feedback without code changes.
- **R-F4 Rule-based feedback.** Generate short text cues from rules comparing metrics with targets. Every cue carries a stable rule ID.
- **R-F5 Skeleton overlay and counters.** Show tracked landmarks over the video, a large repetition counter, and a hold timer.
- **R-F6 Framing check.** Per-exercise required-body-part and lighting checks before a set starts.
- **R-F7 Neutral calibration.** Capture a baseline posture before each set.
- **R-F8 Reliability gating.** When landmark confidence or visibility for required joints is below a threshold, suppress all movement advice and show the "tracking unreliable" state (see 4.3).
- **R-F9 Set summary.** Show a post-set summary as in step 7 of the flow.
- **R-F10 Session log.** Record per-frame timestamps, angles, movement state, tracking confidence, and the rule ID of any cue shown, and offer it as a JSON download. Include a field for an observer note.
- **R-F11 Latency measurement.** Log timestamps sufficient to compute the delay between a movement event and the feedback that responds to it.
- **R-F12 Disclaimer.** Show a persistent notice: experimental, not clinically validated, supports an existing care plan, does not diagnose or prescribe exercise.

### 4.3 Safety and reliability requirements

- **R-S1** The app must never display movement advice while tracking is unreliable.
- **R-S2** The app must not diagnose, prescribe, or suggest changes to the therapist's targets.
- **R-S3** Cues must be neutral and encouraging, not alarming, and must not tell the patient to push through pain.

### 4.4 Evaluation requirements

- **R-E1 Participants.** 2–3 consenting volunteers, several sets of each exercise. Reserve one volunteer for testing only if possible. If fewer volunteers take part, the report states how many and lists it as a limitation (owner, 2026-12-06).
- **R-E2 Data separation.** Keep development recordings and final test recordings in separate sets. Do not tune thresholds on the test set.
- **R-E3 Angle accuracy.** Compare app joint angles with independent reference measurements taken with a goniometer or inclinometer at held poses, or by video goniometry when no instrument is available (O-3) (a few reference points per set, not every frame). The app's own output is never the reference.
- **R-E9 Threshold discipline.** All rule thresholds (tracking confidence, hold tolerance, lean tolerance, tempo bounds, repetition definitions) live in the config, are tuned on development recordings only, and are frozen and versioned before the test set is scored.
- **R-E4 Count accuracy.** Compare repetition counts with manual counts.
- **R-E5 Feedback quality.** Compare the app's feedback with a physical therapist's assessment of the same sets; compute precision and recall per attempt. An attempt is one movement cycle, whether or not it counts as a repetition (`docs/definitions.md`). The therapist labels which issues (e.g. insufficient range, trunk lean, too fast) occurred in each attempt; a true positive is an app cue matching a therapist-labeled issue in that attempt. When no therapist is available (O-4b), an AI labeler applies the written labeling guide (`docs/recording-protocol.md` §6) in place of the therapist's assessment, a second independent AI labeling pass estimates how consistent those labels are, and the report states both. Precision and recall then measure agreement with the guide, not with clinical judgement.
- **R-E6 Robustness.** Test at least two camera positions for sit-to-stand and for shoulder raise, and knee extension at its standard side view only, all in one lighting condition: the room's normal lighting. Reduced from two lighting conditions by the owner on 2026-12-06, and from two knee-extension camera positions by the owner on 2026-12-07 (at the turned alternate position the pose model mistook one leg for the other, and the set never started). The report lists the single lighting condition and the single knee-extension position as limitations. The framing check's handling of a dim room is still tested (AC 19).
- **R-E7 Failure reporting.** Report errors, incorrect feedback, and tracking failures, including those that did not meet the targets.
- **R-E8 Scoring tool.** An offline script computes angle error, count accuracy, feedback precision and recall, and feedback delay from labeled videos and session logs.

### 4.5 Prototype targets (project goals, not clinical standards)

| Metric | Target |
|---|---|
| Mean joint-angle error | 5° or less |
| Repetition counts exactly correct | at least 95% of test sets |
| Feedback precision | at least 90% |
| Feedback recall | at least 85% |

### 4.6 Deliverables

1. Working demo.
2. Source code.
3. Consented, labeled test videos.
4. A short evaluation report covering results, errors, and limitations.

## 5. Constraints

- **C-1 Platform:** browser web app (React + Vite, TypeScript) that runs on a laptop or desktop computer with a webcam. Phones and tablets are not supported in v1 (owner decision, 2026-11-27). No native app. The offline scoring script is written in Python.
- **C-2 Privacy:** pose estimation runs on-device. Live camera video is not uploaded. No accounts and no backend in v1. v2: video is recorded only when the patient turns recording on, is kept in the browser's memory, and leaves it only as a file the patient chooses to download (R-V6). v3: a video the patient loads to create an exercise is read from their computer into the browser's memory, processed there and dropped; it is never sent anywhere or stored (R-W12). "Upload" in v3 means loading a file into the page, never sending it to a server.
- **C-3 Model:** use an existing pose-estimation model; no training or fine-tuning.
- **C-4 Consent and data handling:** recordings are made only with informed, documented consent. Stored videos and labels stay access-controlled and are shared only as the consent allows.
- **C-5 Scope of claims:** results demonstrate feasibility only. The report must state that the sample is small and not clinically valid.
- **C-6 Text feedback only:** no spoken cues in v1. v2 adds optional spoken cues, off by default, with on-device voices only (R-V10).
- **C-7 Single user, single session:** no multi-person tracking, no cross-session history. v3: routines and custom-exercise definitions the patient creates are kept in the browser's storage on that computer (R-W9). They are settings, not history: no results, logs, video, pictures or landmarks are kept between visits.
- **C-8 Originality:** no design, UI or code is copied from the sample POC.
- **C-9 No new data for v2:** v2 records no new volunteer takes and runs no new scored evaluation (owner, 2026-12-07). It is checked on the existing development takes, the team's own live traces and logs, and synthetic traces (§8.4).
- **C-10 No manual testing for v3:** v3 needs no volunteers, no new camera takes and no owner webcam run for any milestone or acceptance criterion (owner, 2026-12-08). Every v3 criterion is checked by automated tests, scripts on existing allowed data, or a review of screenshots and documents (G-4).

## 6. Out of scope for v1

v2 keeps everything below out of scope, except that it adds a replay of the patient's own recorded set (§8.2, R-V7) and optional spoken cues (R-V10). That replay is not a labeling or reporting interface.

v3 adds two exceptions: exercises other than the three listed, generated from a video the patient loads (R-W6–R-W8), and so a form of learning targets from a demonstration, here the patient's own video, not a therapist's. Custom exercises are not evaluated (G-6). Everything else below stays out of scope, including accounts, a backend, history and progress charts.

- Patient or therapist accounts, a therapist portal, or any backend or database.
- Learning targets from a therapist's demonstration.
- Spoken or audio feedback.
- A full in-app recording, labeling, or reporting interface (only a minimal observer-note field in the export).
- Native iOS or Android apps, and running the web app on phones or tablets.
- Multi-session history, progress charts, or reminders.
- Exercises other than the three listed.
- Any diagnosis, prescription, clinical claims, or regulatory submission.
- Multi-camera or depth-sensor setups.

## 7. Acceptance criteria

Each criterion is checked by observing the running app, the exported data, or the evaluation outputs. "Test set" means the held-out recordings from R-E2.

### Session flow and interface

1. Opening the app shows the three exercises (seated knee extension, sit-to-stand, shoulder raise), and selecting one leads to the camera permission request.
2. If camera permission is denied, the app shows a message that says access was denied and how to allow it, and no set can be started.
3. With the required body parts out of frame, the app shows a message naming what to fix, and the "start set" action is disabled. After the patient moves into a valid position, the message clears and the action is enabled. (v2: there is no button; the set starts by itself once framing passes, AC 30.)
4. After the framing check passes, the app shows a calibration prompt, then a visible countdown, then begins the set. A set cannot start before calibration completes.
5. During a set, the video shows a skeleton overlay on the patient and a repetition counter that increases by one each time a repetition is completed.
6. At the end of a set, a summary shows repetitions completed, best angle (or elevation), and at least one "went well" or "adjust" note.
7. A disclaimer stating the app is experimental and not clinically validated is visible on every screen from exercise selection through the summary.

### Exercise behavior

8. **Knee extension:** while the patient extends the knee, the displayed knee angle updates continuously. Holding the target angle for the configured number of seconds starts and counts down a hold timer, and the repetition counter increments when the hold completes.
9. **Knee extension:** extending the knee less than the configured target produces a cue with a rule ID indicating insufficient range, and no such cue appears when the target is reached.
10. **Sit-to-stand:** each full sit, stand, and sit-down cycle increments the repetition counter by exactly one; a partial rise that does not reach standing does not increment it.
11. **Sit-to-stand:** the summary reports a tempo value for the set (e.g. average rise and lower time), and a cue appears when tempo is outside the configured range.
12. **Shoulder raise:** the displayed arm elevation angle updates continuously, and raising the arm to the configured target counts one repetition.
13. **Shoulder raise:** leaning the trunk sideways beyond the configured tolerance produces a lean cue with a rule ID, and no lean cue appears when the trunk stays within tolerance.

### Therapist targets

14. Changing the target angle, hold seconds, repetition count, or tempo range, either by editing the JSON config and reloading or by editing the values in the settings form, changes the corresponding behavior (counter total, hold duration, or when cues fire) without any code change. A config exported from the form loads back into the app with the same values.
15. If the config file is missing or invalid, or the form holds an out-of-range value, the app shows a clear error naming the problem and does not start a set with guessed values.

### Reliability gating

16. Covering the camera, or moving a required joint out of view during a set, causes the app within 1 second to pause the set and show a "can't see you well" message, and no movement cue is displayed while the message is shown.
17. When the required joints become visible again, the app prompts the patient to resume, and the set continues or restarts as designed, without counting repetitions made while tracking was lost. (v2: the set resumes by itself, AC 32.)
18. In every exported session log, no entry with tracking marked unreliable has a movement-advice rule ID attached.
19. In a deliberately dim or low-contrast setup, the framing check either passes with confident tracking or shows a lighting message; it never starts a set with unreliable tracking.

### Logging and export

20. Downloading the session log produces a JSON file containing, for each frame, a timestamp, the computed angle(s), the movement state, tracking confidence, and the rule ID of any cue shown, plus an observer-note field.
21. From a session log, a feedback delay can be computed for every cue shown. The evaluation report states the median and worst-case delay, and whether the median is at or under 300 ms.

### Evaluation

22. The volunteers (2–3 planned, R-E1; the report states the number), each with documented consent, have recorded several sets of each of the three exercises. Development and test recordings are stored separately, and at least one volunteer appears only in the test set unless the report records why that was not possible.
23. For every test video, a labeled file exists with the manual repetition count, reference angle measurements (method stated in the report), and the physical therapist's feedback assessment, or, when no therapist is available (O-4b), the AI labeler's assessment under the written labeling guide, which the report states.
24. Running the offline scoring script on the test set produces a table of mean angle error, the share of sets with an exact repetition count, feedback precision, and feedback recall, for each exercise.
25. The report states, for each of the four prototype targets in 4.5, whether it was met on the test set, and gives the numbers whether or not it was met.
26. The report includes results for at least two camera positions for sit-to-stand and for shoulder raise, and for the one knee-extension position, and states the lighting condition tested (R-E6), and lists every incorrect-feedback case and tracking failure found in the test set.
27. The report includes a limitations section stating that the sample is small, that this is a feasibility pilot, and that the results are not clinically valid.

### Deliverables

28. A reviewer can follow the README to run the demo locally in a browser and complete one set of each exercise.
29. The repository contains the source code, the offline scoring script with usage instructions, the therapist config files, and the evaluation report. The labeled test videos are provided or referenced in a way that matches the consent terms.

## 8. Version 2

### 8.1 Goal and ground rules

v2 makes the app easier to use alone in front of a laptop, and more finished to look at, without changing what v1's evaluation measured. In scope (owner, 2026-12-07): a polished interface, a hands-free start that waits until the camera sees the whole body, and optional video recording with a timestamped replay of the feedback.

- **G-1 No new data.** No new volunteer takes and no new scored evaluation (C-9). v2 is checked on the existing development takes and videos, the team's own live traces and logs (M1–M8), and synthetic traces.
- **G-2 Movement logic frozen.** The exercise engines, rules and cue text, cue gate, per-frame reliability gate, calibration, attempt and repetition definitions, and the frozen config `1.0.0-frozen` do not change in v2. The v1 evaluation report therefore still describes how v2 counts and cues. The one intended change in `src/core/` is the framing pass condition (R-V3). Changing anything else listed here would need a new freeze and a new held-out test set, which G-1 rules out, so the known v1 failures (backlit knee tracking, sit-to-stand recalibration after Resume, the tempo definition gap) stay as reported (O-16).
- **G-3 Test split stays closed.** Test takes, traces and logs are not used to design, tune or debug v2. One look has already happened and is recorded in O-13.

### 8.2 Requirements

| ID | Requirement |
|---|---|
| R-V1 Visual design | One consistent, original visual design on every screen: a type scale, colour palette and spacing system; a header with the app name and a step indicator (Choose, Set up, Calibrate, Exercise, Summary, Review); laptop layouts from 1280×720 up; WCAG 2.2 AA contrast, keyboard operation and visible focus. Fonts and icons are self-hosted (C-2: no third-party requests). "Official" means consistent and finished, not clinical: no medical symbols, endorsements, certification marks or wording that suggests clinical validation (R-S2, C-5). The disclaimer stays visible and legible on every screen (R-F12). |
| R-V2 Readable from a distance | During set-up, calibration, the countdown and the set, the repetition counter, hold timer, current cue, next step and the "can't see you well" state are readable from about 2.5 m, where the patient is: large type, high contrast, placed beside or over the video without hiding the body. |
| R-V3 Whole-body framing | Before calibration, the framing check also requires the whole body in the picture: head, both shoulders, hips, knees and ankles inside the frame margin (`tracking.boundsMargin`), held for `framing.stableMs`, on top of v1's checks (R-F6: required joints, side check, frame rate, brightness). Visibility thresholds stay on the exercise's required joints only, because in a side view the far leg is hidden by the near one. The message names what is out of the picture (for example "Step back so your feet are in the picture"). The same check runs before an automatic resume (R-V5). The per-frame gate during the set is unchanged (G-2). For shoulder raise the whole body is head to knees: the ankles are not required (O-13). |
| R-V4 Hands-free start | When framing passes, the app goes on by itself to calibration, then the countdown, then the set: no click or key press. Each step says what is happening and what to do ("Hold still while we measure your resting position"). Leaving the picture before the set starts returns to set-up, as in v1. A Back action stays available, and a key ends the set, as the End set button does. Replay has always started sets this way (at the first frame that allows it), so the v1 scores were computed with a hands-free start. |
| R-V5 Hands-free resume | After a tracking loss, once tracking has been reliable for `tracking.recoverAfterMs` and R-V3 passes, the set resumes by itself through v1's short countdown. Completed repetitions are kept and the discarded attempt stays discarded (`docs/definitions.md`, R-S1). Replay has always resumed this way. |
| R-V6 Optional video recording | A "Record video for review" choice, off by default, made before each set. When it is on, the app records the camera video from the countdown to the end of the set, shows a recording indicator the whole time, and keeps the video in the browser's memory only. After the set the patient can review it (R-V7), download it as a file, or delete it. It is deleted when the patient starts another set, returns to the exercise list or closes the tab, after a warning. Video is never uploaded, never put in the session log, and never kept in browser storage between visits (C-2, C-7). |
| R-V7 Timestamped review | After a recorded set, a Review screen plays the video with the skeleton overlay from the set's pose trace, and a timeline that marks each repetition, each cue that was shown (time and text) and each tracking-loss period. A list of the same events sits beside the video; selecting one seeks to just before it. The review shows only what the app showed live, read from the session log: it computes no new advice after the set, and tracking-loss periods carry no advice (R-S1). |
| R-V8 Video and log alignment | When video was recorded, the session log records when recording started on the log's clock and the video format, so each logged event can be placed on the video (session log schema v3; v2 logs still validate). |
| R-V9 Same safety rules on new screens | Set-up, the set-up guide, Review, spoken text and every new message follow R-S1–R-S3, and the automated patient-text check covers their text. |
| R-V10 Optional spoken cues | A "Speak cues" choice, off by default, made before each set. When it is on, the app speaks what it shows: each cue as it is shown (the rule registry's text, no new wording), the repetition count when it goes up, the calibration and countdown prompts, "can't see you well" and the end of the set. Speech follows the screen and the cue gate: an advice or positive cue is spoken only when it is shown, and speech in progress stops when tracking becomes unreliable or the cue is cleared, so no movement advice is heard while tracking is unreliable (R-S1). A newer message replaces one still being spoken, so speech never runs behind. Only voices that run on the computer are used (the Web Speech API's `localService` voices); if the browser has none, the choice is unavailable and says why, since other voices would send the text off the device (C-2). The session log records when each cue started to be spoken (log v3). On-screen delay (AC 21) stays the measured delay. |
| R-V11 Set-up guide | For each exercise and camera view, a guide shown before the camera starts and reachable again from set-up: an original illustration of where to put the laptop (side, distance, height, angle) and the chair, and a short checklist: the whole body in the picture, light in front of you and no bright window behind, fitted clothing that shows the knees and ankles, a clear space and a steady chair. It follows the camera positions in `docs/recording-protocol.md` §2. It is advice only: it never blocks a set and adds no threshold (G-2). |

### 8.3 Flow in v2

1. **Choose exercise**, side, and whether to record video (R-V6) and speak cues (R-V10); the set-up guide for that exercise (R-V11).
2. **Start camera**, as in v1.
3. **Set up:** the live picture with a body outline to stand in and one message at a time naming what to fix (R-V3). Passes by itself.
4. **Calibration** starts by itself (R-V4).
5. **Countdown, then set**, readable from a distance (R-V2); recording runs if chosen.
6. **Tracking loss:** pause and "can't see you well", as in v1; resumes by itself (R-V5).
7. **Summary**, as in v1.
8. **Review** (only if recorded): video, overlay and timestamped feedback (R-V7).
9. **Export:** session log as in v1; the video as a separate file if the patient chooses.

### 8.4 Evaluation in v2

- **E-V1 Movement logic unchanged.** Every development take and every team-member live trace (M1–M8, including `data/live-traces/`) is replayed with v1 (the `config-1.0.0-frozen` tag) and with v2. Attempts, counts and cues per attempt must match. The only allowed differences are ones caused by the whole-body check starting or resuming a set at a different frame; each is listed with its cause. The test split is not replayed (G-3).
- **E-V2 New features on existing video.** Hands-free start and resume, recording and review are checked by playing development videos into the production build through Chrome's fake camera, as `compare-live` does, not on new recordings.
- **E-V3 Delay with recording on.** On the same development clips through the fake camera, the median cue delay with recording on is compared with recording off. This is a regression check on the build machine, not a new AC 21 result.
- **E-V4 Report.** `docs/evaluation-report.md` keeps its v1 results unchanged. A short v2 note states what changed, that the movement logic did not, and that v2 was not evaluated on new data.

### 8.5 Acceptance criteria (v2)

AC 1–29 still apply, with AC 3 and AC 17 changed as marked. AC 21's delay stays the on-screen delay.

30. **Hands-free start.** With the patient in a valid position, the app goes from set-up through calibration and the countdown to the set with no click or key press. Leaving the picture before the set starts returns to set-up with a message.
31. **Whole body.** With the head, or the lowest body part the exercise's whole-body check requires (the feet, or the knees for shoulder raise, O-13), out of the picture, set-up names what to fix and does not pass, even when the exercise's required joints are visible.
32. **Hands-free resume.** After a tracking loss, the set resumes by itself once tracking recovers, after a countdown. Completed repetitions are kept, and none made while tracking was lost is counted.
33. **Recording is opt-in.** Recording is off by default. With it off, no video is recorded.
34. **Review.** With recording on, an indicator is visible the whole time the video is recorded. After the set, Review plays the video. Its timeline lists every cue the session log records as shown, every repetition and every tracking-loss period, each placed within 100 ms of its logged time, and lists no advice inside a tracking-loss period.
35. **Video stays on the device.** During a recorded set and its review the app makes no network request other than for its own static files, and none carries video, frames or landmarks. The session log contains no video. After the patient deletes the video, leaves the review or reloads, it is gone.
36. **Video download and log.** "Download video" saves a file that plays in desktop Chrome. The session log of a recorded set records the recording start and format (log v3) and validates.
37. **Movement logic unchanged.** The E-V1 check passes.
38. **Interface.** Every screen, including Set up and Review, shows the disclaimer, passes an automated WCAG AA contrast check, and can be operated by keyboard. During the set, at 1280×720, the repetition counter is at least 96 px tall and cue text at least 32 px.
39. **Spoken cues.** Speaking is off by default. With it on, every cue shown, every repetition count and the "can't see you well" state are spoken with an on-device voice, and the session log records when each cue's speech started. When tracking becomes unreliable during spoken advice, the speech stops, and no advice or positive cue is spoken while the "can't see you well" state is shown. With no on-device voice available, the choice is unavailable and says why.
40. **Set-up guide.** Each exercise has a guide showing where to place the laptop and chair for its camera view, and the checklist in R-V11. It is shown before the camera starts, can be opened again from set-up, and never stops a set from starting.

## 9. Version 3

### 9.1 Goal and ground rules

v3 makes the app look and work like a browser application with a library, instead of a single-purpose page (owner, 2026-12-08). In scope: an application shell with navigation and pages; ready-made routines (a set of exercises done in one session) shown first, then the individual exercises; routines the patient builds; and new exercises generated from a video clip the patient loads (for example a clip of push-ups makes a push-up exercise that runs like the built-in ones: set-up, calibration, counting, cues, summary, recording and review, spoken cues).

- **G-4 No manual testing.** No volunteer takes, new camera takes or owner webcam runs are needed for any v3 milestone or criterion (C-10). v3 is checked by automated tests on synthetic traces and synthetic videos, by scripts on the allowed existing data (PLANS §13.3), and by Playwright on the production build. What could only be checked with a person in front of a camera is not claimed, and the README says what was not checked.
- **G-5 Built-in movement logic stays frozen.** G-2 continues: the three built-in exercise engines, their rules and cue text, the cue gate, the per-frame gate, calibration, framing as of v2, and the frozen config `1.0.0-frozen` do not change. `targets.json` and `eval/freeze.lock.json` stay as they are. The golden test and `npm run equivalence` (E-V1) still pass, with the five differences the owner accepted in V2 and no other. Custom exercises are a new engine beside the built-in ones: they share the session, the reliability gate, the cue gate and the log, and change nothing about how the built-in exercises count or cue. Additive changes in `src/core/` are allowed without a new freeze when the golden test and `npm run equivalence` show the built-in exercises unchanged: widened types, the whole-body parts passed to framing by each exercise (the built-in exercises keep their O-13 lists), new rule IDs for custom exercises, and the custom engine and generator. No existing rule ID, threshold, cue text or log field changes.
- **G-6 Custom exercises are not evaluated.** No accuracy, counting or feedback-quality claim is made for exercises generated from a video. The v1 report does not cover them. The app labels each one as made from the patient's video and not set or checked by a therapist.
- **G-3** (test split closed) still applies.

### 9.2 Requirements

| ID | Requirement |
|---|---|
| R-W1 Application shell | A persistent navigation bar with Home, Routines, Exercises, Create from video, Therapist settings and Research; every page has its own address in the URL hash (for example `#/routines/knees-and-standing`), so the browser's Back and Forward, reload and bookmarks work, under any subpath, from a static host with no server routes. Each page has a title and a heading. While calibration, the countdown or the set runs, the navigation hides and the set view fills the window (R-V2 still holds); leaving the set returns to the page it started from. The v2 design tokens, the disclaimer strip and R-V1's rules apply to every page. Laptop layouts from 1280×720 up (C-1). |
| R-W2 Home | Home shows, in order: **Ready-made routines**, **Your routines** (when there are any), **Exercises** (the three built-in ones), **Your exercises** (custom ones, when there are any), with "Create a routine" and "Create an exercise from a video" actions. Each card names the routine or exercise and says what it involves (exercises and sides, number of sets, repetitions per set from the config or the custom definition, rough duration, camera view) and has Start and Details. |
| R-W3 Ready-made routines | A fixed list shipped with the app (PLANS §14) that groups the built-in exercises, for example left and right knee extension then sit-to-stand, or left and right shoulder raise. A routine sets no targets: repetitions, holds and tempo come from `targets.json` as for a single set. Wording groups and describes; it does not recommend an exercise to the patient, claim a benefit or suggest doing more: "Do only the exercises in your care plan" is shown with the list (R-S2). |
| R-W4 Running a routine | The record and speak choices (R-V6, R-V10) are made once for the routine and apply to every set. Each set is the v2 set flow with its hands-free start, framing, calibration, countdown, tracking-loss pause and automatic resume, unchanged. Between sets a rest timer runs for the routine's rest time and can be skipped; the set's short summary is shown during the rest. When the next set uses the same camera view and the same side facing the camera, its set-up starts by itself when the rest ends. When the view or side changes, the next set's set-up guide (R-V11) is shown first and the patient continues with one click, since they must move the camera or turn anyway. The patient can skip a set or end the routine at any time. At the end, a routine summary lists every set (repetitions, best angle or elevation, notes, skipped). Each set has its own session log; the research export offers each one. |
| R-W5 Building a routine | Create, edit, duplicate (including a ready-made routine as a starting point) and delete routines. A routine has a name, 1–12 sets in order, each a built-in exercise with its side or a custom exercise, and a rest time between sets chosen from 15, 30, 45, 60, 90, 120 or 180 s. Sets can be added, removed, reordered and repeated. A routine sets no targets (R-W3). Saved on this computer (R-W9). Export saves a routine as a JSON file and Import loads one; an invalid file names its problem and changes nothing. A routine whose custom exercise has been deleted shows that set as missing and cannot start until it is removed. |
| R-W6 Creating an exercise from a video | The patient loads a video file from their computer (a format the browser can play: MP4 or WebM; MOV where the browser decodes it), up to `custom.json`'s maximum length. The app reads it frame by frame with its own pose model, in the browser, with progress and Cancel. The generator (R-W7) looks for one repeated movement. If it finds one, a result page shows the clip with the skeleton and each repetition it found marked on a timeline, a chart of the chosen measure over the clip, and in words the movement ("Elbow bend, left side, camera to the side"), the repetitions found, the range, any hold and the pace. The page also replays the clip's own pose trace through the new exercise and shows how many repetitions it counts. The patient names the exercise (a default from the movement, for example "Elbow bend (from your video)"), chooses repetitions per set, and saves it; it then appears under Your exercises and can be used alone or in a routine. If the clip has no person, too few repetitions, too small a movement, too much unreliable tracking or is too long, the app says which and saves nothing. Each threshold for these checks is in `custom.json`. Example: a side-view clip of push-ups gives an elbow-bend exercise on the side nearer the camera. |
| R-W7 Custom exercise engine | One generic engine runs every custom exercise. It follows one primary angle, chosen by the generator from a fixed list: elbow bend, knee bend, hip bend (trunk to thigh) and arm elevation (upper arm to trunk), each left or right, image-plane, in the conventions of `docs/definitions.md`. Its required joints are the angle's three landmarks plus both shoulders and both hips. An attempt starts when the angle leaves the rest position towards the target by the start threshold, and ends when it comes back within the return threshold of rest. It counts once when the angle reaches the target within the tolerance, and, if the definition has a hold, stays there for the hold time. A partial movement does not count, an attempt is never counted twice, and an attempt in progress at a tracking loss is discarded while completed repetitions are kept (`docs/definitions.md`). Calibration records the rest position as the patient holds still in the starting position. Cues use new rule IDs in the registry, with neutral text that refers to the target in the patient's video: insufficient range, hold broken (only with a hold), too fast and too slow (a whole repetition's duration outside the tempo range), and a positive cue for reaching the target. Every cue passes the reliability gate and the cue gate (R-S1). The summary shows repetitions, best angle, pace and went-well or adjust notes. The v2 flow works for a custom exercise as for a built-in one: whole-body framing (with the body parts the clip showed), the side check for a side view, hands-free start and resume, a set-up guide (generic: "place the camera as it was in your video", with the view's checklist), recording and review, and spoken cues. |
| R-W8 Custom definitions and settings | A custom exercise is stored as a versioned definition: id, name, creation time, the generator's version and settings hash, the clip's length and repetitions found (not its file name), the measure, side and camera view, the body parts for whole-body framing, and every threshold the engine uses (rest, target, tolerance, start and return thresholds, hold seconds, tempo range, repetitions per set, cue dwell times). The engine reads all of them from the definition; none is a literal in code. The generator's own settings (minimum repetitions, minimum range, minimum share of reliable frames, maximum clip length, margins for tolerance and tempo, default cue dwell times) are in `public/config/custom.json`, with its own schema and version, not in the frozen `targets.json`. A missing or invalid `custom.json` shows a config error naming the problem on the Create page and on every custom exercise, which cannot start; built-in exercises are unaffected. Shared settings (tracking, framing, smoothing, cue display and cooldown, countdown) come from `targets.json`, unchanged. The patient can edit a custom exercise's name, repetitions per set, target, tolerance, hold and tempo range within the ranges the schema gives, and copy it for the other side; built-in targets change only through Therapist settings, as in v1. |
| R-W9 Saved on this computer | Routines and custom definitions are kept in the browser's `localStorage` under versioned keys, and nothing else is: no results, session logs, video, pictures, landmarks or names of people. A "Saved on this computer" page lists what is kept, with Delete for each item and Delete all. Stored data that fails its schema is shown as an error for that item; it is never guessed at or silently dropped. |
| R-W10 Session log v4 | Session log schema v4 adds an optional `routine` block (routine name, set number, number of sets) and, for a custom exercise (`exercise: 'custom'`), a `custom` block with the full definition, its hash and the `custom.json` hash, as v1 does for the config. v2 and v3 logs still validate. A built-in set's log has the same frames, events, rule IDs and timestamps as in v3. The Python tools accept v4; `score.py` does not score custom sets. |
| R-W11 Safety on new pages | R-S1–R-S3 and R-V9 apply to every new page and message, including the generator's messages, the custom cue text, routine and rest prompts and anything spoken. The automated patient-text check covers them. Every custom exercise's card, details, set screen, summary and review says "Made from your video. Not set or checked by a therapist." Nothing on Home or in a routine claims a health benefit. |
| R-W12 Loaded videos stay on the device | A loaded clip and the pose trace made from it stay in the browser's memory, are never sent anywhere (C-2) and are never written to browser storage. They are dropped when the patient saves or discards the result, leaves the page or reloads. Only the definition (numbers, R-W8) is kept. The content security policy and the off-site guard stay as in v2. |

### 9.3 Flow in v3

1. **Home**: ready-made routines, your routines, exercises, your exercises (R-W2).
2. **A single exercise**: its details page (camera view, set-up guide, side, record and speak choices), then the v2 flow (§8.3, steps 2–9).
3. **A routine**: its details page (the sets, rest time, record and speak choices), then each set as in step 2 with rest between, then the routine summary (R-W4).
4. **Create a routine**: the builder, then Save; it appears under Your routines (R-W5).
5. **Create an exercise from a video**: load a clip, processing, the result, then Save; it appears under Your exercises and in the routine builder (R-W6).

### 9.4 Evaluation in v3

- **E-W1 Built-in exercises unchanged.** The golden test (CI) and `npm run equivalence` on the allowed traces pass, with the five differences the owner accepted in V2 and no other (G-5).
- **E-W2 Generator and engine on synthetic data (CI).** Synthetic pose traces with known answers, from a stick-figure generator (no person), for each measure, side and camera view, including push-ups and squats from the side, a biceps curl and a front arm raise, with noise, held repetitions, partial movements, tracking loss and clips with no repeated movement. The generator must pick the intended measure and side and find the repetitions exactly; the engine must count exactly, never count a partial movement, keep completed repetitions through a tracking loss, and never show a cue on an unreliable frame (the randomized test, as for the built-in exercises).
- **E-W3 Self-consistency on development takes (local, not CI).** Each of the six development takes is loaded through the Create page in Playwright on the production build; the agent records the measure chosen and the repetitions counted against the take's labeled count. It may tune `custom.json` on these takes (development split only, G-3). Because the same clip makes the exercise and is then counted, this checks the generator and engine work together; it is not an accuracy result and is not reported as one.
- **E-W4 Browser video path.** In CI, synthetic videos with no person (the existing grey test video) and an over-long video exercise the loading, progress, Cancel and refusal paths with the real pose model; a pose-trace file (Research) exercises the whole result, save and run path. A clip with a person is used only in E-W3.
- **E-W5 Report.** `docs/evaluation-report.md` keeps its v1 results and v2 note unchanged, and adds a short v3 note: built-in movement logic unchanged, custom exercises not evaluated, no new data.

### 9.5 Acceptance criteria (v3)

AC 1–40 still apply to the built-in exercises, whether run alone or in a routine, with AC 1 changed: Home shows the three exercises, and selecting one opens its details page, whose Start leads to the set-up guide and the camera permission request. Every criterion below is checked without a person in front of a camera (G-4).

41. **Shell and navigation.** Every page is reachable from the navigation and by its URL hash; Back and Forward move between pages; reloading a page shows it again (a reload during a set shows that exercise's or routine's details page, with the v2 video warning when a video exists); everything works from a subpath. Every page shows the disclaimer, passes the automated WCAG 2.2 AA check in the light and dark schemes, and can be operated by keyboard.
42. **Home.** Home shows the ready-made routines first, then the individual exercises, as R-W2 orders them, and each card's Start begins that routine or exercise.
43. **Ready-made routines.** A ready-made routine runs its sets with the targets in `targets.json`; changing a target there changes it in the routine. Its text recommends nothing to the patient and claims no benefit (patient-text check).
44. **Running a routine.** The sets run in order; the rest timer shows and can be skipped; with the same camera view and side, the next set's set-up starts by itself after the rest; with a different one, its guide is shown first. Skipping a set and ending the routine work. Each set writes a valid session log with its `routine` block, and the routine summary lists every set.
45. **Building a routine.** A routine can be created, reordered, edited, duplicated and deleted, is still there after a reload, and an exported routine imports back identical. An invalid file names its problem and changes nothing.
46. **Creating from a video.** Loading a clip shows progress and can be cancelled. From a clip or pose trace with a repeated movement, the result page names the movement, side and camera view, the repetitions found and the repetitions counted when the clip is replayed through the new exercise, and Save adds the exercise to Your exercises and to the routine builder.
47. **Refusals.** A clip with no person, no repeated movement, too few repetitions, too small a movement, too much unreliable tracking, or longer than the maximum gives a message naming why, and nothing is saved.
48. **Custom engine.** For a custom exercise, the counter goes up by one for each movement that reaches the target (and holds it, if the definition has a hold); a partial movement does not count; insufficient-range, hold and pace cues appear with their rule IDs when their condition holds and not otherwise; no cue is shown while tracking is unreliable; after a tracking loss, completed repetitions are kept and the attempt in progress is discarded.
49. **Custom exercises in the v2 flow.** A custom exercise starts hands-free after framing and calibration, resumes by itself, has a set-up guide, and supports recording with review and spoken cues, as AC 30–40 require for the built-in exercises.
50. **What is stored.** Browser storage holds only routines and custom definitions, under their versioned keys: no results, logs, video, pictures or landmarks. Delete all empties it. Invalid stored data is shown as an error.
51. **Loaded video stays on the device.** While a clip is loaded and processed and its result shown, the app makes no network request other than for its own static files, and none carries video, frames or landmarks. After Save, Discard, leaving the page or reloading, the clip's object URL no longer loads.
52. **Log v4.** Logs written by v3 validate (schema and invariants, in TypeScript and Python); v2 and v3 logs still validate; a custom set's log carries its definition and hashes; a built-in set's log matches v3's apart from `schemaVersion` and the `routine` block.
53. **Built-in exercises unchanged.** E-W1 passes.
54. **Labelled as the patient's own.** Every custom exercise's card, details page, set screen, summary and review says it was made from the patient's video and is not set or checked by a therapist.
55. **Nothing needs a manual run.** Each of AC 41–54 has an automated check (Vitest, Playwright or a script) in PLANS §14.6, and the README states what v3 did not check with a person on camera.

## Decided

| ID | Decision | Outcome |
|---|---|---|
| O-1 | Camera position per exercise | Side view for knee extension, 45° front-side for sit-to-stand, front for shoulder raises. The robustness test adds at least one alternate position for sit-to-stand and for shoulder raise; knee extension has none (owner, 2026-12-07, R-E6). |
| O-2 | Feedback latency target | Median 300 ms or less from movement to on-screen cue; worst case also reported. |
| O-3 | Independent angle reference | Goniometer or inclinometer readings at held poses, taken by a research team member (owner, 2026-12-06). With no instrument available, video goniometry (owner, 2026-12-06): a research team member marks the joint centres by hand on a still video frame of the held pose, and the angle is computed from those points as `docs/definitions.md` defines it. It measures the same image-plane angle as the app, so it checks the pose model, not the camera's viewpoint. The app's own angles are never used as the reference. |
| O-4a | Volunteers | Recruited and assigned to the development and test sets by the owner (2026-12-02, assignment confirmed 2026-12-06): fewer than the 2–3 planned (owner, 2026-12-06), so development and test takes come from the same volunteer(s), `dataset.json` records why none is test-only, and the report states the number (R-E1, AC 22). Reference angles are taken by a research team member (O-3). Names and contact details are kept with the access-controlled consent records, not in this repository (C-4); the report states the number of volunteers and the reference-angle method (AC 22, 23). The physical therapist is not yet recruited: see O-4b. |
| O-4b | Physical therapist | None could be recruited for the pilot (owner, 2026-12-07; recorded as recruited on 2026-12-02 in error, and open from 2026-12-06). The test labels' per-attempt issues (R-E5, AC 23) are written by an AI labeler (Claude, an AI model), applying the written labeling guide to still frames of the raw video, in a session that sees only the guide and the frames, never the app's output, code, thresholds or tuning notes, and before any test trace or log exists. A second independent AI labeling pass of the test takes estimates label consistency; no person re-labels takes (owner, 2026-12-07). Label files record `assessedBy`. The AI labeler is not a physical therapist and makes no clinical judgement: precision and recall measure agreement with the guide, and second-pass agreement measures consistency between two AI passes, not correctness. The definitions marked provisional in `docs/definitions.md`, the labeling guide and the cue wording (R-S2, R-S3) are not reviewed by a clinician. The report states all of this in Method and Limitations. With no therapist, the targets in the config are the research team's, not a therapist's (O-7). |
| O-5 | Consent and ethics route | Approved and resolved by the owner on 2026-12-02, which lifts the gate on recording volunteers. The consent form wording, video retention and sharing terms, including for derived skeleton data (landmark traces), are kept with the access-controlled consent records. Volunteers' videos, traces, labels and logs stay in `data/` and are not committed unless a later change to this file records that the consent terms allow publishing them (AC 29). The team-member permissions recorded earlier still apply: self-recording for the M0.5 spike and the M1–M5 manual checks (2026-11-27), and a clip for the M6 live-versus-replay check (2026-11-30). The clips recorded for the M6 and M7 live-versus-replay checks are also development takes (owner, 2026-12-06), as the consent record of the person in them allows; the spike and manual-check traces are not, since they have no video to label. |
| O-6 | Pose model variant | MediaPipe "full" only, with the variant logged. The "lite" fallback was dropped on 2026-11-27 by the owner. Supporting it would mean measuring the reliability gate on "lite" too, and "full" runs in about 11 ms per frame on the laptop tested. A device too slow for "full" cannot pass the framing check. Minimum device spec to be recorded after first device tests; deferred by the owner on 2026-12-06 (see O-12). |
| O-7 | Rule definitions and thresholds | Defaults live in the config, are tuned on development recordings only, then frozen and versioned before the test set is scored. The specific values are set during the build. |
| O-8 | Feedback scoring unit | Per attempt: the therapist (or, under O-4b, the AI labeler) labels issues in each attempt (one movement cycle, counted or not), and app cues are matched against those labels. Changed from "per repetition" on 2026-11-24, because an attempt that never reaches the target is not a repetition, so its insufficient-range issue could not be scored per repetition. |
| O-9 | Tech stack | React + Vite (TypeScript) web app; Python offline scoring script. Hosting is not chosen; any static host works since there is no backend. |
| O-10 | Target entry | JSON config plus a simple in-app settings form. |
| O-11 | Knee-extension set | One leg per set, side chosen by the patient. |
| V2-1 | v2 scope | A polished interface, a hands-free start that waits until the camera sees the whole body, and optional video recording with timestamped feedback on replay, the last as a choice the patient turns on (owner, 2026-12-07; §8). |
| V2-2 | Data for v2 | No new takes or testing: v2 relies on the existing volunteer takes, traces and session logs (owner, 2026-12-07; C-9, G-1). |
| V2-3 | Further v2 features (was O-14) | Optional spoken cues (R-V10, changing C-6) and a set-up guide per exercise (R-V11) (owner, 2026-12-07). Not taken: remembered choices, a session plan, a printable summary. |
| O-13 | Whole body for framing (R-V3, AC 31) | Head to ankles for knee extension and sit-to-stand; head to knees for shoulder raise (owner, 2026-12-07). Basis, checked on 2026-12-07 against the existing traces: head to ankles inside the frame for 1 s passes on all six development takes, 3.2–9.8 s into each. Requiring visibility 0.5 on every one of those joints would delay the two knee side views to 21–25 s, so R-V3 checks only that they are in the picture. The agent also ran the same pass/fail on the test traces, which G-3 now rules out; nothing was tuned from it. It showed that both test shoulder-raise takes were framed head to knees, with the ankles never in the picture, so head to ankles would have kept those sets from starting; standing farther back would also make the arm smaller in the picture. |
| O-15 | Where the video goes (R-V6) | In the browser's memory only, with an optional download (owner, 2026-12-07). Not kept in browser storage between visits, which would be a session history (C-7) and would leave video on shared computers. |
| O-16 | Movement-logic fixes in v2 (G-2) | None (owner, 2026-12-07). The M8 failures (backlit knee tracking, sit-to-stand recalibration after Resume, the tempo definition gap) would need a new freeze and a new held-out test set to be evaluated, which V2-2 rules out. They stay as reported in `docs/evaluation-report.md`; the set-up guide (R-V11) addresses the set-up causes without changing the logic. |
| V3-1 | v3 scope | A browser-application look with navigation and pages; ready-made routines first, then the individual exercises; routines the patient builds; and exercises generated from a video the patient loads, which run like the built-in ones (owner, 2026-12-08; §9). |
| V3-2 | Testing for v3 | No volunteers, camera takes or similar manual testing (owner, 2026-12-08; C-10, G-4). |

## Proposed for v3 (confirm at W0)

The agent's proposals for the open points in §9 (2026-12-08). §9 is written as if each is accepted; the owner confirms or changes them at W0 (PLANS §14.4), and each then moves to Decided.

| ID | Question | Proposal | Why |
|---|---|---|---|
| O-17 | What the routine section is called | "Ready-made routines", not "Recommended workouts", with "Do only the exercises in your care plan" shown beside them (R-W3). | "Recommended" tells the patient what to do, which R-S2 rules out (the app does not prescribe exercise). The section still comes first on Home, as asked. |
| O-18 | Where routines and custom exercises are kept | `localStorage` on the computer, definitions only, with export and import as JSON files and a page to delete them (R-W5, R-W9). Amends C-7. | No backend (C-2). Without storage, both would be lost on every reload. Definitions are settings, not results or history, and contain no picture or landmark of a person. |
| O-19 | Where custom-exercise thresholds live | Each derived threshold in the exercise's own definition; the generator's settings in a new `public/config/custom.json` with its own schema and version (R-W8). | Keeps `targets.json` and the freeze lock untouched (G-5), and keeps every threshold out of code literals (R-E9). |
| O-20 | What a custom exercise can measure | One primary image-plane angle from a fixed list: elbow, knee and hip bend, arm elevation, left or right (R-W7). No lean, tempo-only or two-angle exercises; no wrist, ankle, neck or rotation movements. | A single angle covers push-ups, squats, curls, raises and leg lifts with one engine that can be tested on synthetic data. Ankle, wrist and rotation landmarks are the least reliable, and nothing can check them without new takes (G-4). |
| O-21 | Whether the patient can edit a generated exercise | Yes, within the schema's ranges: name, repetitions per set, target, tolerance, hold and tempo range, and a copy for the other side (R-W8). Built-in targets stay in Therapist settings only. | A clip may not show the range the patient wants to work to, and these are the patient's own exercises, not the therapist's targets. |
| O-22 | Floor and lying exercises (push-ups, bridges) | Allowed, with the same whole-body framing (only the parts the clip showed inside the picture). The README says the pose model was never checked on them in this project. | Push-ups are the owner's example; they can only be checked on synthetic traces (G-4), and the pose model is less reliable lying down than upright. |
| O-23 | Logging routines and custom sets | Session log v4 with optional `routine` and `custom` blocks (R-W10). | A custom set's log must carry the definition it ran with, as every log carries its config, or it cannot be replayed or checked. |

## Still open

| ID | Decision | Why it matters | Gate |
|---|---|---|---|
| O-12 | **Hosting for the demo** (e.g. a static host) and the minimum supported computer and browser. | Affects how reviewers run the demo (criterion 28). | Before the demo is shared. |
