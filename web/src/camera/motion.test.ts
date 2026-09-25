import { describe, expect, it } from 'vitest';
import { tiltFromFlat } from './motion';

describe('tiltFromFlat', () => {
  it('is 0° when the phone lies flat', () => {
    expect(tiltFromFlat(0, 0)).toBeCloseTo(0);
  });

  it('follows a tilt around either axis', () => {
    expect(tiltFromFlat(30, 0)).toBeCloseTo(30);
    expect(tiltFromFlat(0, -30)).toBeCloseTo(30);
  });

  it('is 90° when the phone stands upright', () => {
    expect(tiltFromFlat(90, 0)).toBeCloseTo(90);
  });

  it('combines both axes', () => {
    expect(tiltFromFlat(10, 10)).toBeCloseTo(14.1, 1);
  });
});
