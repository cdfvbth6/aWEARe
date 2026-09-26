import { describe, expect, it } from 'vitest';
import { toMarks } from './stainMarks';

describe('toMarks', () => {
  it('turns detections into zones of the 3 by 3 grid, with the side and a rounded score', () => {
    const found = [
      { rect: { left: 0.05, top: 0.05, right: 0.15, bottom: 0.2 }, score: 0.8234 },
      { rect: { left: 0.45, top: 0.45, right: 0.55, bottom: 0.55 }, score: 0.6 },
      { rect: { left: 0.8, top: 0.8, right: 0.95, bottom: 0.99 }, score: 0.51 },
    ];
    expect(toMarks(found, 'back')).toEqual([
      { side: 'back', zone: 'top-left', score: 0.82 },
      { side: 'back', zone: 'center', score: 0.6 },
      { side: 'back', zone: 'bottom-right', score: 0.51 },
    ]);
  });
});
