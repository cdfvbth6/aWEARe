// Stains and holes on a garment, without a model. The garment's own colours are learnt from its pixels (a print or a
// stripe is two or three of them); a compact blob unlike all of them and darker than the fabric, inside the garment,
// is a stain, and one that looks like the surface under the garment is a hole. Only darker marks: coffee, wine, oil,
// sauce, ink and dirt all darken the fabric, while glare and a white logo, the commonest look-alikes, are lighter.
// Honest by design: what it reports is a mark it cannot explain, said as a possible stain unless the contrast is high.
import type { SpotKey } from '../i18n/vision';
import { distanceAt, kmeans, type Lab } from './color';
import {
  HOLE_MAX_ASPECT,
  HOLE_SHADE,
  HOLE_MAX_SHARE,
  HOLE_MIN_SHARE,
  STAIN_MAX_SHARE,
  STAIN_MIN_DELTA,
  STAIN_MIN_FILL,
  STAIN_MIN_SHARE,
  STAIN_SPREAD_FACTOR,
} from './config';
import type { Box } from './pixels';

export interface Blob {
  /** In the detail frame's pixels. */
  box: Box;
  area: number;
  /** How far its colour is from the garment's, over the threshold: 1 just at it. */
  contrast: number;
}

export interface Garment {
  /** The garment's box in the detail frame. */
  box: Box;
  /** True for a pixel (detail frame) of the garment, at least a little inside its edge. */
  inside(x: number, y: number): boolean;
}

export interface Surface {
  colors: Lab[];
  /** Below this distance a pixel looks like the surface. */
  threshold: number;
}

const labAt = (lab: Float32Array, i: number): Lab => [lab[i * 3], lab[i * 3 + 1], lab[i * 3 + 2]];
const MAX_SAMPLE = 4000;

/** The garment's own colours: the ones that cover a fair share of it (a print's too). */
export function fabricColors(points: Lab[]): Lab[] {
  return kmeans(points, 3)
    .filter((c) => c.share >= 0.15)
    .map((c) => c.center);
}

/** The surface `c` as seen through a hole at pixel `i`: its colour, as light or up to HOLE_SHADE darker. */
function seenThrough(lab: Float32Array, i: number, c: Lab, near: number): boolean {
  const dL = lab[i * 3] - c[0];
  const da = lab[i * 3 + 1] - c[1];
  const db = lab[i * 3 + 2] - c[2];
  return da * da + db * db < near * near && dL > -HOLE_SHADE && dL < near;
}

/** Connected blobs (8 neighbours) of the flagged pixels of a w by h grid, offset by (ox, oy). */
function blobs(flag: Uint8Array, w: number, h: number, ox: number, oy: number, score: Float32Array): (Blob & { sum: number })[] {
  const seen = new Uint8Array(w * h);
  const found: (Blob & { sum: number })[] = [];
  for (let start = 0; start < w * h; start++) {
    if (!flag[start] || seen[start]) continue;
    seen[start] = 1;
    const stack = [start];
    const box: Box = { x0: w, y0: h, x1: 0, y1: 0 };
    let area = 0;
    let sum = 0;
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % w;
      const y = (i - x) / w;
      area++;
      sum += score[i];
      box.x0 = Math.min(box.x0, x);
      box.y0 = Math.min(box.y0, y);
      box.x1 = Math.max(box.x1, x + 1);
      box.y1 = Math.max(box.y1, y + 1);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const n = ny * w + nx;
          if (flag[n] && !seen[n]) {
            seen[n] = 1;
            stack.push(n);
          }
        }
      }
    }
    found.push({ box: { x0: box.x0 + ox, y0: box.y0 + oy, x1: box.x1 + ox, y1: box.y1 + oy }, area, contrast: 0, sum });
  }
  return found;
}

/**
 * Stains and holes of one garment in a Lab image `width` pixels wide. `stainShare`: how much of the garment a stain
 * may cover, more on a close-up of the stain itself.
 */
