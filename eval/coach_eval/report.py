"""Report tables from scores: Markdown for the evaluation report, and the same numbers as JSON.

The tables give every number whether or not a target was met (AC 25). The prototype targets are
project goals for this feasibility pilot, not clinical standards (SPEC 4.5), and the tables say so.
"""

from __future__ import annotations

from dataclasses import asdict
from typing import Any, Callable

from .agreement import TakeAgreement, summarize_agreement
from .common import fmt_num, fmt_pct
from .scoring import DELAY_TARGET_MS, TRACKING_LOSS_LIMIT_MS, LogDelays, Summary, VideoScore, merge_delays, stats, summarize

EXERCISES = ("kneeExtension", "sitToStand", "shoulderRaise")
EXERCISE_NAMES = {"kneeExtension": "Seated knee extension", "sitToStand": "Sit-to-stand", "shoulderRaise": "Shoulder raise"}

# SPEC 4.5 prototype targets: project goals, not clinical standards.
TARGETS: list[tuple[str, str, Callable[[Summary], float | None], Callable[[float], bool], Callable[[float | None], str]]] = [
    ("Mean joint-angle error", "5° or less", lambda s: s.mean_angle_error, lambda v: v <= 5.0, lambda v: fmt_num(v, 1, "°")),
    ("Repetition counts exactly correct", "at least 95% of sets", lambda s: s.exact_share, lambda v: v >= 0.95, fmt_pct),
    ("Feedback precision", "at least 90%", lambda s: s.precision, lambda v: v >= 0.90, fmt_pct),
    ("Feedback recall", "at least 85%", lambda s: s.recall, lambda v: v >= 0.85, fmt_pct),
]


def _sec(ms: float | None) -> str:
    return "?" if ms is None else f"{ms / 1000:.2f} s"


def _verdict(value: float | None, ok: Callable[[float], bool]) -> str:
    return "not measured" if value is None else ("met" if ok(value) else "not met")


def by_exercise(scores: list[VideoScore]) -> dict[str, Summary]:
    out = {ex: summarize(s for s in scores if s.exercise == ex) for ex in EXERCISES}
    out["all"] = summarize(scores)
    return out


def _ratio(n: int, d: int) -> str:
    return f"{n}/{d}"


def accuracy_table(sums: dict[str, Summary]) -> list[str]:
    """AC 24: mean angle error, exact-count share, precision and recall, per exercise."""
    rows = [
        "| Exercise | Sets | Mean angle error | Readings (missing) | Exact repetition count | Feedback precision | Feedback recall | TP / FP / FN |",
        "|---|---:|---:|---:|---:|---:|---:|---:|",
    ]
    for key in (*EXERCISES, "all"):
        s = sums[key]
        name = EXERCISE_NAMES.get(key, "All exercises")
        angle = "n/a (no angle)" if key == "sitToStand" else fmt_num(s.mean_angle_error, 1, "°")
        rows.append(
            f"| {name} | {s.sets} | {angle} | {s.readings} ({s.readings_missing}) | "
            f"{fmt_pct(s.exact_share)} ({_ratio(s.exact_sets, s.sets)}) | {fmt_pct(s.precision)} | {fmt_pct(s.recall)} | {s.tp} / {s.fp} / {s.fn} |"
        )
    return rows


def targets_table(sums: dict[str, Summary]) -> list[str]:
    """AC 25: each prototype target, met or not, with the number either way."""
    head = "| Prototype target (project goal, not a clinical standard) | Target | " + " | ".join(EXERCISE_NAMES[e] for e in EXERCISES) + " | All exercises |"
    rows = [head, "|---|---|" + "---|" * (len(EXERCISES) + 1)]
    for name, target, get, ok, fmt in TARGETS:
        cells = []
        for key in (*EXERCISES, "all"):
            v = get(sums[key])
            if name == "Mean joint-angle error" and key == "sitToStand":
                cells.append("n/a (no angle)")
            else:
                cells.append(f"{fmt(v)}, {_verdict(v, ok)}")
        rows.append(f"| {name} | {target} | " + " | ".join(cells) + " |")
    return rows


