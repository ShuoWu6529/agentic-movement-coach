import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeMediaRecorder, fakeStream } from '../../test/fakes';
import { canRecordVideo, pickVideoType, RECORDING_LIMIT_MS, RECORDING_START_OFFSET_MS, VIDEO_BITS_PER_SECOND, VideoRecorder } from './videoRecorder';

const Impl = FakeMediaRecorder as unknown as typeof MediaRecorder;

function recorder(now: () => number, extra: Partial<ConstructorParameters<typeof VideoRecorder>[1]> = {}) {
  let n = 0;
  return new VideoRecorder(fakeStream(), { now, MediaRecorderImpl: Impl, createUrl: () => `blob:video-${++n}`, ...extra });
}
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('VideoRecorder (R-V6, R-V8)', () => {
  beforeEach(() => FakeMediaRecorder.reset());
  afterEach(() => vi.useRealTimers());

  it('prefers H.264 MP4, then MP4, then VP8 WebM, then WebM, and offers recording only when one is supported', () => {
    expect(pickVideoType(() => true)).toBe('video/mp4;codecs=avc1');
    expect(pickVideoType((t) => t === 'video/mp4' || t.startsWith('video/webm'))).toBe('video/mp4');
    expect(pickVideoType((t) => t.startsWith('video/webm'))).toBe('video/webm;codecs=vp8');
    expect(pickVideoType((t) => t === 'video/webm')).toBe('video/webm');
    expect(pickVideoType(() => false)).toBeUndefined();
    expect(canRecordVideo(Impl)).toBe(true);
    FakeMediaRecorder.supported = [];
    expect(canRecordVideo(Impl)).toBe(false);
    expect(canRecordVideo(undefined)).toBe(false);
  });

  it('records the camera stream at 2.5 Mbps and returns one video with its start on the log clock', async () => {
    let t = 1000;
    const r = recorder(() => t);
    r.start();
    const mr = FakeMediaRecorder.instances[0]!;
    expect(mr.options).toEqual({ mimeType: 'video/mp4;codecs=avc1', videoBitsPerSecond: VIDEO_BITS_PER_SECOND });
    await flush();
    expect(r.active).toBe(true);
    mr.emit('a');
    t = 5000;
    const video = await r.stop();
    expect(video).not.toBeNull();
    expect(video!.startT).toBe(1000);
    expect(video!.stopT).toBe(5000);
    expect(video!.mimeType).toBe('video/mp4;codecs=avc1');
    expect(video!.url).toBe('blob:video-1');
    expect(await video!.blob.text()).toBe('alast');
    expect(r.active).toBe(false);
  });

  it('anchors the start on the newest camera frame plus the measured start offset, when the source gives one', async () => {
    let t = 1000;
    const r = recorder(() => t, { frameT: () => 870.5 });
    r.start();
    t = 1100;
    await flush();
    t = 3000;
    expect(RECORDING_START_OFFSET_MS).toBe(80);
    expect((await r.stop())?.startT).toBe(870.5 + RECORDING_START_OFFSET_MS);
    const fallback = recorder(() => 500, { frameT: () => null });
    fallback.start();
    await flush();
    expect((await fallback.stop())?.startT).toBe(500);
  });

  it('drops everything when discarded, and a discarded recorder returns no video', async () => {
    const r = recorder(() => 0);
    r.start();
    await flush();
    FakeMediaRecorder.instances[0]!.emit('a');
    r.discard();
    await flush();
    expect(await r.stop()).toBeNull();
    r.start();
    expect(FakeMediaRecorder.instances).toHaveLength(1);
  });

  it('stops by itself at the limit, says so, and keeps what was recorded', async () => {
    vi.useFakeTimers();
    const onLimit = vi.fn();
    let t = 0;
    const r = recorder(() => t, { onLimit });
    r.start();
    await vi.advanceTimersByTimeAsync(1);
    t = RECORDING_LIMIT_MS;
    await vi.advanceTimersByTimeAsync(RECORDING_LIMIT_MS);
    expect(onLimit).toHaveBeenCalledOnce();
    expect(r.active).toBe(false);
    t = RECORDING_LIMIT_MS + 30_000;
    const video = await r.stop();
    expect(video?.stoppedAtLimit).toBe(true);
    expect(video?.stopT).toBe(RECORDING_LIMIT_MS);
  });

  it('reports a recorder that cannot start, and the set gets no video', async () => {
    FakeMediaRecorder.supported = [];
    const onError = vi.fn();
    const r = recorder(() => 0, { onError });
    r.start();
    expect(onError).toHaveBeenCalledWith('This browser cannot record video.');
    expect(FakeMediaRecorder.instances).toHaveLength(0);
    expect(await r.stop()).toBeNull();
  });

  it('reports a recorder error and returns no video', async () => {
    const onError = vi.fn();
    const r = recorder(() => 0, { onError });
    r.start();
    await flush();
    FakeMediaRecorder.instances[0]!.emit('a');
    FakeMediaRecorder.instances[0]!.onerror?.();
    expect(onError).toHaveBeenCalledOnce();
    expect(await r.stop()).toBeNull();
  });
});
