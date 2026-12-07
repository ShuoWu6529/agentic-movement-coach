#!/usr/bin/env python3
"""Checks the evaluation dataset's layout, labels, consent references and dev/test separation.

    python3 eval/validate_dataset.py DATASET [--complete]

Always checked: dataset.json and every labels.json against their schemas; a label file and one video
file per video; label details (folder name, split, joints and issue categories the exercise has,
attempt times); every label's consent ID listed for that volunteer (AC 22); no video in both dev/ and
test/, by ID or by file content (R-E2); and, once the test split has videos, a volunteer who appears
only in the test set or a recorded reason (AC 22, R-E1). For each test video (AC 23): a reference angle
for the exercises that measure one, and the therapist's attempts whenever repetitions were counted, and no provisional research-team labels (SPEC O-4b). No
trace.json larger than the app's camera size, 1280x720 (every take is extracted with --fit 1280x720, M7).

--complete adds the checks for the finished dataset (M8): several sets of each exercise from every
volunteer (AC 22), and test videos of sit-to-stand and shoulder raise from at least two camera positions and of knee extension
from its standard position only (R-E6, AC 26).
There is no minimum number of volunteers, and one lighting condition is enough (SPEC R-E1, R-E6 and
AC 22, 26, amended 2026-12-06).

Exit status 0 when there is no problem, 1 otherwise, 2 on bad usage.
"""

from __future__ import annotations

import argparse
import sys
from collections import Counter
from pathlib import Path

from coach_eval.common import EvalError
from coach_eval.dataset import dataset_problems, load_dataset


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("dataset", type=Path)
    ap.add_argument("--complete", action="store_true", help="also check the finished dataset's coverage (M8)")
    args = ap.parse_args(argv)
    try:
        ds, problems = load_dataset(args.dataset)
    except EvalError as e:
        print(f"validate_dataset: {e}", file=sys.stderr)
        return 2
    problems += dataset_problems(ds, complete=args.complete)

    counts = Counter(v.split for v in ds.videos)
    subjects = {v.labels["subjectId"] for v in ds.videos if v.labels}
    kind = "synthetic dataset" if ds.synthetic else "dataset"
    print(f"{kind} {args.dataset}: {counts['dev']} dev and {counts['test']} test videos, {len(subjects)} volunteers")
    for p in problems:
        print(f"  problem: {p}")
    print(f"validate_dataset: {len(problems)} problem(s)", file=sys.stderr)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
