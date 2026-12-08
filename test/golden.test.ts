// The movement logic is frozen in v2 (SPEC G-2, E-V1, AC 37): the current core must give the golden
// results that v1's frozen core gave on the synthetic sets (fixtures/golden/, from `npm run gen:golden`
// at the `config-1.0.0-frozen` tag). Attempts, repetition counts and cues per attempt must match.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GOLDEN_CASES } from '../fixtures/golden/cases';
import golden from '../fixtures/golden/synthetic.json';
import { movementSummary } from '../scripts/lib/equivalence.mjs';
import { configHash } from '../src/core/config/hash';
import { parseConfig } from '../src/core/config/load';
import { RULES } from '../src/core/rules/registry';
import { replayToLog } from '../src/core/session/replayLog';

const parsed = parseConfig(JSON.parse(readFileSync('public/config/targets.json', 'utf8')));
if (!parsed.ok) throw new Error(parsed.problems.join('; '));
const config = parsed.config;
const app = { version: '0.0.0', gitSha: 'golden-test' };

describe('golden synthetic results (E-V1)', async () => {
  const hash = await configHash(config);

  it('were generated from the frozen tag and its config, which v2 keeps', () => {
    expect(golden.ref).toBe('config-1.0.0-frozen');
    expect(golden.config).toEqual({ version: config.configVersion, hash });
  });

  it('cover exactly the cases in fixtures/golden/cases.ts', () => {
    expect(golden.cases.map((c) => c.id)).toEqual(GOLDEN_CASES.map((c) => c.id));
  });

  it('cover started and unstarted sets, counted and uncounted attempts, and tracking loss', () => {
    expect(golden.cases.some((c) => !c.started)).toBe(true);
    const attempts = golden.cases.flatMap((c) => c.attempts);
    expect(attempts.some((a) => a.counted)).toBe(true);
    expect(attempts.some((a) => !a.counted)).toBe(true);
    // A discarded attempt leaves a gap in the logged indices.
    expect(golden.cases.some((c) => c.attempts.some((a, i) => a.index !== i))).toBe(true);
  });

  it('cover every advice and positive rule in the registry', () => {
    const shown = new Set(golden.cases.flatMap((c) => [...c.attempts.flatMap((a) => a.cues), ...(c.otherCues as { ruleId: string }[]).map((o) => o.ruleId)]));
    const movementRules = RULES.filter((r) => r.kind !== 'status').map((r) => r.ruleId);
    expect(movementRules.filter((id) => !shown.has(id))).toEqual([]);
  });

  for (const c of GOLDEN_CASES) {
    it(`${c.id}: the current core matches v1`, () => {
      const r = replayToLog(c.trace(), { config, configHash: hash, exercise: c.exercise, side: c.side, app });
      if (!r.ok) expect(r.kind).toBe('notStarted');
      const expected = golden.cases.find((g) => g.id === c.id)!;
      expect({ id: c.id, exercise: c.exercise, side: c.side, ...movementSummary(r.ok ? r.log : null) }).toEqual(expected);
    });
  }
});