def robustness_tables(scores: list[VideoScore]) -> list[str]:
    """AC 26: results per lighting condition and per camera position, for each exercise."""
    out: list[str] = []
    for attr, title in (("lighting", "Lighting"), ("camera_position", "Camera position")):
        out += [
            f"| {title} | Exercise | Sets | Mean angle error | Exact repetition count | Feedback precision | Feedback recall |",
            "|---|---|---:|---:|---:|---:|---:|",
        ]
        for value in sorted({getattr(s, attr) for s in scores}):
            for ex in EXERCISES:
                group = [s for s in scores if getattr(s, attr) == value and s.exercise == ex]
                if not group:
                    continue
                m = summarize(group)
                angle = "n/a" if ex == "sitToStand" else fmt_num(m.mean_angle_error, 1, "°")
                out.append(f"| {value} | {EXERCISE_NAMES[ex]} | {m.sets} | {angle} | {fmt_pct(m.exact_share)} | {fmt_pct(m.precision)} | {fmt_pct(m.recall)} |")
        out.append("")
    return out[:-1]


def delay_table(delays: list[LogDelays]) -> list[str]:
    """AC 21, O-2: feedback delay from live session logs; and tracking-loss delay (AC 16)."""
    rows = [
        "| Exercise | Logs | Cues | Median delay from onset | Worst | Median from confirmation | Worst | Advice cues | Advice median from onset | Advice worst | Median at or under 300 ms | Tracking losses | Median loss delay | Worst | Over 1 s |",
        "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|---:|---:|---:|",
    ]
    groups = [(ex, [d for d in delays if d.exercise == ex]) for ex in EXERCISES] + [("all", delays)]
    for ex, ds in groups:
        if not ds and ex != "all":
            continue
        m = merge_delays(ds, ex)
        on, conf, aon, tl = stats(m.onset), stats(m.confirm), stats(m.advice_onset), stats(m.tracking_loss)
        verdict = "not measured" if on.median is None else ("yes" if on.median <= DELAY_TARGET_MS else "no")
        over = sum(1 for v in m.tracking_loss if v > TRACKING_LOSS_LIMIT_MS)
        ms = lambda v: fmt_num(v, 0, " ms")  # noqa: E731
        rows.append(
            f"| {EXERCISE_NAMES.get(ex, 'All exercises')} | {len(ds)} | {on.n} | {ms(on.median)} | {ms(on.worst)} | {ms(conf.median)} | {ms(conf.worst)} | "
            f"{aon.n} | {ms(aon.median)} | {ms(aon.worst)} | {verdict} | {tl.n} | {ms(tl.median)} | {ms(tl.worst)} | {over} |"
        )
    return rows


def agreement_table(takes: list[TakeAgreement]) -> list[str]:
    """SPEC R-E5, O-4b: the labels against a second, independent labeling pass, per exercise."""
    rows = [
        "| Exercise | Takes labeled twice | Repetition counts agree | Attempts (first / second / paired) | Issue decisions | Issue agreement | Cohen's kappa | Reference-angle pairs | Mean angle difference |",
        "|---|---:|---:|---:|---:|---:|---:|---:|---:|",
    ]
    groups = [(ex, [t for t in takes if t.exercise == ex]) for ex in EXERCISES] + [("all", takes)]
    for ex, ts in groups:
        if not ts and ex != "all":
            continue
        m = summarize_agreement(ts)
        kappa = "n/a" if m.kappa is None else f"{m.kappa:.2f}"
        rows.append(
            f"| {EXERCISE_NAMES.get(ex, 'All exercises')} | {m.takes} | {m.counts_agree}/{m.takes} | {m.attempts_first} / {m.attempts_second} / {m.paired} | "
            f"{m.decisions} | {fmt_pct(m.issue_agreement)} | {kappa} | {m.angle_pairs} | {fmt_num(m.mean_angle_diff, 1, '°')} |"
        )
    return rows


