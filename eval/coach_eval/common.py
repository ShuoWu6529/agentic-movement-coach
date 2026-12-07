"""Shared loading, schema checking and config hashing for the evaluation tools (PLANS.md §7).

The session-log and pose-trace JSON Schemas and the rule registry in eval/schemas/ are generated
from the app's own zod schemas and registry (`npm run gen:schemas`), so these tools read logs exactly
as the app writes them. The label, dataset and freeze-lock schemas belong to the evaluation and are
written by hand.
"""

from __future__ import annotations

import hashlib
import json
from decimal import ROUND_HALF_UP, Decimal
from functools import cache
from pathlib import Path
from typing import Any

import jsonschema

EVAL_DIR = Path(__file__).resolve().parents[1]
ROOT = EVAL_DIR.parent
SCHEMAS = EVAL_DIR / "schemas"
DEFAULT_LOCK = EVAL_DIR / "freeze.lock.json"

LOG_SCHEMA = "session-log.schema.json"
TRACE_SCHEMA = "pose-trace.schema.json"
LABELS_SCHEMA = "labels.schema.json"
DATASET_SCHEMA = "dataset.schema.json"
LOCK_SCHEMA = "freeze-lock.schema.json"


class EvalError(Exception):
    """A problem that stops a tool: bad input, a refused log, a missing lock."""


# The picture size the live app asks the camera for (src/pose/camera.ts, `ideal` width and height).
# Evaluation traces are extracted no larger than this (`extract --fit 1280x720`, M7); a test keeps the two in step.
APP_CAMERA_SIZE = (1280, 720)


def load_json(path: Path, what: str = "file") -> Any:
    try:
        text = Path(path).read_text(encoding="utf-8")
    except OSError as e:
        raise EvalError(f"cannot read {what} {path}: {e.strerror or e}") from e
    try:
        return json.loads(text)
    except json.JSONDecodeError as e:
        raise EvalError(f"{what} {path} is not valid JSON: {e}") from e


@cache
def validator(name: str) -> jsonschema.Draft202012Validator:
    schema = json.loads((SCHEMAS / name).read_text(encoding="utf-8"))
    jsonschema.Draft202012Validator.check_schema(schema)
    return jsonschema.Draft202012Validator(schema)


def schema_problems(value: Any, name: str, limit: int = 10) -> list[str]:
    """Schema violations as 'path: message' lines, the most specific first."""
    errors = sorted(validator(name).iter_errors(value), key=lambda e: (-len(e.absolute_path), list(map(str, e.absolute_path))))
    out = []
    for e in errors[:limit]:
        path = ".".join(str(p) for p in e.absolute_path) or "(root)"
        msg = e.message if len(e.message) <= 200 else e.message[:200] + "…"
        out.append(f"{path}: {msg}")
    return out


@cache
def registry() -> dict[str, Any]:
    return json.loads((SCHEMAS / "rules.json").read_text(encoding="utf-8"))


def rules() -> dict[str, dict[str, Any]]:
    return {r["ruleId"]: r for r in registry()["rules"]}


def advice_categories(exercise: str) -> set[str]:
    """Issue categories the app can cue for an exercise: the categories of its advice rules."""
    return {r["category"] for r in registry()["rules"] if r["kind"] == "advice" and r["exercise"] == exercise}


# Angle keys a reference measurement may name, per exercise (docs/definitions.md, Angle conventions).
REFERENCE_JOINTS: dict[str, tuple[str, ...]] = {
    "kneeExtension": ("kneeFlexion",),
    "sitToStand": (),
    "shoulderRaise": ("shoulderElevation", "trunkLean"),
}
SIDED = {"kneeExtension", "shoulderRaise"}


# --- Config hash, identical to src/core/config/hash.ts -----------------------------------------


def js_number(x: int | float) -> str:
    """A number as JavaScript's JSON.stringify writes it (ECMAScript Number::toString)."""
    if isinstance(x, bool):
        raise TypeError("booleans are not numbers here")
    if isinstance(x, int):
        return str(x)
    if x != x or x in (float("inf"), float("-inf")):
        return "null"
    if x == 0:
        return "0"
    if x < 0:
        return "-" + js_number(-x)
    # repr gives the shortest digits that round-trip, as JavaScript does; only the layout differs.
    sign, digits, exp = Decimal(repr(x)).normalize().as_tuple()
    s = "".join(map(str, digits))
    k = len(s)
    n = exp + k  # value = 0.s × 10^n
    if k <= n <= 21:
        return s + "0" * (n - k)
    if 0 < n <= 21:
        return s[:n] + "." + s[n:]
    if -6 < n <= 0:
        return "0." + "0" * (-n) + s
    e = n - 1
    mantissa = s if k == 1 else s[0] + "." + s[1:]
    return f"{mantissa}e{'+' if e >= 0 else '-'}{abs(e)}"


def canonical_json(value: Any) -> str:
    """Keys sorted at every level (by UTF-16 code units, as JavaScript sorts), no whitespace."""
    if value is None:
        return "null"
    if value is True:
        return "true"
    if value is False:
        return "false"
    if isinstance(value, (int, float)):
        return js_number(value)
    if isinstance(value, str):
        return json.dumps(value, ensure_ascii=False)
    if isinstance(value, list):
        return "[" + ",".join(canonical_json(v) for v in value) + "]"
    if isinstance(value, dict):
        keys = sorted(value, key=lambda k: k.encode("utf-16-be"))
        return "{" + ",".join(f"{json.dumps(k, ensure_ascii=False)}:{canonical_json(value[k])}" for k in keys) + "}"
    raise TypeError(f"not JSON: {type(value).__name__}")


def config_hash(value: Any) -> str:
    """Hex sha256 of the canonical JSON, the `config.hash` of a session log."""
    return hashlib.sha256(canonical_json(value).encode("utf-8")).hexdigest()


def _round_half_up(x: float, digits: int) -> str:
    return str(Decimal(repr(x)).quantize(Decimal(1).scaleb(-digits), rounding=ROUND_HALF_UP))


def fmt_num(x: float | None, digits: int = 1, unit: str = "") -> str:
    return "n/a" if x is None else f"{_round_half_up(x, digits)}{unit}"


def fmt_pct(x: float | None) -> str:
    return "n/a" if x is None else f"{_round_half_up(100 * x, 1)}%"
