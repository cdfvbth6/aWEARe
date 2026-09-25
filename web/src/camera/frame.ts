// Canvas helpers shared by brightness, sharpness and JPEG encoding.

/** Luma (0–255) of one pixel, Rec. 601 weights (the ones JPEG uses). */
export function luma(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

/** The size that fits `maxEdge` on the long side, keeping the aspect ratio. Never upscales. */
export function fitLongEdge(width: number, height: number, maxEdge: number): { width: number; height: number } {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** `src` drawn at width × height on a new canvas. */
export function drawScaled(src: CanvasImageSource, width: number, height: number): HTMLCanvasElement {
  const ctx = newContext(width, height, false);
  ctx.drawImage(src, 0, 0, width, height);
  return ctx.canvas;
}

/** RGBA pixels of `src` scaled to width × height. */
export function readPixels(src: CanvasImageSource, width: number, height: number): Uint8ClampedArray {
  const ctx = newContext(width, height, true);
  ctx.drawImage(src, 0, 0, width, height);
  return ctx.getImageData(0, 0, width, height).data;
}

function newContext(width: number, height: number, willReadFrequently: boolean): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently });
  if (!ctx) throw new Error('2D canvas unavailable');
  ctx.imageSmoothingQuality = 'high'; // shrinking a 12 MP photo without aliasing keeps small stains visible
  return ctx;
}