def reference_methods(scores: list[VideoScore]) -> dict[str, int]:
    """Reference readings per method (goniometer, inclinometer, video-goniometry), so the report's Method
    section can be checked against what the labels used (AC 23, SPEC O-3)."""
    out: dict[str, int] = {}
    for s in scores:
        for r in s.readings:
            out[r.method] = out.get(r.method, 0) + 1
    return dict(sorted(out.items()))


def failure_lists(scores: list[VideoScore]) -> list[str]:
    """AC 26: every repetition-count error, incorrect-feedback case and tracking failure."""
    out = ["### Repetition count errors", ""]
    errs = [s for s in scores if not s.exact]
    out += [f"- {s.name} ({EXERCISE_NAMES[s.exercise]}): app {s.app_reps}, manual {s.manual_reps}" for s in errs] or ["- None."]
    out += ["", "### Incorrect feedback", ""]
    any_case = False
    for s in scores:
        for c in s.feedback.cases:
            any_case = True
            span = f"{_sec(c.t_start)}–{_sec(c.t_end)}"
            rules_ = ", ".join(c.rule_ids)
            if c.kind == "fp" and c.no_logged_attempt:
                which = "no attempt" if c.app_attempt is None else f"attempt {c.app_attempt}, which was not logged (discarded)"
                out.append(f"- {s.name}: false positive, {c.category} ({rules_}) at {_sec(c.t_start)}, a cue for {which}")
            elif c.kind == "fp":
                where = f"labeled attempt {c.label_attempt}" if c.label_attempt is not None else "no labeled attempt"
                out.append(f"- {s.name}: false positive, {c.category} ({rules_}) on app attempt {c.app_attempt} at {span}, aligned with {where}")
            else:
                out.append(f"- {s.name}: false negative, {c.category} in labeled attempt {c.label_attempt} at {span}, no matching cue")
    if not any_case:
        out.append("- None.")
    out += ["", "### Tracking failures", ""]
    lines = []
    for s in scores:
        if s.no_log_reason:
            lines.append(f"- {s.name}: no session log: {s.no_log_reason}")
        for loss in s.tracking_losses:
            lines.append(f"- {s.name}: tracking lost at {_sec(loss['firstBadT'])}, paused after {loss['t'] - loss['firstBadT']:.0f} ms")
        for r in s.readings:
            if r.app is None:
                lines.append(f"- {s.name}: no reliable {r.joint} within 100 ms of the reference reading at {_sec(r.t_video)}")
    out += lines or ["- None."]
    return out


def markdown(*, split: str, dataset: str, synthetic: bool, lock: dict[str, Any] | None, scores: list[VideoScore], delays: list[LogDelays] | None, skipped_live: list[str],
             labelers: dict[str, int] | None = None, agreement: list[TakeAgreement] | None = None) -> str:
    sums = by_exercise(scores)
    title = f"Evaluation tables: {split} split"
    out = [f"# {title}", ""]
    if synthetic:
        out += ["**SYNTHETIC DRY RUN.** Generated traces with no real people; these numbers test the tooling and are not results.", ""]
    out += [f"Dataset: `{dataset}`, {len(scores)} sets."]
    if lock:
        out.append(f"Freeze lock: config `{lock['configVersion']}` ({lock['configHash'][:12]}…), commit `{lock['gitSha']}`, tag `{lock['tag']}`. Every log matched it.")
    out += [
        "",
        "This is a small feasibility pilot. The numbers are not clinically valid, and the prototype targets are project goals, not clinical standards (SPEC 4.5, C-5).",
        "",
        "## Accuracy per exercise (AC 24)",
        "",
        *accuracy_table(sums),
        "",
        "Angle error is |app − reference| at the reliable frame nearest each reading, within 100 ms; readings with no such frame are missing and listed under tracking failures. Precision and recall count advice cues per attempt (docs/definitions.md).",
        "",
        "Reference angles by method: " + (", ".join(f"{m} {n}" for m, n in reference_methods(scores).items()) or "none") + ".",
        "",
        "Feedback labels assessed by: " + (", ".join(f"{who} {n}" for who, n in sorted((labelers or {}).items())) or "none") + ".",
        "",
        "Scores come from replays of each video's pose trace at the video's frame rate, which is higher than the live app processes (PLANS.md, M7 open point 4).",
        "",
        "## Prototype targets (AC 25)",
        "",
        *targets_table(sums),
        "",
        "## Lighting and camera position (AC 26)",
        "",
        *robustness_tables(scores),
        "",
        "## Feedback delay (AC 21)",
        "",
    ]
    if delays:
        out += [*delay_table(delays), "", "From live session logs only (`device.clock` captureTime or callback); replayed logs have no display clock. Delay from onset includes each rule's dwell time."]
        if lock:
            out[-1] += " Only live logs from the locked config and commit are counted."
    elif skipped_live:
        out.append("No usable live session log, so feedback delay is not measured here (PLANS.md §7: delay comes from live sessions).")
    else:
        out.append("No live session logs were given, so feedback delay is not measured here (PLANS.md §7: delay comes from live sessions).")
    if skipped_live:
        out += ["", "Live logs left out of the delay table:", *[f"- {s}" for s in skipped_live]]
    out += ["", "## Label agreement (R-E5, O-4b)", ""]
    if agreement:
        out += [
            *agreement_table(agreement),
            "",
            "Each take's labels against a second, independent labeling pass (labels-second.json). This is consistency between two passes, not correctness: both can agree and be wrong.",
            "",
            "### Label disagreements",
            "",
            *([f"- {d}" for t in agreement for d in t.disagreements] or ["- None."]),
        ]
    else:
        out.append("No take has a second labeling pass (labels-second.json), so label agreement is not measured.")
    out += ["", "## Failures (AC 26)", "", *failure_lists(scores), ""]
    return "\n".join(out)


