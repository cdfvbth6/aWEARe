// Live view while the user films: a small frame goes to /api/live every LIVE_INTERVAL_MS, and the answer
// (the garments it sees, framing problems) guides the user and holds the shot back until the frame is clean.
// Each frame is handed to `onView` with its answer and dropped here; the scan memory may keep a few for the
// analysis (`memory.ts`).
import type { LiveView } from '../api/client';
import { LIVE_INTERVAL_MS, LIVE_JPEG_QUALITY, LIVE_LONG_EDGE, LIVE_MAX_AGE_MS, LIVE_MAX_FAILURES } from './config';
import { encodeJpeg } from './jpeg';

/** Sends one live frame (JPEG base64) and resolves with what the fast model sees. */
export type Look = (frameB64: string) => Promise<LiveView>;

export interface LiveWatcher {
  /** What the last fresh answer saw, or null when there is none. */
  view(): LiveView | null;
  /**
   * True when the shot may go: a fresh view sees garments, none cut off at an edge (other problems are said but
   * do not hold the shot back: the fast model reports them too often), or the live view is off after
   * LIVE_MAX_FAILURES failures in a row, so a broken network never blocks the capture.
   */
  clear(): boolean;
  stop(): void;
}

/** `grab` returns the current frame as JPEG base64, or null when there is no frame yet. */
export function startLive(
  grab: () => Promise<string | null>,
  look: Look,
  onView?: (view: LiveView, frameB64: string) => void,
): LiveWatcher {
  let latest: { view: LiveView; at: number } | null = null;
  let failures = 0;
  let busy = false;
  let stopped = false;

  async function tick(): Promise<void> {
    if (busy || stopped) return;
    busy = true;
    const at = performance.now(); // the view describes the frame from now, not from when the answer came
    try {
      const frame = await grab();
      if (frame === null || stopped) return;
      const view = await look(frame);
      if (stopped) return;
      latest = { view, at };
      failures = 0;
      onView?.(view, frame);
    } catch {
      failures++;
    } finally {
      busy = false;
    }
  }

  const timer = setInterval(() => void tick(), LIVE_INTERVAL_MS);

  function view(): LiveView | null {
    return latest && performance.now() - latest.at < LIVE_MAX_AGE_MS ? latest.view : null;
  }

  return {
    view,
    clear() {
      if (failures >= LIVE_MAX_FAILURES) return true;
      const current = view();
      return current !== null && current.garment_count > 0 && !current.frame_issues.some((i) => i.startsWith('cut_off'));
    },
    stop() {
      stopped = true;
      clearInterval(timer);
    },
  };
}

/** The video's current frame, small, as JPEG base64; null before the first frame arrives. */
export async function grabLiveFrame(video: HTMLVideoElement): Promise<string | null> {
  if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return null;
  const frame = await createImageBitmap(video);
  try {
    return (await encodeJpeg(frame, LIVE_LONG_EDGE, LIVE_JPEG_QUALITY)).b64;
  } finally {
    frame.close();
  }
}
