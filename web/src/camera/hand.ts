// Hand guidance in LOCATE: MediaPipe finds the index fingertip in the rear camera's video, on the device,
// and the user hears which way to move it until it rests on the chosen garment's zone. Only zones are known
// (a 3 by 3 grid, as in the analysis): the tactile cue does the last few centimetres.
import type { HandLandmarker } from '@mediapipe/tasks-vision';
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';
import type { Zone } from '../api/client';
import type { GuideOptions } from '../voice/deps';
import type { GuideHint } from '../voice/types';
import { startCamera } from './camera';
import {
  FOUND_HOLD_MS,
  GUIDE_DETECT_INTERVAL_MS,
  GUIDE_HINT_INTERVAL_MS,
  GUIDE_REPEAT_MS,
  GUIDE_TIMEOUT_MS,
  HAND_MODEL_URL,
  NO_HAND_GRACE_MS,
  NO_HAND_REPEAT_MS,
} from './config';
import { shouldSpeak, type LastHint } from './hints';

/** MediaPipe's landmark index of the index fingertip. */
const INDEX_TIP = 8;

/** Column and row of each zone in the 3 by 3 grid over the frame. */
const CELLS: Record<Zone, readonly [number, number]> = {
  'top-left': [0, 0],
  'top-center': [1, 0],
  'top-right': [2, 0],
  'mid-left': [0, 1],
  center: [1, 1],
  'mid-right': [2, 1],
  'bottom-left': [0, 2],
  'bottom-center': [1, 2],
  'bottom-right': [2, 2],
};

/**
 * Which way to move a fingertip at `point` (0 to 1 across the frame, x to the right, y down) to reach
 * `zone`: along the axis where it is further off, 'found' inside the zone, 'noHand' without a hand.
 */
export function guideHint(point: { x: number; y: number } | null, zone: Zone): GuideHint {
  if (!point) return 'noHand';
  const [col, row] = CELLS[zone];
  const dx = point.x < col / 3 ? col / 3 - point.x : Math.max(0, point.x - (col + 1) / 3);
  const dy = point.y < row / 3 ? row / 3 - point.y : Math.max(0, point.y - (row + 1) / 3);
  if (dx === 0 && dy === 0) return 'found';
  if (dx >= dy) return point.x < col / 3 ? 'right' : 'left';
  return point.y < row / 3 ? 'down' : 'up';
}

/** VoiceDeps.guide: rear camera plus hand tracking until the fingertip rests on `zone`, the signal aborts, or GUIDE_TIMEOUT_MS. */
export async function guide(zone: Zone, { onHint, signal }: GuideOptions): Promise<void> {
  const landmarker = await loadLandmarker();
  if (signal.aborted) return;
  const opened = await startCamera(document.createElement('video'));
  if (!opened.ok) throw new Error(opened.reason);
  const { video } = opened.camera;
  const startedAt = performance.now();
  try {
    await new Promise<void>((resolve) => {
      let last: LastHint = null;
      let insideSince: number | null = null;
      const stop = () => {
        clearInterval(timer);
        clearTimeout(timeout);
        signal.removeEventListener('abort', stop);
        resolve();
      };
      const timer = setInterval(() => {
        if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
        const now = performance.now();
        const tip = landmarker.detectForVideo(video, now).landmarks[0]?.[INDEX_TIP] ?? null;
        const hint = guideHint(tip, zone);
        if (hint === 'found') {
          insideSince ??= now;
          if (now - insideSince < FOUND_HOLD_MS) return;
          onHint('found');
          stop();
          return;
        }
        insideSince = null;
        if (hint === 'noHand' && now - startedAt < NO_HAND_GRACE_MS) return;
        const repeat = hint === 'noHand' ? NO_HAND_REPEAT_MS : GUIDE_REPEAT_MS;
        if (!shouldSpeak(last, hint, now, GUIDE_HINT_INTERVAL_MS, repeat)) return;
        last = { key: hint, at: now };
        onHint(hint);
      }, GUIDE_DETECT_INTERVAL_MS);
      const timeout = setTimeout(stop, GUIDE_TIMEOUT_MS);
      signal.addEventListener('abort', stop, { once: true });
    });
  } finally {
    opened.camera.stop();
  }
}

let loading: Promise<HandLandmarker> | null = null;

/** Loaded once per page (the model is about 8 MB); a failed load is tried again at the next item. */
function loadLandmarker(): Promise<HandLandmarker> {
  loading ??= import('@mediapipe/tasks-vision').then(({ HandLandmarker }) => {
    const create = (delegate: 'GPU' | 'CPU') =>
      HandLandmarker.createFromOptions(
        { wasmLoaderPath, wasmBinaryPath },
        { baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate }, runningMode: 'VIDEO', numHands: 1 },
      );
    return create('GPU').catch(() => create('CPU')); // not every phone's browser has a usable GPU delegate
  });
  loading.catch(() => {
    loading = null;
  });
  return loading;
}
