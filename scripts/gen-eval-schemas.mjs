#!/usr/bin/env node
// Writes eval/schemas/*.json from the app's zod schemas and rule registry (scripts/eval-schemas.ts).

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { importTs, ROOT } from './lib/core.mjs';

const { evalSchemaFiles } = await importTs('scripts/eval-schemas.ts');
for (const [rel, text] of Object.entries(evalSchemaFiles())) {
  mkdirSync(dirname(join(ROOT, rel)), { recursive: true });
  writeFileSync(join(ROOT, rel), text);
  console.log(`wrote ${rel}`);
}
