// Hand guidance: MediaPipe finds the index fingertip in the rear camera's video, on the device, and the user
// hears which way to move it until it rests on a target part of the frame. LOCATE aims at a garment's zone
// (3 by 3, as in the analysis) and, with the live view on, finds the garment again wherever it is in the frame
// after the phone moved; stain pointing (stain.ts) aims at a zone around the stain on the close-up. The hand is
// there when the index fingertip or the middle of the palm rests on the target.
import type { HandLandmarker, NormalizedLandmark } from '@mediapipe/tasks-vision';
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';
import type { LiveView, Zone } from '../api/client';
import type { GuideOptions, GuideTarget } from '../voice/deps';
import type { GuideHint } from '../voice/types';
import { startCamera } from './camera';
import {
  BEEP_FAR_MS,
  BEEP_NEAR_MS,
  FOUND_GRACE_MS,
  FOUND_HOLD_MS,
  GUIDE_DETECT_INTERVAL_MS,
  GUIDE_HINT_INTERVAL_MS,
  GUIDE_REPEAT_MS,
  GUIDE_TIMEOUT_MS,
  HAND_MODEL_URL,
  LOST_AFTER_VIEWS,
  HAND_HOLD_MS,
  HAND_MIN_CONFIDENCE,
  NO_HAND_GRACE_MS,
  NO_HAND_REPEAT_MS,
} from './config';
import { cellRect, type Rect } from './grid';
import { shouldSpeak, type LastHint } from './hints';
import { grabLiveFrame, startLive } from './live';
import type { LookWithMemory } from './video';

/** MediaPipe's landmark index of the index fingertip. */
const INDEX_TIP = 8;
/** The wrist and the knuckle of each finger: their middle is the middle of the palm. */
const PALM = [0, 5, 9, 13, 17];

/** Where the hand is: its index fingertip, which the directions follow, and the middle of its palm. */
type HandPoints = { tip: NormalizedLandmark; palm: { x: number; y: number } };

export function handPoints(landmarks: NormalizedLandmark[] | undefined): HandPoints | null {
  if (!landmarks?.[INDEX_TIP]) return null;
  const mean = (axis: 'x' | 'y') => PALM.reduce((sum, i) => sum + (landmarks[i]?.[axis] ?? 0), 0) / PALM.length;
  return { tip: landmarks[INDEX_TIP], palm: { x: mean('x'), y: mean('y') } };
}

