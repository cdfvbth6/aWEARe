// Types of the camera module. The contract with the voice flow (CaptureResult and its failure codes)
// lives in web/src/voice/deps.ts; nothing here produces user-facing text.
import type { CaptureResult } from '../voice/deps';

/** 'video': a burst of video frames (fast). 'photo': takePhoto() at full sensor resolution (Chrome, slower). */
export type CaptureSource = 'video' | 'photo';

/** One photo and what the dev page shows about it. */
export interface Photo {
  /** JPEG as base64, without the "data:" prefix. */
  imageB64: string;
  width: number;
  height: number;
  /** Mean luminance (0 to 255) just before the shot. */
  brightness: number;
  /** Where the pixels came from; 'photo' falls back to 'video' when unavailable. */
  source: CaptureSource;
  /** Sharpness score of every frame in the burst (1 = sharpest everywhere). */
  scores: number[];
  /** Index of the frame that was sent. */
  chosen: number;
}

/** A photo with its stats, or one of the voice flow's failures. capture() reduces it to CaptureResult. */
export type ShotResult = { ok: true; photo: Photo } | Extract<CaptureResult, { ok: false }>;

/** Guided scan: what to fix first, in priority order. */
export type GuidanceIssue =
  | 'settling' // camera warming up or exposure still adjusting; brief, usually not worth speaking
  | 'dark' // still too dark after exposure settled
  | 'tilted' // phone not parallel to the surface
  | 'shaky'; // phone moving

/** Guided scan: live state, sent every GUIDANCE_INTERVAL_MS. */
export interface GuidanceState {
  /** null when every check passes. */
  issue: GuidanceIssue | null;
  /** How long every check has passed without a break; the photo is taken at READY_HOLD_MS. */
  readyForMs: number;
  /** Mean luminance, 0 to 255. */
  brightness: number;
  /** Degrees away from lying flat; null without an orientation sensor. */
  tiltDeg: number | null;
  /** Recent peak rotation speed in degrees/s; null without a gyroscope. */
  rotationRate: number | null;
}
