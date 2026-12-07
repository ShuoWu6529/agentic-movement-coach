"""check_report.py: a filled-in report agrees with score.py's test-split tables (AC 21, 23, 25-27, 29).

The tables come from score.py on a hand-built test split with a count error, incorrect feedback and a
tracking loss; the report is the M7 template (kept as a fixture since M8 filled in the real report) with
those tables pasted in. No real people."""

import json
import re

import pytest

from check_report import main
from coach_eval.common import ROOT
from coach_eval.report_check import PLACEHOLDER, report_problems, sections
from conftest import SHA, attempt, cue, frames, make_labels, make_log, write_lock
from score import main as score_main
from test_report_template import placeholder_problems
from test_score import live_log

TEMPLATE = (ROOT / "eval/tests/fixtures/evaluation-report-template.md").read_text(encoding="utf-8")


def build_split(ds, method="goniometer"):
    ds.video(make_labels("dev-1"), make_log())
    # Test: two counted holds, the app counted one; a missed hold_break, a false range cue; tracking lost.
    rows = frames(6000, lambda t: 12.0 if t == 1500 else 40.0, unreliable=((4000, 4300),), reps=(1500,))
    events = [
        attempt(0, 1000, 2000, True), attempt(1, 2500, 3500, False, ["insufficient_range"]),
        cue("KE-RANGE-LOW", 1, 3500, 3800),
        {"type": "tracking_lost", "t": 4250, "firstBadT": 4000},
    ]
    ds.video(
        make_labels("test-1", split="test", subject="subj-b", consent="consent-b", manual=2, lighting="bright",
                    readings=[(1500, "kneeFlexion", 10), (4100, "kneeFlexion", 30)],
                    attempts=[(900, 2100, ["hold_break"]), (2400, 3600, [])]),
        make_log(frame_rows=rows, events=events),
    )
    labels = ds.root / "test" / "test-1" / "labels.json"
    lab = json.loads(labels.read_text())
    for r in lab["referenceAngles"]:
        r["method"] = method
    labels.write_text(json.dumps(lab))
    return ds


def score_split(dataset, tmp_path, method="goniometer"):
    """(tables text, lock path) for a test split scored against the lock, with one frozen live log."""
    build_split(dataset, method)
    lock = write_lock(tmp_path / "lock.json", tag="config-1.0.0-frozen")
    live = tmp_path / "live"
    live.mkdir()
    (live / "session-1.json").write_text(json.dumps(live_log()))
    tables = tmp_path / "tables-test.md"
    assert score_main([str(dataset.root), "--split", "test", "--lock", str(lock), "--live-logs", str(live), "--out", str(tables)]) == 0
    return tables.read_text(encoding="utf-8"), lock


@pytest.fixture
def scored(dataset, tmp_path):
    return score_split(dataset, tmp_path)


VIDEO_LIMITATION = f"**Reference angles from the video.** **{PLACEHOLDER}:** if video goniometry was used"


def keep_limitation(report: str, heading: str) -> str:
    """Keeps one of the template's either-or limitation lines, dropping its instruction to the author."""
    return re.sub(rf"(- \*\*{re.escape(heading)}\.\*\* )\*\*{re.escape(PLACEHOLDER)}:\*\* .*?delete this instruction: ", r"\1", report, count=1)


