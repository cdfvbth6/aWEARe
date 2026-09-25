import { describe, expect, it } from 'vitest';
import { rankSharpest, regionSharpness, toGray } from './sharpness';

const W = 64;
const H = 64;

/** Black-and-white checkerboard with 4-px squares: sharp edges everywhere. */
function checkerboard(): Float32Array {
  const g = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) g[y * W + x] = (Math.floor(x / 4) + Math.floor(y / 4)) % 2 ? 255 : 0;
  }
  return g;
}

/** 3×3 box blur of the columns from `fromX` onwards. */
function blur(src: Float32Array, fromX = 0): Float32Array {
  const out = Float32Array.from(src);
  for (let y = 1; y < H - 1; y++) {
    for (let x = Math.max(1, fromX); x < W - 1; x++) {
      let sum = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) sum += src[(y + dy) * W + x + dx];
      out[y * W + x] = sum / 9;
    }
  }
  return out;
}

describe('toGray', () => {
  it('converts RGBA to luma', () => {
    const gray = toGray(new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255]));
    expect(gray[0]).toBeCloseTo(255);
    expect(gray[1]).toBe(0);
  });
});

describe('regionSharpness', () => {
  it('is zero on a flat image', () => {
    expect(regionSharpness(new Float32Array(W * H).fill(128), W, H, 2)).toEqual([0, 0, 0, 0]);
  });

  it('drops in every region when the whole image is blurred', () => {
    const sharp = regionSharpness(checkerboard(), W, H, 2);
    const soft = regionSharpness(blur(checkerboard()), W, H, 2);
    soft.forEach((s, r) => expect(s).toBeLessThan(sharp[r] * 0.5));
  });

  it('drops only in the regions that are blurred', () => {
    const sharp = regionSharpness(checkerboard(), W, H, 2);
    const half = regionSharpness(blur(checkerboard(), W / 2), W, H, 2); // right half blurred
    // Regions row by row: 0 top-left, 1 top-right, 2 bottom-left, 3 bottom-right.
    expect(half[0]).toBeGreaterThan(sharp[0] * 0.9);
    expect(half[2]).toBeGreaterThan(sharp[2] * 0.9);
    expect(half[1]).toBeLessThan(sharp[1] * 0.5);
    expect(half[3]).toBeLessThan(sharp[3] * 0.5);
  });
});

describe('rankSharpest', () => {
  it('prefers a frame with no blurry region over one that is sharper on average', () => {
    const even = [10, 10, 10, 10];
    const patchy = [14, 14, 14, 2]; // one region blurred: a stain there could vanish
    expect(rankSharpest([patchy, even]).order[0]).toBe(1);
  });

  it('orders similar frames sharpest first', () => {
    const { order, scores } = rankSharpest([
      [5, 5, 5, 5],
      [9, 9, 9, 9],
      [7, 7, 7, 7],
    ]);
    expect(order).toEqual([1, 2, 0]);
    expect(scores[1]).toBe(1);
  });

  it('keeps the earlier frame first on a tie', () => {
    expect(rankSharpest([[4, 4], [8, 8], [4, 4]]).order).toEqual([1, 0, 2]);
  });

  it('ignores regions that are flat in every frame', () => {
    expect(
      rankSharpest([
        [0, 3, 3, 3],
        [0, 6, 6, 6],
      ]).order[0],
    ).toBe(1);
  });
});
