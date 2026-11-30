"""Scoring (R-E3, R-E4, R-E5, R-F11; AC 21, 24): the definitions in docs/definitions.md, as code.

- Angle error: |app angle − reference| at the reliable log frame nearest the reading's tVideo, within
  ANGLE_WINDOW_MS. A reading with no such frame is a tracking failure, listed, and left out of the mean.
- Count accuracy: the set's final repetition count against the manual count, exact or not.
- Feedback: each app attempt (`attempt` event, tStart–t) is aligned with the labeled attempt it overlaps
  most in time (more than 0 ms; a tie goes to the earlier one). An advice cue belongs to the app attempt
  named by its attemptIndex. True positive: a labeled issue of an attempt with an advice cue of that
  category on an app attempt aligned with it, counted once per labeled attempt and category. False
  positive: an advice cue whose category the aligned labeled attempt lacks, or whose app attempt aligns
  with none, counted once per app attempt and category; a cue with no logged attempt counts on its own.
  False negative: a labeled issue with no such cue.
- Feedback delay, from live logs only: shownAt − onsetT, and shownAt − confirmT; tracking-loss delay
  is tracking_lost.t − firstBadT.
"""

from __future__ import annotations

import bisect
import statistics
from collections import defaultdict
from dataclasses import dataclass, field
from typing import Any, Iterable

from .common import rules

ANGLE_WINDOW_MS = 100.0
DELAY_TARGET_MS = 300.0  # SPEC O-2: median feedback delay
TRACKING_LOSS_LIMIT_MS = 1000.0  # AC 16


# --- Angle error -------------------------------------------------------------------------------


@dataclass
class Reading:
    t_video: float
    joint: str
    reference: float
    method: str
    app: float | None = None
    app_t: float | None = None

    @property
    def error(self) -> float | None:
        return None if self.app is None else abs(self.app - self.reference)

    @property
    def signed_error(self) -> float | None:
        return None if self.app is None else self.app - self.reference


def nearest_reliable(frames: list[dict[str, Any]], joint: str, t: float, window: float = ANGLE_WINDOW_MS) -> tuple[float, float] | None:
    """(frame t, angle) of the reliable frame with a value for `joint` nearest `t`, within `window` ms."""
    ts = [f["t"] for f in frames]
    best: tuple[float, float, float] | None = None  # (distance, t, angle); a tie goes to the earlier frame
    for f in frames[bisect.bisect_left(ts, t - window) : bisect.bisect_right(ts, t + window)]:
        v = f["angles"].get(joint)
        if f["trackingOk"] and v is not None:
            cand = (abs(f["t"] - t), f["t"], v)
            if best is None or cand[:2] < best[:2]:
                best = cand
    return None if best is None else (best[1], best[2])


def angle_readings(log: dict[str, Any] | None, labels: dict[str, Any]) -> list[Reading]:
    out = []
    for r in labels["referenceAngles"]:
        rd = Reading(t_video=r["tVideo"], joint=r["joint"], reference=r["deg"], method=r["method"])
        if log is not None:
            hit = nearest_reliable(log["frames"], r["joint"], r["tVideo"])
            if hit:
                rd.app_t, rd.app = hit
        out.append(rd)
    return out


# --- Feedback precision and recall -------------------------------------------------------------


@dataclass
class FeedbackCase:
    kind: str  # "fp" or "fn"
    category: str
    rule_ids: list[str]
    app_attempt: int | None  # the cue's attemptIndex (fp), or None
    label_attempt: int | None  # labeled attempt index, or None when no labeled attempt aligns
    t_start: float | None  # attempt start, or the cue's onset for a cue with no logged attempt
    t_end: float | None
    # A false positive whose cue names no attempt, or one that was not logged (discarded by tracking loss).
    no_logged_attempt: bool = False


@dataclass
class Feedback:
    tp: int = 0
    fp: int = 0
    fn: int = 0
    cases: list[FeedbackCase] = field(default_factory=list)


def _overlap(a0: float, a1: float, b0: float, b1: float) -> float:
    return min(a1, b1) - max(a0, b0)


def align_attempts(app_attempts: list[dict[str, Any]], labeled: list[dict[str, Any]]) -> dict[int, int | None]:
    """App attempt index → index of the labeled attempt it overlaps most (more than 0 ms), or None."""
    out: dict[int, int | None] = {}
    ordered = sorted(labeled, key=lambda a: (a["tStart"], a["index"]))
    for a in app_attempts:
        best: tuple[float, int] | None = None
        for lab in ordered:
            ov = _overlap(a["tStart"], a["t"], lab["tStart"], lab["tEnd"])
            if ov > 0 and (best is None or ov > best[0]):
                best = (ov, lab["index"])
        out[a["index"]] = None if best is None else best[1]
    return out


