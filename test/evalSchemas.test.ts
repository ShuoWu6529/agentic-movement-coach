// eval/schemas/ is generated from the app's zod schemas and rule registry (scripts/eval-schemas.ts).
// If this fails, run `npm run gen:schemas` and commit the result together with the schema change.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { evalSchemaFiles } from '../scripts/eval-schemas';

describe('eval/schemas', () => {
  for (const [path, text] of Object.entries(evalSchemaFiles())) {
    it(`${path} is up to date`, () => {
      expect(readFileSync(path, 'utf8')).toBe(text);
    });
  }
});
