import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LiveView } from '../api/client';
import { LIVE_INTERVAL_MS, LIVE_MAX_AGE_MS, LIVE_MAX_FAILURES } from './config';
import { startLive } from './live';

const shirt = { category: 'shirt', color: 'άσπρο', zone: 'center', seen_as: null } as const;
const clean: LiveView = { garments: [shirt, shirt, shirt], frame_issues: [], garment_count: 3 };
const cutOff: LiveView = { ...clean, frame_issues: ['cut_off_left'] };
const grab = async () => 'frame';

/** Lets one interval fire and its promises settle. */
const nextTick = () => vi.advanceTimersByTimeAsync(LIVE_INTERVAL_MS);

describe('startLive', () => {
  beforeEach(() => {
    // performance too: freshness is measured with performance.now().
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'performance'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('holds the shot back until a view arrives, then opens it for a clean frame', async () => {
    const live = startLive(grab, async () => clean);
    expect(live.clear()).toBe(false);
    await nextTick();
    expect(live.view()).toEqual(clean);
    expect(live.clear()).toBe(true);
    live.stop();
  });

  it('keeps holding it while a garment is cut off, or when it sees no garments', async () => {
    for (const view of [cutOff, { garments: [], frame_issues: [], garment_count: 0 }]) {
      const live = startLive(grab, async () => view);
      await nextTick();
      expect(live.clear()).toBe(false);
      live.stop();
    }
  });

  it('hands every answer to the scan memory with the frame it describes', async () => {
    const onView = vi.fn();
    const live = startLive(grab, async () => clean, onView);
    await nextTick();
    expect(onView).toHaveBeenCalledWith(clean, 'frame');
    live.stop();
  });

  it('forgets a view once it is too old', async () => {
    const look = vi.fn(async () => clean);
    const live = startLive(grab, look);
    await nextTick();
    look.mockImplementation(() => new Promise<LiveView>(() => {})); // the next answers never come
    await vi.advanceTimersByTimeAsync(LIVE_MAX_AGE_MS);
    expect(live.view()).toBeNull();
    expect(live.clear()).toBe(false);
    live.stop();
  });

  it('never sends a frame while the last one is unanswered', async () => {
    const look = vi.fn(() => new Promise<LiveView>(() => {}));
    const live = startLive(grab, look);
    await nextTick();
    await nextTick();
    expect(look).toHaveBeenCalledTimes(1);
    live.stop();
  });

  it('stops holding the shot back when the live view keeps failing', async () => {
    const live = startLive(grab, async () => {
      throw new Error('offline');
    });
    for (let i = 0; i < LIVE_MAX_FAILURES; i++) await nextTick();
    expect(live.clear()).toBe(true);
    live.stop();
  });

  it('sends nothing before the first frame or after stop', async () => {
    const look = vi.fn(async () => clean);
    const live = startLive(async () => null, look);
    await nextTick();
    live.stop();
    await nextTick();
    expect(look).not.toHaveBeenCalled();
  });
});
