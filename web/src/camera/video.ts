// Video capture for the voice flow: live spoken guidance while the user films, then the sharpest frames.
import type { CaptureOptions, CaptureResult } from '../voice/deps';
import { startCamera, type Camera } from './camera';
import { SCAN_TIMEOUT_MS } from './config';
import { hintKey, pickHint, shouldSpeak, type LastHint } from './hints';
import { grabLiveFrame, startLive, type Look } from './live';
import { startScan } from './scan';
import type { ShotResult } from './types';

/**
 * VoiceDeps.capture: films with live spoken guidance, takes the frames once the view is good (or after
 * SCAN_TIMEOUT_MS), and turns the camera off again. Aborting the signal turns it off at once.
 * With `look`, a fast model also watches the video: it says how many garments it sees and what is cut
 * off, and the shot waits for a clean frame. Without it (or when it fails), the phone's checks decide.
 */
export async function capture({ onHint, signal }: CaptureOptions, look?: Look): Promise<CaptureResult> {
  if (signal.aborted) return { ok: false, reason: 'error' };
  const opened = await startCamera(document.createElement('video'));
  if (!opened.ok) return opened;
  try {
    if (signal.aborted) return { ok: false, reason: 'error' }; // aborted while the camera was opening
    const result = await guidedShot(opened.camera, onHint, signal, look);
    return result.ok ? { ok: true, framesB64: result.shot.framesB64 } : result;
  } finally {
    opened.camera.stop();
  }
}

function guidedShot(
  camera: Camera,
  onHint: CaptureOptions['onHint'],
  signal: AbortSignal,
  look: Look | undefined,
): Promise<ShotResult> {
  return new Promise((resolve) => {
    const live = look ? startLive(() => grabLiveFrame(camera.video), look) : null;
    let last: LastHint = null;
    let spokenCount: number | null = null;
    const scan = startScan(
      camera,
      {
        onState({ issue }) {
          const now = performance.now();
          const hint = pickHint(issue, live?.view() ?? null, spokenCount);
          if (!hint || !shouldSpeak(last, hintKey(hint), now)) return;
          last = { key: hintKey(hint), at: now };
          if (hint.kind === 'count') spokenCount = hint.garments;
          onHint(hint);
        },
        onShutter: () => onHint({ kind: 'recording' }),
        onCaptured: (shot) => finish({ ok: true, shot }),
      },
      { canShoot: live ? () => live.clear() : undefined },
    );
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
      live?.stop();
      scan.stop();
      resolve(result);
    }
  });
}
