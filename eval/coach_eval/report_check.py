"""Checks a filled-in evaluation report against the tables score.py wrote for the test split (M8).

The report (docs/evaluation-report.md) is written by hand, with score.py's tables pasted in. This
check makes the M8 report review mechanical where it can be (PLANS.md §8 M8, §9):

- every section the acceptance criteria need is there (AC 21, 24-27, 29), and no template
  placeholder or "template" status is left;
- the tables come from the real test split (not the synthetic dry run), scored against the freeze
  lock, and the lock they name is the committed one; the Method section names the same config
  version, hash, commit and tag (R-E9);
- every row of the per-exercise, target, lighting and camera-position and delay tables appears in
  the matching report section, cell for cell (AC 21, 24, 25, 26);
- every count error, incorrect-feedback case and tracking failure score.py lists appears in the
  Failures section; a note may follow it on the same line (AC 26, R-E7);
- the delay was measured from live logs of the frozen build (AC 21);
- every reference-angle method the test labels used is named in Method (AC 23), and with video
  goniometry the limitation that says what it measures is kept (SPEC O-3);
- the limitations say what AC 27 requires, and that the scores come from replays at the video's frame
  rate (PLANS.md, M7 open point 4); the targets are framed as project goals, and every repository
  checklist box is ticked (AC 29).

It does not judge the prose: the summary, the notes on each failure, and the consent records stay a
human review (PLANS.md §9, "D").
"""

from __future__ import annotations

import re
from typing import Any

# The report's sections, in order (AC 21, 24-27, 29). test_report_template.py checks the template.
HEADINGS = [
    "Summary",
    "Sample and consent",
    "Method",
    "Results per exercise (AC 24)",
    "Label agreement (R-E5, O-4b)",
    "Prototype targets (AC 25)",
    "Lighting and camera position (AC 26)",
    "Failures (AC 26, R-E7)",
    "Feedback delay (AC 21)",
    "Limitations (AC 27)",
    "Repository checklist (AC 29)",
]

# Placeholders in docs/evaluation-report.md start with this marker, so a filled report can be told apart.
PLACEHOLDER = "To fill in (M8)"

# score.py's table sections, and the report section each is pasted into.
TABLE_SECTIONS = {
    "Accuracy per exercise (AC 24)": "Results per exercise (AC 24)",
    "Prototype targets (AC 25)": "Prototype targets (AC 25)",
    "Lighting and camera position (AC 26)": "Lighting and camera position (AC 26)",
    "Feedback delay (AC 21)": "Feedback delay (AC 21)",
}
FAILURES_TABLES = "Failures (AC 26)"
FAILURES_REPORT = "Failures (AC 26, R-E7)"

LABELERS_LINE = re.compile(r"^Feedback labels assessed by: (?P<list>.+)\.$", re.M)
AGREEMENT = "Label agreement (R-E5, O-4b)"
NO_THERAPIST_LIMITATION = "No therapist"
ONE_THERAPIST_LIMITATION = "One therapist's assessment"
METHODS_LINE = re.compile(r"^Reference angles by method: (?P<list>.+)\.$", re.M)
# How Method may name each reference-angle method (labels' `method`, SPEC O-3).
METHOD_WORDS = {"goniometer": r"goniometer", "inclinometer": r"inclinometer", "video-goniometry": r"video[- ]goniometry"}
VIDEO_GONIOMETRY_LIMITATION = "Reference angles from the video"

TEMPLATE_STATUS = re.compile(r"^Status: \*\*template\*\*", re.M)


def is_template(report: str) -> bool:
    """True while the report's status line still says template (before M8 fills it in)."""
    return bool(TEMPLATE_STATUS.search(report))


LOCK_LINE = re.compile(r"^Freeze lock: config `(?P<version>[^`]+)` \((?P<hash>[0-9a-f]+)…\), commit `(?P<sha>[0-9a-f]+)`, tag `(?P<tag>[^`]+)`\. Every log matched it\.$", re.M)


def sections(md: str, level: int = 2) -> dict[str, str]:
    """Body of each heading of the given level, up to the next heading of that level or higher."""
    hashes = "#" * level
    out: dict[str, str] = {}
    for m in re.finditer(rf"^{hashes} ([^\n]+)\n(.*?)(?=^#{{1,{level}}} |\Z)", md, flags=re.M | re.S):
        out[m.group(1).strip()] = m.group(2)
    return out


def _norm(line: str) -> str:
    return " ".join(line.split())


def _row(line: str) -> str:
    return "|".join(c.strip() for c in line.strip().strip("|").split("|"))


