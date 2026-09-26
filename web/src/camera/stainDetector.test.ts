import { describe, expect, it, vi } from 'vitest';

// The detector itself needs WebAssembly and a model file; only the pure parts are tested here.
vi.mock('@mediapipe/tasks-vision', () => ({ ObjectDetector: {} }));
vi.mock('@mediapipe/tasks-vision/vision_wasm_internal.js?url', () => ({ default: '' }));
vi.mock('@mediapipe/tasks-vision/vision_wasm_internal.wasm?url', () => ({ default: '' }));

const { cellOf, merge, nearCell, scored, tiles, widen } = await import('./stainDetector');

const detection = (score: number, originX: number, originY: number, width: number, height: number) => ({
  categories: [{ score, index: 1, categoryName: 'stain', displayName: '' }],
  boundingBox: { originX, originY, width, height, angle: 0 },
  keypoints: [],
});
const found = (score: number, left: number, top: number, right: number, bottom: number) => ({
  score,
  rect: { left, top, right, bottom },
});

describe('stain detector, pure parts', () => {
  it('keeps the detections above the threshold, as a share of the whole frame', () => {
    const all = scored([detection(0.6, 0, 0, 100, 100), detection(0.2, 0, 0, 100, 100)], 0, 0, 1000, 1000);
    expect(all).toEqual([found(0.6, 0, 0, 0.1, 0.1)]);
    expect(scored([detection(0.9, 0, 0, 100, 100)], 0, 0, 0, 0)).toEqual([]);
  });

  it('places a detection made on a tile where the tile lies in the frame', () => {
    const [stain] = scored([detection(0.7, 10, 20, 50, 50)], 500, 200, 1000, 1000);
    expect(stain.rect).toEqual({ left: 0.51, top: 0.22, right: 0.56, bottom: 0.27 });
  });

  it('covers a phone close-up with overlapping square tiles', () => {
    const cut = tiles(1920, 1080);
    expect(cut).toHaveLength(8);
    expect(new Set(cut.map((t) => t.size))).toEqual(new Set([648]));
    expect(cut.map((t) => t.x).slice(0, 4)).toEqual([0, 424, 848, 1272]);
    expect(Math.max(...cut.map((t) => t.x + t.size))).toBe(1920);
    expect(Math.max(...cut.map((t) => t.y + t.size))).toBe(1080);
    expect(tiles(0, 0)).toEqual([]);
  });

  it('keeps one detection per stain, the surer one, also when a tile cut the stain in half', () => {
    const whole = found(0.7, 0.4, 0.4, 0.6, 0.6);
    const half = found(0.9, 0.4, 0.4, 0.5, 0.6);
    const other = found(0.6, 0.8, 0.8, 0.9, 0.9);
    expect(merge([whole, other, half])).toEqual([half, other]);
  });

  it('finds the detection in or next to the cell the model answered', () => {
    const near = found(0.6, 0.2, 0.2, 0.3, 0.3); // centre in cell 7
    const far = found(0.7, 0.9, 0.9, 1, 1); // cell 25
    expect(nearCell([far, near], 13)).toBe(near);
    expect(nearCell([far, near], 7)).toBe(near);
    expect(nearCell([far, near], 5)).toBeUndefined();
  });

  it('widens a tiny stain so a fingertip can rest on it, inside the frame', () => {
    const rect = widen({ left: 0.99, top: 0.5, right: 1, bottom: 0.51 });
    expect(rect.right).toBe(1);
    expect(rect.right - rect.left).toBeCloseTo(0.08);
    expect(rect.bottom - rect.top).toBeCloseTo(0.08);
  });

  it('names the grid cell of the centre, like the model answers', () => {
    expect(cellOf({ left: 0, top: 0, right: 0.1, bottom: 0.1 })).toBe(1);
    expect(cellOf({ left: 0.9, top: 0.9, right: 1, bottom: 1 })).toBe(25);
    expect(cellOf({ left: 0.4, top: 0.4, right: 0.6, bottom: 0.6 })).toBe(13);
  });
});
