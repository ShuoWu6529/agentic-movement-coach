export function y4mHeader(o: { width: number; height: number; fpsNum: number; fpsDen: number }): Buffer;
export function greyY4m(o: { width: number; height: number; fps: number; levels: number[] }): Buffer;
export function parseY4m(buf: Buffer): { header: string; width: number; height: number; fps: number; frames: Buffer[] };
export function resampleIndices(times: number[], frameMs: number): { indices: number[]; held: number; skipped: number };
