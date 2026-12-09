"""score.py on datasets and logs with known answers (AC 21, 24, 25), and the freeze lock (R-E9)."""

import copy
import json

import pytest

from coach_eval.scoring import align_attempts, feedback, nearest_reliable
from conftest import CONFIG, SHA, DatasetBuilder, as_v3, as_v4, attempt, cue, frames, make_labels, make_log, write_lock
from score import main


# --- A dev dataset whose every number is worked out by hand -------------------------------------


def knee_one():
    # Flexion 12° at 3.0 s, 11° at 6.0 s and 13° at 6.1 s; tracking lost from 8.9 to 9.1 s.
    angle = lambda t: {3000: 12.0, 6000: 11.0, 6100: 13.0}.get(t, 40.0)  # noqa: E731
    rows = frames(10000, angle, unreliable=((8900, 9100),), reps=(3000, 6500))
    events = [
        attempt(0, 1000, 4000, True), attempt(1, 5000, 7000, True), attempt(2, 8000, 8500, False, ["insufficient_range"]),
        cue("KE-HOLD-BREAK", 0, 2000), cue("KE-HOLD-BREAK", 0, 2500),  # one false positive: one attempt, one category
        cue("KE-HOLD-DONE", 1, 6500),  # positive feedback is not scored
        cue("KE-RANGE-LOW", 2, 8500, 8800),  # true positive
        {"type": "tracking_lost", "t": 9200, "firstBadT": 8900},
    ]
    labels = make_labels(
        "knee-1", manual=2, lighting="bright", camera="standard",
        readings=[(3000, "kneeFlexion", 10), (6050, "kneeFlexion", 8), (9000, "kneeFlexion", 9)],
        attempts=[(900, 4100, []), (5100, 7200, ["hold_break"]), (7900, 8600, ["insufficient_range"])],
    )
    return labels, make_log(frame_rows=rows, events=events)


def knee_two():
    rows = frames(3000, lambda t: 25.0 if t == 500 else 40.0, reps=(2000, 2500))
    events = [
        attempt(0, 1800, 2100, True), attempt(1, 2300, 2600, True),
        cue("KE-RANGE-LOW", None, 1000),  # no attempt: a false positive on its own
        cue("KE-RANGE-LOW", 5, 1200),  # an attempt discarded by tracking loss: also on its own
    ]
    labels = make_labels("knee-2", manual=3, lighting="dim", camera="alternate", readings=[(500, "kneeFlexion", 20)],
                         attempts=[(0, 1000, ["insufficient_range"]), (1800, 2100, []), (2300, 2600, [])])
    return labels, make_log(frame_rows=rows, events=events)


def shoulder_one():
    rows = frames(9000, lambda t: 88.0 if t == 2000 else 20.0, reps=(2000,), extra={"trunkLean": lambda t: 10.0}, exercise="shoulderRaise")
    events = [
        attempt(0, 1000, 3000, True, ["trunk_lean"]), attempt(1, 5000, 6000, False, ["insufficient_range"]), attempt(2, 8000, 8200, False),
        cue("SR-LEAN", 0, 1500, 1800),  # A0 overlaps L0 by 1000 ms and L1 by 400 ms: aligned with L0, true positive
        cue("SR-RANGE-LOW", 1, 6000, 6300),  # A1 overlaps L2 and L3 by 500 ms each: the tie goes to L2, true positive
        cue("SR-LEAN", 2, 8100),  # A2 overlaps no labeled attempt: false positive
    ]
    labels = make_labels(
        "shoulder-1", exercise="shoulderRaise", side="right", manual=1, subject="subj-b", consent="consent-b",
        readings=[(2000, "shoulderElevation", 90), (2000, "trunkLean", 12)],
        attempts=[(1500, 2500, ["trunk_lean"]), (2600, 4000, []), (4500, 5500, ["insufficient_range"]), (5500, 6500, ["insufficient_range"])],
    )
    return labels, make_log(exercise="shoulderRaise", side="right", frame_rows=rows, events=events)


