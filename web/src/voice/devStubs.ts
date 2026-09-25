// Stand-in until B's camera lands: no photo is taken, the mock api ignores the image anyway.
import type { CaptureResult } from './deps';

export async function stubCapture(): Promise<CaptureResult> {
  await new Promise((resolve) => setTimeout(resolve, 300));
  return { ok: true, imageB64: 'stub' };
}
