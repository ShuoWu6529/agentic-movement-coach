"""docs/evaluation-report.md keeps the sections the acceptance criteria need (AC 21, 24–27, 29), and its
limitations and framing say what SPEC C-5 and AC 27 require (PLANS.md §9: report headings checked in CI)."""

import re

from coach_eval.common import ROOT
from coach_eval.report_check import HEADINGS, PLACEHOLDER

REPORT = (ROOT / "docs/evaluation-report.md").read_text(encoding="utf-8")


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


def test_every_template_placeholder_is_marked_so_check_report_finds_it():
    # Instructions to the M8 author are marked, so eval/check_report.py can tell a filled report apart.
    assert REPORT.count(PLACEHOLDER) >= 10
    for line in REPORT.splitlines():
        assert not re.match(r"^\s*(?:- )?_[A-Z]", line), f"unmarked placeholder: {line}"
