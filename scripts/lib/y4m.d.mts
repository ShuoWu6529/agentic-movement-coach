export function y4mHeader(o: { width: number; height: number; fpsNum: number; fpsDen: number }): Buffer;
export function greyY4m(o: { width: number; height: number; fps: number; levels: number[] }): Buffer;
export function parseY4m(buf: Buffer): { header: string; width: number; height: number; fps: number; frames: Buffer[] };
