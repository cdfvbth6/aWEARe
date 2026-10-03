import { describe, expect, it } from 'vitest';
import { lookAt } from './look';
import { noisy, paint, surface } from './testData';

const frame = () =>
  noisy(paint(paint(surface(), { x0: 30, y0: 40, x1: 150, y1: 200 }, [190, 30, 40]), { x0: 250, y0: 60, x1: 380, y1: 280 }, [40, 60, 140]), 5);

describe('lookAt', () => {
  it('says where each garment lies and its colour, never what it is', () => {
    const view = lookAt(frame(), [], 'en');
    expect(view.garment_count).toBe(2);
    expect(view.frame_issues).toEqual([]);
    expect(view.garments.map((g) => [g.category, g.color, g.zone])).toEqual(
      expect.arrayContaining([
        ['other', 'red', 'top-left'],
        ['other', 'blue', 'mid-right'],
      ]),
    );
  });

  it('gives a garment the number of the one remembered at its place from the left', () => {
    const seen = [{ number: 7, category: 'other' as const, color: 'red' }];
    const view = lookAt(frame(), seen, 'en');
    const left = view.garments.find((g) => g.zone === 'top-left');
    const right = view.garments.find((g) => g.zone === 'mid-right');
    expect(left?.seen_as).toBe(7);
    expect(right?.seen_as).toBeNull();
  });

  it('says a garment the frame cuts off, so the shot waits', () => {
    const view = lookAt(paint(surface(), { x0: 300, y0: 50, x1: 400, y1: 200 }, [30, 30, 30]), [], 'en');
    expect(view.frame_issues).toEqual(['cut_off_right']);
  });

  it('sees no garment on an empty surface', () => {
    expect(lookAt(noisy(surface(), 5), [], 'en')).toEqual({ garments: [], frame_issues: [], garment_count: 0 });
  });
});
