// Guided scan: live checks while the user holds the phone over the clothes, and a photo taken by itself
// once the frame is good. Not wired into the voice flow yet: that needs A's agreement.
import { measureBrightness } from './brightness';
import type { Camera } from './camera';
import { captureBest } from './capture';
import { GUIDANCE_INTERVAL_MS, READY_HOLD_MS } from './config';
import { findIssue } from './guidance';
import { startMotion } from './motion';
import type { CaptureSource, GuidanceState, Photo, ShotResult } from './types';

export interface ScanHandlers {
  /** Every GUIDANCE_INTERVAL_MS. The UI picks the earcon or hint. */
  onState(state: GuidanceState): void;
  /** A shot is starting: time for the shutter earcon. */
  onShutter?(): void;
  /** Photo taken. Scanning stops; the camera stays on for a second scan. */
  onCaptured(photo: Photo): void;
}

export interface ScanOptions {
  /** Default 'video'. */
  source?: CaptureSource;
  /** Shoot automatically once every check has passed for READY_HOLD_MS. Default true. */
  autoCapture?: boolean;
}

export interface Scan {
  /** Shoot now without waiting for the checks, e.g. when the user taps. */
  captureNow(): Promise<ShotResult>;
  stop(): void;
}

export function startScan(camera: Camera, handlers: ScanHandlers, opts: ScanOptions = {}): Scan {
  const motion = startMotion();
  const autoCapture = opts.autoCapture ?? true;
  let stopped = false;
  let shooting: Promise<ShotResult> | null = null;
  let previousBrightness: number | null = null;
  let readySince: number | null = null;

  function tick(): void {
    if (stopped || shooting || camera.video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
    const now = performance.now();
    const brightness = measureBrightness(camera.video);
    const { tiltDeg, rotationRate } = motion.read();
    const issue = findIssue({
      sinceStartMs: now - camera.startedAt,
      brightness,
      previousBrightness,
      tiltDeg,
      rotationRate,
    });
    previousBrightness = brightness;
    readySince = issue ? null : (readySince ?? now);
    const readyForMs = readySince === null ? 0 : now - readySince;
    handlers.onState({ issue, readyForMs, brightness, tiltDeg, rotationRate });
    if (autoCapture && readyForMs >= READY_HOLD_MS) void shoot();
  }

  function shoot(): Promise<ShotResult> {
    shooting ??= (async (): Promise<ShotResult> => {
      try {
        handlers.onShutter?.();
        const result = await captureBest(camera, opts.source);
        if (result.ok && !stopped) {
          stop();
          handlers.onCaptured(result.photo);
        }
        return result;
      } catch {
        return { ok: false, reason: 'error' }; // the camera failed mid-shot
      } finally {
        shooting = null;
        readySince = null; // after a failed shot, wait READY_HOLD_MS again
      }
    })();
    return shooting;
  }

  function stop(): void {
    stopped = true;
    clearInterval(timer);
    motion.stop();
  }

  const timer = setInterval(tick, GUIDANCE_INTERVAL_MS);
  return { captureNow: shoot, stop };
}
