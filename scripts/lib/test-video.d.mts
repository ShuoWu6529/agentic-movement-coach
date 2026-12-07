export function frameLevels(n: number): number[];
export function writeGreyVideo(path: string, o?: { frames?: number; width?: number; height?: number; frameMs?: number | number[]; container?: 'webm' | 'mp4' }): Promise<void>;
