import { describe, expect, it } from 'vitest';
import { meanLuminance } from './brightness';

const rgba = (...pixels: [number, number, number][]) =>
  new Uint8ClampedArray(pixels.flatMap(([r, g, b]) => [r, g, b, 255]));

describe('meanLuminance', () => {
  it('is 0 for black and 255 for white', () => {
    expect(meanLuminance(rgba([0, 0, 0]))).toBe(0);
    expect(meanLuminance(rgba([255, 255, 255]))).toBeCloseTo(255);
  });

  it('weighs green most and blue least, like the eye', () => {
    const [r, g, b] = [rgba([255, 0, 0]), rgba([0, 255, 0]), rgba([0, 0, 255])].map(meanLuminance);
    expect(g).toBeGreaterThan(r);
    expect(r).toBeGreaterThan(b);
  });

  it('averages all pixels', () => {
    expect(meanLuminance(rgba([0, 0, 0], [255, 255, 255]))).toBeCloseTo(127.5);
  });

  it('is 0 for an empty image', () => {
    expect(meanLuminance(new Uint8ClampedArray())).toBe(0);
  });
});