def as_json(*, split: str, synthetic: bool, lock: dict[str, Any] | None, scores: list[VideoScore], delays: list[LogDelays] | None,
            labelers: dict[str, int] | None = None, agreement: list[TakeAgreement] | None = None) -> dict[str, Any]:
    sums = by_exercise(scores)

    def summary(s: Summary) -> dict[str, Any]:
        d = asdict(s)
        d.update(exactShare=s.exact_share, precision=s.precision, recall=s.recall)
        return d

    out: dict[str, Any] = {
        "split": split,
        "synthetic": synthetic,
        "lock": lock,
        "byExercise": {k: summary(v) for k, v in sums.items()},
        "targets": {
            name: {k: {"value": get(sums[k]), "met": None if get(sums[k]) is None else ok(get(sums[k]))} for k in (*EXERCISES, "all")}  # type: ignore[arg-type]
            for name, _, get, ok, _ in TARGETS
        },
        "referenceMethods": reference_methods(scores),
        "labelers": dict(sorted((labelers or {}).items())),
        "agreement": None if not agreement else {
            k: asdict(summarize_agreement([t for t in agreement if k == "all" or t.exercise == k])) | {
                "issueAgreement": summarize_agreement([t for t in agreement if k == "all" or t.exercise == k]).issue_agreement,
                "kappa": summarize_agreement([t for t in agreement if k == "all" or t.exercise == k]).kappa,
            }
            for k in (*EXERCISES, "all")
        },
        "videos": [
            {
                "name": s.name, "exercise": s.exercise, "lighting": s.lighting, "cameraPosition": s.camera_position,
                "manualReps": s.manual_reps, "appReps": s.app_reps, "noLogReason": s.no_log_reason,
                "readings": [asdict(r) | {"error": r.error} for r in s.readings],
                "feedback": {"tp": s.feedback.tp, "fp": s.feedback.fp, "fn": s.feedback.fn, "cases": [asdict(c) for c in s.feedback.cases]},
                "trackingLosses": s.tracking_losses,
            }
            for s in scores
        ],
    }
    if delays:
        groups = {ex: merge_delays([d for d in delays if d.exercise == ex], ex) for ex in EXERCISES}
        groups["all"] = merge_delays(delays)
        out["delay"] = {
            k: {name: asdict(stats(getattr(m, name))) for name in ("onset", "confirm", "advice_onset", "advice_confirm", "tracking_loss")}
            for k, m in groups.items()
        }
    return out
