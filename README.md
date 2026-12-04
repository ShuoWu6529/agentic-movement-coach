# agentic-movement-coach

Browser app for the AI Movement Coach pilot. **Experimental, not clinically validated.** Pose tracking runs on the device; no video leaves the browser. See `SPEC.md` for requirements and `PLANS.md` for the design and status.

## Run locally

Requires Node 22 or later (CI uses Node 24).

```bash
npm ci
npm run dev
```

Open http://localhost:5173, choose an exercise, and allow camera access.

- **Seated knee extension:** choose the leg, and place the camera to your side so that leg is nearer to it.
- **Sit-to-stand:** place the camera in front of you, turned about 45° to one side, far enough back that your head and shoulders stay in the picture when you stand. Calibration asks you to sit still, then stand still (if you were standing at first, it asks you to sit instead); sit down again during the countdown. After the camera loses sight of you, Resume repeats this calibration, in case the camera moved.
- **Shoulder raise:** choose the arm, and place the camera in front of you, facing you, with room to raise that arm out to the side. Calibration asks you to hold still with both arms relaxed at your sides. Each raise counts once when it reaches the target height. After the last one, the summary appears when you lower your arm.

v1 supports a laptop or desktop webcam only, not phones or tablets. It has been tested on one laptop, in a desktop Chromium-based browser (which browser each check used was not recorded; the one reviewed session log came from Microsoft Edge). Other browsers and slower computers are not yet tested, and the minimum computer is not yet recorded.

Before a set can start, the position check has to pass. If it doesn't, it says what to fix:

- **"The room looks dim"**: turn on more light or face a window. The set cannot start in a dim room, even if the app can see you.
- **"Tracking is running slowly on this device"**: close other apps or tabs. The app needs the frame rate set in `tracking.minFps` (12 per second by default), and it has no lighter fallback model.
- **A body part "at the edge of the picture"** or **"We can't see your …"**: move the camera back or clear what blocks it.

If the camera loses sight of you during a set, the set pauses with "Can't see you well". Repetitions you finished are kept; the one in progress is not counted. Press **Resume** when it is offered.

Therapist targets live in `public/config/targets.json`. Edit the file and reload the page to apply changes. Or open **Therapist settings** below the exercise list: it shows the same values with their allowed ranges, names any value out of range at its field, and refuses to apply until every value is valid. Settings applied there last until the page is reloaded. **Export JSON** saves them as a `targets.json` file that can replace the one in `public/config/`, and **Import JSON** loads such a file back into the form.

## Checks

```bash
npm test             # unit and component tests
npm run typecheck
npm run lint
npm run build        # also fetches and verifies the pose models
npm run test:e2e     # Playwright on the build (first run: npx playwright install chromium)
```

`test:e2e` serves the build twice, at the root and under a subpath (ports 4179 and 4180), so both ports need to be free.

## Research export

After a set, **Research export** on the summary saves the session log (JSON) and, for camera sessions, the pose trace, to this device only. A saved pose trace can be replayed through a set of any of the three exercises from **Research: replay a recorded pose trace** on the exercise screen.

## Evaluation

The offline evaluation tools (`extract`, `replay`, `validate_dataset.py`, `validate_logs.py`, `score.py`, `tune` and `freeze` for the threshold freeze, and `check_report.py` for the filled-in report) and their usage are in [eval/README.md](eval/README.md). `npm run eval:dry-run` runs them end to end on a synthetic dataset with no real people. How recordings are made is in [docs/recording-protocol.md](docs/recording-protocol.md).