def fill(template: str, tables: str, method_text: str = "Readings with a goniometer.", keep_video_limitation: bool = False, labeler: str = "therapist") -> str:
    """The template filled in as the M8 instructions say: tables pasted, a note after one failure."""
    tab = sections(tables)
    lock = re.search(r"config `([^`]+)` \(([0-9a-f]+)…\), commit `([0-9a-f]+)`, tag `([^`]+)`", tables)
    assert lock
    version, h, sha, tag = lock.groups()
    failures = tab["Failures (AC 26)"].replace("no matching cue", "no matching cue (the hold broke for under one frame)", 1)
    body = {
        "Summary": "Synthetic test text for the checker. Two of four targets were met.\n",
        "Sample and consent": "Two volunteers, one test-only, each with a documented consent record.\n",
        "Method": f"{method_text} Frozen config `{version}`, hash `{h}`, commit `{sha}`, tag `{tag}`.\n",
        "Results per exercise (AC 24)": tab["Accuracy per exercise (AC 24)"],
        "Label agreement (R-E5, O-4b)": tab["Label agreement (R-E5, O-4b)"],
        "Prototype targets (AC 25)": tab["Prototype targets (AC 25)"],
        "Lighting and camera position (AC 26)": tab["Lighting and camera position (AC 26)"],
        "Failures (AC 26, R-E7)": failures,
        "Feedback delay (AC 21)": tab["Feedback delay (AC 21)"] + "\nOne laptop, desktop Chrome.\n",
    }
    if labeler == "ai":
        body["Method"] += "Feedback labels by an AI labeler (Claude) under the written guide; a second independent AI pass.\n"
    out = template.replace("Status: **template**", "Status: **filled in**")
    out = keep_limitation(out, "No therapist" if labeler == "ai" else "One therapist's assessment")
    for head, text in body.items():
        out = re.sub(rf"(^## {re.escape(head)}\n)(.*?)(?=^## |\Z)", lambda m: m.group(1) + "\n" + text.strip() + "\n\n", out, count=1, flags=re.M | re.S)
    out = out.replace(f"**Tested setup.** **{PLACEHOLDER}:** list the computers, browsers and webcams tested, and any not tested (O-6, O-12).", "**Tested setup.** One laptop.")
    if keep_video_limitation:
        out = out.replace(VIDEO_LIMITATION, "**Reference angles from the video.** Joint centres were marked by hand on the same frames")
    out = "\n".join(ln for ln in out.splitlines() if PLACEHOLDER not in ln) + "\n"
    return out.replace("- [ ]", "- [x]")


def test_a_filled_report_that_matches_the_tables_passes(scored, tmp_path, capsys):
    tables, lock = scored
    report = fill(TEMPLATE, tables)
    assert report_problems(report, tables, json.loads(lock.read_text())) == []
    assert placeholder_problems(report) == []  # the CI template test also passes on a completed report
    (tmp_path / "report.md").write_text(report)
    (tmp_path / "tables.md").write_text(tables)
    assert main([str(tmp_path / "tables.md"), "--report", str(tmp_path / "report.md"), "--lock", str(lock)]) == 0
    assert "Not checked here (human review)" in capsys.readouterr().out


def test_the_tables_have_what_the_check_compares(scored):
    tables, _ = scored
    assert "test/test-1 (Seated knee extension): app 1, manual 2" in tables
    assert "false negative, hold_break" in tables and "false positive, insufficient_range" in tables
    assert "tracking lost at 4.00 s" in tables and "no reliable kneeFlexion within 100 ms" in tables
    assert "Reference angles by method: goniometer 2." in tables
    assert "Scores come from replays of each video's pose trace at the video's frame rate" in tables


def test_video_goniometry_must_be_named_with_its_limitation(dataset, tmp_path):
    # SPEC O-3 (amended 2026-12-06): reference angles may come from video goniometry; the report must say
    # so in Method and keep the limitation on what it measures.
    tables, lock = score_split(dataset, tmp_path, method="video-goniometry")
    lock_value = json.loads(lock.read_text())
    assert "Reference angles by method: video-goniometry 2." in tables
    found = report_problems(fill(TEMPLATE, tables), tables, lock_value)
    assert "Method does not name video-goniometry, which the test labels used for reference angles (AC 23, SPEC O-3)" in found
    assert any(p.startswith("Limitations lack 'Reference angles from the video'") for p in found)
    ok = fill(TEMPLATE, tables, method_text="Reference angles by video goniometry (SPEC O-3), marked by a research team member.", keep_video_limitation=True)
    assert report_problems(ok, tables, lock_value) == []


def test_the_unfilled_template_fails(scored):
    tables, lock = scored
    found = report_problems(TEMPLATE, tables, json.loads(lock.read_text()))
    assert "the status line still says template" in found
    assert any(p.startswith("line ") and "template placeholder left" in p for p in found)
    assert any(p.startswith("'Prototype targets (AC 25)' lacks this row") for p in found)
    assert any(p.startswith("'Failures (AC 26, R-E7)' does not list: test/test-1 (Seated knee extension): app 1, manual 2") for p in found)
    assert any(p.startswith("repository checklist item not ticked") for p in found)
    assert "Method does not give the frozen tag config-1.0.0-frozen (R-E9)" in found


