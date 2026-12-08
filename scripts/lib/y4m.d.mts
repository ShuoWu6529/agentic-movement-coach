export function y4mHeader(o: { width: number; height: number; fpsNum: number; fpsDen: number }): Buffer;
export function greyY4m(o: { width: number; height: number; fps: number; levels: number[] }): Buffer;
export function parseY4m(buf: Buffer): { header: string; width: number; height: number; fps: number; frames: Buffer[] };
export function resampleIndices(times: number[], frameMs: number): { indices: number[]; held: number; skipped: number };
export function y4mFrameBytes(width: number, height: number): number;
export function cropBottomFrame(frame: Buffer, width: number, height: number, fraction: number): Buffer;
export function blackFrame(width: number, height: number): Buffer;