def sts_one():
    labels = make_labels("sts-1", exercise="sitToStand", side=None, manual=2, subject="subj-b", consent="consent-b",
                         attempts=[(1000, 4000, ["too_fast"]), (5000, 8000, [])])
    return labels, None


@pytest.fixture
def known(dataset):
    for labels, log in (knee_one(), knee_two(), shoulder_one()):
        dataset.video(labels, log)
    labels, _ = sts_one()
    dataset.video(labels, no_log="The set did not start: the framing check or calibration did not complete on this trace.")
    return dataset


def score_json(ds, tmp_path, *extra):
    out = tmp_path / "scores.json"
    md = tmp_path / "tables.md"
    assert main([str(ds.root), "--split", "dev", "--json", str(out), "--out", str(md), *extra]) == 0
    return json.loads(out.read_text()), md.read_text()


def test_known_answers_per_exercise(known, tmp_path):
    scores, md = score_json(known, tmp_path)
    by = scores["byExercise"]
    knee, sr, sts, total = by["kneeExtension"], by["shoulderRaise"], by["sitToStand"], by["all"]

    # Angle errors: knee 2, 3 (tie at 6.05 s goes to the earlier frame) and 5, one reading lost; shoulder 2 and 2.
    assert knee["mean_angle_error"] == pytest.approx(10 / 3)
    assert (knee["readings"], knee["readings_missing"]) == (3, 1)
    assert sr["mean_angle_error"] == pytest.approx(2.0)
    assert total["mean_angle_error"] == pytest.approx(14 / 5)
    assert sts["mean_angle_error"] is None

    # Counts: knee 2 of 2 and 2 of 3, shoulder 1 of 1, sit-to-stand 0 of 2 (no log).
    assert (knee["exact_sets"], knee["sets"], knee["exactShare"]) == (1, 2, 0.5)
    assert (sr["exactShare"], sts["exactShare"], total["exactShare"]) == (1.0, 0.0, 0.5)

    # Feedback: knee TP 1 / FP 3 / FN 2; shoulder 2 / 1 / 1; sit-to-stand 0 / 0 / 1.
    assert (knee["tp"], knee["fp"], knee["fn"]) == (1, 3, 2)
    assert (sr["tp"], sr["fp"], sr["fn"]) == (2, 1, 1)
    assert (sts["tp"], sts["fp"], sts["fn"]) == (0, 0, 1)
    assert knee["precision"] == pytest.approx(0.25) and knee["recall"] == pytest.approx(1 / 3)
    assert sts["precision"] is None and sts["recall"] == 0.0
    assert total["precision"] == pytest.approx(3 / 7) and total["recall"] == pytest.approx(3 / 7)

    # AC 24 table, one row per exercise.
    assert "| Seated knee extension | 2 | 3.3° | 3 (1) | 50.0% (1/2) | 25.0% | 33.3% | 1 / 3 / 2 |" in md
    assert "| Sit-to-stand | 1 | n/a (no angle) | 0 (0) | 0.0% (0/1) | n/a | 0.0% | 0 / 0 / 1 |" in md
    assert "| Shoulder raise | 1 | 2.0° | 2 (0) | 100.0% (1/1) | 66.7% | 66.7% | 2 / 1 / 1 |" in md
    assert "| All exercises | 4 | 2.8° | 5 (1) | 50.0% (2/4) | 42.9% | 42.9% | 3 / 4 / 4 |" in md