@pytest.mark.parametrize(
    "tamper, message",
    [
        # A target verdict or number edited by hand.
        (lambda r: r.replace(", not met |", ", met |", 1), "'Prototype targets (AC 25)' lacks this row from score.py, or it differs"),
        (lambda r: re.sub(r"(\| Seated knee extension \| 1 \| )[\d.]+°", r"\g<1>1.0°", r, count=1), "'Results per exercise (AC 24)' lacks this row"),
        # A failure left out (AC 26).
        (lambda r: "\n".join(ln for ln in r.splitlines() if "tracking lost at" not in ln), "'Failures (AC 26, R-E7)' does not list: test/test-1: tracking lost at 4.00 s"),
        # A lighting row left out.
        (lambda r: "\n".join(ln for ln in r.splitlines() if not ln.startswith("| bright |")), "'Lighting and camera position (AC 26)' lacks this row"),
        # The delay table left out (AC 21).
        (lambda r: "\n".join(ln for ln in r.splitlines() if not ln.startswith("| Shoulder raise |")), "'Feedback delay (AC 21)' lacks this row"),
        # Method without the instrument or the frozen commit.
        (lambda r: r.replace("Readings with a goniometer.", "Readings by hand."), "Method does not name goniometer, which the test labels used"),
        (lambda r: r.replace(f"commit `{SHA}`", "commit `?`"), f"Method does not give the frozen commit {SHA} (R-E9)"),
        # Limitations, framing and the checklist (AC 27, 29).
        (lambda r: r.replace("- **Small sample.** The pilot", "- The pilot"), "Limitations do not say 'small sample' (AC 27)"),
        (lambda r: r.replace("- **Feasibility pilot.** This is a feasibility pilot, built", "- This was built"), "Limitations do not say 'feasibility pilot' (AC 27)"),
        (lambda r: "\n".join(ln for ln in r.splitlines() if not ln.startswith("- **Scores from replays.**")), "Limitations do not say the scores come from replays at the video's frame rate"),
        (lambda r: r.replace("- [x] This report.", "- [ ] This report."), "repository checklist item not ticked: This report. (AC 29)"),
        (lambda r: r.replace("project goals, not clinical standards", "goals"), "the report does not say the prototype targets are project goals, not clinical standards (SPEC 4.5)"),
        # A section removed.
        (lambda r: r.replace("## Feedback delay (AC 21)", "## Delay"), "no '## Feedback delay (AC 21)' section"),
    ],
)
def test_each_shortfall_is_named(scored, tamper, message):
    tables, lock = scored
    report = tamper(fill(TEMPLATE, tables))
    found = report_problems(report, tables, json.loads(lock.read_text()))
    assert any(p.startswith(message) or p == message for p in found), found


def test_a_note_after_a_failure_is_allowed_but_a_changed_failure_is_not(scored):
    tables, lock = scored
    report = fill(TEMPLATE, tables)
    assert "no matching cue (the hold broke for under one frame)" in report
    changed = report.replace("false negative, hold_break in labeled attempt 0", "false negative, hold_break in labeled attempt 1")
    found = report_problems(changed, tables, json.loads(lock.read_text()))
    assert any("does not list: test/test-1: false negative, hold_break in labeled attempt 0" in p for p in found)


def test_tables_must_be_the_locked_real_test_split(scored, dataset, tmp_path):
    tables, lock = scored
    report = fill(TEMPLATE, tables)
    lock_value = json.loads(lock.read_text())
    assert "the tables are from the synthetic dry run, which is not a result" in report_problems(
        report, tables.replace("Dataset:", "**SYNTHETIC DRY RUN.** x\n\nDataset:", 1), lock_value)
    other = dict(lock_value, gitSha="fedcba987654")
    assert f"the tables were scored against commit {SHA}, but the freeze lock has fedcba987654" in report_problems(report, tables, other)
    assert "no committed freeze lock to compare the tables with (eval/freeze.lock.json)" in report_problems(report, tables, None)

    dev = tmp_path / "tables-dev.md"
    assert score_main([str(dataset.root), "--split", "dev", "--out", str(dev)]) == 0
    found = report_problems(report, dev.read_text(), lock_value)
    assert any(p.startswith("the tables are not score.py's output for the test split") for p in found)
    assert "the tables name no freeze lock: the test split must be scored against it (R-E9)" in found


def test_delay_must_be_measured_from_frozen_live_logs(scored, dataset, tmp_path):
    _, lock = scored
    tables = tmp_path / "no-live.md"
    assert score_main([str(dataset.root), "--split", "test", "--lock", str(lock), "--live-logs", "--out", str(tables)]) == 0
    text = tables.read_text()
    found = report_problems(fill(TEMPLATE, text), text, json.loads(lock.read_text()))
    assert any(p.startswith("score.py measured no feedback delay") for p in found)


