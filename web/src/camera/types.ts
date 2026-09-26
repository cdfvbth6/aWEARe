// Types of the camera module. The contract with the voice flow (CaptureResult and its failure codes)
// lives in web/src/voice/deps.ts; nothing here produces user-facing text.
import type { CaptureResult } from '../voice/deps';
import type { DeviceIssue } from '../voice/types';

/** 'video': a burst of video frames (fast). 'photo': takePhoto() at full sensor resolution (Chrome, slower). */
export type CaptureSource = 'video' | 'photo';

/** Draws on a frame after scaling, before JPEG encoding (e.g. the stain grid). */
export type Annotate = (ctx: CanvasRenderingContext2D, width: number, height: number) => void;

/** How to take a shot. Defaults: video frames, FRAMES_SENT of them, nothing drawn. */
export interface ShotOptions {
  source?: CaptureSource;
  frames?: number;
  annotate?: Annotate;
  /** Base64 characters the shot's frames may take together. Default MAX_UPLOAD_B64_CHARS. */
  maxB64Chars?: number;
}

/** The frames of one shot and what the dev page shows about them. */
export interface Shot {
  /** JPEGs as base64, without the "data:" prefix, sharpest first: the first one sets the zones. */
  framesB64: string[];
  /** Size of every frame: they all come from the same stream. */
  width: number;
  height: number;
  /** Mean luminance (0 to 255) just before the shot. */
  brightness: number;
  /** Where the pixels came from; 'photo' falls back to 'video' when unavailable. */
  source: CaptureSource;
  /** Sharpness score of every frame in the burst (1 = sharpest everywhere). */
  scores: number[];
  /** Burst indices of the frames sent, in the order sent. */
  chosen: number[];
}

/** A shot with its stats, or one of the voice flow's failures. capture() reduces it to CaptureResult. */
export type ShotResult = { ok: true; shot: Shot } | Extract<CaptureResult, { ok: false }>;

/**
 * Guided scan: what to fix first, in priority order. 'settling': camera warming up or exposure still
 * adjusting, brief and not spoken; then 'dark' (still too dark after exposure settled), 'tilted' (phone not
 * parallel to the surface), 'shaky' (phone moving).
 */
export type GuidanceIssue = 'settling' | DeviceIssue;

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
