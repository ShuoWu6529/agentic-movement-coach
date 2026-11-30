#!/usr/bin/env python3
"""Checks session logs against the schema, their config hash and the log invariants (AC 18, 20).

Flags, among others, any frame whose tracking was unreliable but which carries a movement-advice (or
positive) rule ID, and any cue committed on such a frame.

    python3 eval/validate_logs.py LOG_OR_DIR [...]

A directory is searched recursively for session logs: files named log.json or session-*.json.
Exit status 0 when every log is clean, 1 when any has a problem, 2 on bad usage.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from coach_eval.common import EvalError, load_json
from coach_eval.invariants import log_problems


def log_files(paths: list[Path]) -> list[Path]:
    out: list[Path] = []
    for p in paths:
        if not p.exists():
            raise EvalError(f"no such file or folder: {p}")
        if p.is_dir():
            out += sorted(q for q in p.rglob("*.json") if q.name == "log.json" or q.name.startswith("session-"))
        else:
            out.append(p)
    return out


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("paths", nargs="+", type=Path, help="session log files or directories")
    ap.add_argument("-q", "--quiet", action="store_true", help="print only logs with problems")
    args = ap.parse_args(argv)

    try:
        files = log_files(args.paths)
    except EvalError as e:
        print(f"validate_logs: {e}", file=sys.stderr)
        return 2
    if not files:
        print("validate_logs: no session logs found", file=sys.stderr)
        return 2
    bad = 0
    for path in files:
        try:
            problems = log_problems(load_json(path, "session log"))
        except EvalError as e:
            problems = [str(e)]
        if problems:
            bad += 1
            print(f"{path}: {len(problems)} problem(s)")
            for p in problems:
                print(f"  {p}")
        elif not args.quiet:
            print(f"{path}: ok")
    print(f"validate_logs: {len(files) - bad} of {len(files)} logs ok", file=sys.stderr)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
