import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keepShowing } from './stain';

describe('keepShowing (the demo: the stain camera plays on until the stain is said found)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('turns the camera off only a while after the flow leaves the stain', () => {
    const stop = vi.fn();
    const flow = new AbortController();
    keepShowing(stop, flow.signal, 2500);
    vi.advanceTimersByTime(10_000); // "Πιο αριστερά.", the wait: still showing
    expect(stop).not.toHaveBeenCalled();
    flow.abort(); // "Εκεί είναι": the flow leaves the stain
    vi.advanceTimersByTime(2499);
    expect(stop).not.toHaveBeenCalled(); // still playing while it is said
    vi.advanceTimersByTime(1);
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it('counts from now when the flow already left', () => {
    const stop = vi.fn();
    const flow = new AbortController();
    flow.abort();
    keepShowing(stop, flow.signal, 2500);
    vi.advanceTimersByTime(2500);
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it('turns the last camera off at once when the next stain pointing opens one, never twice', () => {
    const stop = vi.fn();
    const flow = new AbortController();
    const now = keepShowing(stop, flow.signal, 2500);
    now(); // what the next pointStain calls first
    expect(stop).toHaveBeenCalledTimes(1);
    flow.abort();
    vi.advanceTimersByTime(5000);
    expect(stop).toHaveBeenCalledTimes(1);
  });
});
