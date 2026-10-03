import { describe, expect, it } from 'vitest';
import { toLab } from './color';
import { findDefects, spotOn } from './defects';
import { labImage, type Box, type Pixels } from './pixels';
import { disc, noisy, paint, surface, type Rgb } from './testData';

const SURFACE: Rgb = [232, 230, 226];
const GARMENT: Box = { x0: 50, y0: 50, x1: 350, y1: 250 };

/** A garment on the surface, with `marks` painted on it. */
function garmentWith(rgb: Rgb, ...marks: ((image: Pixels) => void)[]) {
  const image = paint(surface(400, 300, SURFACE), GARMENT, rgb);
  marks.forEach((mark) => mark(image));
  noisy(image, 4);
  const inside = (x: number, y: number) => x >= GARMENT.x0 + 2 && x < GARMENT.x1 - 2 && y >= GARMENT.y0 + 2 && y < GARMENT.y1 - 2;
  return findDefects(labImage(image), image.width, { box: GARMENT, inside }, { colors: [toLab(...SURFACE)], threshold: 20 });
}

describe('findDefects', () => {
  it('finds a coffee stain on a white t-shirt, and where it is', () => {
    const { stains, holes } = garmentWith([245, 245, 245], (image) => disc(image, 100, 90, 10, [150, 110, 70]));
    expect(holes).toEqual([]);
    expect(stains).toHaveLength(1);
    expect(stains[0].box).toEqual({ x0: 90, y0: 80, x1: 111, y1: 101 });
    expect(stains[0].contrast).toBeGreaterThan(1);
    expect(spotOn(stains[0].box, GARMENT)).toBe('top_left');
  });

  it('finds no stain on a clean garment', () => {
    expect(garmentWith([40, 60, 140]).stains).toEqual([]);
  });

  it('never takes a lighter mark (glare, a white logo) for a stain', () => {
    expect(garmentWith([40, 60, 140], (image) => disc(image, 200, 150, 12, [200, 210, 240])).stains).toEqual([]);
  });

  it('takes a stripe that covers much of the garment for its own colour', () => {
    const striped = (image: Pixels) => {
      for (let y = 50; y < 250; y += 20) paint(image, { x0: 50, y0: y, x1: 350, y1: y + 8 }, [30, 50, 120]);
    };
    expect(garmentWith([245, 245, 245], striped).stains).toEqual([]);
  });

  it('leaves out a mark too big to be a stain', () => {
    expect(garmentWith([245, 245, 245], (image) => paint(image, { x0: 50, y0: 50, x1: 200, y1: 120 }, [120, 90, 60])).stains).toEqual([]);
  });

  it('finds a round hole where the surface shows through', () => {
    const { stains, holes } = garmentWith([30, 30, 35], (image) => disc(image, 300, 220, 7, SURFACE));
    expect(stains).toEqual([]);
    expect(holes).toHaveLength(1);
    expect(spotOn(holes[0].box, GARMENT)).toBe('bottom_right');
  });

  it('finds a hole in the garment shade, and never takes a dark grey mark for one', () => {
    const shaded = SURFACE.map((c) => Math.round(c * 0.85)) as Rgb;
    expect(garmentWith([30, 30, 35], (image) => disc(image, 300, 220, 7, shaded)).holes).toHaveLength(1);
    const grease = garmentWith([245, 245, 245], (image) => disc(image, 120, 120, 9, [150, 148, 145]));
    expect(grease.holes).toEqual([]);
    expect(grease.stains).toHaveLength(1);
  });

  it('takes a long thin gap for no hole', () => {
    expect(garmentWith([30, 30, 35], (image) => paint(image, { x0: 150, y0: 100, x1: 160, y1: 160 }, SURFACE)).holes).toEqual([]);
  });

  it('takes a bigger share on a close-up', () => {
    const big = (image: Pixels) => disc(image, 200, 150, 40, [120, 90, 60]);
    expect(garmentWith([245, 245, 245], big).stains).toEqual([]);
    const image = big(paint(surface(400, 300, SURFACE), GARMENT, [245, 245, 245]));
    const all = { box: GARMENT, inside: () => true };
    expect(findDefects(labImage(image), 400, all, { colors: [], threshold: 0 }, [0.0004, 0.25]).stains).toHaveLength(1);
  });
});

describe('spotOn', () => {
  it('names the third across and down', () => {
    const garment = { x0: 0, y0: 0, x1: 90, y1: 90 };
    expect(spotOn({ x0: 40, y0: 40, x1: 50, y1: 50 }, garment)).toBe('middle');
    expect(spotOn({ x0: 0, y0: 80, x1: 10, y1: 90 }, garment)).toBe('bottom_left');
    expect(spotOn({ x0: 40, y0: 0, x1: 50, y1: 10 }, garment)).toBe('top');
  });
});
