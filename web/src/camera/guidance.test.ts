import { describe, expect, it } from 'vitest';
import { MAX_ROTATION_RATE, MAX_TILT_DEG, MIN_BRIGHTNESS, WARMUP_MS } from './config';
import { findIssue, type Readings } from './guidance';

const good: Readings = { sinceStartMs: 5000, brightness: 120, previousBrightness: 118, tiltDeg: 3, rotationRate: 4 };

describe('findIssue', () => {
  it('is null when every check passes', () => {
    expect(findIssue(good)).toBeNull();
  });

  it('waits for the camera to warm up', () => {
    expect(findIssue({ ...good, sinceStartMs: WARMUP_MS - 1 })).toBe('settling');
  });

  it('reports darkness once exposure has settled', () => {
    expect(findIssue({ ...good, brightness: MIN_BRIGHTNESS - 20, previousBrightness: MIN_BRIGHTNESS - 18 })).toBe(
      'dark',
    );
  });

  it('does not call it dark while exposure is still adjusting', () => {
    expect(findIssue({ ...good, brightness: MIN_BRIGHTNESS - 20, previousBrightness: MIN_BRIGHTNESS + 20 })).toBe(
      'settling',
    );
  });

  it('puts darkness before tilt and shake', () => {
    expect(findIssue({ ...good, brightness: 10, previousBrightness: 10, tiltDeg: 40, rotationRate: 90 })).toBe('dark');
  });

  it('reports tilt before shake', () => {
    const tilted = { ...good, tiltDeg: MAX_TILT_DEG + 5 };
    expect(findIssue(tilted)).toBe('tilted');
    expect(findIssue({ ...tilted, rotationRate: MAX_ROTATION_RATE + 5 })).toBe('tilted');
    expect(findIssue({ ...good, rotationRate: MAX_ROTATION_RATE + 5 })).toBe('shaky');
  });

  it('skips the checks of missing sensors', () => {
    expect(findIssue({ ...good, tiltDeg: null, rotationRate: null })).toBeNull();
  });
});
