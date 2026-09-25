import { afterEach, describe, expect, it, vi } from 'vitest';
import { CALL_BASE_URL, createCall, newRoomUrl } from './call';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('newRoomUrl', () => {
  it('is a meet.jit.si room named with 96 random bits', () => {
    expect(newRoomUrl(new Uint8Array(12).fill(171))).toBe(`${CALL_BASE_URL}aweare-${'ab'.repeat(12)}`);
    expect(newRoomUrl()).not.toBe(newRoomUrl());
  });
});

describe('createCall', () => {
  it('shares a new room with the message, and joins that same room', async () => {
    const share = vi.fn(async () => {});
    const assign = vi.fn();
    vi.stubGlobal('navigator', { share });
    vi.stubGlobal('window', { location: { assign } });
    const call = createCall();
    await expect(call.share('Έλα στην κλήση:')).resolves.toEqual({ ok: true });
    const shared = (share.mock.calls[0] as unknown as [ShareData])[0];
    expect(shared.text).toBe('Έλα στην κλήση:');
    call.join();
    expect(assign).toHaveBeenCalledWith(shared.url);
  });

  it('a closed share menu can be tried again; a browser without one cannot', async () => {
    vi.stubGlobal('navigator', {
      share: async () => {
        throw new DOMException('', 'AbortError');
      },
    });
    await expect(createCall().share('')).resolves.toEqual({ ok: false, reason: 'cancelled' });
    vi.stubGlobal('navigator', {});
    await expect(createCall().share('')).resolves.toEqual({ ok: false, reason: 'unsupported' });
  });

  it('never joins before a room was shared', () => {
    const assign = vi.fn();
    vi.stubGlobal('window', { location: { assign } });
    createCall().join();
    expect(assign).not.toHaveBeenCalled();
  });
});
