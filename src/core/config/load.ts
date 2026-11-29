// Parses and validates the therapist config. Errors name the field path at fault (AC 15),
// and nothing is guessed: any problem means no config. The settings form (fields.ts) uses the same
// check, so a value the JSON loader would refuse can never be applied from the form either.

import type { z } from 'zod';
import { TargetsConfigSchema, type TargetsConfig } from './schema';

export type ConfigResult =
  | { ok: true; config: TargetsConfig }
  | { ok: false; problems: string[] };

/** One validation problem: `path` is the dot-joined field path ('' for the root). */
export interface ConfigIssue {
  path: string;
  message: string;
}

export type ConfigCheck =
  | { ok: true; config: TargetsConfig }
  | { ok: false; issues: ConfigIssue[] };

const toIssue = (issue: z.core.$ZodIssue): ConfigIssue => ({ path: issue.path.map(String).join('.'), message: issue.message });

export const formatIssue = (issue: ConfigIssue): string => `${issue.path || '(root)'}: ${issue.message}`;

export function checkConfig(value: unknown): ConfigCheck {
  const result = TargetsConfigSchema.safeParse(value);
  if (result.success) return { ok: true, config: result.data };
  return { ok: false, issues: result.error.issues.map(toIssue) };
}

export function parseConfig(value: unknown): ConfigResult {
  const r = checkConfig(value);
  return r.ok ? r : { ok: false, problems: r.issues.map(formatIssue) };
}

export function parseConfigText(text: string): ConfigResult {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (e) {
    return { ok: false, problems: [`The file is not valid JSON (${(e as Error).message})`] };
  }
  return parseConfig(value);
}