def feedback(log: dict[str, Any] | None, labels: dict[str, Any]) -> Feedback:
    reg = rules()
    labeled = labels["therapistAttempts"]
    by_label = {a["index"]: a for a in labeled}
    events = log["events"] if log else []
    app_attempts = {e["index"]: e for e in events if e["type"] == "attempt"}
    aligned = align_attempts(list(app_attempts.values()), labeled)

    tp_keys: dict[tuple[int, str], list[str]] = defaultdict(list)
    fp_keys: dict[tuple[Any, str], list[str]] = defaultdict(list)
    fp_info: dict[tuple[Any, str], tuple[int | None, int | None, float | None, float | None, bool]] = {}
    for n, e in enumerate(events):
        if e["type"] != "cue":
            continue
        rule = reg.get(e["ruleId"])
        if rule is None or rule["kind"] != "advice":
            continue  # only advice cues are scored (PLANS.md §5)
        cat = rule["category"]
        ai = e["attemptIndex"]
        att = app_attempts.get(ai) if ai is not None else None
        if att is None:
            key: tuple[Any, str] = (("no-attempt", n), cat)
            fp_keys[key].append(e["ruleId"])
            fp_info[key] = (ai, None, e["onsetT"], None, True)
            continue
        li = aligned[ai]
        if li is not None and cat in by_label[li]["issues"]:
            tp_keys[(li, cat)].append(e["ruleId"])
        else:
            key = (ai, cat)
            fp_keys[key].append(e["ruleId"])
            fp_info[key] = (ai, li, att["tStart"], att["t"], False)

    fb = Feedback(tp=len(tp_keys), fp=len(fp_keys))
    for key, ids in fp_keys.items():
        ai, li, t0, t1, orphan = fp_info[key]
        fb.cases.append(FeedbackCase("fp", key[1], sorted(set(ids)), ai, li, t0, t1, orphan))
    for lab in labeled:
        for cat in lab["issues"]:
            if (lab["index"], cat) not in tp_keys:
                fb.fn += 1
                fb.cases.append(FeedbackCase("fn", cat, [], None, lab["index"], lab["tStart"], lab["tEnd"]))
    fb.cases.sort(key=lambda c: (c.t_start if c.t_start is not None else -1, c.kind, c.category))
    return fb


def precision(tp: int, fp: int) -> float | None:
    return None if tp + fp == 0 else tp / (tp + fp)


def recall(tp: int, fn: int) -> float | None:
    return None if tp + fn == 0 else tp / (tp + fn)


# --- One video, and groups of videos -------------------------------------------------------------


@dataclass
class VideoScore:
    name: str
    exercise: str
    lighting: str
    camera_position: str
    manual_reps: int
    app_reps: int
    readings: list[Reading]
    feedback: Feedback
    no_log_reason: str | None
    tracking_losses: list[dict[str, float]]

    @property
    def exact(self) -> bool:
        return self.app_reps == self.manual_reps


def score_video(name: str, log: dict[str, Any] | None, labels: dict[str, Any], no_log_reason: str | None = None) -> VideoScore:
    losses = []
    if log:
        losses = [{"t": e["t"], "firstBadT": e["firstBadT"]} for e in log["events"] if e["type"] == "tracking_lost"]
    return VideoScore(
        name=name,
        exercise=labels["exercise"],
        lighting=labels["lighting"],
        camera_position=labels["cameraPosition"],
        manual_reps=labels["manualRepCount"],
        app_reps=(log["frames"][-1]["rep"] if log and log["frames"] else 0),
        readings=angle_readings(log, labels),
        feedback=feedback(log, labels),
        no_log_reason=no_log_reason if log is None else None,
        tracking_losses=losses,
    )


@dataclass
class Summary:
    sets: int
    exact_sets: int
    readings: int
    readings_missing: int
    mean_angle_error: float | None
    tp: int
    fp: int
    fn: int

    @property
    def exact_share(self) -> float | None:
        return None if self.sets == 0 else self.exact_sets / self.sets

    @property
    def precision(self) -> float | None:
        return precision(self.tp, self.fp)

    @property
    def recall(self) -> float | None:
        return recall(self.tp, self.fn)


def summarize(scores: Iterable[VideoScore]) -> Summary:
    scores = list(scores)
    errors = [r.error for s in scores for r in s.readings if r.error is not None]
    total = sum(len(s.readings) for s in scores)
    return Summary(
        sets=len(scores),
        exact_sets=sum(s.exact for s in scores),
        readings=len(errors),
        readings_missing=total - len(errors),
        mean_angle_error=statistics.fmean(errors) if errors else None,
        tp=sum(s.feedback.tp for s in scores),
        fp=sum(s.feedback.fp for s in scores),
        fn=sum(s.feedback.fn for s in scores),
    )


# --- Feedback delay (live logs only) -------------------------------------------------------------


@dataclass
class DelayStats:
    n: int
    median: float | None
    worst: float | None


def stats(values: list[float]) -> DelayStats:
    return DelayStats(len(values), statistics.median(values) if values else None, max(values) if values else None)


@dataclass
class LogDelays:
    exercise: str
    onset: list[float] = field(default_factory=list)  # shownAt − onsetT, every cue
    confirm: list[float] = field(default_factory=list)  # shownAt − confirmT, every cue
    advice_onset: list[float] = field(default_factory=list)
    advice_confirm: list[float] = field(default_factory=list)
    tracking_loss: list[float] = field(default_factory=list)


def log_delays(log: dict[str, Any]) -> LogDelays:
    reg = rules()
    d = LogDelays(exercise=log["exercise"])
    for e in log["events"]:
        if e["type"] == "cue":
            on, conf = e["shownAt"] - e["onsetT"], e["shownAt"] - e["confirmT"]
            d.onset.append(on)
            d.confirm.append(conf)
            if reg.get(e["ruleId"], {}).get("kind") == "advice":
                d.advice_onset.append(on)
                d.advice_confirm.append(conf)
        elif e["type"] == "tracking_lost":
            d.tracking_loss.append(e["t"] - e["firstBadT"])
    return d


def merge_delays(items: Iterable[LogDelays], exercise: str = "all") -> LogDelays:
    out = LogDelays(exercise=exercise)
    for d in items:
        out.onset += d.onset
        out.confirm += d.confirm
        out.advice_onset += d.advice_onset
        out.advice_confirm += d.advice_confirm
        out.tracking_loss += d.tracking_loss
    return out
