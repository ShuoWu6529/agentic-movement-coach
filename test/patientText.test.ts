// Automated check of patient-facing text (R-S2, R-S3, PLANS.md §8 M5). It reads every string and JSX
// text in the app's source, plus the cue and framing texts built at run time, and fails on words
// that diagnose, prescribe, suggest changing the therapist's targets, alarm, mention pain or make a
// clinical claim. It is a tripwire, not a judgement: a therapist still reads every cue (SPEC O-4b).
//
// Left out: the therapist settings form and config validation messages, which legitimately talk about
// changing targets, and the log and trace schemas and log invariants, whose messages are for the
// research team (for example "bad frame"). Everything else under src/ is scanned.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { BODY_PARTS, framingMessage, type FramingIssue } from '../src/core/framing';
import { LM } from '../src/core/pose';
import { RULES } from '../src/core/rules/registry';
import { BUILT_EXERCISE_IDS } from '../src/core/types';
import { setupGuideText } from '../src/app/setupGuide';
import { spoken } from '../src/app/speech/cueSpeaker';

/** Not patient-facing: the settings form, config validation, and log and trace checks. */
const NOT_PATIENT_FACING = [/^src\/app\/screens\/Settings\.tsx$/, /^src\/app\/settings\//, /^src\/core\/(config|log|trace)\//];

/** The disclaimer must say what the app does not do (R-F12); these exact sentences are allowed. */
const DISCLAIMER = [
  'Experimental pilot, not clinically validated.',
  'This app supports the care plan from your physical therapist. It does not diagnose or prescribe exercise.',
];

const BANNED: Array<{ why: string; re: RegExp }> = [
  { why: 'diagnosis (R-S2)', re: /\bdiagnos|\b(injur|damag|disease|disorder|patholog|symptom|arthriti|sprain|strain|torn\b|tear\b)/i },
  { why: 'prescription (R-S2)', re: /\bprescri|\byou (should|must|need to) (do|exercise|train)\b|\b(more|fewer|extra|additional|another) (sets?|exercises?|repetitions|reps|sessions?|weight)\b/i },
  { why: "changing the therapist's targets (R-S2)", re: /\b(change|lower|raise|increase|decrease|reduce|adjust|reset|edit)\s+(your\s+|the\s+)?(targets?|goals?|settings|repetition count)\b/i },
  { why: 'pain or pushing through it (R-S3)', re: /\b(pain\w*|hurts?|hurting|aches?|sore|discomfort|burn)\b|\b(push|work|power|fight)\s+(through|past|harder)\b|\bdon'?t stop\b/i },
  { why: 'alarming wording (R-S3)', re: /\b(danger\w*|unsafe|harm\w*|warning|emergency|immediately|wrong|bad|poor|terrible|never)\b|!/i },
  { why: 'clinical claim (SPEC C-5)', re: /\bclinically (proven|tested|validated|approved)\b|\b(medical|clinical) (advice|grade|device|standard|evidence)\b|\b(cure|heal|treat(ment)?|guarantee\w*|proven)\b/i },
];

function problems(text: string): string[] {
  if (DISCLAIMER.includes(text)) return [];
  return BANNED.filter((b) => b.re.test(text)).map((b) => b.why);
}

/** Every string literal, template (with `${}` for each substitution) and JSX text in a source file. */
function sourceTexts(path: string): string[] {
  const src = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true,
    path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out: string[] = [];
  const visit = (n: ts.Node): void => {
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) return;
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) out.push(n.text);
    else if (ts.isTemplateExpression(n)) out.push(n.head.text + n.templateSpans.map((s) => '${}' + s.literal.text).join(''));
    else if (ts.isJsxText(n) && n.text.trim()) out.push(n.text.replace(/\s+/g, ' ').trim());
    ts.forEachChild(n, visit);
  };
  visit(src);
  // Prose only: identifiers, keys, class names and CSS have no space or no lower-case letter.
  return out.filter((s) => /\s/.test(s.trim()) && /[a-z]/.test(s));
}

const sourceFiles = (readdirSync('src', { recursive: true }) as string[])
  .map((p) => join('src', p).replaceAll('\\', '/'))
  .filter((p) => /\.tsx?$/.test(p) && !/\.test\.tsx?$/.test(p) && !p.endsWith('.d.ts'))
  .filter((p) => !NOT_PATIENT_FACING.some((re) => re.test(p)));

