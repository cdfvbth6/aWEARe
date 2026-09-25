// What the voice flow needs from the other areas. App.tsx wires the real implementations:
// capture → B (src/camera), analyze/recommend → D (src/api).
import type {
  AnalyzeRequest,
  CareLabel,
  CareLabelRequest,
  Inventory,
  Recommendation,
  RecommendRequest,
} from '../api/client';
import type { Access, CaptureFailure, CaptureHint } from './types';

/** Frames of the same view from the live video, sharpest first: it sets the zones. JPEG base64, no prefix. */
export type CaptureResult = { ok: true; framesB64: string[] } | { ok: false; reason: CaptureFailure };

export type CaptureOptions = {
  /** Live guidance while filming, already rate limited by the camera. */
  onHint(hint: CaptureHint): void;
  /** Aborted when the flow leaves the capture (e.g. "τέλος"): the camera turns off at once. */
  signal: AbortSignal;
};

export type CloseUpOptions = {
  /** Aborted when the flow leaves the close-up: the camera turns off at once. */
  signal: AbortSignal;
};

export type VoiceDeps = {
  /** Reports the camera and microphone permission now and on every change; returns an unsubscribe. */
  watchAccess(onChange: (access: Exclude<Access, 'unknown'>) => void): () => void;
  /** Makes the browser ask for camera and microphone at once; false only when the user refused. */
  requestAccess(): Promise<boolean>;
  capture(options: CaptureOptions): Promise<CaptureResult>;
  /** Care label: close-up frames, no guidance. */
  captureCloseUp(options: CloseUpOptions): Promise<CaptureResult>;
  analyze(request: AnalyzeRequest): Promise<Inventory>;
  recommend(request: RecommendRequest): Promise<Recommendation>;
  readLabel(request: CareLabelRequest): Promise<CareLabel>;
};
