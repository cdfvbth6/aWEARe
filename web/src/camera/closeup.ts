// Close-up for the care label: no guided scan (tilt and framing mean nothing a palm away from a label),
// just the light check and the sharpest frames, from full-resolution photos where the browser offers them
// because the symbols are small.
import type { CloseUpOptions, CaptureResult } from '../voice/deps';
import { startCamera } from './camera';
import { captureBest } from './capture';

/** VoiceDeps.captureCloseUp: opens the camera, takes the close-up frames and turns the camera off again. */
export async function captureCloseUp({ signal }: CloseUpOptions): Promise<CaptureResult> {
  if (signal.aborted) return { ok: false, reason: 'error' };
  const opened = await startCamera(document.createElement('video'));
  if (!opened.ok) return opened;
  try {
    if (signal.aborted) return { ok: false, reason: 'error' }; // aborted while the camera was opening
    const result = await captureBest(opened.camera, { source: 'photo' });
    return result.ok ? { ok: true, framesB64: result.shot.framesB64 } : result;
  } finally {
    opened.camera.stop();
  }
}
