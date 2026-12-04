#!/usr/bin/env python3
"""Checks the filled-in evaluation report against score.py's tables for the test split (M8).

    python3 eval/check_report.py TABLES.md [--report docs/evaluation-report.md] [--lock eval/freeze.lock.json]

TABLES.md is what `score.py DATASET --split test --live-logs ... --out TABLES.md` wrote. The check
fails when the report still has template placeholders or a missing section; when the tables are not
the real test split scored against the committed freeze lock; when a row of the per-exercise, target,
lighting, camera-position or delay table is missing or differs; when a count error, incorrect-feedback
case or tracking failure is not listed; or when the method, limitations, target framing or
repository checklist fall short of AC 23, 25-27 and 29. Details are in coach_eval/report_check.py.

It does not judge the prose (summary, notes on each failure) or the consent records; those stay a
human review.

Exit status 0 when there is no problem, 1 otherwise, 2 on bad usage.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from coach_eval.common import DEFAULT_LOCK, LOCK_SCHEMA, ROOT, EvalError, load_json, schema_problems
from coach_eval.report_check import report_problems

DEFAULT_REPORT = ROOT / "docs/evaluation-report.md"


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("tables", type=Path, help="score.py's Markdown output for the test split")
    ap.add_argument("--report", type=Path, default=DEFAULT_REPORT, help="the report (default docs/evaluation-report.md)")
    ap.add_argument("--lock", type=Path, default=DEFAULT_LOCK, help="the committed freeze lock (default eval/freeze.lock.json)")
    args = ap.parse_args(argv)
    try:
        for p in (args.tables, args.report):
            if not p.is_file():
                raise EvalError(f"no such file: {p}")
        tables = args.tables.read_text(encoding="utf-8")
        report = args.report.read_text(encoding="utf-8")
        lock = None
        if args.lock.exists():
            lock = load_json(args.lock, "freeze lock")
            found = schema_problems(lock, LOCK_SCHEMA)
            if found:
                raise EvalError(f"freeze lock {args.lock} is invalid: {'; '.join(found)}")
    except EvalError as e:
        print(f"check_report: {e}", file=sys.stderr)
        return 2

    problems = report_problems(report, tables, lock)
    for p in problems:
        print(f"  problem: {p}")
    print(f"check_report: {args.report}: {len(problems)} problem(s)", file=sys.stderr)
    if not problems:
        print("Not checked here (human review): the summary and other prose, a note on each failure where the cause is known, and the consent records (AC 22).")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
