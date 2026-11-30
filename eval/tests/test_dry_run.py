"""The M6 exit dry run end to end (scripts/eval-dry-run.mjs): synthetic traces through the app's core in
Node (replay), then validate_dataset.py and score.py, against answers known from the movement plan."""

import json
import subprocess
import sys

import pytest

from coach_eval.common import ROOT
from conftest import node


@pytest.fixture(scope="module")
def dry_run(tmp_path_factory):
    out = tmp_path_factory.mktemp("dry-run")
    r = subprocess.run([node(), "scripts/eval-dry-run.mjs", "--out", str(out), "--python", sys.executable], cwd=ROOT, capture_output=True, text=True, timeout=600)
    assert r.returncode == 0, r.stderr
    return out, r.stderr


def counts(summary):
    return summary["sets"], summary["exact_sets"], summary["tp"], summary["fp"], summary["fn"]


def test_dev_split_gives_the_known_answers(dry_run):
    out, _ = dry_run
    by = json.loads((out / "scores-dev.json").read_text())["byExercise"]
    assert counts(by["kneeExtension"]) == (1, 1, 2, 1, 1)
    assert counts(by["sitToStand"]) == (1, 1, 1, 0, 0)
    assert counts(by["shoulderRaise"]) == (1, 1, 2, 0, 1)
    for ex in ("kneeExtension", "shoulderRaise"):
        assert by[ex]["readings_missing"] == 0 and by[ex]["mean_angle_error"] < 2.5
    md = (out / "tables-dev.md").read_text()
    assert "SYNTHETIC DRY RUN" in md and "## Accuracy per exercise (AC 24)" in md


def test_test_split_gives_the_known_answers_or_is_refused_on_a_dirty_tree(dry_run):
    out, log = dry_run
    if not (out / "scores-test.json").exists():
        assert "the test split was refused, as it must be" in log
        pytest.skip("uncommitted changes: the test split is refused (checked above); commit to score it")
    scores = json.loads((out / "scores-test.json").read_text())
    by = scores["byExercise"]
    assert counts(by["kneeExtension"]) == (2, 1, 2, 0, 0)
    assert counts(by["sitToStand"]) == (2, 2, 2, 0, 1)
    assert counts(by["shoulderRaise"]) == (2, 2, 3, 1, 0)
    assert counts(by["all"]) == (6, 5, 7, 1, 1)
    assert by["kneeExtension"]["readings_missing"] == 1  # the reading taken while the camera was covered
    md = (out / "tables-test.md").read_text()
    assert "Every log matched it." in md
    assert "- test/kneeExtension-testB (Seated knee extension): app 1, manual 2" in md
    assert "- test/kneeExtension-testB: tracking lost at" in md
