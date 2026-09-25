import { describe, expect, it } from 'vitest';
import { boxFromDrag } from './boxes';

describe('boxFromDrag', () => {
  it('works whichever way the finger was dragged', () => {
    const box = { x: 0.2, y: 0.3, w: 0.2, h: 0.1 };
    expect(boxFromDrag({ x: 0.2, y: 0.3 }, { x: 0.4, y: 0.4 })).toEqual(expect.objectContaining({ x: 0.2, y: 0.3 }));
    const reversed = boxFromDrag({ x: 0.4, y: 0.4 }, { x: 0.2, y: 0.3 })!;
    expect(reversed.x).toBeCloseTo(box.x);
    expect(reversed.w).toBeCloseTo(box.w);
    expect(reversed.h).toBeCloseTo(box.h);
  });

  it('stays inside the image', () => {
    expect(boxFromDrag({ x: -0.1, y: 0.9 }, { x: 0.1, y: 1.2 })).toEqual({ x: 0, y: 0.9, w: 0.1, h: expect.closeTo(0.1) });
  });

  it('ignores a tap or a slip', () => {
    expect(boxFromDrag({ x: 0.5, y: 0.5 }, { x: 0.502, y: 0.6 })).toBeNull();
  });
});
