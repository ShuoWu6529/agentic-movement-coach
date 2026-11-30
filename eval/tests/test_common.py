"""Config hash identical to the app's, and schemas that agree with the rule registry."""

import json

import pytest

from coach_eval.common import ROOT, SCHEMAS, canonical_json, config_hash, js_number, registry, validator
from conftest import CONFIG, run_node


@pytest.mark.parametrize(
    "value, js",
    [
        (1e-7, "1e-7"), (1e21, "1e+21"), (123e-20, "1.23e-18"), (0.1, "0.1"), (3.0, "3"), (-0.0, "0"),
        (1e20, "100000000000000000000"), (5e-324, "5e-324"), (1.7976931348623157e308, "1.7976931348623157e+308"),
        (0.000001, "0.000001"), (123456789012345680000.0, "123456789012345680000"), (1.5, "1.5"), (-2.5e-7, "-2.5e-7"),
        (29.999999999999996, "29.999999999999996"), (12, "12"), (-40, "-40"),
    ],
)
def test_numbers_are_written_as_javascript_writes_them(value, js):
    assert js_number(value) == js


def test_canonical_json_sorts_keys_at_every_level():
    assert canonical_json({"b": [1, {"y": None, "x": True}], "a": "é\n"}) == '{"a":"é\\n","b":[1,{"x":true,"y":null}]}'


def test_config_hash_matches_the_app():
    # The app's own hash (src/core/config/hash.ts), for the shipped config and an awkward one.
    awkward = {**CONFIG, "configVersion": "0.4-dév", "zz": [1e-7, 3.0, 0.1, 2.5e21, -0.0]}
    script = """
      import { readFileSync } from 'node:fs';
      import { importTs } from './scripts/lib/core.mjs';
      const { configHash } = await importTs('src/core/config/hash.ts');
      const values = JSON.parse(readFileSync(process.argv[1], 'utf8'));
      const out = [];
      for (const v of values) out.push(await configHash(v));
      console.log(JSON.stringify(out));
    """
    out = run_node(script, [CONFIG, awkward])
    assert json.loads(out) == [config_hash(CONFIG), config_hash(awkward)]


def test_every_schema_is_valid_draft_2020_12():
    for path in SCHEMAS.glob("*.schema.json"):
        validator(path.name)


def test_label_vocabulary_matches_the_rule_registry():
    labels = json.loads((SCHEMAS / "labels.schema.json").read_text())
    reg = registry()
    assert labels["properties"]["exercise"]["enum"] == reg["exercises"]
    issues = labels["properties"]["therapistAttempts"]["items"]["properties"]["issues"]["items"]["enum"]
    assert issues == reg["issueCategories"]
    advice = {r["category"] for r in reg["rules"] if r["kind"] == "advice"}
    assert advice == set(reg["issueCategories"])


def test_generated_schemas_are_current():
    # The same check as test/evalSchemas.test.ts, so `pytest eval/` alone also catches stale schemas.
    out = run_node(
        """
        import { importTs } from './scripts/lib/core.mjs';
        const { evalSchemaFiles } = await importTs('scripts/eval-schemas.ts');
        console.log(JSON.stringify(evalSchemaFiles()));
        """
    )
    for rel, text in json.loads(out).items():
        assert (ROOT / rel).read_text(encoding="utf-8") == text, f"{rel} is stale: run npm run gen:schemas"
