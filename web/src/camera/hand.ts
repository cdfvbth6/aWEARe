// Hand guidance: MediaPipe finds the index fingertip in the rear camera's video, on the device, and the user
// hears which way to move it until it rests on a target part of the frame. LOCATE aims at a garment's zone
// (3 by 3, as in the analysis); stain pointing (stain.ts) aims at one cell of the close-up's grid.
import type { HandLandmarker } from '@mediapipe/tasks-vision';
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';
import type { Zone } from '../api/client';
import type { GuideOptions } from '../voice/deps';
import type { GuideHint } from '../voice/types';
import { startCamera } from './camera';
import {
  BEEP_FAR_MS,
  BEEP_NEAR_MS,
  FOUND_HOLD_MS,
  GUIDE_DETECT_INTERVAL_MS,
  GUIDE_HINT_INTERVAL_MS,
  GUIDE_REPEAT_MS,
  GUIDE_TIMEOUT_MS,
  HAND_MODEL_URL,
  NO_HAND_GRACE_MS,
  NO_HAND_REPEAT_MS,
} from './config';
import { cellRect, type Rect } from './grid';
import { shouldSpeak, type LastHint } from './hints';

/** MediaPipe's landmark index of the index fingertip. */
const INDEX_TIP = 8;

/** The cell of each zone in the 3 by 3 grid over the frame, as in the analysis. */
const ZONE_CELLS: Record<Zone, number> = {
  'top-left': 1,
  'top-center': 2,
  'top-right': 3,
  'mid-left': 4,
  center: 5,
  'mid-right': 6,
  'bottom-left': 7,
  'bottom-center': 8,
  'bottom-right': 9,
};

export const zoneRect = (zone: Zone): Rect => cellRect(ZONE_CELLS[zone], 3);

/** How far `point` is outside `rect`, 0 to 1 across the frame, per axis; 0 inside. */
function offset(point: { x: number; y: number }, rect: Rect): { dx: number; dy: number } {
  const dx = point.x < rect.left ? rect.left - point.x : Math.max(0, point.x - rect.right);
  const dy = point.y < rect.top ? rect.top - point.y : Math.max(0, point.y - rect.bottom);
  return { dx, dy };
}

/**
 * Which way to move a fingertip at `point` (0 to 1 across the frame, x to the right, y down) to reach
 * `rect`: along the axis where it is further off, 'found' inside it, 'noHand' without a hand.
 */
export function guideHint(point: { x: number; y: number } | null, rect: Rect): GuideHint {
  if (!point) return 'noHand';
  const { dx, dy } = offset(point, rect);
  if (dx === 0 && dy === 0) return 'found';
  if (dx >= dy) return point.x < rect.left ? 'right' : 'left';
  return point.y < rect.top ? 'down' : 'up';
}

/** Time between proximity beeps: BEEP_FAR_MS half a frame away or more, down to BEEP_NEAR_MS on the target. */
export function beepInterval(point: { x: number; y: number }, rect: Rect): number {
  const { dx, dy } = offset(point, rect);
  const near = 1 - Math.min(1, Math.hypot(dx, dy) / 0.5);
  return BEEP_FAR_MS - (BEEP_FAR_MS - BEEP_NEAR_MS) * near;
}

export interface FollowOptions extends GuideOptions {
  /** Stain pointing: a quickening beep as the fingertip nears the target. */
  onBeep?(): void;
  /** Stain pointing: true while the phone is no longer where the target was located. */
  moved?(): boolean;
  /** Stain pointing: "κράτα το κινητό σταθερό", at most every STAIN_MOVED_REPEAT_MS (the caller limits it). */
  onMoved?(): void;
}

/** How following the fingertip ended. */
export type FollowEnd = 'found' | 'aborted' | 'timeout';

/**
 * Follows the fingertip in `video` until it rests on `rect` for FOUND_HOLD_MS, the signal aborts, or
 * GUIDE_TIMEOUT_MS. The caller owns the camera.
 */
export function followFingertip(
  video: HTMLVideoElement,
  landmarker: HandLandmarker,
  rect: Rect,
  { onHint, onBeep, moved, onMoved, signal }: FollowOptions,
): Promise<FollowEnd> {
  const startedAt = performance.now();
  return new Promise((resolve) => {
    let last: LastHint = null;
    let insideSince: number | null = null;
    let lastBeep = 0;
    const stop = (end: FollowEnd) => {
      clearInterval(timer);
      clearTimeout(timeout);
      signal.removeEventListener('abort', onAbort);
      resolve(end);
    };
    const onAbort = () => stop('aborted');
    const timer = setInterval(() => {
      if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
      const now = performance.now();
      if (moved?.()) onMoved?.();
      const tip = landmarker.detectForVideo(video, now).landmarks[0]?.[INDEX_TIP] ?? null;
      if (tip && onBeep && now - lastBeep >= beepInterval(tip, rect)) {
        lastBeep = now;
        onBeep();
      }
      const hint = guideHint(tip, rect);
      if (hint === 'found') {
        insideSince ??= now;
        if (now - insideSince < FOUND_HOLD_MS) return;
        onHint('found');
        stop('found');
        return;
      }
      insideSince = null;
      if (hint === 'noHand' && now - startedAt < NO_HAND_GRACE_MS) return;
      const repeat = hint === 'noHand' ? NO_HAND_REPEAT_MS : GUIDE_REPEAT_MS;
      if (!shouldSpeak(last, hint, now, GUIDE_HINT_INTERVAL_MS, repeat)) return;
      last = { key: hint, at: now };
      onHint(hint);
    }, GUIDE_DETECT_INTERVAL_MS);
    const timeout = setTimeout(() => stop('timeout'), GUIDE_TIMEOUT_MS);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/** VoiceDeps.guide: rear camera plus hand tracking until the fingertip rests on `zone`. Rejects if it cannot start. */
export async function guide(zone: Zone, options: GuideOptions): Promise<void> {
  const landmarker = await loadLandmarker();
  if (options.signal.aborted) return;
  const opened = await startCamera(document.createElement('video'));
  if (!opened.ok) throw new Error(opened.reason);
  try {
    await followFingertip(opened.camera.video, landmarker, zoneRect(zone), options);
  } finally {
    opened.camera.stop();
  }
}

let loading: Promise<HandLandmarker> | null = null;

/** Loaded once per page (the model is about 8 MB); a failed load is tried again next time. */
export function loadLandmarker(): Promise<HandLandmarker> {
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