export function findDefects(
  lab: Float32Array,
  width: number,
  garment: Garment,
  surface: Surface,
  stainShare: [number, number] = [STAIN_MIN_SHARE, STAIN_MAX_SHARE],
): { stains: Blob[]; holes: Blob[] } {
  const { box } = garment;
  const w = box.x1 - box.x0;
  const h = box.y1 - box.y0;
  const inside = new Uint8Array(w * h);
  const at = new Int32Array(w * h); // each pixel's place in `lab`
  let area = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      at[y * w + x] = (box.y0 + y) * width + box.x0 + x;
      if (garment.inside(box.x0 + x, box.y0 + y)) {
        inside[y * w + x] = 1;
        area++;
      }
    }
  }
  if (area === 0) return { stains: [], holes: [] };
  const step = Math.max(1, Math.floor(area / MAX_SAMPLE));
  const sample: Lab[] = [];
  for (let i = 0, n = 0; i < w * h; i++) if (inside[i] && n++ % step === 0) sample.push(labAt(lab, at[i]));
  const own = fabricColors(sample);
  const off = new Float32Array(w * h);
  const darker = new Uint8Array(w * h);
  const looksLikeSurface = new Uint8Array(w * h);
  const offs = new Float32Array(area);
  const nearSurface = surface.threshold * 0.6;
  for (let i = 0, n = 0; i < w * h; i++) {
    if (!inside[i]) continue;
    let nearest = own[0];
    let best = distanceAt(lab, at[i], nearest);
    for (let c = 1; c < own.length; c++) {
      const d = distanceAt(lab, at[i], own[c]);
      if (d < best) [best, nearest] = [d, own[c]];
    }
    off[i] = offs[n++] = best;
    darker[i] = lab[at[i] * 3] < nearest[0] ? 1 : 0;
    for (const c of surface.colors) if (seenThrough(lab, at[i], c, nearSurface)) looksLikeSurface[i] = 1;
  }
  offs.sort();
  const spread = offs[Math.floor(offs.length / 2)];
  const threshold = Math.max(STAIN_MIN_DELTA, STAIN_SPREAD_FACTOR * spread);
  const stainFlag = new Uint8Array(w * h);
  const holeFlag = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (!inside[i] || off[i] <= threshold) continue;
    if (looksLikeSurface[i]) holeFlag[i] = 1;
    else if (darker[i]) stainFlag[i] = 1;
  }
  const size = (b: Blob) => [b.box.x1 - b.box.x0, b.box.y1 - b.box.y0];
  const roundish = (b: Blob) => Math.max(...size(b)) <= HOLE_MAX_ASPECT * Math.min(...size(b));
  const keep = (found: (Blob & { sum: number })[], min: number, max: number): Blob[] =>
    found
      .filter((b) => b.area >= min * area && b.area <= max * area)
      .filter((b) => b.area / (size(b)[0] * size(b)[1]) >= STAIN_MIN_FILL)
      .map(({ box: blobBox, area: blobArea, sum }) => ({ box: blobBox, area: blobArea, contrast: sum / blobArea / threshold }))
      .sort((a, b) => b.contrast * b.area - a.contrast * a.area);
  return {
    stains: keep(blobs(stainFlag, w, h, box.x0, box.y0, off), ...stainShare),
    holes: keep(blobs(holeFlag, w, h, box.x0, box.y0, off), HOLE_MIN_SHARE, HOLE_MAX_SHARE).filter(roundish),
  };
}

const third = (value: number, from: number, size: number) => Math.min(2, Math.max(0, Math.floor((3 * (value - from)) / size)));
const SPOTS: SpotKey[][] = [
  ['top_left', 'top', 'top_right'],
  ['left', 'middle', 'right'],
  ['bottom_left', 'bottom', 'bottom_right'],
];

/** Where a blob lies on its garment: the third of the garment's box across and down. */
export function spotOn(blob: Box, garment: Box): SpotKey {
  const x = (blob.x0 + blob.x1) / 2;
  const y = (blob.y0 + blob.y1) / 2;
  return SPOTS[third(y, garment.y0, garment.y1 - garment.y0)][third(x, garment.x0, garment.x1 - garment.x0)];
}
