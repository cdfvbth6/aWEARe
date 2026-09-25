// Video capture for the voice flow: live spoken guidance while the user films, then the sharpest frames.
import type { LiveView, SeenGarment } from '../api/client';
import type { Lang } from '../i18n';
import type { CaptureOptions, CaptureResult } from '../voice/deps';
import { startCamera, type Camera } from './camera';
import { hintKey, pickHint, shouldSpeak, type LastHint } from './hints';
import { grabLiveFrame, startLive } from './live';
import { numberView, pickScanFrames, type ScanFrame } from './memory';
import { scanOnce } from './scan';

/** Sends one live frame with the garments remembered so far, and resolves with what the fast model sees. */
export type LookWithMemory = (frameB64: string, seen: SeenGarment[], lang: Lang) => Promise<LiveView>;

/**
 * VoiceDeps.capture: films with live spoken guidance, takes the frames once the view is good (or after
 * SCAN_TIMEOUT_MS), and turns the camera off again. Aborting the signal turns it off at once.
 * With `look`, a fast model also watches the video: it names each garment as it comes into view (numbered
 * after `seen`, remembered even when it leaves the frame) and what is cut off, and the shot waits for a clean
 * frame. The scan frames that show garments the shot misses go with it. Without `look` (or when it fails), the
 * phone's checks decide.
 */
export async function capture(options: CaptureOptions, look?: LookWithMemory): Promise<CaptureResult> {
  if (options.signal.aborted) return { ok: false, reason: 'error' };
  const opened = await startCamera(document.createElement('video'));
  if (!opened.ok) return opened;
  try {
    if (options.signal.aborted) return { ok: false, reason: 'error' }; // aborted while the camera was opening
    return await guidedShot(opened.camera, options, look);
  } finally {
    opened.camera.stop();
  }
}

async function guidedShot(
  camera: Camera,
  { onHint, signal, seen, lang }: CaptureOptions,
  look: LookWithMemory | undefined,
): Promise<CaptureResult> {
  const memory = [...seen];
  const scanFrames: ScanFrame[] = [];
  let inView: number[] = [];

  function onView(view: LiveView, frameB64: string) {
    const { numbers, fresh } = numberView(view, memory);
    inView = numbers;
    if (fresh.length === 0) return;
    memory.push(...fresh);
    scanFrames.push({ frameB64, numbers });
    onHint({ kind: 'garments', garments: fresh }); // never rate limited: the flow remembers them too
  }

  const live = look ? startLive(() => grabLiveFrame(camera.video), (frame) => look(frame, memory, lang), onView) : null;
  let last: LastHint = null;
  let emptySpoken = false;
  try {
    const result = await scanOnce(
      camera,
      {
        onState({ issue }) {
          const now = performance.now();
          const hint = pickHint(issue, live?.view() ?? null, emptySpoken);
          if (!hint || !shouldSpeak(last, hintKey(hint), now)) return;
          last = { key: hintKey(hint), at: now };
          if (hint.kind === 'empty') emptySpoken = true;
          onHint(hint);
        },
        onShutter: () => onHint({ kind: 'recording' }),
      },
      { canShoot: live ? () => live.clear() : undefined },
      signal,
    );
    if (!result.ok) return result;
    return { ok: true, framesB64: result.shot.framesB64, scanB64: pickScanFrames(scanFrames, inView) };
  } finally {
    live?.stop();
  }
}
