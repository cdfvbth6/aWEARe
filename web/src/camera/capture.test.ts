import { describe, expect, it } from 'vitest';
import { fitFrames } from './capture';
import { FALLBACK_LONG_EDGE, MAX_LONG_EDGE } from './config';

// A fake encoder: frame `index` takes the given number of base64 characters, a quarter of it at the smaller size.
const encoder = (sizes: Record<number, number>) => {
  const calls: [number, number][] = [];
  const encode = async (index: number, longEdge: number) => {
    calls.push([index, longEdge]);
    return { b64: 'x'.repeat(longEdge === MAX_LONG_EDGE ? sizes[index] : sizes[index] / 4), width: longEdge, height: 1 };
  };
  return { encode, calls };
};

describe('fitFrames', () => {
  it('sends the sharpest frames at full size, dropping the least sharp ones to fit', async () => {
    const { encode } = encoder({ 3: 40, 1: 40, 2: 40 });
    const shot = await fitFrames([3, 1, 2], encode, 100);
    expect(shot.chosen).toEqual([3, 1]);
    expect(shot.width).toBe(MAX_LONG_EDGE);
  });

  it('always sends the sharpest frame: smaller when it alone is over the budget, and the others at its size', async () => {
    const { encode, calls } = encoder({ 0: 300, 1: 300 });
    const shot = await fitFrames([0, 1], encode, 200);
    expect(shot.chosen).toEqual([0, 1]);
    expect(shot.width).toBe(FALLBACK_LONG_EDGE);
    expect(calls).toEqual([
      [0, MAX_LONG_EDGE],
      [0, FALLBACK_LONG_EDGE],
      [1, FALLBACK_LONG_EDGE],
    ]);
  });

  it('sends nothing when even the smaller frame is over the budget', async () => {
    const { encode } = encoder({ 0: 500 });
    expect((await fitFrames([0], encode, 100)).framesB64).toEqual([]);
  });
});
