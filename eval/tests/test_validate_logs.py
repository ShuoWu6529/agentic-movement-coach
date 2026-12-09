"""validate_logs.py (AC 18, 20): schema, config hash and invariants, in step with the app's checks."""

import copy
import json

from coach_eval.invariants import invariant_problems, log_problems
from conftest import as_v3, as_v4, attempt, cue, frames, make_log, run_node
from validate_logs import main


def good_log():
    rows = frames(3000, lambda t: 40.0 - t / 100, reps=(2000,), unreliable=((2500, 2700),))
    return make_log(frame_rows=rows, events=[attempt(0, 500, 2200, True), cue("KE-HOLD-DONE", 0, 2000), cue("KE-RANGE-LOW", None, 1500, 1800, 1830)])


def test_a_clean_log_has_no_problems():
    assert log_problems(good_log()) == []


def test_a_v3_log_with_a_recording_and_spoken_cues_has_no_problems():
    log = as_v3(good_log(), recording={"startT": 120.5, "mimeType": "video/mp4;codecs=vp9"}, spoken_after=40)
    assert log_problems(log) == []
    assert log_problems(as_v3(good_log())) == []


def test_a_v3_log_has_the_same_invariant_problems_as_v2():
    log = good_log()
    i = next(i for i, f in enumerate(log["frames"]) if not f["trackingOk"])
    log["frames"][i]["cue"] = "KE-RANGE-LOW"
    assert log_problems(as_v3(log, recording={"startT": 0, "mimeType": "video/webm"})) == log_problems(log)


def test_v2_logs_cannot_carry_v3_fields_and_v3_recording_blocks_are_checked():
    v2 = good_log()
    v2["recording"] = {"startT": 0, "mimeType": "video/mp4"}
    assert log_problems(v2) and all(p.startswith("schema: ") for p in log_problems(v2))
    spoken = as_v3(good_log(), spoken_after=10)
    spoken["schemaVersion"] = 2
    assert log_problems(spoken) and all(p.startswith("schema: ") for p in log_problems(spoken))
    for bad in ({"startT": -5, "mimeType": "video/mp4"}, {"startT": 0, "mimeType": ""}, {"startT": 0}):
        found = log_problems(as_v3(good_log(), recording=bad))
        assert found and all(p.startswith("schema: ") for p in found)


def test_a_v4_log_with_a_routine_block_has_no_problems_and_v3_cannot_carry_one():
    """Session log v4 (v3 app, SPEC R-W10): an optional routine block; nothing else changes."""
    assert log_problems(as_v4(good_log(), routine={"name": "Seated knees", "index": 2, "count": 2})) == []
    assert log_problems(as_v4(good_log())) == []
    v3 = as_v3(good_log())
    v3["routine"] = {"name": "Seated knees", "index": 1, "count": 2}
    assert log_problems(v3) and all(p.startswith("schema: ") for p in log_problems(v3))
    for bad in ({"name": "", "index": 1, "count": 1}, {"name": "x", "index": 0, "count": 1}, {"name": "x", "index": 1, "count": 13}, {"name": "x", "index": 1}):
        found = log_problems(as_v4(good_log(), routine=bad))
        assert found and all(p.startswith("schema: ") for p in found)
    assert log_problems(as_v4(good_log(), routine={"name": "x", "index": 3, "count": 2})) == ["routine: set 3 of a routine of 2 sets"]


def test_flags_an_advice_rule_id_on_an_unreliable_frame():
    log = good_log()
    i = next(i for i, f in enumerate(log["frames"]) if not f["trackingOk"])
    log["frames"][i]["cue"] = "KE-RANGE-LOW"
    assert log_problems(log) == [f"frames[{i}]: advice cue KE-RANGE-LOW on a frame with unreliable tracking"]