const FRAMING_ISSUES: FramingIssue[] = [
  { kind: 'noPose' },
  { kind: 'dim' },
  ...Object.values(LM).flatMap((joint) => (['outOfFrame', 'lowVisibility'] as const).map((problem) => ({ kind: 'joint' as const, joint, problem }))),
  { kind: 'side' },
  // Whole-body messages (R-V3): each part alone, and every pair.
  ...BODY_PARTS.flatMap((a, i) => [{ kind: 'body' as const, parts: [a] }, ...BODY_PARTS.slice(i + 1).map((b) => ({ kind: 'body' as const, parts: [a, b] }))]),
  { kind: 'body', parts: [...BODY_PARTS] },
  { kind: 'slow', fps: 8 },
  { kind: 'distance' },
  { kind: 'settling' },
];

describe('patient-facing text (R-S2, R-S3)', () => {
  it('flags each kind of banned wording (the check itself works)', () => {
    for (const bad of [
      'This looks like a knee injury.',
      'Do two more sets today.',
      'Lower your target if this is hard.',
      'Push through the pain.',
      'Wrong! Stop immediately.',
      'Clinically proven to help.',
    ]) expect(problems(bad), bad).not.toEqual([]);
    for (const ok of ['Try to straighten your knee a little more.', 'Try again', 'Good height on that one.']) expect(problems(ok), ok).toEqual([]);
  });

  it('finds the cue texts and the disclaimer in the source it scans', () => {
    const all = sourceFiles.flatMap(sourceTexts);
    for (const r of RULES) expect(all).toContain(r.text);
    for (const d of DISCLAIMER) expect(all).toContain(d);
    expect(sourceFiles).toContain('src/core/summary.ts');
    expect(sourceFiles).toContain('src/app/screens/SessionScreen.tsx');
  });

  it('has no banned wording in any cue text', () => {
    expect(RULES.flatMap((r) => problems(r.text).map((why) => `${r.ruleId}: ${why}: ${r.text}`))).toEqual([]);
  });

  it('has no banned wording in any framing, calibration or pause message, for either side', () => {
    const texts = FRAMING_ISSUES.flatMap((i) => (['left', 'right', null] as const).map((side) => framingMessage(i, side)));
    expect(texts.flatMap((t) => problems(t).map((why) => `${why}: ${t}`))).toEqual([]);
  });

  it('has no banned wording in the set-up guide, for every exercise and side (R-V9, R-V11)', () => {
    const texts = BUILT_EXERCISE_IDS.flatMap((ex) => (['left', 'right', null] as const).flatMap((side) => {
      const g = setupGuideText(ex, side);
      return [...g.camera, ...g.chair, ...g.checklist, g.topAlt, g.sideAlt, g.distance, g.height];
    }));
    expect(texts.length).toBeGreaterThan(30);
    expect(texts.flatMap((t) => problems(t).map((why) => `${why}: ${t}`))).toEqual([]);
    expect(sourceFiles).toContain('src/app/setupGuide.ts');
    expect(sourceFiles).toContain('src/app/screens/SetupGuide.tsx');
  });

  it('has no banned wording in anything spoken, for every exercise, side and step (R-V9, R-V10)', () => {
    const sides = ['left', 'right', null] as const;
    const texts = [
      ...BUILT_EXERCISE_IDS.flatMap((ex) => sides.flatMap((side) => (['seated', 'standing', null] as const).map((stage) => spoken.calibration(ex, side, stage)))),
      ...BUILT_EXERCISE_IDS.map((ex) => spoken.countdownStart(ex, 3)),
      spoken.tick(2),
      spoken.count(3, 10),
      spoken.lost(null),
      ...FRAMING_ISSUES.map((i) => spoken.lost(framingMessage(i, null))),
      spoken.end(true),
      spoken.end(false),
    ];
    expect(texts.flatMap((t) => problems(t).map((why) => `${why}: ${t}`))).toEqual([]);
    // Cues are spoken in the registry's own words (checked above); the voice choice's texts are scanned below.
    expect(sourceFiles).toEqual(expect.arrayContaining(['src/app/speech/cueSpeaker.ts', 'src/app/speech/voices.ts', 'src/app/session/prompts.ts']));
  });

  it('has no banned wording in any string or JSX text a patient can see', () => {
    const found = sourceFiles.flatMap((f) => sourceTexts(f).flatMap((t) => problems(t).map((why) => `${f}: ${why}: ${t}`)));
    expect(found).toEqual([]);
  });
});
