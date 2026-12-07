import type { SessionLog } from '../../src/core/log/schema';
export interface CompareRow { i: number; live: object | null; replay: object | null; peakDiff: number | null; ok: boolean }
export interface CompareResult { ok: boolean; verdict: 'match' | 'no match' | 'inconclusive'; inconclusive: string | null; problems: string[]; rows: CompareRow[]; reps: { live: number; replay: number }; angle: boolean }
export function compareLogs(live: SessionLog, replay: SessionLog, opts?: { toleranceDeg?: number }): CompareResult;
export function compareReport(result: CompareResult, ctx: { clip: string; live: SessionLog; replay: SessionLog; toleranceDeg: number }): string;
export function logFps(log: SessionLog): number;
