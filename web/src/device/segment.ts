// Garments laid out on a surface, found without a model: the surface's colours are learnt from the frame's border,
// every pixel far from all of them is a garment's, and each connected piece is one garment. Quick enough for the
// live view; the fashion model only says what each piece is.
import { distance, distanceAt, kmeans, type Lab } from './color';
import {
  BORDER_SHARE,
  GARMENT_MAX_DELTA,
  GARMENT_MIN_DELTA,
  MIN_GARMENT_SHARE,
  SPREAD_FACTOR,
  SURFACE_MIN_SHARE,
} from './config';
import { labImage, type Box, type Pixels } from './pixels';

export interface Region {
  box: Box;
  area: number;
  /** The garment reaches this edge of the frame: part of it may be cut off. */
  touches: { left: boolean; right: boolean; top: boolean; bottom: boolean };
}

export interface Segmentation {
  width: number;
  height: number;
  /** 0 for the surface, k for regions[k - 1]. */
  labels: Int32Array;
  regions: Region[];
  /** The surface's colours, most common first. */
  surface: Lab[];
  /** How far a pixel must be from the surface to be a garment's. */
  threshold: number;
}

const labAt = (lab: Float32Array, i: number): Lab => [lab[i * 3], lab[i * 3 + 1], lab[i * 3 + 2]];
const nearest = (p: Lab, colors: Lab[]) => Math.min(...colors.map((c) => distance(p, c)));

function grow(mask: Uint8Array, w: number, h: number, value: 0 | 1): Uint8Array<ArrayBuffer> {
  // value 1: dilate (a pixel is set when any neighbour is); value 0: erode (cleared when any neighbour is clear).
  const out = new Uint8Array(mask);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (mask[i] === value) continue;
      for (let dy = -1; dy <= 1 && out[i] !== value; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          if (mask[ny * w + nx] === value) {
            out[i] = value;
            break;
          }
        }
      }
    }
  }
  return out;
}

/** Fills what the mask encloses: the parts of the surface not reached from the border. */
function fillEnclosed(mask: Uint8Array, w: number, h: number): Uint8Array<ArrayBuffer> {
  const outside = new Uint8Array(w * h);
  const stack: number[] = [];
  const visit = (i: number) => {
    if (!mask[i] && !outside[i]) {
      outside[i] = 1;
      stack.push(i);
    }
  };
  for (let x = 0; x < w; x++) visit(x), visit((h - 1) * w + x);
  for (let y = 0; y < h; y++) visit(y * w), visit(y * w + w - 1);
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % w;
    if (x > 0) visit(i - 1);
    if (x < w - 1) visit(i + 1);
    if (i >= w) visit(i - w);
    if (i < w * (h - 1)) visit(i + w);
  }
  return mask.map((m, i) => (m || !outside[i] ? 1 : 0));
}

/** The surface's colours from the border band, and how much they vary. */
export function learnSurface(lab: Float32Array, w: number, h: number): { surface: Lab[]; spread: number } {
  const band = Math.max(2, Math.round(BORDER_SHARE * Math.min(w, h)));
  const border: Lab[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const inBand = x < band || y < band || x >= w - band || y >= h - band;
      if (inBand && (x + y) % 2 === 0) border.push(labAt(lab, y * w + x));
    }
  }
  const clusters = kmeans(border, 2).filter((c) => c.share >= SURFACE_MIN_SHARE);
  const surface = clusters.map((c) => c.center);
  if (surface.length === 2 && distance(surface[0], surface[1]) < GARMENT_MIN_DELTA / 2) surface.pop();
  const near = border.map((p) => nearest(p, surface)).sort((a, b) => a - b);
  return { surface, spread: near[Math.floor(near.length / 2)] ?? 0 };
}

export function segment(image: Pixels): Segmentation {
  const { width: w, height: h } = image;
  const lab = labImage(image);
  const { surface, spread } = learnSurface(lab, w, h);
  const threshold = Math.min(GARMENT_MAX_DELTA, Math.max(GARMENT_MIN_DELTA, spread * SPREAD_FACTOR));
  let mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) mask[i] = surface.every((c) => distanceAt(lab, i, c) > threshold) ? 1 : 0;
  // Close small gaps (a print's thin lines), then drop specks (noise, a crumb), then fill what a garment encloses.
  mask = grow(grow(mask, w, h, 1), w, h, 0);
  mask = grow(grow(mask, w, h, 0), w, h, 1);
  mask = fillEnclosed(mask, w, h);

  const labels = new Int32Array(w * h);
  const regions: Region[] = [];
  const minArea = MIN_GARMENT_SHARE * w * h;
  let next = 0;
  for (let start = 0; start < w * h; start++) {
    if (!mask[start] || labels[start]) continue;
    const id = ++next;
    const pixels: number[] = [start];
    labels[start] = id;
    const box: Box = { x0: w, y0: h, x1: 0, y1: 0 };
    for (let k = 0; k < pixels.length; k++) {
      const i = pixels[k];
      const x = i % w;
      const y = (i - x) / w;
      box.x0 = Math.min(box.x0, x);
      box.y0 = Math.min(box.y0, y);
      box.x1 = Math.max(box.x1, x + 1);
      box.y1 = Math.max(box.y1, y + 1);
      for (const n of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) {
        if (n >= 0 && mask[n] && !labels[n]) {
          labels[n] = id;
          pixels.push(n);
        }
      }
    }
    if (pixels.length < minArea) {
      for (const i of pixels) labels[i] = -1; // a crumb: not a garment, not looked at again
      continue;
    }
    regions.push({
      box,
      area: pixels.length,
      touches: { left: box.x0 === 0, right: box.x1 === w, top: box.y0 === 0, bottom: box.y1 === h },
    });
    // Renumber so labels follow `regions`.
    const kept = regions.length;
    if (kept !== id) for (const i of pixels) labels[i] = kept;
  }
  for (let i = 0; i < labels.length; i++) if (labels[i] < 0) labels[i] = 0;
  return { width: w, height: h, labels, regions, surface, threshold };
}
