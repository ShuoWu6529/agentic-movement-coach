"""scripts/tune.mjs (M7, R-E9): candidate configs are compared on the development split only, on a copy,
so the dataset's own logs are untouched and the test split is never opened. Synthetic data, no real people."""

import json
import os
import stat
import subprocess
import sys

import pytest

from coach_eval.common import ROOT
from conftest import CONFIG, node


@pytest.fixture(scope="module")
def dataset(tmp_path_factory):
    out = tmp_path_factory.mktemp("tune") / "dataset"
    script = f"import('./scripts/eval-dry-run.mjs').then((m) => m.buildDryRun({json.dumps(str(out))}))"
    r = subprocess.run([node(), "--input-type=module", "-e", script], cwd=ROOT, capture_output=True, text=True, timeout=300)
    assert r.returncode == 0, r.stderr
    return out


def candidate(path, **changes):
    c = json.loads(json.dumps(CONFIG))
    c["configVersion"] = "0.5-dev-test"
    c["exercises"]["kneeExtension"]["toleranceDeg"] = changes.get("knee_tol", 25)
    c["exercises"]["shoulderRaise"]["leanToleranceDeg"] = changes.get("lean_tol", 3)
    path.write_text(json.dumps(c, indent=2))
    return path


def tune(*args):
    return subprocess.run([node(), "scripts/tune.mjs", *map(str, args), "--python", sys.executable], cwd=ROOT, capture_output=True, text=True, timeout=600)


def test_compares_candidates_on_dev_only_and_leaves_the_dataset_alone(dataset, tmp_path):
    cand = candidate(tmp_path / "wide.json")
    test_dir = dataset / "test"
    mode = test_dir.stat().st_mode
    if os.geteuid() != 0:  # root ignores permissions, so this part proves nothing there
        test_dir.chmod(0)
    try:
        r = tune("--dataset", dataset, "--config", cand, "--out", tmp_path / "out")
    finally:
        test_dir.chmod(stat.S_IMODE(mode))
    assert r.returncode == 0, r.stderr

    current = json.loads((tmp_path / "out/current/scores-dev.json").read_text())["byExercise"]["all"]
    wide = json.loads((tmp_path / "out/wide/scores-dev.json").read_text())["byExercise"]["all"]
    assert (current["sets"], current["tp"], current["fp"], current["fn"]) == (3, 5, 1, 2)  # the dry run's dev answers
    assert (wide["tp"], wide["fn"], wide["exact_sets"]) == (4, 3, 2)  # a wider knee band misses the short attempts

    md = (tmp_path / "out/comparison.md").read_text()
    assert "SYNTHETIC DRY RUN" in md and "The test split was not opened." in md
    assert "- exercises.kneeExtension.toleranceDeg: 5 → 25" in md
    assert not list(dataset.glob("*/*/log.json")) and not list(dataset.glob("*/*/no-log.txt"))
    assert not list((tmp_path / "out").glob("*/dataset/test"))


def test_refuses_the_test_split(dataset, tmp_path):
    r = tune("--dataset", dataset, "--config", candidate(tmp_path / "c.json"), "--out", tmp_path / "out", "--split", "test")
    assert r.returncode == 2 and "development split only" in r.stderr
    assert not (tmp_path / "out").exists()


def test_an_invalid_candidate_stops_before_anything_is_written(dataset, tmp_path):
    bad = candidate(tmp_path / "bad.json", knee_tol=60)  # start angle 60 is no longer above target + tolerance
    r = tune("--dataset", dataset, "--config", bad, "--out", tmp_path / "out")
    assert r.returncode != 0 and "is invalid" in r.stderr
    assert not (tmp_path / "out").exists()
