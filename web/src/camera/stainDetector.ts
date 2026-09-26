// Our own stain detector on the device (Roadmap Step 2): MediaPipe's ObjectDetector with the model trained by
// ml/stain_detector.ipynb. It looks at the clean close-up (no grid) before the model is asked: the whole frame and
// overlapping tiles of it, since a small stain is only a few pixels at the detector's input. A stain found with
// enough confidence is guided to directly, so no frame leaves the phone; a less sure one only sharpens the model's
// cell. Without the model file, or on any failure, it finds nothing and stain pointing asks the model as before.
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';
import { ObjectDetector, type Detection } from '@mediapipe/tasks-vision';
import {
  STAIN_GRID,
  STAIN_MIN_SCORE,
  STAIN_MIN_TARGET,
  STAIN_MODEL_URL,
  STAIN_SAME_OVERLAP,
  STAIN_TILE_OVERLAP,
  STAIN_TILE_SHARE,
} from './config';
import type { Rect } from './grid';

/** A detected stain: where it is, 0 to 1 across the frame, and how sure the detector is. */
export interface Found {
  rect: Rect;
  score: number;
}

/** A square part of the frame the detector also looks at, in pixels. */
export interface Tile {
  x: number;
  y: number;
  size: number;
}

let loading: Promise<ObjectDetector | null> | null = null;

/** Loads once per page; null when there is no model to load, so callers simply skip it. */
export function loadStainDetector(): Promise<ObjectDetector | null> {
  loading ??= (async () => {
    const create = (delegate: 'GPU' | 'CPU') =>
      ObjectDetector.createFromOptions(
        { wasmLoaderPath, wasmBinaryPath },
        {
          baseOptions: { modelAssetPath: STAIN_MODEL_URL, delegate },
          runningMode: 'IMAGE',
          scoreThreshold: STAIN_MIN_SCORE,
          maxResults: 3,
        },
      );
    try {
      return await create('GPU').catch(() => create('CPU')); // not every phone's browser has a usable GPU delegate
    } catch {
      console.warn('stain detector unavailable');
      return null;
    }
  })();
  return loading;
}

/**
 * Every stain in the frame (the live video, or a photo taken from it), most confident first: the whole frame and
 * its tiles, merged. Empty on any failure.
 */
export function detectStains(detector: ObjectDetector, frame: HTMLVideoElement | HTMLImageElement): Found[] {
  try {
    const [width, height] =
      frame instanceof HTMLVideoElement ? [frame.videoWidth, frame.videoHeight] : [frame.naturalWidth, frame.naturalHeight];
    const found = scored(detector.detect(frame).detections, 0, 0, width, height);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (ctx) {
      for (const tile of tiles(width, height)) {
        canvas.width = canvas.height = tile.size;
        ctx.drawImage(frame, tile.x, tile.y, tile.size, tile.size, 0, 0, tile.size, tile.size);
        found.push(...scored(detector.detect(canvas).detections, tile.x, tile.y, width, height));
      }
    }
    return merge(found);
  } catch {
    return []; // a failed detection is no detection: the model is asked instead
  }
}

/**
 * Overlapping square tiles covering a width by height frame, each `share` of its short side, spread evenly with at
 * least `overlap` of a tile shared between neighbours.
 */
export function tiles(width: number, height: number, share = STAIN_TILE_SHARE, overlap = STAIN_TILE_OVERLAP): Tile[] {
  const size = Math.round(Math.min(width, height) * share);
  if (size <= 0) return [];
  const starts = (length: number): number[] => {
    const count = Math.max(1, Math.ceil((length - size) / (size * (1 - overlap))) + 1);
    return Array.from({ length: count }, (_, i) => (count === 1 ? 0 : Math.round((i * (length - size)) / (count - 1))));
  };
  return starts(height).flatMap((y) => starts(width).map((x) => ({ x, y, size })));
}

/**
 * Detections at or above STAIN_MIN_SCORE on an image that lies at (offsetX, offsetY) px in a width by height frame,
 * as shares of that frame.
 */
export function scored(detections: Detection[], offsetX: number, offsetY: number, width: number, height: number): Found[] {
  if (width <= 0 || height <= 0) return [];
  return detections.flatMap((d) => {
    const score = Math.max(0, ...d.categories.map((c) => c.score));
    const box = d.boundingBox;
    if (!box || score < STAIN_MIN_SCORE) return [];
    const rect = {
      left: (offsetX + box.originX) / width,
      top: (offsetY + box.originY) / height,
      right: (offsetX + box.originX + box.width) / width,
      bottom: (offsetY + box.originY + box.height) / height,
    };
    return [{ rect, score }];
  });
}

/** One detection per stain, the most confident first: of two that mostly overlap, the surer one is kept. */
export function merge(found: Found[], same: number = STAIN_SAME_OVERLAP): Found[] {
  const kept: Found[] = [];
  for (const candidate of [...found].sort((a, b) => b.score - a.score)) {
    if (!kept.some((k) => overlapOfSmaller(k.rect, candidate.rect) > same)) kept.push(candidate);
  }
  return kept;
}

function overlapOfSmaller(a: Rect, b: Rect): number {
  const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  const area = (r: Rect) => (r.right - r.left) * (r.bottom - r.top);
  const smaller = Math.min(area(a), area(b));
  return width > 0 && height > 0 && smaller > 0 ? (width * height) / smaller : 0;
}

/** The most confident stain whose centre is in the model's `cell` or one next to it (also diagonally), if any. */
export function nearCell(found: Found[], cell: number, grid: number = STAIN_GRID): Found | undefined {
  const row = Math.floor((cell - 1) / grid);
  const col = (cell - 1) % grid;
  return found.find((f) => {
    const at = cellOf(f.rect, grid) - 1;
    return Math.abs(Math.floor(at / grid) - row) <= 1 && Math.abs((at % grid) - col) <= 1;
  });
}

/** At least STAIN_MIN_TARGET wide and high around its centre, kept inside the frame. */
export function widen(rect: Rect, min: number = STAIN_MIN_TARGET): Rect {
  const grow = (lo: number, hi: number): [number, number] => {
    const size = Math.max(hi - lo, min);
    const start = Math.min(Math.max((lo + hi) / 2 - size / 2, 0), 1 - size);
    return [start, start + size];
  };
  const [left, right] = grow(Math.max(0, rect.left), Math.min(1, rect.right));
  const [top, bottom] = grow(Math.max(0, rect.top), Math.min(1, rect.bottom));
  return { left, top, right, bottom };
}

/** The grid cell (1 to grid², row by row from the top left) holding the centre of `rect`. */
export function cellOf(rect: Rect, grid: number = STAIN_GRID): number {
  const col = Math.min(grid - 1, Math.floor(((rect.left + rect.right) / 2) * grid));
  const row = Math.min(grid - 1, Math.floor(((rect.top + rect.bottom) / 2) * grid));
  return row * grid + col + 1;
}
