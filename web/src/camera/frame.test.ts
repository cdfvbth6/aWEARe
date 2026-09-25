import { describe, expect, it } from 'vitest';
import { fitLongEdge } from './frame';

describe('fitLongEdge', () => {
  it('shrinks landscape and portrait frames to the long edge', () => {
    expect(fitLongEdge(1920, 1080, 1600)).toEqual({ width: 1600, height: 900 });
    expect(fitLongEdge(1080, 1920, 1600)).toEqual({ width: 900, height: 1600 });
    expect(fitLongEdge(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 });
  });

  it('never enlarges', () => {
    expect(fitLongEdge(800, 600, 1600)).toEqual({ width: 800, height: 600 });
  });
});