def _table_rows(text: str) -> list[str]:
    rows = [ln for ln in text.splitlines() if ln.strip().startswith("|")]
    return [_row(r) for r in rows if not re.fullmatch(r"[\s|:-]+", r)]


def _bullets(text: str) -> list[str]:
    return [_norm(ln) for ln in text.splitlines() if ln.startswith("- ") and _norm(ln) != "- None."]


def _labeler_problems(rep: dict[str, str], tab: dict[str, str], tables: str) -> list[str]:
    """With AI labels (SPEC O-4b), Method says so, the 'No therapist' limitation is kept, and the second
    pass's agreement table and every disagreement are in the report. With a therapist, the
    'One therapist's assessment' limitation is kept."""
    out: list[str] = []
    m = LABELERS_LINE.search(tables)
    if not m:
        return ["the tables do not say who assessed the feedback labels: score them with the current score.py (SPEC O-4b)"]
    who = {part.rsplit(" ", 1)[0] for part in m["list"].split(", ")} if m["list"] != "none" else set()
    lim = rep.get("Limitations (AC 27)", "")
    if "ai" in who:
        if not re.search(r"\bAI labeler\b", rep.get("Method", "")):
            out.append("Method does not say the feedback labels were written by an AI labeler (SPEC R-E5, O-4b)")
        if NO_THERAPIST_LIMITATION not in lim:
            out.append(f"Limitations lack '{NO_THERAPIST_LIMITATION}': the test labels are an AI labeler's, not a therapist's (SPEC O-4b)")
        rows = _table_rows(tab.get(AGREEMENT, ""))
        if not rows:
            out.append("the test labels are an AI labeler's but no take has a second, independent labeling pass (labels-second.json; SPEC O-4b)")
        else:
            have = set(_table_rows(rep.get(AGREEMENT, "")))
            out += [f"'{AGREEMENT}' lacks this row from score.py, or it differs: | {r.replace('|', ' | ')} |" for r in rows if r not in have]
    if "therapist" in who and ONE_THERAPIST_LIMITATION not in lim:
        out.append(f"Limitations lack '{ONE_THERAPIST_LIMITATION}' (SPEC R-E5)")
    for heading, fits in ((NO_THERAPIST_LIMITATION, "ai"), (ONE_THERAPIST_LIMITATION, "therapist")):
        kept = re.search(rf"^- \*\*{re.escape(heading)}\.\*\*", lim, flags=re.M)
        if kept and fits not in who:
            out.append(f"Limitations keep '{heading}', which does not fit who labeled the test takes ({', '.join(sorted(who)) or 'nobody'})")
    lines = [_norm(ln) for ln in rep.get(AGREEMENT, "").splitlines()]
    for b in _bullets(tab.get(AGREEMENT, "")):
        if not any(ln == b or ln.startswith(b + " ") for ln in lines):
            out.append(f"'{AGREEMENT}' does not list: {b[2:]}")
    return out


def _delay_measured(rows: list[str]) -> list[str]:
    """AC 21 needs a measured median and worst delay, not just a table: a live log with no cue events still
    gives rows, with 0 cues and "not measured". Reads the "All exercises" row by its column names."""
    head = rows[0].split("|")
    total = next((r.split("|") for r in rows[1:] if r.split("|")[0] == "All exercises"), None)
    if total is None or "Cues" not in head or "Median at or under 300 ms" not in head:
        return ["the feedback delay table has no 'All exercises' row with cue counts (AC 21)"]
    cues = total[head.index("Cues")]
    verdict = total[head.index("Median at or under 300 ms")]
    if not cues.isdigit() or int(cues) == 0 or verdict not in ("yes", "no"):
        return [f"the live logs from the frozen build hold no cue ({cues} cues, median {verdict}): the report cannot state the median and worst feedback delay (AC 21); record live sets in which cues are shown"]
    return []


