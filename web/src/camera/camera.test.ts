import { afterEach, describe, expect, it, vi } from 'vitest';
import { failureReason, openRearStream } from './camera';

describe('failureReason', () => {
  it('reports a blocked, missing or unreachable camera as no_camera', () => {
    for (const name of ['NotAllowedError', 'SecurityError', 'NotFoundError', 'OverconstrainedError']) {
      expect(failureReason(new DOMException('', name))).toBe('no_camera');
    }
    expect(failureReason(new TypeError('insecure context'))).toBe('no_camera');
  });

  it('reports anything else as error, so the user can tap again', () => {
    expect(failureReason(new DOMException('', 'NotReadableError'))).toBe('error');
    expect(failureReason(new Error('boom'))).toBe('error');
    expect(failureReason('boom')).toBe('error');
  });
});

describe('openRearStream', () => {
  const stream = {} as MediaStream;
  const facing = (call: unknown[]) => (call[0] as MediaStreamConstraints & { video: MediaTrackConstraints }).video.facingMode;

  function withCameras(getUserMedia: (c: MediaStreamConstraints) => Promise<MediaStream>) {
    const spy = vi.fn(getUserMedia);
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: spy } });
    return spy;
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('on a phone, opens the rear camera with one exact request', async () => {
    const getUserMedia = withCameras(async () => stream);
    await expect(openRearStream()).resolves.toBe(stream);
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(facing(getUserMedia.mock.calls[0])).toEqual({ exact: 'environment' });
  });

  it('on a device without a rear camera, falls back to whatever camera there is', async () => {
    for (const name of ['OverconstrainedError', 'NotFoundError']) {
      let calls = 0;
      const getUserMedia = withCameras(async () => {
        if (calls++ === 0) throw new DOMException('', name); // no camera matches the exact request
        return stream;
      });
      await expect(openRearStream()).resolves.toBe(stream);
      expect(facing(getUserMedia.mock.calls[0])).toEqual({ exact: 'environment' });
      expect(facing(getUserMedia.mock.calls[1])).toEqual({ ideal: 'environment' });
    }
  });

  it('never asks twice when the user refused the camera', async () => {
    const getUserMedia = withCameras(async () => {
      throw new DOMException('', 'NotAllowedError');
    });
    await expect(openRearStream()).rejects.toMatchObject({ name: 'NotAllowedError' });
    expect(getUserMedia).toHaveBeenCalledTimes(1);
  });
});
