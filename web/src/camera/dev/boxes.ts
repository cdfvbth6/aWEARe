// Stain boxes drawn on the dataset page. The label format is defined in api/ai/stain_dataset.py.

/** A stain's box, 0 to 1 across the image: x to the right, y down. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));

/** The box between two points of a drag, clamped to the image; null when too small to be meant. */
export function boxFromDrag(
  a: { x: number; y: number },
  b: { x: number; y: number },
  minSize = 0.01,
): Box | null {
  const x = clamp(Math.min(a.x, b.x));
  const y = clamp(Math.min(a.y, b.y));
  const w = clamp(Math.max(a.x, b.x)) - x;
  const h = clamp(Math.max(a.y, b.y)) - y;
  return w < minSize || h < minSize ? null : { x, y, w, h };
}