def test_v3_logs_score_the_same_as_v2(known, tmp_path):
    """Session log v3 (v2 app): a recording block and spoken cues change no score."""
    v3 = DatasetBuilder(tmp_path / "ds-v3")
    for labels, log in (knee_one(), knee_two(), shoulder_one()):
        v3.video(labels, as_v3(log, recording={"startT": 250.0, "mimeType": "video/mp4;codecs=vp9"}, spoken_after=60))
    labels, _ = sts_one()
    v3.video(labels, no_log="The set did not start: the framing check or calibration did not complete on this trace.")
    for d in ("v2", "v3"):
        (tmp_path / d).mkdir()
    (a, md_a), (b, md_b) = score_json(known, tmp_path / "v2"), score_json(v3, tmp_path / "v3")
    assert a["byExercise"] == b["byExercise"]
    assert md_a == md_b.replace(str(v3.root), str(known.root))


def test_v4_logs_score_the_same_as_v2(known, tmp_path):
    """Session log v4 (v3 app): a routine block changes no score."""
    v4 = DatasetBuilder(tmp_path / "ds-v4")
    for labels, log in (knee_one(), knee_two(), shoulder_one()):
        v4.video(labels, as_v4(log, routine={"name": "All three exercises", "index": 1, "count": 5}))
    labels, _ = sts_one()
    v4.video(labels, no_log="The set did not start: the framing check or calibration did not complete on this trace.")
    for d in ("v2", "v4"):
        (tmp_path / d).mkdir()
    (a, md_a), (b, md_b) = score_json(known, tmp_path / "v2"), score_json(v4, tmp_path / "v4")
    assert a["byExercise"] == b["byExercise"]
    assert md_a == md_b.replace(str(v4.root), str(known.root))


def test_targets_table_states_met_or_not_with_the_numbers(known, tmp_path):
    scores, md = score_json(known, tmp_path)
    assert "| Mean joint-angle error | 5° or less | 3.3°, met | n/a (no angle) | 2.0°, met | 2.8°, met |" in md
    assert "| Repetition counts exactly correct | at least 95% of sets | 50.0%, not met | 0.0%, not met | 100.0%, met | 50.0%, not met |" in md
    assert "| Feedback precision | at least 90% | 25.0%, not met | n/a, not measured | 66.7%, not met | 42.9%, not met |" in md
    assert "project goal, not a clinical standard" in md
    assert scores["targets"]["Feedback recall"]["all"] == {"value": pytest.approx(3 / 7), "met": False}


def test_lists_every_failure_and_splits_by_condition(known, tmp_path):
    _, md = score_json(known, tmp_path)
    for line in [
        "- dev/knee-2 (Seated knee extension): app 2, manual 3",
        "- dev/sts-1 (Sit-to-stand): app 0, manual 2",
        "- dev/knee-1: false positive, hold_break (KE-HOLD-BREAK) on app attempt 0 at 1.00 s–4.00 s, aligned with labeled attempt 0",
        "- dev/knee-1: false negative, hold_break in labeled attempt 1 at 5.10 s–7.20 s, no matching cue",
        "- dev/knee-2: false positive, insufficient_range (KE-RANGE-LOW) at 1.00 s, a cue for no attempt",
        "- dev/knee-2: false positive, insufficient_range (KE-RANGE-LOW) at 1.20 s, a cue for attempt 5, which was not logged (discarded)",
        "- dev/shoulder-1: false positive, trunk_lean (SR-LEAN) on app attempt 2 at 8.00 s–8.20 s, aligned with no labeled attempt",
        "- dev/shoulder-1: false negative, insufficient_range in labeled attempt 3 at 5.50 s–6.50 s, no matching cue",
        "- dev/sts-1: no session log: The set did not start: the framing check or calibration did not complete on this trace.",
        "- dev/knee-1: tracking lost at 8.90 s, paused after 300 ms",
        "- dev/knee-1: no reliable kneeFlexion within 100 ms of the reference reading at 9.00 s",
        "| dim | Seated knee extension | 1 | 5.0° | 0.0% | 0.0% | 0.0% |",
        "| bright | Seated knee extension | 1 | 2.5° | 100.0% | 50.0% | 50.0% |",
        "| alternate | Seated knee extension | 1 | 5.0° | 0.0% | 0.0% | 0.0% |",
    ]:
        assert line in md, line
    assert "SYNTHETIC" not in md


