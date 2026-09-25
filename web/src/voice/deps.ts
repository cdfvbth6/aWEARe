// What the voice flow needs from the other areas. App.tsx wires the real implementations:
// capture → B (src/camera), analyze/recommend → D (src/api).
import type { Lang } from '../i18n';
import type { CaptureFailure, Inventory, Recommendation } from './types';

export type CaptureResult = { ok: true; imageB64: string } | { ok: false; reason: CaptureFailure };

export type VoiceDeps = {
  capture(): Promise<CaptureResult>;
  analyze(imageB64: string, lang: Lang): Promise<Inventory>;
  recommend(request: { occasion: string; inventory: Inventory; lang: Lang }): Promise<Recommendation>;
};
