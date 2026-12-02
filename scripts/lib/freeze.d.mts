export interface FreezeLock {
  schemaVersion: 1;
  configVersion: string;
  configHash: string;
  gitSha: string;
  tag: string;
  frozenAt?: string;
}
export const LOCK_PATH: string;
export const CONFIG_PATH: string;
export function isFrozenVersion(v: unknown): boolean;
export function tagFor(configVersion: string): string;
export function lockShapeProblems(lock: unknown): string[];
export function freezeProblems(args: { configVersion: string; hash: string; lock: object | null }): string[];
export function buildLock(args: { configVersion: string; hash: string; sha: string; existing: { configVersion?: string; gitSha?: string } | null; today: string }):
  | { ok: true; lock: FreezeLock }
  | { ok: false; problems: string[] };
export function testReplayProblems(args: { lock: object | null; sha: string; hash: string }): string[];
