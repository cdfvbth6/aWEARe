// Video capture for the voice flow: live spoken guidance while the user films, then the sharpest frames.
import type { CaptureOptions, CaptureResult } from '../voice/deps';
import { startCamera, type Camera } from './camera';
import { SCAN_TIMEOUT_MS } from './config';
import { nextHint, type LastHint } from './hints';
import { startScan } from './scan';
import type { ShotResult } from './types';

/**
 * VoiceDeps.capture: films with live spoken guidance, takes the frames once the view is good (or after
 * SCAN_TIMEOUT_MS), and turns the camera off again. Aborting the signal turns it off at once.
 */
export async function capture({ onHint, signal }: CaptureOptions): Promise<CaptureResult> {
  if (signal.aborted) return { ok: false, reason: 'error' };
  const opened = await startCamera(document.createElement('video'));
  if (!opened.ok) return opened;
  try {
    if (signal.aborted) return { ok: false, reason: 'error' }; // aborted while the camera was opening
    const result = await guidedShot(opened.camera, onHint, signal);
    return result.ok ? { ok: true, framesB64: result.shot.framesB64 } : result;
  } finally {
    opened.camera.stop();
  }
}

function guidedShot(camera: Camera, onHint: CaptureOptions['onHint'], signal: AbortSignal): Promise<ShotResult> {
  return new Promise((resolve) => {
    let last: LastHint = null;
    const scan = startScan(camera, {
      onState({ issue }) {
        const now = performance.now();
        const hint = nextHint(last, issue, now);
        if (!hint) return;
        last = { hint, at: now };
        onHint(hint);
      },
      onShutter: () => onHint('recording'),
      onCaptured: (shot) => finish({ ok: true, shot }),
    });
    // Nobody can fix a view they cannot see forever: shoot anyway, and analyze reports what is wrong.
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
