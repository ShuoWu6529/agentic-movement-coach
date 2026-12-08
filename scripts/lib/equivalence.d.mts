import type { SessionLog } from '../../src/core/log/schema';

export const ALLOWED_TRACE_DIRS: string[];
export const FORBIDDEN_TRACE_DIRS: string[];
export function forbiddenReason(relPath: string): string | null;

export interface TraceItem { id: string; trace: string; exercise: string; side: 'left' | 'right' | null; source: 'labels' | 'file name' | 'session log' }
export function findTraces(dataDir: string): { items: TraceItem[]; skipped: { trace: string; reason: string }[] };
export function idToName(id: string): string;

export interface SummaryAttempt { index: number; counted: boolean; issues: string[]; cues: string[] }
export interface MovementSummary { started: boolean; reps: number; attempts: SummaryAttempt[]; otherCues: { ruleId: string; attemptIndex: number | null }[] }
export function movementSummary(log: SessionLog | null): MovementSummary;

export interface TimingSummary { activeAt: number[]; attempts: { tStart: number; t: number; peak: number }[] }
export function timingSummary(log: SessionLog | null): TimingSummary;
export function compareSummaries(a: MovementSummary, b: MovementSummary): string[];
export function compareTiming(a: TimingSummary, b: TimingSummary): string[];
export function logsIdentical(a: SessionLog | null, b: SessionLog | null): boolean;

export type ReplayResult = { ok: true; log: SessionLog } | { ok: false; kind: 'invalid' | 'notStarted'; reason: string };
export interface EquivalenceRow extends TraceItem { v1: MovementSummary | null; current: MovementSummary | null; differences: string[]; timing: string[]; identical: boolean; invalid: string | null }
export function compareReplays(item: TraceItem, v1: ReplayResult, current: ReplayResult): EquivalenceRow;
export function equivalenceReport(
  rows: EquivalenceRow[],
  meta: { ref: string; v1Sha: string; currentSha: string; v1Config: { version: string; hash: string }; currentConfig: { version: string; hash: string }; configDiffers: boolean; skipped?: { trace: string; reason: string }[] },
): string;

export const CORE_LOCK_PACKAGES: string[];
export function lockDifferences(frozenLock: unknown, currentLock: unknown, names?: string[]): string[];
