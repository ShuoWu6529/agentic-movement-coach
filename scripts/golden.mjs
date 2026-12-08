#!/usr/bin/env node
// gen:golden (PLANS.md §13.4 V0, SPEC E-V1): the golden results of the synthetic sets in
// fixtures/golden/cases.ts, computed with v1's frozen core (the `config-1.0.0-frozen` tag, checked out
// into a temporary worktree) and its config. test/golden.test.ts checks the current core against them
// in CI. The traces come from this checkout's generators (fixtures/synthetic/); the core and config that
// replay them come from the tag.
//
//   node scripts/golden.mjs [--ref config-1.0.0-frozen]           write fixtures/golden/synthetic.json
//   node scripts/golden.mjs --check [--ref config-1.0.0-frozen]   exit 1 if the file is out of date

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { importTs, ROOT } from './lib/core.mjs';
import { movementSummary } from './lib/equivalence.mjs';
import { FROZEN_REF, withFrozenCore } from './lib/frozen-core.mjs';
import { treeReplayer } from './lib/replayer.mjs';

export const GOLDEN_PATH = 'fixtures/golden/synthetic.json';

function fail(msg) {
  console.error(`gen:golden: ${msg}`);
  process.exit(2);
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { ref: { type: 'string', default: FROZEN_REF }, check: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } },
  });
  if (values.help) return console.log('usage: gen:golden [--check] [--ref REF]');
  if (positionals.length) fail('takes no arguments');
  const { GOLDEN_CASES } = await importTs('fixtures/golden/cases.ts');

  const golden = await withFrozenCore(values.ref, async ({ root, ref, sha }) => {
    const v1 = await treeReplayer(root, { version: 'golden', gitSha: sha.slice(0, 12) });
    const cases = GOLDEN_CASES.map((c) => {
      const r = v1.replay(c.trace(), c.exercise, c.side);
      if (!r.ok && r.kind === 'invalid') fail(`${c.id}: ${r.reason}`);
      return { id: c.id, exercise: c.exercise, side: c.side, ...movementSummary(r.ok ? r.log : null) };
    });
    return {
      about: 'Golden results of the synthetic sets in fixtures/golden/cases.ts, from v1\'s frozen core (npm run gen:golden; PLANS.md §13.4 V0, SPEC E-V1). Checked by test/golden.test.ts. Do not edit by hand.',
      ref,
      commit: sha,
      config: v1.config,
      cases,
    };
  });

  const text = `${JSON.stringify(golden, null, 2)}\n`;
  const path = join(ROOT, GOLDEN_PATH);
  if (values.check) {
    const same = existsSync(path) && readFileSync(path, 'utf8') === text;
    console.error(`gen:golden: ${GOLDEN_PATH} ${same ? 'is up to date' : `is out of date; run npm run gen:golden`}`);
    process.exit(same ? 0 : 1);
  }
  writeFileSync(path, text);
  console.error(`gen:golden: wrote ${GOLDEN_PATH} (${golden.cases.length} cases, from ${golden.ref} ${golden.commit.slice(0, 12)})`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    await main();
  } catch (e) {
    fail(e.message);
  }
}
