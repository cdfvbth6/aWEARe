import { describe, expect, it, vi } from 'vitest';
import { STAIN_GRID } from './config';
import { cellRect, drawGrid } from './grid';

describe('cellRect', () => {
  it('numbers cells row by row from the top left, as the prompt says', () => {
    expect(cellRect(1)).toEqual({ left: 0, top: 0, right: 0.2, bottom: 0.2 });
    expect(cellRect(STAIN_GRID)).toMatchObject({ left: 0.8, top: 0 });
    expect(cellRect(STAIN_GRID + 1)).toMatchObject({ left: 0, top: 0.2 });
    expect(cellRect(STAIN_GRID * STAIN_GRID)).toEqual({ left: 0.8, top: 0.8, right: 1, bottom: 1 });
  });

  it('also gives the 3 by 3 zones', () => {
    expect(cellRect(5, 3)).toMatchObject({ left: 1 / 3, top: 1 / 3 });
  });
});

describe('drawGrid', () => {
  it('draws every cell number once, in its own cell', () => {
    const labels: [string, number, number][] = [];
    const ctx = {
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
      strokeText: vi.fn(),
      fillText: (text: string, x: number, y: number) => labels.push([text, x, y]),
    } as unknown as CanvasRenderingContext2D;
    drawGrid(ctx, 1000, 1000);
    expect(labels.map(([text]) => text)).toEqual(Array.from({ length: STAIN_GRID ** 2 }, (_, i) => String(i + 1)));
    const [, x, y] = labels[STAIN_GRID]; // cell 6: first column, second row
    expect(x).toBeLessThan(1000 / STAIN_GRID);
    expect(y).toBeGreaterThan(1000 / STAIN_GRID);
  });
});