def test_alignment_and_nearest_frame_rules():
    labeled = [{"index": 0, "tStart": 0, "tEnd": 100}, {"index": 1, "tStart": 100, "tEnd": 200}]
    app = [{"index": 7, "tStart": 50, "t": 150}, {"index": 8, "tStart": 100, "t": 100}, {"index": 9, "tStart": 300, "t": 400}]
    assert align_attempts(app, labeled) == {7: 0, 8: None, 9: None}  # tie to the earlier; touching is no overlap

    rows = frames(1000, lambda t: float(t), unreliable=((400, 600),))
    assert nearest_reliable(rows, "kneeFlexion", 350) == (300.0, 300.0)  # tie: earlier frame
    assert nearest_reliable(rows, "kneeFlexion", 500) is None  # nearest reliable frames are 200 ms away
    assert nearest_reliable(rows, "kneeFlexion", 690) == (700.0, 700.0)
    assert nearest_reliable(rows, "shoulderElevation", 300) is None


def test_several_cues_of_one_category_in_one_labeled_attempt_count_once():
    labels = make_labels("x", attempts=[(0, 1000, ["hold_break"])])
    log = make_log(events=[attempt(0, 0, 400, False), attempt(1, 500, 900, False), cue("KE-HOLD-BREAK", 0, 100), cue("KE-HOLD-BREAK", 1, 600)])
    fb = feedback(log, labels)
    assert (fb.tp, fb.fp, fb.fn) == (1, 0, 0)


# --- Feedback delay from live logs (AC 21) ------------------------------------------------------


def live_log(exercise="shoulderRaise", side="left", clock="captureTime"):
    rows = frames(2000, exercise=exercise, reps=(1000,), extra={"trunkLean": lambda t: 0.0} if exercise == "shoulderRaise" else None)
    events = [
        attempt(0, 500, 1200, True),
        cue("SR-RANGE-GOOD", 0, 1000, 1000, 1020),  # 20 ms
        cue("SR-RANGE-GOOD", 0, 1100, 1100, 1130),  # 30 ms
        cue("SR-RANGE-LOW", None, 1200, 1500, 1529),  # 329 ms from onset, 29 from confirmation
        cue("SR-LEAN", None, 1300, 1700, 1800),  # 500 ms from onset, 100 from confirmation
        {"type": "tracking_lost", "t": 1904, "firstBadT": 1600},
        {"type": "tracking_lost", "t": 2000, "firstBadT": 800},
    ]
    return make_log(exercise=exercise, side=side, frame_rows=rows, events=events, clock=clock)


def test_feedback_delay_from_live_logs_with_known_delays(known, tmp_path):
    live = tmp_path / "live"
    live.mkdir()
    (live / "session-1.json").write_text(json.dumps(live_log()))
    (live / "session-2.json").write_text(json.dumps(live_log(clock="trace")))
    scores, md = score_json(known, tmp_path, "--live-logs", str(live))
    d = scores["delay"]["shoulderRaise"]
    assert d["onset"] == {"n": 4, "median": 179.5, "worst": 500}
    assert d["confirm"] == {"n": 4, "median": 29.5, "worst": 100}
    assert d["advice_onset"] == {"n": 2, "median": 414.5, "worst": 500}
    assert d["tracking_loss"] == {"n": 2, "median": 752, "worst": 1200}
    assert scores["delay"]["all"]["onset"]["n"] == 4  # the replayed log is left out
    assert "| Shoulder raise | 1 | 4 | 180 ms | 500 ms | 30 ms | 100 ms | 2 | 415 ms | 500 ms | yes | 2 | 752 ms | 1200 ms | 1 |" in md
    assert "session-2.json: replayed from a trace, so it has no display clock" in md


def test_without_live_logs_delay_is_not_measured(known, tmp_path):
    scores, md = score_json(known, tmp_path)
    assert "delay" not in scores
    assert "feedback delay is not measured here" in md