def report_problems(report: str, tables: str, lock: dict[str, Any] | None) -> list[str]:
    """Everything check_report.py flags. `tables` is score.py's Markdown for the test split; `lock` the committed freeze lock."""
    out: list[str] = []
    rep = sections(report)
    tab = sections(tables)

    # Template leftovers and structure.
    for h in HEADINGS:
        if h not in rep:
            out.append(f"no '## {h}' section")
    if is_template(report):
        out.append("the status line still says template")
    for i, line in enumerate(report.splitlines(), 1):
        if PLACEHOLDER in line:
            out.append(f"line {i}: template placeholder left: {line.strip()[:80]}")

    # The tables are the real, locked test split.
    if not tables.startswith("# Evaluation tables: test split"):
        out.append("the tables are not score.py's output for the test split (score.py DATASET --split test --out FILE)")
    if "SYNTHETIC DRY RUN" in tables:
        out.append("the tables are from the synthetic dry run, which is not a result")
    m = LOCK_LINE.search(tables)
    if not m:
        out.append("the tables name no freeze lock: the test split must be scored against it (R-E9)")
    else:
        found = m.groupdict()
        if lock is None:
            out.append("no committed freeze lock to compare the tables with (eval/freeze.lock.json)")
        else:
            want = {"version": lock["configVersion"], "hash": lock["configHash"][:12], "sha": lock["gitSha"], "tag": lock["tag"]}
            for key, what in (("version", "config version"), ("hash", "config hash"), ("sha", "commit"), ("tag", "tag")):
                if found[key] != want[key]:
                    out.append(f"the tables were scored against {what} {found[key]}, but the freeze lock has {want[key]}")
        method = rep.get("Method", "")
        for key, what in (("version", "config version"), ("hash", "config hash (its first 12 characters)"), ("sha", "commit"), ("tag", "tag")):
            if found[key] not in method:
                out.append(f"Method does not give the frozen {what} {found[key]} (R-E9)")

    # Tables pasted in full (AC 21, 24, 25, 26).
    for tsec, rsec in TABLE_SECTIONS.items():
        rows = _table_rows(tab.get(tsec, ""))
        if tsec == "Feedback delay (AC 21)" and not rows:
            out.append("score.py measured no feedback delay: give it live session logs from the frozen build (--live-logs), so the report can state the median and worst delay (AC 21)")
            continue
        if not rows:
            out.append(f"the tables have no '{tsec}' table")
            continue
        if tsec == "Feedback delay (AC 21)":
            out += _delay_measured(rows)
        have = set(_table_rows(rep.get(rsec, "")))
        for r in rows:
            if r not in have:
                out.append(f"'{rsec}' lacks this row from score.py, or it differs: | {r.replace('|', ' | ')} |")

    # Who labeled the feedback, and the second labeling pass (SPEC R-E5, AC 23, O-4b).
    out += _labeler_problems(rep, tab, tables)

    # Every failure listed (AC 26, R-E7). A note may follow on the same line.
    have_lines = [_norm(ln) for ln in rep.get(FAILURES_REPORT, "").splitlines()]
    for b in _bullets(tab.get(FAILURES_TABLES, "")):
        if not any(ln == b or ln.startswith(b + " ") for ln in have_lines):
            out.append(f"'{FAILURES_REPORT}' does not list: {b[2:]}")

    # Method, limitations, framing and checklist (AC 23, 27, 29; SPEC 4.5, C-5).
    method = rep.get("Method", "")
    lim_text = rep.get("Limitations (AC 27)", "")
    mm = METHODS_LINE.search(tables)
    used = [] if not mm or mm["list"] == "none" else [part.rsplit(" ", 1)[0] for part in mm["list"].split(", ")]
    if not used and not re.search("|".join(METHOD_WORDS.values()), method, flags=re.I):
        out.append("Method does not name the reference-angle method (goniometer, inclinometer or video goniometry) (AC 23)")
    for m_name in used:
        if not re.search(METHOD_WORDS.get(m_name, re.escape(m_name)), method, flags=re.I):
            out.append(f"Method does not name {m_name}, which the test labels used for reference angles (AC 23, SPEC O-3)")
    if "video-goniometry" in used and VIDEO_GONIOMETRY_LIMITATION not in lim_text:
        out.append(f"Limitations lack '{VIDEO_GONIOMETRY_LIMITATION}': video goniometry measures pose-model error, not camera-viewpoint error (SPEC O-3)")
    lim = lim_text.lower()
    for phrase in ("small sample", "feasibility pilot", "not clinically valid"):
        if phrase not in lim:
            out.append(f"Limitations do not say '{phrase}' (AC 27)")
    if "replay" not in lim or "frame rate" not in lim:
        out.append("Limitations do not say the scores come from replays at the video's frame rate (PLANS.md, M7 open point 4)")
    if "project goals, not clinical standards" not in report:
        out.append("the report does not say the prototype targets are project goals, not clinical standards (SPEC 4.5)")
    if "not clinically valid" not in report.split("## Summary")[0].lower():
        out.append("the notice before the Summary does not say the results are not clinically valid (C-5)")
    checklist = rep.get("Repository checklist (AC 29)", "")
    if not re.search(r"^- \[x\]", checklist, flags=re.M | re.I):
        out.append("the repository checklist has no ticked items (AC 29)")
    for ln in checklist.splitlines():
        if ln.startswith("- [ ]"):
            out.append(f"repository checklist item not ticked: {ln[6:].strip()[:80]} (AC 29)")
    return out
