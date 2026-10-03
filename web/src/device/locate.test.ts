import { describe, expect, it } from 'vitest';
import { locateIn } from './locate';
import { blank } from './pixels';
import { disc, noisy, paint } from './testData';

const fabric = () => blank(300, 300, [235, 235, 230]);

describe('locateIn', () => {
  it('answers the grid cell the stain lies in, as the api does', () => {
    expect(locateIn(noisy(disc(fabric(), 250, 50, 12, [130, 90, 50]), 4)).cell).toBe(5);
    expect(locateIn(noisy(disc(fabric(), 150, 150, 20, [130, 90, 50]), 4)).cell).toBe(13);
  });

  it('never names a kind or a tip it cannot tell', () => {
    expect(locateIn(disc(fabric(), 150, 150, 20, [130, 90, 50]))).toEqual({ cell: 13, kind: null, cleaning_tip: null });
  });

  it('picks the strongest mark over a faint wide shadow', () => {
    const image = paint(fabric(), { x0: 0, y0: 180, x1: 300, y1: 240 }, [212, 212, 207]);
    expect(locateIn(noisy(disc(image, 40, 40, 10, [90, 60, 30]), 3)).cell).toBe(1);
  });

  it('finds no cell on clean fabric, never a guess', () => {
    expect(locateIn(noisy(fabric(), 5)).cell).toBeNull();
  });
});
