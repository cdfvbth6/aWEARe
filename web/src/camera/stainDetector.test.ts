import { describe, expect, it, vi } from 'vitest';

// The detector itself needs WebAssembly and a model file; only the pure parts are tested here.
vi.mock('@mediapipe/tasks-vision', () => ({ ObjectDetector: {} }));
vi.mock('@mediapipe/tasks-vision/vision_wasm_internal.js?url', () => ({ default: '' }));
vi.mock('@mediapipe/tasks-vision/vision_wasm_internal.wasm?url', () => ({ default: '' }));

const { bestStain, cellOf, widen } = await import('./stainDetector');

const detection = (score: number, originX: number, originY: number, width: number, height: number) => ({
  categories: [{ score, index: 1, categoryName: 'stain', displayName: '' }],
  boundingBox: { originX, originY, width, height, angle: 0 },
  keypoints: [],
});

describe('stain detector, pure parts', () => {
  it('takes the most confident stain above the threshold, as a share of the frame', () => {
    const rect = bestStain([detection(0.6, 0, 0, 100, 100), detection(0.9, 500, 200, 200, 100)], 1000, 1000);
    expect(rect).toEqual({ left: 0.5, top: 0.2, right: 0.7, bottom: 0.3 });
  });

  it('ignores what is below the threshold, and a frame of no size', () => {
    expect(bestStain([detection(0.2, 0, 0, 100, 100)], 1000, 1000)).toBeNull();
    expect(bestStain([detection(0.9, 0, 0, 100, 100)], 0, 0)).toBeNull();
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
