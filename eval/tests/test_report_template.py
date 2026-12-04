"""docs/evaluation-report.md keeps the sections the acceptance criteria need (AC 21, 24–27, 29), and its
limitations and framing say what SPEC C-5 and AC 27 require (PLANS.md §9: report headings checked in CI)."""

import re

from coach_eval.common import ROOT

REPORT = (ROOT / "docs/evaluation-report.md").read_text(encoding="utf-8")
HEADINGS = [
    "Summary",
    "Sample and consent",
    "Method",
    "Results per exercise (AC 24)",
    "Prototype targets (AC 25)",
    "Lighting and camera position (AC 26)",
    "Failures (AC 26, R-E7)",
    "Feedback delay (AC 21)",
    "Limitations (AC 27)",
    "Repository checklist (AC 29)",
]


def section(title: str) -> str:
    m = re.search(rf"^## {re.escape(title)}\n(.*?)(?=^## |\Z)", REPORT, flags=re.M | re.S)
    assert m, f"no '## {title}' section"
    return m.group(1)


def test_has_every_required_section():
    found = re.findall(r"^## (.+)$", REPORT, flags=re.M)
    for h in HEADINGS:
        assert h in found, f"missing section '## {h}'"


def test_limitations_say_small_sample_feasibility_and_not_clinically_valid():
    text = section("Limitations (AC 27)").lower()
    assert "small sample" in text
    assert "feasibility pilot" in text
    assert "not clinically valid" in text


def test_targets_are_framed_as_project_goals_not_clinical_standards():
    assert "project goals, not clinical standards" in REPORT
    assert "not clinically valid" in REPORT.split("## Summary")[0].lower()
