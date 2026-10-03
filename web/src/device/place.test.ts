import { describe, expect, it } from 'vitest';
import { cutOff, fromLeft, numbered, zoneOf } from './place';
import type { Region } from './segment';

const box = (x0: number, y0: number, x1: number, y1: number) => ({ x0, y0, x1, y1 });

describe('zoneOf', () => {
  it('takes the zone of the garment top: its centre across, a quarter down', () => {
    expect(zoneOf(box(0, 0, 100, 300), 300, 300)).toBe('top-left');
    expect(zoneOf(box(100, 0, 200, 300), 300, 300)).toBe('top-center');
    expect(zoneOf(box(200, 120, 300, 200), 300, 300)).toBe('mid-right');
    expect(zoneOf(box(100, 210, 200, 300), 300, 300)).toBe('bottom-center');
  });
});

describe('fromLeft', () => {
  it('ranks by the centre of each box, 1 the leftmost', () => {
    expect(fromLeft([box(200, 0, 300, 10), box(0, 0, 50, 10), box(60, 0, 220, 10)])).toEqual([3, 1, 2]);
  });
});

describe('cutOff', () => {
  const region = (touches: Partial<Region['touches']>): Region => ({
    box: box(0, 0, 1, 1),
    area: 1,
    touches: { left: false, right: false, top: false, bottom: false, ...touches },
  });

  it('says every edge a garment reaches, once', () => {
    expect(cutOff([region({ left: true }), region({ left: true, bottom: true })])).toEqual(['cut_off_left', 'cut_off_bottom']);
    expect(cutOff([region({})])).toEqual([]);
  });
});

describe('numbered', () => {
  it('numbers as the api does: zone row by row, then kind', () => {
    const items = numbered([
      { zone: 'mid-left' as const, category: 'jeans' },
      { zone: 'top-right' as const, category: 'tshirt' },
      { zone: 'top-right' as const, category: 'shirt' },
    ]);
    expect(items.map((g) => [g.id, g.category])).toEqual([
      ['g1', 'shirt'],
      ['g2', 'tshirt'],
      ['g3', 'jeans'],
    ]);
  });
});
