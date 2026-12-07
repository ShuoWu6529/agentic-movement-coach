"""Labels against a second, independent labeling pass (SPEC R-E5, O-4b), and who may label a test take."""

import json

from coach_eval.agreement import agree_take, pair_attempts, summarize_agreement
from conftest import make_labels, make_log
from score import main as score_main
from test_validate_dataset import problems


def first_and_second():
    first = make_labels("knee-1", manual=2, assessed_by="ai",
                        readings=[(2000, "kneeFlexion", 10), (5000, "kneeFlexion", 20)],
                        attempts=[(1000, 3000, ["insufficient_range"]), (4000, 6000, []), (7000, 8000, ["hold_break"])])
    second = make_labels("knee-1", manual=3, assessed_by="ai",
                         readings=[(2050, "kneeFlexion", 12), (5200, "kneeFlexion", 30)],  # the second is 200 ms away: not paired
                         attempts=[(1100, 2900, ["insufficient_range", "hold_break"]), (4100, 6100, []), (9000, 9500, [])])
    return first, second


def test_known_agreement_for_one_take():
    first, second = first_and_second()
    t = agree_take("dev/knee-1", first, second)
    assert (t.attempts_first, t.attempts_second, t.paired) == (3, 3, 2)
    assert t.table == {"hold_break": [0, 0, 1, 1], "insufficient_range": [1, 0, 0, 1]}
    m = summarize_agreement([t])
    assert (m.both, m.first_only, m.second_only, m.neither) == (1, 0, 1, 2)
    assert m.issue_agreement == 0.75
    assert m.kappa == 0.5  # po 0.75, pe 0.25 × 0.5 + 0.75 × 0.5 = 0.5
    assert m.angle_pairs == 1 and m.mean_angle_diff == 2.0
    assert t.disagreements == [
        "dev/knee-1: repetition count 2 (first pass) against 3 (second pass)",
        "dev/knee-1: hold_break only in the second pass, attempt 0 / 0 at 1.00 s",
        "dev/knee-1: attempt 2 of the first pass (7.00–8.00 s, hold_break) has no counterpart in the other pass",
        "dev/knee-1: attempt 2 of the second pass (9.00–9.50 s, no issue) has no counterpart in the other pass",
    ]


def test_pairing_is_one_to_one_by_largest_overlap():
    a = [{"index": 0, "tStart": 0, "tEnd": 1000}, {"index": 1, "tStart": 1000, "tEnd": 2000}]
    b = [{"index": 0, "tStart": 500, "tEnd": 1900}]  # overlaps a0 by 500, a1 by 900
    assert pair_attempts(a, b) == [(1, 0)]
    assert pair_attempts(a, [{"index": 0, "tStart": 2000, "tEnd": 3000}]) == []  # touching is not overlapping


def test_kappa_is_not_defined_when_every_decision_is_the_same():
    first = make_labels("s", attempts=[(0, 100, [])])
    m = summarize_agreement([agree_take("s", first, first)])
    assert m.issue_agreement == 1.0 and m.kappa is None


def test_score_reports_labelers_and_agreement(dataset, tmp_path):
    first, second = first_and_second()
    folder = dataset.video(first, make_log())
    (folder / "labels-second.json").write_text(json.dumps(second))
    dataset.video(make_labels("knee-2", assessed_by="research-team"), make_log())
    out, js = tmp_path / "t.md", tmp_path / "s.json"
    assert score_main([str(dataset.root), "--split", "dev", "--out", str(out), "--json", str(js)]) == 0
    md = out.read_text()
    assert "Feedback labels assessed by: ai 1, research-team 1." in md
    assert "| Seated knee extension | 1 | 0/1 | 3 / 3 / 2 | 4 | 75.0% | 0.50 | 1 | 2.0° |" in md
    assert "- dev/knee-1: hold_break only in the second pass, attempt 0 / 0 at 1.00 s" in md
    data = json.loads(js.read_text())
    assert data["labelers"] == {"ai": 1, "research-team": 1}
    assert data["agreement"]["all"]["kappa"] == 0.5


def test_without_a_second_pass_agreement_is_not_measured(dataset, tmp_path):
    dataset.video(make_labels("knee-1"), make_log())
    out = tmp_path / "t.md"
    assert score_main([str(dataset.root), "--split", "dev", "--out", str(out)]) == 0
    assert "so label agreement is not measured" in out.read_text()


def test_who_may_label_a_test_take(dataset):
    # SPEC R-E5, AC 23, O-4b (decided 2026-12-07): the therapist, or with none, the AI labeler.
    kw = dict(split="test", subject="subj-b", consent="consent-b", readings=[(1, "kneeFlexion", 2)])
    dataset.video(make_labels("d1", assessed_by=None))  # optional on development takes
    dataset.video(make_labels("t-ai", assessed_by="ai", **kw))
    dataset.video(make_labels("t-pt", assessed_by="therapist", **kw))
    dataset.video(make_labels("t-team", assessed_by="research-team", **kw))
    dataset.video(make_labels("t-none", assessed_by=None, **kw))
    dataset.video(make_labels("t-syn", assessed_by="synthetic", **kw))
    found = problems(dataset)
    assert found == [
        "test/t-none/labels.json: no assessedBy on a test take: test therapistAttempts must be assessed by one of therapist, ai (R-E5, AC 23, SPEC O-4b)",
        "test/t-syn/labels.json: assessedBy 'synthetic' on a test take: test therapistAttempts must be assessed by one of therapist, ai (R-E5, AC 23, SPEC O-4b)",
        "test/t-syn/labels.json: assessedBy 'synthetic' is only for a synthetic dataset (the dry run)",
        "test/t-team/labels.json: assessedBy 'research-team' on a test take: test therapistAttempts must be assessed by one of therapist, ai (R-E5, AC 23, SPEC O-4b)",
    ]


def test_a_second_pass_must_label_the_same_take(dataset):
    first, second = first_and_second()
    folder = dataset.video(first)
    bad = dict(second, exercise="shoulderRaise", side="left", therapistAttempts=[{"index": 0, "tStart": 5, "tEnd": 1, "issues": ["trunk_lean"]}])
    del bad["assessedBy"]
    bad["referenceAngles"] = []
    (folder / "labels-second.json").write_text(json.dumps(bad))
    found = problems(dataset)
    assert "dev/knee-1/labels-second.json: exercise 'shoulderRaise' differs from labels.json ('kneeExtension')" in found
    assert "dev/knee-1/labels-second.json: no assessedBy: say who wrote the second pass (SPEC O-4b)" in found
    assert "dev/knee-1/labels-second.json: therapistAttempts[0]: tEnd must be after tStart" in found
    (folder / "labels-second.json").write_text("{")
    assert any("labels-second.json" in p for p in problems(dataset))
