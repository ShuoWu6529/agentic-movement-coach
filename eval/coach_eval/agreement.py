"""Agreement between a take's labels and a second, independent labeling pass (SPEC R-E5, O-4b).

With no physical therapist, the test labels are written by an AI labeler under the written labeling
guide, and a second independent AI pass of the same takes estimates how consistent those labels are.
This measures consistency between two passes, not correctness: two passes can agree and both be wrong.

Per take with DATASET/<split>/<videoId>/labels-second.json:

- **Count:** whether the two manual repetition counts agree.
- **Attempts:** the two passes' attempts are paired one to one, largest time overlap first (more than
  0 ms; a tie goes to the earlier attempts). Attempts left unpaired are listed.
- **Issues:** for each paired attempt and each issue category the exercise scores, both passes say
  yes or no. Pooled over those decisions: the share where they agree, and Cohen's kappa, which
  discounts the agreement expected by chance. Issues on an unpaired attempt are disagreements too and
  are listed, but they are not in the kappa, which needs a decision from both passes.
- **Reference angles:** readings of the same joint within 100 ms of each other are paired, and the
  mean absolute difference is reported.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Iterable

from .common import advice_categories

ANGLE_PAIR_WINDOW_MS = 100.0


def _overlap(a0: float, a1: float, b0: float, b1: float) -> float:
    return max(0.0, min(a1, b1) - max(a0, b0))


def pair_attempts(first: list[dict[str, Any]], second: list[dict[str, Any]]) -> list[tuple[int, int]]:
    """One-to-one pairs (first index, second index), largest overlap first; overlap must be above 0 ms."""
    cands = []
    for a in first:
        for b in second:
            ov = _overlap(a["tStart"], a["tEnd"], b["tStart"], b["tEnd"])
            if ov > 0:
                cands.append((-ov, a["tStart"], b["tStart"], a["index"], b["index"]))
    used_a: set[int] = set()
    used_b: set[int] = set()
    out = []
    for _, _, _, ia, ib in sorted(cands):
        if ia not in used_a and ib not in used_b:
            used_a.add(ia)
            used_b.add(ib)
            out.append((ia, ib))
    return sorted(out)


@dataclass
class TakeAgreement:
    name: str
    exercise: str
    first_by: str | None
    second_by: str | None
    count_first: int
    count_second: int
    attempts_first: int
    attempts_second: int
    paired: int
    # Per category over paired attempts: [both, first only, second only, neither].
    table: dict[str, list[int]] = field(default_factory=dict)
    angle_diffs: list[float] = field(default_factory=list)
    disagreements: list[str] = field(default_factory=list)

    @property
    def count_agrees(self) -> bool:
        return self.count_first == self.count_second


def agree_take(name: str, first: dict[str, Any], second: dict[str, Any]) -> TakeAgreement:
    ex = first["exercise"]
    cats = sorted(advice_categories(ex))
    fa = {a["index"]: a for a in first["therapistAttempts"]}
    sa = {a["index"]: a for a in second["therapistAttempts"]}
    pairs = pair_attempts(list(fa.values()), list(sa.values()))
    t = TakeAgreement(
        name=name, exercise=ex, first_by=first.get("assessedBy"), second_by=second.get("assessedBy"),
        count_first=first["manualRepCount"], count_second=second["manualRepCount"],
        attempts_first=len(fa), attempts_second=len(sa), paired=len(pairs),
        table={c: [0, 0, 0, 0] for c in cats},
    )
    if not t.count_agrees:
        t.disagreements.append(f"{name}: repetition count {t.count_first} (first pass) against {t.count_second} (second pass)")
    for ia, ib in pairs:
        a, b = fa[ia], sa[ib]
        for c in cats:
            x, y = c in a["issues"], c in b["issues"]
            t.table[c][0 if x and y else 1 if x else 2 if y else 3] += 1
            if x != y:
                which = "first" if x else "second"
                t.disagreements.append(f"{name}: {c} only in the {which} pass, attempt {ia} / {ib} at {a['tStart'] / 1000:.2f} s")
    paired_a, paired_b = {p[0] for p in pairs}, {p[1] for p in pairs}
    for label, attempts, paired in (("first", fa, paired_a), ("second", sa, paired_b)):
        for i, a in sorted(attempts.items()):
            if i not in paired:
                issues = ", ".join(a["issues"]) or "no issue"
                t.disagreements.append(f"{name}: attempt {i} of the {label} pass ({a['tStart'] / 1000:.2f}–{a['tEnd'] / 1000:.2f} s, {issues}) has no counterpart in the other pass")
    used: set[int] = set()
    for r in first["referenceAngles"]:
        best = None
        for j, q in enumerate(second["referenceAngles"]):
            if j in used or q["joint"] != r["joint"]:
                continue
            dt = abs(q["tVideo"] - r["tVideo"])
            if dt <= ANGLE_PAIR_WINDOW_MS and (best is None or dt < best[0]):
                best = (dt, j)
        if best is not None:
            used.add(best[1])
            t.angle_diffs.append(abs(r["deg"] - second["referenceAngles"][best[1]]["deg"]))
    return t


@dataclass
class AgreementSummary:
    takes: int
    counts_agree: int
    attempts_first: int
    attempts_second: int
    paired: int
    both: int
    first_only: int
    second_only: int
    neither: int
    angle_pairs: int
    mean_angle_diff: float | None

    @property
    def decisions(self) -> int:
        return self.both + self.first_only + self.second_only + self.neither

    @property
    def issue_agreement(self) -> float | None:
        return None if not self.decisions else (self.both + self.neither) / self.decisions

    @property
    def kappa(self) -> float | None:
        n = self.decisions
        if not n:
            return None
        po = (self.both + self.neither) / n
        p1 = (self.both + self.first_only) / n
        p2 = (self.both + self.second_only) / n
        pe = p1 * p2 + (1 - p1) * (1 - p2)
        return None if pe >= 1 else (po - pe) / (1 - pe)


def summarize_agreement(takes: Iterable[TakeAgreement]) -> AgreementSummary:
    ts = list(takes)
    cells = [0, 0, 0, 0]
    for t in ts:
        for row in t.table.values():
            for i in range(4):
                cells[i] += row[i]
    diffs = [d for t in ts for d in t.angle_diffs]
    return AgreementSummary(
        takes=len(ts), counts_agree=sum(t.count_agrees for t in ts),
        attempts_first=sum(t.attempts_first for t in ts), attempts_second=sum(t.attempts_second for t in ts),
        paired=sum(t.paired for t in ts), both=cells[0], first_only=cells[1], second_only=cells[2], neither=cells[3],
        angle_pairs=len(diffs), mean_angle_diff=sum(diffs) / len(diffs) if diffs else None,
    )