def test_delay_needs_measured_cues_not_just_rows(scored, dataset, tmp_path):
    # PR #26 review: a frozen-build live log with no cue events still gives delay rows (0 cues, "not
    # measured"); the report must not pass on them (AC 21).
    _, lock = scored
    live = tmp_path / "live-no-cues"
    live.mkdir()
    log = live_log()
    log["events"] = [e for e in log["events"] if e["type"] != "cue"]
    (live / "session-1.json").write_text(json.dumps(log))
    tables = tmp_path / "no-cues.md"
    assert score_main([str(dataset.root), "--split", "test", "--lock", str(lock), "--live-logs", str(live), "--out", str(tables)]) == 0
    text = tables.read_text()
    assert "| All exercises | 1 | 0 |" in text and "not measured" in text
    found = report_problems(fill(TEMPLATE, text), text, json.loads(lock.read_text()))
    assert any(p.startswith("the live logs from the frozen build hold no cue (0 cues, median not measured)") for p in found), found


def test_cli_refuses_missing_files(tmp_path, capsys):
    assert main([str(tmp_path / "missing.md")]) == 2
    assert "no such file" in capsys.readouterr().err


def test_cli_fails_on_the_template(scored, tmp_path):
    tables, lock = scored
    (tmp_path / "tables.md").write_text(tables)
    assert main([str(tmp_path / "tables.md"), "--lock", str(lock)]) == 1



def test_ai_labels_need_method_limitation_and_a_second_pass(dataset, tmp_path):
    # SPEC R-E5, AC 23, O-4b (decided 2026-12-07): with no therapist, the AI labeler's labels, stated in
    # Method and Limitations, with a second independent pass whose agreement is in the report.
    build_split(dataset)
    folder = dataset.root / "test" / "test-1"
    lab = json.loads((folder / "labels.json").read_text())
    lab["assessedBy"] = "ai"
    (folder / "labels.json").write_text(json.dumps(lab))
    lock = write_lock(tmp_path / "lock.json", tag="config-1.0.0-frozen")
    live = tmp_path / "live"
    live.mkdir()
    (live / "session-1.json").write_text(json.dumps(live_log()))

    def tables_now():
        out = tmp_path / "t.md"
        assert score_main([str(dataset.root), "--split", "test", "--lock", str(lock), "--live-logs", str(live), "--out", str(out)]) == 0
        return out.read_text()

    lock_value = json.loads(lock.read_text())
    t = tables_now()
    assert "Feedback labels assessed by: ai 1." in t
    found = report_problems(fill(TEMPLATE, t, labeler="ai"), t, lock_value)
    assert "the test labels are an AI labeler's but no take has a second, independent labeling pass (labels-second.json; SPEC O-4b)" in found

    second = dict(lab, therapistAttempts=[{"index": 0, "tStart": 950, "tEnd": 2100, "issues": []}, {"index": 1, "tStart": 2400, "tEnd": 3600, "issues": ["insufficient_range"]}])
    (folder / "labels-second.json").write_text(json.dumps(second))
    t = tables_now()
    ok = fill(TEMPLATE, t, labeler="ai")
    assert report_problems(ok, t, lock_value) == []
    assert placeholder_problems(ok) == []

    no_method = ok.replace("Feedback labels by an AI labeler (Claude)", "Feedback labels by Claude")
    assert "Method does not say the feedback labels were written by an AI labeler (SPEC R-E5, O-4b)" in report_problems(no_method, t, lock_value)
    no_lim = "\n".join(ln for ln in ok.splitlines() if not ln.startswith("- **No therapist.**"))
    assert any(p.startswith("Limitations lack 'No therapist'") for p in report_problems(no_lim, t, lock_value))
    wrong = ok.replace("- **No therapist.**", "- **One therapist's assessment.** Feedback quality is measured against a single physical therapist's labels.\n- **No therapist.**")
    assert any(p.startswith("Limitations keep 'One therapist's assessment'") for p in report_problems(wrong, t, lock_value))
    dropped = "\n".join(ln for ln in ok.splitlines() if "hold_break only in the first pass" not in ln)
    assert any(p.startswith("'Label agreement (R-E5, O-4b)' does not list: test/test-1: hold_break only in the first pass") for p in report_problems(dropped, t, lock_value))
