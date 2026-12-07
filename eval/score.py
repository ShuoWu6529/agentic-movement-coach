#!/usr/bin/env python3
"""Offline scoring (R-E8, AC 21, 24-26): angle error, count accuracy, feedback precision and recall,
and feedback delay, from labeled videos and session logs.

    python3 eval/score.py DATASET --split dev|test [--lock FILE] [--live-logs PATH ...] [--out FILE.md] [--json FILE]

Scores DATASET/<split>/<videoId>/labels.json against log.json, the session log that `npm run replay
-- --dataset DATASET --split <split>` wrote from the video's pose trace. Before scoring it refuses
(exit 1, no tables) when:

- the dataset has any problem validate_dataset.py reports (dev/test separation, consent IDs, labels);
- a log is invalid (schema, config hash, invariants such as advice on an unreliable frame), was not
  replayed from a trace, or names another exercise or side than its labels;
- with --split test (R-E2, R-E9): the freeze lock (default eval/freeze.lock.json) is missing or
  invalid, or any log's config hash or app.gitSha differs from it, or was built from uncommitted code.

Feedback delay is measured from live session logs only (PLANS.md §7): give them with --live-logs, or
put them in DATASET/live/. With --split test, only live logs from the locked config and commit count
toward the delay table; any other live log (another config, another commit, uncommitted code) is left
out and listed with the reason, because a pre-freeze dwell time changes the delay (R-E9). Writes Markdown tables to stdout (or --out) and the numbers as JSON (--json).
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

from coach_eval.agreement import agree_take
from coach_eval.common import DEFAULT_LOCK, LOCK_SCHEMA, EvalError, load_json, schema_problems
from coach_eval.dataset import Video, dataset_problems, load_dataset
from coach_eval.invariants import log_problems
from coach_eval.report import as_json, markdown
from coach_eval.scoring import LogDelays, log_delays, score_video
from validate_logs import log_files


def load_lock(path: Path) -> dict[str, Any]:
    if not path.exists():
        raise EvalError(
            f"no freeze lock at {path}. The test split is scored only against the frozen config and commit "
            "(R-E9, PLANS.md §7); the lock is committed at the M7 freeze."
        )
    lock = load_json(path, "freeze lock")
    found = schema_problems(lock, LOCK_SCHEMA)
    if found:
        raise EvalError(f"freeze lock {path} is invalid: {'; '.join(found)}")
    return lock


def lock_problems(log: dict[str, Any], lock: dict[str, Any]) -> list[str]:
    out = []
    sha = log["app"]["gitSha"]
    if sha.endswith("-dirty"):
        out.append(f"built from uncommitted code (app.gitSha {sha})")
    elif sha != lock["gitSha"]:
        out.append(f"app.gitSha {sha} differs from the locked commit {lock['gitSha']}")
    if log["config"]["hash"] != lock["configHash"]:
        out.append(f"config hash {log['config']['hash'][:12]}… differs from the locked config {lock['configHash'][:12]}…")
    return out


def video_problems(v: Video, split: str, lock: dict[str, Any] | None) -> list[str]:
    if v.labels is None:
        return ["no valid labels.json"]
    if v.log is None:
        return [] if v.no_log_reason else ["no log.json and no no-log.txt (run `npm run replay -- --dataset ...` first)"]
    found = log_problems(v.log)
    if found:
        return found
    out = []
    lab, log = v.labels, v.log
    if log["device"]["clock"] != "trace":
        out.append(f"log was recorded live (clock {log['device']['clock']}); dataset logs are replayed from the video's trace (PLANS.md §7)")
    if log["exercise"] != lab["exercise"] or log.get("side") != lab.get("side"):
        out.append(f"log is {log['exercise']} {log.get('side') or ''}, labels say {lab['exercise']} {lab.get('side') or ''}".rstrip())
    if split == "test" and lock is not None:
        out += lock_problems(log, lock)
    return out


def live_delays(paths: list[Path], lock: dict[str, Any] | None = None) -> tuple[list[LogDelays], list[str]]:
    """Delays from live logs. With a lock (test split), a log from another config or commit is left out."""
    delays, skipped = [], []
    for path in log_files(paths):
        try:
            log = load_json(path, "session log")
            found = log_problems(log)
        except EvalError as e:
            skipped.append(f"{path}: {e}")
            continue
        if found:
            skipped.append(f"{path}: invalid ({found[0]})")
        elif log["device"]["clock"] == "trace":
            skipped.append(f"{path}: replayed from a trace, so it has no display clock")
        elif lock is not None and (mismatch := lock_problems(log, lock)):
            skipped.append(f"{path}: not from the frozen build ({'; '.join(mismatch)})")
        else:
            delays.append(log_delays(log))
    return delays, skipped


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("dataset", type=Path)
    ap.add_argument("--split", required=True, choices=("dev", "test"))
    ap.add_argument("--lock", type=Path, default=DEFAULT_LOCK, help=f"freeze lock for --split test (default {DEFAULT_LOCK.relative_to(DEFAULT_LOCK.parents[1])})")
    ap.add_argument("--live-logs", type=Path, nargs="*", default=None, help="live session logs or folders, for feedback delay (default DATASET/live if present)")
    ap.add_argument("--out", type=Path, help="write the Markdown tables here instead of stdout")
    ap.add_argument("--json", type=Path, help="also write the numbers as JSON")
    args = ap.parse_args(argv)

    def refuse(lines: list[str]) -> int:
        print(f"score: refused to score the {args.split} split:", file=sys.stderr)
        for line in lines:
            print(f"  {line}", file=sys.stderr)
        return 1

    try:
        ds, problems = load_dataset(args.dataset)
        lock = load_lock(args.lock) if args.split == "test" else None
    except EvalError as e:
        return refuse([str(e)])
    problems += dataset_problems(ds)
    if problems:
        return refuse([f"dataset: {p}" for p in problems] + ["(run eval/validate_dataset.py for details)"])

    videos = ds.split(args.split)
    if not videos:
        return refuse([f"no videos in {args.split}/"])
    bad = [f"{v.name}: {p}" for v in videos for p in video_problems(v, args.split, lock)]
    if bad:
        return refuse(bad)

    scores = [score_video(v.name, v.log, v.labels, v.no_log_reason) for v in videos]  # type: ignore[arg-type]
    live = args.live_logs if args.live_logs is not None else ([args.dataset / "live"] if (args.dataset / "live").is_dir() else [])
    delays, skipped = live_delays(live, lock) if live else ([], [])

    labelers: dict[str, int] = {}
    for v in videos:
        who = v.labels.get("assessedBy", "not stated")  # type: ignore[union-attr]
        labelers[who] = labelers.get(who, 0) + 1
    agreement = [agree_take(v.name, v.labels, v.second_labels) for v in videos if v.second_labels is not None]  # type: ignore[arg-type]

    md = markdown(split=args.split, dataset=str(args.dataset), synthetic=ds.synthetic, lock=lock, scores=scores, delays=delays, skipped_live=skipped,
                  labelers=labelers, agreement=agreement)
    if args.out:
        args.out.write_text(md, encoding="utf-8")
    else:
        sys.stdout.write(md)
    if args.json:
        args.json.write_text(json.dumps(as_json(split=args.split, synthetic=ds.synthetic, lock=lock, scores=scores, delays=delays, labelers=labelers, agreement=agreement), indent=2) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
