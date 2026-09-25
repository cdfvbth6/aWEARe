// The numbered grid drawn on a stain close-up, so the model can answer a cell number instead of coordinates.
import { STAIN_GRID } from './config';
import type { Annotate } from './types';

/** A part of the frame, 0 to 1 across it: x to the right, y down. */
export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Cell `cell` (1 to grid², row by row from the top left) of a grid by grid grid. */
export function cellRect(cell: number, grid: number = STAIN_GRID): Rect {
  const col = (cell - 1) % grid;
  const row = Math.floor((cell - 1) / grid);
  return { left: col / grid, top: row / grid, right: (col + 1) / grid, bottom: (row + 1) / grid };
}

/**
 * Thin light lines with a dark edge, so they show on any fabric, and each cell's number small in its top left
 * corner, leaving the middle of every cell (where a stain would be) uncovered.
 */
export const drawGrid: Annotate = (ctx, width, height) => {
  const grid = STAIN_GRID;
  const line = Math.max(1, Math.round(Math.min(width, height) / 400));
  ctx.save();
  ctx.lineJoin = 'round';
  for (const [color, lineWidth] of [
    ['rgba(0, 0, 0, 0.6)', line * 3],
    ['rgba(255, 255, 255, 0.9)', line],
  ] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.beginPath();
    for (let i = 1; i < grid; i++) {
      ctx.moveTo((i * width) / grid, 0);
      ctx.lineTo((i * width) / grid, height);
      ctx.moveTo(0, (i * height) / grid);
      ctx.lineTo(width, (i * height) / grid);
    }
    ctx.stroke();
  }
  const size = Math.max(10, Math.round(Math.min(width, height) / (grid * 5)));
  ctx.font = `bold ${size}px sans-serif`;
  ctx.textBaseline = 'top';
  ctx.lineWidth = Math.max(2, size / 5);
  for (let cell = 1; cell <= grid * grid; cell++) {
    const { left, top } = cellRect(cell, grid);
    const x = left * width + size / 3;
    const y = top * height + size / 3;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.8)';
    ctx.strokeText(String(cell), x, y);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.fillText(String(cell), x, y);
  }
  ctx.restore();
};