def test_live_folder_in_the_dataset_is_used_by_default(known, tmp_path):
    (known.root / "live").mkdir()
    (known.root / "live" / "session-1.json").write_text(json.dumps(live_log()))
    scores, _ = score_json(known, tmp_path)
    assert scores["delay"]["all"]["onset"]["n"] == 4


# --- Refusals -----------------------------------------------------------------------------------


@pytest.fixture
def test_split(dataset):
    """A dev video of subj-a and a test video of subj-b (test-only), both replayed at commit SHA."""
    dataset.video(make_labels("dev-1", manual=0), make_log())
    dataset.video(make_labels("test-1", split="test", manual=0, subject="subj-b", consent="consent-b", readings=[(500, "kneeFlexion", 40)]), make_log())
    return dataset


def run(ds, *args, capsys=None):
    code = main([str(ds.root), *args])
    return code, capsys.readouterr() if capsys else None


def test_test_split_scores_when_every_log_matches_the_lock(test_split, tmp_path, capsys):
    lock = write_lock(tmp_path / "lock.json")
    code, out = run(test_split, "--split", "test", "--lock", str(lock), capsys=capsys)
    assert code == 0, out.err
    assert "Every log matched it." in out.out and f"commit `{SHA}`" in out.out


def test_test_split_refuses_without_a_lock(test_split, tmp_path, capsys):
    code, out = run(test_split, "--split", "test", "--lock", str(tmp_path / "missing.json"), capsys=capsys)
    assert code == 1 and out.out == ""
    assert "no freeze lock" in out.err


def test_test_split_refuses_a_log_whose_config_differs_from_the_lock(test_split, tmp_path, capsys):
    tuned = copy.deepcopy(CONFIG)
    tuned["exercises"]["kneeExtension"]["toleranceDeg"] = 6
    (test_split.root / "test" / "test-1" / "log.json").write_text(json.dumps(make_log(config=tuned)))
    code, out = run(test_split, "--split", "test", "--lock", str(write_lock(tmp_path / "lock.json")), capsys=capsys)
    assert code == 1 and out.out == ""
    assert "test/test-1: config hash" in out.err and "differs from the locked config" in out.err


def test_test_split_refuses_a_log_from_another_commit(test_split, tmp_path, capsys):
    code, out = run(test_split, "--split", "test", "--lock", str(write_lock(tmp_path / "lock.json", git_sha="fedcba987654")), capsys=capsys)
    assert code == 1 and out.out == ""
    assert f"test/test-1: app.gitSha {SHA} differs from the locked commit fedcba987654" in out.err


def test_test_split_refuses_a_log_built_from_uncommitted_code(test_split, tmp_path, capsys):
    (test_split.root / "test" / "test-1" / "log.json").write_text(json.dumps(make_log(git_sha=f"{SHA}-dirty")))
    code, out = run(test_split, "--split", "test", "--lock", str(write_lock(tmp_path / "lock.json")), capsys=capsys)
    assert code == 1 and "built from uncommitted code" in out.err


def test_a_lock_cannot_name_a_dirty_build(test_split, tmp_path, capsys):
    code, out = run(test_split, "--split", "test", "--lock", str(write_lock(tmp_path / "lock.json", git_sha=f"{SHA}-dirty")), capsys=capsys)
    assert code == 1 and "freeze lock" in out.err and "is invalid" in out.err


def test_dev_split_needs_no_lock(test_split, tmp_path, capsys):
    code, _ = run(test_split, "--split", "dev", "--lock", str(tmp_path / "missing.json"), capsys=capsys)
    assert code == 0