def test_flags_positive_feedback_on_an_unreliable_frame_but_allows_status_messages():
    log = good_log()
    bad = [i for i, f in enumerate(log["frames"]) if not f["trackingOk"]]
    log["frames"][bad[0]]["cue"] = "KE-HOLD-DONE"
    log["frames"][bad[1]]["cue"] = "ST-TRACKING-LOST"
    assert log_problems(log) == [f"frames[{bad[0]}]: positive cue KE-HOLD-DONE on a frame with unreliable tracking"]


def test_flags_a_cue_committed_on_an_unreliable_frame():
    log = good_log()
    log["events"].append(cue("KE-HOLD-BREAK", 0, 2500))
    assert "events[3]: cue KE-HOLD-BREAK committed on a frame without reliable tracking" in log_problems(log)


def test_flags_a_config_that_does_not_match_its_hash():
    log = good_log()
    log["config"]["value"]["exercises"]["kneeExtension"]["holdSeconds"] = 1
    assert log_problems(log)[0].startswith("config.hash ")


def test_reports_schema_errors_before_anything_else():
    log = good_log()
    del log["observerNote"]
    log["frames"][0]["trackingOk"] = "yes"
    found = log_problems(log)
    assert found and all(p.startswith("schema: ") for p in found)


def tampered_logs():
    base = good_log()
    out = [base]

    def variant(fn):
        v = copy.deepcopy(base)
        fn(v)
        out.append(v)

    variant(lambda v: v["frames"][3].update(t=v["frames"][2]["t"]))
    variant(lambda v: v["frames"][-1].update(rep=0))
    variant(lambda v: v["frames"][26].update(cue="SR-LEAN"))
    variant(lambda v: v["frames"][4].update(cue="NOPE-1"))
    variant(lambda v: v["frames"][5].update(cue="SR-LEAN"))
    variant(lambda v: v["events"].append(cue("ST-READY-RESUME", None, 100)))
    variant(lambda v: v["events"].append(cue("STS-RISE-FAST", None, 100)))
    variant(lambda v: v["events"].append(cue("KE-RANGE-LOW", 0, 300, 200, 250)))
    variant(lambda v: v["events"].append(attempt(1, 900, 800, False)))
    variant(lambda v: v["events"].append({"type": "tracking_lost", "t": 2600, "firstBadT": 2700}))
    variant(lambda v: v["events"].append(attempt(1, 2800, 2900, True)))
    variant(lambda v: v.update(schemaVersion=4, routine={"name": "Seated knees", "index": 3, "count": 2}))
    return out


def test_gives_the_same_problems_as_the_app_invariants():
    # Each tampered log through src/core/log/invariants.ts and through the Python port.
    logs = tampered_logs()
    out = run_node(
        """
        import { readFileSync } from 'node:fs';
        import { importTs } from './scripts/lib/core.mjs';
        const { logInvariantProblems } = await importTs('src/core/log/invariants.ts');
        console.log(JSON.stringify(JSON.parse(readFileSync(process.argv[1], 'utf8')).map(logInvariantProblems)));
        """,
        logs,
    )
    ts = json.loads(out)
    py = [invariant_problems(log) for log in logs]
    assert py == ts
    assert py[0] == [] and all(p for p in py[1:]), "every tampered log should have a problem"


def test_cli_exit_status_and_directory_search(tmp_path, capsys):
    good, bad = tmp_path / "a" / "log.json", tmp_path / "b" / "session-x.json"
    for p in (good, bad):
        p.parent.mkdir()
    good.write_text(json.dumps(good_log()))
    log = good_log()
    log["frames"][26]["cue"] = "KE-RANGE-LOW"
    bad.write_text(json.dumps(log))
    (tmp_path / "a" / "labels.json").write_text("{}")  # not a log: ignored when searching a folder
    assert main([str(good)]) == 0
    assert main([str(tmp_path)]) == 1
    out = capsys.readouterr().out
    assert "advice cue KE-RANGE-LOW on a frame with unreliable tracking" in out
    assert "labels.json" not in out
    assert main([str(tmp_path / "empty")]) == 2
