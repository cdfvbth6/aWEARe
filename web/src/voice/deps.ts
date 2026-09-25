// What the voice flow needs from the other areas. App.tsx wires the real implementations:
// capture → B (src/camera), analyze/recommend → D (src/api).
import type { AnalyzeRequest, Inventory, Recommendation, RecommendRequest } from '../api/client';
import type { CaptureFailure } from './types';

export type CaptureResult = { ok: true; imageB64: string } | { ok: false; reason: CaptureFailure };

export type VoiceDeps = {
  capture(): Promise<CaptureResult>;
  analyze(request: AnalyzeRequest): Promise<Inventory>;
  recommend(request: RecommendRequest): Promise<Recommendation>;
};
