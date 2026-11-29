// Settings-form model (R-F3, PLANS.md §5, M4). The form's fields are generated from the zod schema,
// which carries each field's min, max, integer flag and unit, so the form and the JSON loader share
// one set of ranges. A form draft is validated by the same `checkConfig` as the JSON file, so the form
// can only produce a config that the file loader would also accept (AC 14, 15).

import { z } from 'zod';
import { checkConfig, type ConfigCheck, type ConfigIssue } from './load';
import { TargetsConfigSchema, type TargetsConfig } from './schema';

interface FieldBase {
  /** Dot-joined path, the same form the config loader uses in its problems, e.g. `exercises.sitToStand.riseMs.0`. */
  key: string;
  path: string[];
}
export type ConfigField =
  | (FieldBase & { kind: 'number'; min: number; max: number; int: boolean; unit: string })
  | (FieldBase & { kind: 'text'; minLength: number })
  /** A literal the schema fixes (`schemaVersion`, `smoothing.kind`): shown, never edited. */
  | (FieldBase & { kind: 'fixed'; value: string | number });

/** Raw text of every field, keyed by `ConfigField.key`. Text, so a half-typed or blank value stays visible. */
export type ConfigDraft = Record<string, string>;

function walk(schema: z.ZodType, value: unknown, path: string[], out: ConfigField[]): void {
  const key = path.join('.');
  if (schema instanceof z.ZodObject) {
    for (const [k, child] of Object.entries(schema.shape as Record<string, z.ZodType>)) {
      walk(child, (value as Record<string, unknown>)[k], [...path, k], out);
    }
  } else if (schema instanceof z.ZodRecord) {
    // Record keys are data (rule IDs in `cues.dwellMs`), so they come from the config being edited.
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      walk(schema.def.valueType as z.ZodType, v, [...path, k], out);
    }
  } else if (schema instanceof z.ZodTuple) {
    (schema.def.items as z.ZodType[]).forEach((item, i) => walk(item, (value as unknown[])[i], [...path, String(i)], out));
  } else if (schema instanceof z.ZodNumber) {
    const meta = schema.meta() as { unit?: string } | undefined;
    out.push({
      kind: 'number', key, path, min: schema.minValue ?? -Infinity, max: schema.maxValue ?? Infinity,
      int: schema.isInt, unit: meta?.unit ?? '',
    });
  } else if (schema instanceof z.ZodString) {
    out.push({ kind: 'text', key, path, minLength: schema.minLength ?? 0 });
  } else if (schema instanceof z.ZodLiteral) {
    out.push({ kind: 'fixed', key, path, value: schema.value as string | number });
  } else {
    throw new Error(`Settings form: unsupported schema type at ${key || '(root)'}`);
  }
}

/** Every leaf value of `config`, in schema order, with its range and unit. */
export function configFields(config: TargetsConfig): ConfigField[] {
  const out: ConfigField[] = [];
  walk(TargetsConfigSchema, config, [], out);
  return out;
}

function getAt(value: unknown, path: string[]): unknown {
  return path.reduce<unknown>((v, k) => (v as Record<string, unknown>)[k], value);
}

function setAt(value: unknown, path: string[], leaf: unknown): void {
  const parent = getAt(value, path.slice(0, -1)) as Record<string, unknown>;
  parent[path.at(-1)!] = leaf;
}

export function draftOf(fields: readonly ConfigField[], config: TargetsConfig): ConfigDraft {
  return Object.fromEntries(fields.map((f) => [f.key, String(getAt(config, f.path))]));
}

/**
 * A number as a therapist writes it: optional sign, digits with an optional decimal point, and an
 * optional exponent (so a value such as 1e-7 shown from a file can be applied unchanged). `Number()`
 * alone would also take hex, binary and octal forms (`0x10` → 16), so the applied value would not be
 * the one on screen.
 */
const DECIMAL = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;

/**
 * Builds a config from the draft and validates it exactly as the JSON loader does. `base` gives only
 * the object shape: every leaf is overwritten from the draft. A blank or non-numeric number field is a
 * problem at that field; nothing is filled in for it (AC 15).
 */
export function checkDraft(fields: readonly ConfigField[], base: TargetsConfig, draft: ConfigDraft): ConfigCheck {
  const value: unknown = structuredClone(base);
  const inputIssues: ConfigIssue[] = [];
  for (const f of fields) {
    const text = draft[f.key] ?? '';
    if (f.kind === 'number') {
      const n = DECIMAL.test(text.trim()) ? Number(text) : NaN;
      if (Number.isFinite(n)) {
        setAt(value, f.path, n);
      } else {
        inputIssues.push({ path: f.key, message: 'Enter a number' });
        setAt(value, f.path, text); // the schema refuses it too; its own message is dropped below
      }
    } else if (f.kind === 'text') {
      setAt(value, f.path, text);
    } else {
      setAt(value, f.path, f.value);
    }
  }
  const r = checkConfig(value);
  if (r.ok && inputIssues.length === 0) return r;
  const flagged = new Set(inputIssues.map((i) => i.path));
  const schemaIssues = r.ok ? [] : r.issues.filter((i) => !flagged.has(i.path));
  return { ok: false, issues: [...inputIssues, ...schemaIssues] };
}

/** The JSON text the form exports: the same shape and indentation as `public/config/targets.json`. */
export function configJson(config: TargetsConfig): string {
  return `${JSON.stringify(config, null, 2)}\n`;
}