@pytest.mark.parametrize(
    "tamper, message",
    [
        (lambda log: log["frames"][3].update(trackingOk=False, cue="KE-RANGE-LOW"), "advice cue KE-RANGE-LOW on a frame with unreliable tracking"),
        (lambda log: log["device"].update(clock="captureTime"), "dataset logs are replayed from the video's trace"),
        (lambda log: log.update(side="right"), "labels say kneeExtension left"),
    ],
)
def test_refuses_an_invalid_or_mismatched_log(test_split, capsys, tamper, message):
    log = make_log()
    tamper(log)
    (test_split.root / "dev" / "dev-1" / "log.json").write_text(json.dumps(log))
    code, out = run(test_split, "--split", "dev", capsys=capsys)
    assert code == 1 and out.out == ""
    assert message in out.err


def test_refuses_a_video_that_was_not_replayed(test_split, capsys):
    (test_split.root / "dev" / "dev-1" / "log.json").unlink()
    code, out = run(test_split, "--split", "dev", capsys=capsys)
    assert code == 1 and "no log.json and no no-log.txt" in out.err


def test_refuses_a_dataset_with_problems(test_split, capsys):
    (test_split.root / "test" / "dev-1").mkdir()
    (test_split.root / "test" / "dev-1" / "video.webm").write_bytes(b"other")
    code, out = run(test_split, "--split", "dev", capsys=capsys)
    assert code == 1 and "dev-1 is in both dev/ and test/" in out.err


# --- Live logs on the test split come from the frozen build (AC 21, R-E9) -------------------------


def test_test_split_delay_counts_only_live_logs_from_the_locked_build(test_split, tmp_path, capsys):
    tuned = copy.deepcopy(CONFIG)
    tuned["cues"]["dwellMs"]["SR-LEAN"] = 900
    live = tmp_path / "live"
    live.mkdir()
    (live / "session-frozen.json").write_text(json.dumps(live_log()))
    (live / "session-pre-freeze.json").write_text(json.dumps(live_log() | {"config": make_log(config=tuned)["config"]}))
    (live / "session-other-commit.json").write_text(json.dumps(live_log() | {"app": {"version": "0.0.0", "gitSha": "fedcba987654"}}))
    (live / "session-dirty.json").write_text(json.dumps(live_log() | {"app": {"version": "0.0.0", "gitSha": f"{SHA}-dirty"}}))
    out_json = tmp_path / "scores.json"
    code, out = run(test_split, "--split", "test", "--lock", str(write_lock(tmp_path / "lock.json")), "--live-logs", str(live), "--json", str(out_json), capsys=capsys)
    assert code == 0, out.err
    assert json.loads(out_json.read_text())["delay"]["all"]["onset"]["n"] == 4  # session-frozen.json only
    assert "session-pre-freeze.json: not from the frozen build (config hash" in out.out
    assert f"session-other-commit.json: not from the frozen build (app.gitSha fedcba987654 differs from the locked commit {SHA})" in out.out
    assert "session-dirty.json: not from the frozen build (built from uncommitted code" in out.out
    assert "Only live logs from the locked config and commit are counted." in out.out


def test_test_split_with_no_frozen_live_log_says_delay_is_not_measured(test_split, tmp_path, capsys):
    live = tmp_path / "live"
    live.mkdir()
    (live / "session-other-commit.json").write_text(json.dumps(live_log() | {"app": {"version": "0.0.0", "gitSha": "fedcba987654"}}))
    code, out = run(test_split, "--split", "test", "--lock", str(write_lock(tmp_path / "lock.json")), "--live-logs", str(live), capsys=capsys)
    assert code == 0, out.err
    assert "No usable live session log" in out.out and "session-other-commit.json: not from the frozen build" in out.out


def test_dev_split_does_not_check_live_logs_against_a_lock(known, tmp_path):
    live = tmp_path / "live"
    live.mkdir()
    (live / "session-other-commit.json").write_text(json.dumps(live_log() | {"app": {"version": "0.0.0", "gitSha": "fedcba987654"}}))
    scores, _ = score_json(known, tmp_path, "--live-logs", str(live))
    assert scores["delay"]["all"]["onset"]["n"] == 4
