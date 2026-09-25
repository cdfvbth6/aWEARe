// Guided scan: live checks while the user holds the phone over the clothes, and a shot taken by itself
// once the frame is good. The voice flow uses it through video.ts.
import { measureBrightness } from './brightness';
import type { Camera } from './camera';
import { captureBest } from './capture';
import { GUIDANCE_INTERVAL_MS, READY_HOLD_MS, SCAN_TIMEOUT_MS } from './config';
import { findIssue } from './guidance';
import { startMotion } from './motion';
import type { GuidanceState, Shot, ShotOptions, ShotResult } from './types';

export interface ScanHandlers {
  /** Every GUIDANCE_INTERVAL_MS. The UI picks the earcon or hint. */
  onState(state: GuidanceState): void;
  /** A shot is starting: time for the shutter earcon. */
  onShutter?(): void;
  /** Frames taken. Scanning stops; the camera stays on for a second scan. */
  onCaptured(shot: Shot): void;
}

export interface ScanOptions {
  /** How each shot is taken; see ShotOptions. */
  shot?: ShotOptions;
  /** Shoot automatically once every check has passed for READY_HOLD_MS. Default true. */
  autoCapture?: boolean;
  /** One more condition for the automatic shot, e.g. the live view sees a clean frame. Default: none. */
  canShoot?(): boolean;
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
    if (autoCapture && readyForMs >= READY_HOLD_MS && (opts.canShoot?.() ?? true)) void shoot();
  }

  function shoot(): Promise<ShotResult> {
    shooting ??= (async (): Promise<ShotResult> => {
      try {
        handlers.onShutter?.();
        const result = await captureBest(camera, opts.shot);
        if (result.ok && !stopped) {
          stop();
          handlers.onCaptured(result.shot);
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

/**
 * One guided shot for the voice flow: scans until the view is good and shoots, or shoots anyway after
 * SCAN_TIMEOUT_MS (nobody can fix a view they cannot see forever; the analysis reports what is wrong). Aborting
 * the signal ends it with 'error'. The caller owns the camera.
 */
export function scanOnce(
  camera: Camera,
  handlers: Omit<ScanHandlers, 'onCaptured'>,
  opts: ScanOptions,
  signal: AbortSignal,
): Promise<ShotResult> {
  return new Promise((resolve) => {
    const scan = startScan(camera, { ...handlers, onCaptured: (shot) => finish({ ok: true, shot }) }, opts);
    const timer = setTimeout(() => {
      void scan.captureNow().then((result) => {
        if (!result.ok) finish(result);
      });
    }, SCAN_TIMEOUT_MS);
    const onAbort = () => finish({ ok: false, reason: 'error' });
    signal.addEventListener('abort', onAbort, { once: true });

    function finish(result: ShotResult): void {
      clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
      scan.stop();
      resolve(result);
    }
  });
}
