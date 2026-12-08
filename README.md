# agentic-movement-coach

Browser app for the AI Movement Coach pilot. **Experimental, not clinically validated.** It supports an existing care plan and does not diagnose or prescribe exercise. Pose tracking runs on the device; no video, picture or pose data leaves the browser. See `SPEC.md` for requirements and `PLANS.md` for the design and status.

This is version 2. It counts and cues exactly as version 1 did, and v1's evaluation (`docs/evaluation-report.md`) still describes that. v2 adds a new look, a set-up guide, a hands-free start that waits until the camera sees your whole body, and two choices made before each set: recording a video to review afterwards, and hearing the cues spoken.

## Run locally

Requires Node 22 or later (CI uses Node 24).

```bash
npm ci
npm run dev
```

Open http://localhost:5173. The app supports a laptop or desktop webcam only, not phones or tablets.

## Doing a set

1. **Choose an exercise** and, for knee extension and shoulder raise, the leg or arm. Under **For this set**, tick **Record video for review** or **Speak cues aloud** if you want them; both are off by default and are asked again for every set.
2. **How to set up** shows where to put the laptop and the chair for that exercise, with a short checklist. Read it, then start the camera and allow access.
3. **Set up.** Move until the whole body is in the picture: head to feet for knee extension and sit-to-stand, head to knees for shoulder raise. The screen names one thing to fix at a time, for example "Move back from the camera so your feet are in the picture" or "The room looks dim". **How to set up** opens the guide again here.
4. Once the position check passes, the set **starts by itself**: no click needed. Hold still while the app measures your resting position, wait for the countdown, then exercise. The counter, hold timer and tips are large enough to read from about 2.5 m.
5. **End set** (or the Esc key) ends a set early. **Back** is there until the set starts.
6. The **summary** shows repetitions, best angle or elevation, and what went well or to adjust.

Per exercise:

- **Seated knee extension:** place the camera to your side so the chosen leg is nearer to it, at about knee height, 2–3 m away.
- **Sit-to-stand:** place the camera in front of you, turned about 45° to one side, 2.5–3 m away, with room above your head for standing. Calibration asks you to sit still, then stand still (if you were standing at first, it asks you to sit instead); sit down again during the countdown.
- **Shoulder raise:** place the camera in front of you, facing you, about 2 m away, with room to raise the chosen arm out to the side. Calibration asks you to hold still with both arms relaxed. Each raise counts once when it reaches the target height; after the last one, the summary appears when you lower your arm.

If you leave the picture before the set starts, the app goes back to set-up. If the camera loses sight of you during a set, the set pauses with "Can't see you well" and gives no tips. Repetitions you finished are kept; the one in progress is not counted. When the app sees your whole body again, the set resumes by itself after a short countdown (for sit-to-stand, after repeating calibration, in case the camera moved).

Other position-check messages:

- **"The room looks dim"**: turn on more light or face a window. The set cannot start in a dim room, even if the app can see you.
- **"Tracking is running slowly on this device"**: close other apps or tabs. The app needs the frame rate set in `tracking.minFps` (12 per second by default) and has no lighter fallback model.
- **A body part "at the edge of the picture"** or **"We can't see your …"**: move the camera back or clear what blocks it.

## Video recording and review (optional)

With **Record video for review** ticked, the app records the camera from the countdown to the end of the set and shows a recording indicator the whole time. After the set, **Review the video** plays it with the skeleton and a timeline of each repetition, each tip that was shown and each pause. It shows only what the app showed during the set; it works nothing out afresh.

**Privacy:** the video is kept in the browser's memory only. It is never uploaded, never put in the session log, and never stored in the browser between visits. It leaves the browser only if you press **Download video**, which saves a file to this computer. It is deleted when you press **Delete video**, start another set, go back to the exercises, or close or reload the page; the app asks first.

## Spoken cues (optional)

With **Speak cues aloud** ticked, the app says each tip as it is shown, the repetition count, each step and "Can't see you well". It uses only voices that run on this computer, so the text stays on it; if the browser has no such English voice, the choice is unavailable and says why. Speech stops when tracking is lost, and no tip is spoken while the app cannot see you well.

## What has been checked

v1 was tested on one laptop webcam, in a desktop Chromium-based browser (Microsoft Edge for the reviewed session logs). v2's movement logic is v1's, unchanged apart from the whole-body position check (checked by replaying every allowed recording with both versions). v2's new features (hands-free start and resume, recording and review, spoken cues) were checked through Chromium's fake camera on development clips, with a stand-in voice for speech, and then in one run on the laptop webcam, which the owner reported as working, including the review video lining up with the feedback; no log from that run was kept (see `PLANS.md`, V5). Other browsers and slower computers are not tested, and the minimum computer is not yet recorded.

## Therapist targets

Targets live in `public/config/targets.json`. Edit the file and reload the page to apply changes. Or open **Therapist settings** below the exercise list: it shows the same values with their allowed ranges, names any value out of range at its field, and refuses to apply until every value is valid. Settings applied there last until the page is reloaded. **Export JSON** saves them as a `targets.json` file that can replace the one in `public/config/`, and **Import JSON** loads such a file back into the form. If the config is missing or invalid, the app shows the problem and no set can start.

## Checks

```bash
npm test             # unit and component tests
npm run typecheck
npm run lint
npm run build        # also fetches and verifies the pose models
npm run test:e2e     # Playwright on the build (first run: npx playwright install chromium)
```

`test:e2e` serves the build twice, at the root and under a subpath (ports 4179 and 4180), so both ports need to be free. Every command, including the Python tools and the v2 checks (`equivalence`, `hands-free`), is listed in `AGENTS.md`.

## Research export

After a set, **Research export** on the summary saves the session log (JSON) and, for camera sessions, the pose trace, to this device only. A saved pose trace can be replayed through a set of any of the three exercises from **Research: replay a recorded pose trace** on the exercise screen.

## Evaluation

The offline evaluation tools (`extract`, `replay`, `validate_dataset.py`, `validate_logs.py`, `score.py`, `tune` and `freeze` for the threshold freeze, and `check_report.py` for the filled-in report) and their usage are in [eval/README.md](eval/README.md). `npm run eval:dry-run` runs them end to end on a synthetic dataset with no real people. How recordings are made is in [docs/recording-protocol.md](docs/recording-protocol.md). v2 recorded no new data and ran no new scored evaluation; the results in [docs/evaluation-report.md](docs/evaluation-report.md) are v1's.
