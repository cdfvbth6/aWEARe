// What the voice flow needs from the other areas. App.tsx wires the real implementations:
// capture → B (src/camera), analyze/recommend → D (src/api).
import type {
  AnalyzeRequest,
  CareLabel,
  CareLabelRequest,
  CarePlan,
  CareRequest,
  Garment,
  Inventory,
  Recommendation,
  RecommendRequest,
  SeenGarment,
  StainSpot,
  Zone,
} from '../api/client';
import type { ShareResult } from '../call/call';
import type { Lang } from '../i18n';
import type { Access, CaptureFailure, CaptureHint, DeviceIssue, GuideHint, StainOutcome } from './types';

/**
 * Frames of the same view from the live video, sharpest first: it sets the zones. JPEG base64, no prefix.
 * `scanB64`: live frames showing garments the shot misses (the filmed capture only).
 */
export type CaptureResult = { ok: true; framesB64: string[]; scanB64?: string[] } | { ok: false; reason: CaptureFailure };

export type CaptureOptions = {
  /** Live guidance while filming, already rate limited by the camera. */
  onHint(hint: CaptureHint): void;
  /** Aborted when the flow leaves the capture (e.g. "τέλος"): the camera turns off at once. */
  signal: AbortSignal;
  /** The session's scan memory so far: new garments are numbered after it. */
  seen: SeenGarment[];
  lang: Lang;
};

export type CloseUpOptions = {
  /** Aborted when the flow leaves the close-up: the camera turns off at once. */
  signal: AbortSignal;
};

/** The garment to guide the hand to: where the analysis saw it, and its number for the live view to find it. */
export type GuideTarget = { zone: Zone; number: number };

export type GuideOptions = {
  /** Which way to move the hand, already rate limited; 'found' is the last one. */
  onHint(hint: GuideHint): void;
  /** Aborted when the flow moves on (next item, "τέλος"): the camera turns off at once. */
  signal: AbortSignal;
  /** The session's garments by number, for the live view to tell which one is which. */
  seen: SeenGarment[];
  lang: Lang;
};

export type StainOptions = {
  /** Framing the close-up: what to fix on the phone, rate limited. */
  onFix(issue: DeviceIssue): void;
  /** The close-up is taken and the model is looking for the stain (a few seconds). */
  onLocating(): void;
  /** Found on the close-up: pointing starts. */
  onLocated(spot: StainSpot): void;
  /** Which way to move the fingertip, or 'moved' when the phone left the spot where the stain was found. */
  onHint(hint: GuideHint | 'moved'): void;
  /** Proximity beep, quicker as the fingertip nears the stain. */
  onBeep(): void;
  signal: AbortSignal;
  /**
   * The demo (`STAIN_ONCE`): the camera goes on showing after the attempt, whatever came of it, until the flow leaves
   * the stain (the signal aborts) and `STAIN_LINGER_MS` more, so the image plays while the hand is sent left and the
   * stain is said found.
   */
  keepOpen?: boolean;
};

export type VoiceDeps = {
  /** Gemini's voice for one utterance (`/api/speak`); without it, the browser's voice. */
  voice?(text: string, lang: Lang): Promise<Blob>;
  /** Reports the camera and microphone permission now and on every change; returns an unsubscribe. */
  watchAccess(onChange: (access: Exclude<Access, 'unknown'>) => void): () => void;
  /** Makes the browser ask for camera and microphone at once; false only when the user refused. */
  requestAccess(): Promise<boolean>;
  capture(options: CaptureOptions): Promise<CaptureResult>;
  /** Care label: close-up frames, no guidance. */
  captureCloseUp(options: CloseUpOptions): Promise<CaptureResult>;

  /** Guides the user's hand to the garment with the rear camera, on the device. Rejects if it cannot start. */
  guide(target: GuideTarget, options: GuideOptions): Promise<void>;
  /** Close-up, stain located on a grid, then the fingertip guided to it, on one camera session. */
  pointStain(garment: Garment, lang: Lang, options: StainOptions): Promise<StainOutcome>;
  /** Sends a new video call link through the phone's share menu. Must start inside the tap. */
  shareCall(message: string): Promise<ShareResult>;
  /** Opens the shared call in place of the app. */
  joinCall(): void;
  analyze(request: AnalyzeRequest): Promise<Inventory>;
  recommend(request: RecommendRequest): Promise<Recommendation>;
  readLabel(request: CareLabelRequest): Promise<CareLabel>;
  /** How to wash the clothes seen, with machine loads built by code. */
  care(request: CareRequest): Promise<CarePlan>;
};
