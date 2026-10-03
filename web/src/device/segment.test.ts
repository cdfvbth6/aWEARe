import { describe, expect, it } from 'vitest';
import { blank, labImage } from './pixels';
import { learnSurface, segment } from './segment';
import { disc, noisy, paint, surface } from './testData';

describe('segment', () => {
  it('finds each garment on the surface as one region, with its box', () => {
    const image = paint(paint(surface(), { x0: 40, y0: 60, x1: 160, y1: 240 }, [190, 30, 40]), { x0: 240, y0: 50, x1: 360, y1: 260 }, [40, 60, 140]);
    const seg = segment(noisy(image, 6));
    // In the order their first pixel is met, row by row: the right one starts higher.
    expect(seg.regions.map((r) => r.box)).toEqual([
      { x0: 240, y0: 50, x1: 360, y1: 260 },
      { x0: 40, y0: 60, x1: 160, y1: 240 },
    ]);
    expect(seg.regions[0].touches).toEqual({ left: false, right: false, top: false, bottom: false });
    expect(seg.labels[100 * 400 + 300]).toBe(1);
    expect(seg.labels[100 * 400 + 100]).toBe(2);
    expect(seg.labels[10 * 400 + 10]).toBe(0);
  });

  it('says which edge a garment reaches', () => {
    const seg = segment(paint(surface(), { x0: 0, y0: 100, x1: 120, y1: 300 }, [30, 30, 30]));
    expect(seg.regions[0].touches).toEqual({ left: true, right: false, top: false, bottom: true });
  });

  it('keeps a garment with a hole in it whole, and fills the hole', () => {
    const image = disc(paint(surface(), { x0: 100, y0: 60, x1: 300, y1: 240 }, [40, 120, 60]), 200, 150, 8, [232, 230, 226]);
    const seg = segment(image);
    expect(seg.regions).toHaveLength(1);
    expect(seg.labels[150 * 400 + 200]).toBe(1);
  });

  it('leaves out crumbs and specks', () => {
    const image = paint(paint(surface(), { x0: 100, y0: 100, x1: 105, y1: 104 }, [20, 20, 20]), { x0: 200, y0: 50, x1: 300, y1: 250 }, [200, 180, 40]);
    const seg = segment(image);
    expect(seg.regions).toHaveLength(1);
    expect(seg.labels[102 * 400 + 102]).toBe(0);
  });

  it('finds nothing on an empty surface', () => {
    expect(segment(noisy(surface(), 8)).regions).toEqual([]);
  });

  it('learns a surface of two colours (a striped bedspread) and finds the garment on it', () => {
    const image = blank(400, 300, [230, 230, 230]);
    for (let y = 0; y < 300; y += 20) paint(image, { x0: 0, y0: y, x1: 400, y1: y + 10 }, [200, 210, 235]);
    paint(image, { x0: 120, y0: 80, x1: 280, y1: 220 }, [150, 30, 30]);
    const { surface: colours } = learnSurface(labImage(image), 400, 300);
    expect(colours).toHaveLength(2);
    expect(segment(image).regions).toHaveLength(1);
  });
});