/** The cell of each zone in the 3 by 3 grid over the frame, as in the analysis. */
export const ZONE_CELLS: Record<Zone, number> = {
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

export interface FollowOptions extends Pick<GuideOptions, 'onHint' | 'signal'> {
  /** Stain pointing: a quickening beep as the fingertip nears the target. */
  onBeep?(): void;
  /** Stain pointing: true while the phone is no longer where the target was located. */
  moved?(): boolean;
  /** Stain pointing: "κράτα το κινητό σταθερό", at most every STAIN_MOVED_REPEAT_MS (the caller limits it). */
  onMoved?(): void;
  /** How long to follow before 'timeout'; GUIDE_TIMEOUT_MS unless given. */
  timeoutMs?: number;
}

/** Where the garment being looked for is: its zone in the last live view that showed it, and how many fresh
 * views since did not. */
export type Tracked = { zone: Zone; misses: number };

/** After a fresh live view: garment `number`'s zone there, or one more view without it. */
export function track(tracked: Tracked, view: LiveView, number: number): Tracked {
  const garment = view.garments.find((g) => g.seen_as === number);
  return garment ? { zone: garment.zone, misses: 0 } : { ...tracked, misses: tracked.misses + 1 };
}

/** Out of the frame: LOST_AFTER_VIEWS fresh views in a row did not show it. */
export const isLost = (tracked: Tracked) => tracked.misses >= LOST_AFTER_VIEWS;

/** How following the fingertip ended. */
export type FollowEnd = 'found' | 'aborted' | 'timeout';

/**
 * Follows the hand in `video` until its fingertip or its palm rests on the target for FOUND_HOLD_MS (a moment
 * outside, up to FOUND_GRACE_MS, is forgiven), the signal aborts, or GUIDE_TIMEOUT_MS. The caller owns the camera.
 * A target that moves is a function: null while it is out of the frame ('lost': move the phone), then 'spotted'
 * when it is back and the guidance goes on.
 */
export function followFingertip(
  video: HTMLVideoElement,
  landmarker: HandLandmarker,
  target: Rect | (() => Rect | null),
  { onHint, onBeep, moved, onMoved, signal, timeoutMs = GUIDE_TIMEOUT_MS }: FollowOptions,
): Promise<FollowEnd> {
  const startedAt = performance.now();
  return new Promise((resolve) => {
    let last: LastHint = null;
    let insideSince: number | null = null;
    let lastInside = 0;
    let lastBeep = 0;
    let lost = false;
    /** The hand last seen and when: kept a moment through a missed frame. */
    let held: { hand: HandPoints; at: number } | null = null;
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
      const rect = typeof target === 'function' ? target() : target;
      if (!rect) {
        insideSince = null;
        lost = true;
        if (!shouldSpeak(last, 'lost', now, GUIDE_HINT_INTERVAL_MS, GUIDE_REPEAT_MS)) return;
        last = { key: 'lost', at: now };
        onHint('lost');
        return;
      }
      if (lost) {
        lost = false;
        last = { key: 'spotted', at: now };
        onHint('spotted');
        return;
      }
      const seen = handPoints(landmarker.detectForVideo(video, now).landmarks[0]);
      if (seen) held = { hand: seen, at: now };
      const hand = seen ?? (held && now - held.at < HAND_HOLD_MS ? held.hand : null);
      const tip = hand?.tip ?? null;
      if (tip && onBeep && now - lastBeep >= beepInterval(tip, rect)) {
        lastBeep = now;
        onBeep();
      }
      const hint = guideHint(tip, rect);
      if (hint === 'found' || (hand && guideHint(hand.palm, rect) === 'found')) {
        insideSince ??= now;
        lastInside = now;
        if (now - insideSince < FOUND_HOLD_MS) return;
        onHint('found');
        stop('found');
        return;
      }
      if (insideSince !== null && now - lastInside <= FOUND_GRACE_MS) return; // a tremor: still resting there
      insideSince = null;
      if (hint === 'noHand' && now - startedAt < NO_HAND_GRACE_MS) return;
      const repeat = hint === 'noHand' ? NO_HAND_REPEAT_MS : GUIDE_REPEAT_MS;
      if (!shouldSpeak(last, hint, now, GUIDE_HINT_INTERVAL_MS, repeat)) return;
      last = { key: hint, at: now };
      onHint(hint);
    }, GUIDE_DETECT_INTERVAL_MS);
    const timeout = setTimeout(() => stop('timeout'), timeoutMs);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * VoiceDeps.guide: rear camera plus hand tracking until the fingertip rests on the garment. Rejects if it
 * cannot start. With `look`, the live view finds the garment by its number wherever it is in the frame now,
 * and says to move the phone while it is out of view; without it, or while no view came yet, the zone where
 * the analysis saw it.
 */
export async function guide(target: GuideTarget, options: GuideOptions, look?: LookWithMemory): Promise<void> {
  const landmarker = await loadLandmarker();
  if (options.signal.aborted) return;
  const opened = await startCamera(document.createElement('video'));
  if (!opened.ok) throw new Error(opened.reason);
  const video = opened.camera.video;
  let tracked: Tracked = { zone: target.zone, misses: 0 };
  const live = look
    ? startLive(
        () => grabLiveFrame(video),
        (frame) => look(frame, options.seen, options.lang),
        (view) => (tracked = track(tracked, view, target.number)),
      )
    : null;
  try {
    await followFingertip(video, landmarker, () => (isLost(tracked) ? null : zoneRect(tracked.zone)), options);
  } finally {
    live?.stop();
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
        {
          baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate },
          runningMode: 'VIDEO',
          numHands: 1,
          minHandDetectionConfidence: HAND_MIN_CONFIDENCE,
          minHandPresenceConfidence: HAND_MIN_CONFIDENCE,
          minTrackingConfidence: HAND_MIN_CONFIDENCE,
        },
      );
    return create('GPU').catch(() => create('CPU')); // not every phone's browser has a usable GPU delegate
  });
  loading.catch(() => {
    loading = null;
  });
  return loading;
}
