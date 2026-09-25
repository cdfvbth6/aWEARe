import { describe, expect, it } from 'vitest';
import { HINT_INTERVAL_MS, HINT_REPEAT_MS } from './config';
import { nextHint } from './hints';

describe('nextHint', () => {
  it('speaks the first problem at once', () => {
    expect(nextHint(null, 'tilted', 0)).toBe('tilted');
  });

  it('stays quiet while the camera settles or the view is good', () => {
    expect(nextHint(null, 'settling', 0)).toBeNull();
    expect(nextHint(null, null, 0)).toBeNull();
  });

  it('never speaks two hints within the interval', () => {
    const last = { hint: 'tilted' as const, at: 1000 };
    expect(nextHint(last, 'shaky', 1000 + HINT_INTERVAL_MS - 1)).toBeNull();
    expect(nextHint(last, 'shaky', 1000 + HINT_INTERVAL_MS)).toBe('shaky');
  });

  it('repeats an unfixed problem, but less often', () => {
    const last = { hint: 'dark' as const, at: 0 };
    expect(nextHint(last, 'dark', HINT_INTERVAL_MS)).toBeNull();
    expect(nextHint(last, 'dark', HINT_REPEAT_MS)).toBe('dark');
  });
});
