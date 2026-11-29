import { useId, useMemo, useState } from 'react';
import { checkDraft, configFields, configJson, draftOf, type ConfigDraft, type ConfigField } from '../../core/config/fields';
import { parseConfigText, type ConfigIssue } from '../../core/config/load';
import type { TargetsConfig } from '../../core/config/schema';
import { downloadText } from '../download';
import { labelOf, rangeText, rowKeyOf, SECTIONS, sectionOf, withLabels, type Section } from '../settings/labels';
import styles from './Settings.module.css';

interface Props {
  /** The config sets use now (the file's, or earlier form edits). */
  config: TargetsConfig;
  /** The config loaded from `targets.json`, for Reset. */
  fileConfig: TargetsConfig;
  onApply(config: TargetsConfig): void;
  onCancel(): void;
}

interface Row {
  key: string;
  label: string;
  fields: ConfigField[];
}

/**
 * Therapist settings form (R-F3, M4). Generated from the schema, and checked by the same validation
 * as `targets.json`: while any value is invalid the problems are named at their fields and the
 * settings cannot be applied, so no set can start with them (AC 15). Edits last until reload;
 * export and import carry them as the same JSON file (AC 14).
 */
export function Settings({ config, fileConfig, onApply, onCancel }: Props) {
  const [base, setBase] = useState(config);
  const fields = useMemo(() => configFields(base), [base]);
  const [draft, setDraft] = useState<ConfigDraft>(() => draftOf(fields, base));
  const [notice, setNotice] = useState<string | null>(null);
  const [importProblems, setImportProblems] = useState<string[] | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const check = useMemo(() => checkDraft(fields, base, draft), [fields, base, draft]);
  // Each issue with the message the form shows for it, at its field and in the summary.
  const issues = useMemo(() => (check.ok ? [] : check.issues.map((i) => ({ ...i, message: messageOf(i, fields) }))), [check, fields]);

  const sections = useMemo(() => groupRows(fields), [fields]);
  const sectionHasIssue = (s: Section) => sections.get(s.id)?.some((r) => rowIssues(r, issues).length > 0) ?? false;
  const advancedHasIssue = SECTIONS.some((s) => s.advanced && sectionHasIssue(s));

  function load(next: TargetsConfig, message: string) {
    setBase(next);
    setDraft(draftOf(configFields(next), next));
    setImportProblems(null);
    setNotice(message);
  }

  async function onImport(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = ''; // the same file can be chosen again
    if (!file) return;
    const r = parseConfigText(await file.text());
    if (r.ok) {
      load(r.config, `Loaded ${file.name}. Press “Use these settings” to apply it.`);
    } else {
      setNotice(null);
      setImportProblems(r.problems);
    }
  }

  return (
    <section aria-labelledby="settings-heading" className={styles.settings}>
      <h1 id="settings-heading" className={styles.heading}>Therapist settings</h1>
      <p className={styles.sub}>
        For the therapist or research team. These are the same values as <code>config/targets.json</code>. Changes
        apply in this browser tab until the page is reloaded. To keep them, export the file and replace{' '}
        <code>config/targets.json</code> with it.
      </p>

      <div className={styles.toolbar}>
        <label className={styles.secondary}>
          Import JSON
          <input
            type="file"
            accept="application/json,.json"
            className={styles.fileInput}
            aria-label="Import settings file"
            onChange={(e) => void onImport(e.currentTarget)}
          />
        </label>
        <button
          type="button"
          className={styles.secondary}
          disabled={!check.ok}
          onClick={() => check.ok && downloadText('targets.json', configJson(check.config))}
        >
          Export JSON
        </button>
        <button type="button" className={styles.secondary} onClick={() => load(fileConfig, 'Reset to the values in config/targets.json.')}>
          Reset to file
        </button>
      </div>

      {notice && <p role="status" className={styles.notice}>{notice}</p>}
      {importProblems && (
        <div role="alert" className={styles.problems}>
          <p>That file could not be loaded, so the form is unchanged:</p>
          <ul>{importProblems.map((p) => <li key={p}><code>{p}</code></li>)}</ul>
        </div>
      )}

      {SECTIONS.filter((s) => !s.advanced).map((s) => (
        <SectionBlock key={s.id} section={s} rows={sections.get(s.id) ?? []} draft={draft} issues={issues} setDraft={setDraft} />
      ))}
      <details
        className={styles.advanced}
        open={advancedOpen || advancedHasIssue}
        onToggle={(e) => setAdvancedOpen(e.currentTarget.open)}
      >
        <summary>Tracking, timing and cues (research team)</summary>
        {SECTIONS.filter((s) => s.advanced).map((s) => (
          <SectionBlock key={s.id} section={s} rows={sections.get(s.id) ?? []} draft={draft} issues={issues} setDraft={setDraft} />
        ))}
      </details>

      {!check.ok && (
        <div role="alert" aria-label="Settings problems" className={styles.problems}>
          <p>
            {issues.length === 1 ? '1 value needs fixing' : `${issues.length} values need fixing`} before these settings
            can be used. No set can start with them.
          </p>
          <ul>
            {issues.map((i) => (
              <li key={`${i.path}:${i.message}`}>
                {summaryLine(i, fields)} <code>{i.path || '(root)'}</code>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className={styles.actions}>
        <button type="button" className={styles.primary} disabled={!check.ok} onClick={() => check.ok && onApply(check.config)}>
          Use these settings
        </button>
        <button type="button" className={styles.secondary} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </section>
  );
}

function groupRows(fields: readonly ConfigField[]): Map<string, Row[]> {
  const bySection = new Map<string, Row[]>();
  for (const f of fields) {
    const section = sectionOf(f).id;
    const rows = bySection.get(section) ?? [];
    const key = rowKeyOf(f);
    const row = rows.find((r) => r.key === key);
    if (row) row.fields.push(f);
    else rows.push({ key, label: labelOf(key) ?? key, fields: [f] });
    bySection.set(section, rows);
  }
  return bySection;
}

/** Issues at the row (a range's own check) or at any of its fields. */
const rowIssues = (row: Row, issues: readonly ConfigIssue[]) =>
  issues.filter((i) => i.path === row.key || row.fields.some((f) => f.key === i.path));

/** The issue's message, prefixed with the label of the value it is about. */
function summaryLine(issue: ConfigIssue, fields: readonly ConfigField[]): string {
  const field = fields.find((f) => f.key === issue.path || rowKeyOf(f) === issue.path);
  const label = field ? labelOf(rowKeyOf(field)) : undefined;
  return label ? `${label}: ${issue.message}` : issue.message;
}

/**
 * A plain-language message for range and whole-number problems. Any other schema message is kept,
 * with the config keys of neighbouring values shown as their labels.
 */
function messageOf(issue: ConfigIssue, fields: readonly ConfigField[]): string {
  const field = fields.find((f) => f.key === issue.path);
  if (field?.kind === 'number' && issue.message !== 'Enter a number') {
    if (/too (big|small)/i.test(issue.message)) return `Must be ${rangeText(field)}`;
    if (/expected int/i.test(issue.message)) return 'Must be a whole number';
  }
  return withLabels(issue.message, issue.path, [...new Set(fields.map(rowKeyOf))]);
}

function SectionBlock({ section, rows, draft, issues, setDraft }: {
  section: Section;
  rows: Row[];
  draft: ConfigDraft;
  issues: readonly ConfigIssue[];
  setDraft: (f: (d: ConfigDraft) => ConfigDraft) => void;
}) {
  return (
    <fieldset className={styles.section}>
      <legend className={styles.legend}>{section.title}</legend>
      {rows.map((row) => (
        <RowFields key={row.key} row={row} draft={draft} issues={rowIssues(row, issues)} setDraft={setDraft} />
      ))}
    </fieldset>
  );
}

function RowFields({ row, draft, issues, setDraft }: {
  row: Row;
  draft: ConfigDraft;
  issues: ConfigIssue[];
  setDraft: (f: (d: ConfigDraft) => ConfigDraft) => void;
}) {
  const id = useId();
  const errId = `${id}-err`;
  const hintId = `${id}-hint`;
  const first = row.fields[0]!;
  const messages = issues.map((i) => i.message);
  const isRange = row.fields.length > 1;
  const describedBy = [hintId, messages.length > 0 ? errId : null].filter(Boolean).join(' ');

  if (first.kind === 'fixed') {
    return (
      <div className={styles.row}>
        <span className={styles.label}>{row.label}</span>
        <span className={styles.fixed}>{String(first.value)}</span>
        <span id={hintId} className={styles.hint}>Fixed by the schema</span>
      </div>
    );
  }

  const input = (f: ConfigField, label: string, inputId?: string) => (
    <input
      id={inputId}
      type="text"
      inputMode={f.kind === 'number' ? 'decimal' : undefined}
      aria-label={inputId ? undefined : label}
      aria-invalid={issues.some((i) => i.path === f.key || i.path === row.key) || undefined}
      aria-describedby={describedBy}
      className={styles.input}
      value={draft[f.key] ?? ''}
      onChange={(e) => {
        const v = e.currentTarget.value;
        setDraft((d) => ({ ...d, [f.key]: v }));
      }}
    />
  );

  return (
    <div className={styles.row}>
      {isRange ? (
        <>
          <span className={styles.label} id={`${id}-label`}>{row.label}</span>
          <span className={styles.range} role="group" aria-labelledby={`${id}-label`}>
            {input(row.fields[0]!, `${row.label}, from`)} to {input(row.fields[1]!, `${row.label}, to`)}
          </span>
        </>
      ) : (
        <>
          <label className={styles.label} htmlFor={`${id}-input`}>{row.label}</label>
          {input(first, row.label, `${id}-input`)}
        </>
      )}
      <span id={hintId} className={styles.hint}>
        {first.kind === 'number' ? rangeText(first) : 'Text'} · <code>{row.key}</code>
      </span>
      {messages.length > 0 && (
        <span id={errId} className={styles.error}>{messages.join(' ')}</span>
      )}
    </div>
  );
}
