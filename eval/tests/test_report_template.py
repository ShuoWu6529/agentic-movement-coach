"""docs/evaluation-report.md keeps the sections the acceptance criteria need (AC 21, 24–27, 29), and its
limitations and framing say what SPEC C-5 and AC 27 require (PLANS.md §9: report headings checked in CI).

M8 filled the report in (2026-12-07). The template it was filled from is kept as a fixture, so the same
checks run on both, and check_report.py's tests can still fill a template in."""

import re

import pytest

from coach_eval.common import ROOT
from coach_eval.report_check import HEADINGS, PLACEHOLDER, is_template

REPORT = (ROOT / "docs/evaluation-report.md").read_text(encoding="utf-8")
TEMPLATE = (ROOT / "eval/tests/fixtures/evaluation-report-template.md").read_text(encoding="utf-8")
BOTH = pytest.mark.parametrize("doc", [REPORT, TEMPLATE], ids=["report", "template"])


def section(doc: str, title: str) -> str:
    m = re.search(rf"^## {re.escape(title)}\n(.*?)(?=^## |\Z)", doc, flags=re.M | re.S)
    assert m, f"no '## {title}' section"
    return m.group(1)


@BOTH
def test_has_every_required_section(doc):
    found = re.findall(r"^## (.+)$", doc, flags=re.M)
    for h in HEADINGS:
        assert h in found, f"missing section '## {h}'"


@BOTH
def test_limitations_say_small_sample_feasibility_and_not_clinically_valid(doc):
    text = section(doc, "Limitations (AC 27)").lower()
    assert "small sample" in text
    assert "feasibility pilot" in text
    assert "not clinically valid" in text


@BOTH
def test_targets_are_framed_as_project_goals_not_clinical_standards(doc):
    assert "project goals, not clinical standards" in doc
    assert "not clinically valid" in doc.split("## Summary")[0].lower()


def placeholder_problems(report: str) -> list[str]:
    """While the report is a template, its instructions to the M8 author are marked, so check_report.py can
    tell a filled report apart. Once the status line no longer says template, no marker may be left: the
    same rule check_report.py applies, so a completed report passes both."""
    if is_template(report):
        out = [] if report.count(PLACEHOLDER) >= 10 else [f"fewer than 10 '{PLACEHOLDER}' markers in the template"]
        return out + [f"unmarked placeholder: {ln}" for ln in report.splitlines() if re.match(r"^\s*(?:- )?_[A-Z]", ln)]
    return [f"placeholder left in the filled report: {ln.strip()[:80]}" for ln in report.splitlines() if PLACEHOLDER in ln]


@BOTH
def test_every_template_placeholder_is_marked_so_check_report_finds_it(doc):
    assert placeholder_problems(doc) == []


def test_the_committed_report_is_filled_in():
    assert not is_template(REPORT)
    assert is_template(TEMPLATE)


def test_a_filled_report_passes_and_a_leftover_marker_does_not():
    filled = TEMPLATE.replace("Status: **template**", "Status: **filled in**")
    filled_lines = [ln for ln in filled.splitlines() if PLACEHOLDER not in ln]
    assert placeholder_problems("\n".join(filled_lines)) == []
    assert placeholder_problems("\n".join(filled_lines + [f"**{PLACEHOLDER}:** state the number."])) == [
        f"placeholder left in the filled report: **{PLACEHOLDER}:** state the number."
    ]
    unmarked = TEMPLATE.replace(f"**{PLACEHOLDER}:** what was tested", "_What was tested", 1)
    assert any(p.startswith("unmarked placeholder: _What was tested") for p in placeholder_problems(unmarked))
