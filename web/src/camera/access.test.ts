import { afterEach, describe, expect, it, vi } from 'vitest';
import { combine, requestAccess, watchAccess } from './access';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('combine', () => {
  it('is granted only when both are, and denied when either is', () => {
    expect(combine(['granted', 'granted'])).toBe('granted');
    expect(combine(['granted', 'prompt'])).toBe('prompt');
    expect(combine(['denied', 'granted'])).toBe('denied');
    expect(combine(['prompt', 'denied'])).toBe('denied');
  });
});

describe('requestAccess', () => {
  function withGetUserMedia(getUserMedia: (c: MediaStreamConstraints) => Promise<MediaStream>) {
    const spy = vi.fn(getUserMedia);
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: spy } });
    return spy;
  }

  it('asks for camera and microphone in one request, then closes them at once', async () => {
    const stop = vi.fn();
    const getUserMedia = withGetUserMedia(async () => ({ getTracks: () => [{ stop }, { stop }] }) as unknown as MediaStream);
    await expect(requestAccess()).resolves.toBe(true);
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(getUserMedia.mock.calls[0][0].audio).toBe(true);
    expect(stop).toHaveBeenCalledTimes(2);
  });

  it('is false only when the user refused', async () => {
    withGetUserMedia(async () => {
      throw new DOMException('', 'NotAllowedError');
    });
    await expect(requestAccess()).resolves.toBe(false);
    withGetUserMedia(async () => {
      throw new DOMException('', 'NotReadableError'); // camera busy: the capture will say so
    });
    await expect(requestAccess()).resolves.toBe(true);
  });
});

describe('watchAccess', () => {
  function fakeStatus(state: PermissionState) {
    const listeners: (() => void)[] = [];
    return {
      state,
      addEventListener: (_: string, fn: () => void) => listeners.push(fn),
      removeEventListener: vi.fn(),
      change(next: PermissionState) {
        this.state = next;
        for (const fn of listeners) fn();
      },
    };
  }

  it('reports the permission now and after a change', async () => {
    const camera = fakeStatus('denied');
    const microphone = fakeStatus('granted');
    const statuses: Record<string, ReturnType<typeof fakeStatus>> = { camera, microphone };
    vi.stubGlobal('navigator', { permissions: { query: async ({ name }: { name: string }) => statuses[name] } });
    const seen: string[] = [];
    const stop = watchAccess((access) => seen.push(access));
    await vi.waitFor(() => expect(seen).toEqual(['denied']));
    camera.change('granted');
    expect(seen).toEqual(['denied', 'granted']);
    stop();
    expect(camera.removeEventListener).toHaveBeenCalled();
  });

  it('assumes the browser will ask where it cannot tell', async () => {
    vi.stubGlobal('navigator', {});
    const seen: string[] = [];
    watchAccess((access) => seen.push(access));
    expect(seen).toEqual(['prompt']);

    vi.stubGlobal('navigator', { permissions: { query: async () => Promise.reject(new TypeError('camera')) } });
    const later: string[] = [];
    watchAccess((access) => later.push(access));
    await vi.waitFor(() => expect(later).toEqual(['prompt']));
  });
});
