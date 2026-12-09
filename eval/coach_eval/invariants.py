"""Session-log checks for validate_logs.py and score.py (AC 18, R-S1).

`invariant_problems` applies the same rules as src/core/log/invariants.ts, in the same order and with
the same messages; keep the two in step. `log_problems` adds the schema check and the config hash.
"""

from __future__ import annotations

from typing import Any

from .common import LOG_SCHEMA, config_hash, js_number, rules, schema_problems


def invariant_problems(log: dict[str, Any]) -> list[str]:
    reg = rules()
    problems: list[str] = []
    prev_t = float("-inf")
    prev_rep = 0
    ok_at: dict[float, bool] = {}

    for i, f in enumerate(log["frames"]):
        if f["t"] <= prev_t:
            problems.append(f"frames[{i}]: t {js_number(f['t'])} does not increase")
        prev_t = f["t"]
        if f["rep"] < prev_rep:
            problems.append(f"frames[{i}]: rep went down")
        prev_rep = f["rep"]
        ok_at[f["t"]] = f["trackingOk"]
        cue = f["cue"]
        if cue is not None:
            rule = reg.get(cue)
            if rule is None:
                problems.append(f"frames[{i}]: unknown rule ID {cue}")
            elif not f["trackingOk"] and rule["kind"] != "status":
                # AC 18: no movement advice (or praise) on a frame whose tracking was unreliable.
                problems.append(f"frames[{i}]: {rule['kind']} cue {cue} on a frame with unreliable tracking")
            elif rule["exercise"] is not None and rule["exercise"] != log["exercise"]:
                problems.append(f"frames[{i}]: cue {cue} belongs to {rule['exercise']}, not {log['exercise']}")

    counted = 0
    for i, e in enumerate(log["events"]):
        kind = e["type"]
        if kind == "cue":
            rule = reg.get(e["ruleId"])
            if rule is None or rule["kind"] == "status":
                problems.append(f"events[{i}]: cue event for {e['ruleId']} is not advice or positive")
            elif rule["exercise"] != log["exercise"]:
                problems.append(f"events[{i}]: cue {e['ruleId']} belongs to {rule['exercise']}, not {log['exercise']}")
            if not (e["onsetT"] <= e["confirmT"] <= e["shownAt"]):
                problems.append(f"events[{i}]: cue times out of order")
            if ok_at.get(e["confirmT"]) is not True:
                problems.append(f"events[{i}]: cue {e['ruleId']} committed on a frame without reliable tracking")
        elif kind == "attempt":
            if e["counted"]:
                counted += 1
            if e["tStart"] > e["t"]:
                problems.append(f"events[{i}]: attempt ends before it starts")
        elif kind == "tracking_lost":
            if e["firstBadT"] > e["t"]:
                problems.append(f"events[{i}]: tracking_lost before its first bad frame")

    final_rep = log["frames"][-1]["rep"] if log["frames"] else 0
    if final_rep != counted:
        problems.append(f"final rep count {final_rep} differs from {counted} counted attempts")
    routine = log.get("routine")
    if routine and routine["index"] > routine["count"]:
        problems.append(f"routine: set {routine['index']} of a routine of {routine['count']} sets")
    return problems


def log_problems(log: Any) -> list[str]:
    """Everything wrong with a session log: schema, config hash, then the invariants."""
    found = schema_problems(log, LOG_SCHEMA)
    if found:
        return [f"schema: {p}" for p in found]
    problems = []
    actual = config_hash(log["config"]["value"])
    if actual != log["config"]["hash"]:
        problems.append(f"config.hash {log['config']['hash'][:12]}… is not the hash of config.value ({actual[:12]}…)")
    return problems + invariant_problems(log)
