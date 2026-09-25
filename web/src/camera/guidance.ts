import { MAX_BRIGHTNESS_DRIFT, MAX_ROTATION_RATE, MAX_TILT_DEG, MIN_BRIGHTNESS, WARMUP_MS } from './config';
import type { GuidanceIssue } from './types';

/** Inputs of one guidance check. Sensor readings are null when the phone lacks that sensor. */
export interface Readings {
  sinceStartMs: number;
  brightness: number;
  previousBrightness: number | null;
  tiltDeg: number | null;
  rotationRate: number | null;
}

/**
 * The most important thing to fix before shooting, or null when the frame is good.
 * Darkness is reported only once exposure has settled: a camera that is still adjusting
 * (just opened, or moved to a darker spot) gets 'settling' instead of a false "too dark".
 */
export function findIssue(r: Readings): GuidanceIssue | null {
  if (r.sinceStartMs < WARMUP_MS) return 'settling';
  const adjusting =
    r.previousBrightness !== null && Math.abs(r.brightness - r.previousBrightness) > MAX_BRIGHTNESS_DRIFT;
  if (r.brightness < MIN_BRIGHTNESS && !adjusting) return 'dark';
  if (r.tiltDeg !== null && r.tiltDeg > MAX_TILT_DEG) return 'tilted';
  if (r.rotationRate !== null && r.rotationRate > MAX_ROTATION_RATE) return 'shaky';
  if (adjusting) return 'settling';
  return null;
}
