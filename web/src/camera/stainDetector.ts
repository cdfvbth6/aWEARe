// Our own stain detector on the device (Roadmap Step 2): MediaPipe's ObjectDetector with the model trained by
// ml/stain_detector.ipynb. It looks at the clean close-up (no grid) before the model is asked; a stain found
// with enough confidence is guided to directly, so no frame leaves the phone. Without the model file, or on any
// failure, it finds nothing and stain pointing asks the model as before.
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';
import { ObjectDetector, type Detection } from '@mediapipe/tasks-vision';
import { STAIN_GRID, STAIN_MIN_SCORE, STAIN_MIN_TARGET, STAIN_MODEL_URL } from './config';
import type { Rect } from './grid';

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

/** The most confident stain in the frame, as a target a fingertip can rest on, or null. */
export function detectStain(detector: ObjectDetector, frame: HTMLVideoElement): Rect | null {
  try {
    const { detections } = detector.detect(frame);
    return bestStain(detections, frame.videoWidth, frame.videoHeight);
  } catch {
    return null; // a failed detection is no detection: the model is asked instead
  }
}

/** Pure part of detectStain: the highest score at or above STAIN_MIN_SCORE, 0 to 1 across the frame. */
export function bestStain(detections: Detection[], width: number, height: number): Rect | null {
  const scored = detections
    .map((d) => ({ box: d.boundingBox, score: Math.max(0, ...d.categories.map((c) => c.score)) }))
    .filter((d) => d.box && d.score >= STAIN_MIN_SCORE)
    .sort((a, b) => b.score - a.score);
  const best = scored[0]?.box;
  if (!best || width <= 0 || height <= 0) return null;
  return widen({
    left: best.originX / width,
    top: best.originY / height,
    right: (best.originX + best.width) / width,
    bottom: (best.originY + best.height) / height,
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
