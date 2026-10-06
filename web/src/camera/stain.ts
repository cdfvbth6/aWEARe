// Stain pointing (Roadmap Step 2, priority). The phone is held a hand's width above the stained garment, and
// one camera session does it all, so the frame the stain was found on is the frame the fingertip is guided on:
// 1. the guided scan waits for a steady, well lit view and takes one sharp close-up with a numbered grid on
//    it; the model answers the grid cell with the stain (a code, never coordinates), its kind and a tip;
// 2. MediaPipe follows the hand to a zone around that cell (`stainZone`, bigger than the cell, at the owner's
//    request: a point was too hard to find by touch), with directions and a quickening beep, on the device;
// 3. found: the caller speaks the tip. The motion sensors watch that the phone stays where it was.
import type { StainSpot } from '../api/client';
import type { StainOptions } from '../voice/deps';
import type { StainOutcome } from '../voice/types';
import { startCamera } from './camera';
import {
  CLOSEUP_MAX_B64_CHARS,
  STAIN_GUIDE_TIMEOUT_MS,
  STAIN_LINGER_MS,
  STAIN_MOVED_REPEAT_MS,
  STAIN_MOVED_TILT_DEG,
} from './config';
import { drawGrid, stainZone } from './grid';
import { followFingertip, loadLandmarker } from './hand';
import { shouldSpeak, type LastHint } from './hints';
import { startMotion } from './motion';
import { scanOnce } from './scan';

/** Sends the close-up (JPEG base64 with the grid drawn on it) and resolves with where the stain is. */
export type Locate = (closeupB64: string) => Promise<StainSpot>;

/** The camera of the last stain pointing, still showing (`keepOpen`): turned off at once when the next one opens. */
let lingering: (() => void) | null = null;

/**
 * Keeps a camera showing: `stop` runs `ms` after `signal` aborts (counted from now when it already has), or at once
 * when the next stain pointing opens its camera. Returns that stop.
 */
export function keepShowing(stop: () => void, signal: AbortSignal, ms: number): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const soon = () => {
    timer = setTimeout(now, ms);
  };
  const now = () => {
    clearTimeout(timer);
    signal.removeEventListener('abort', soon);
    if (lingering === now) lingering = null;
    stop();
  };
  lingering = now;
  if (signal.aborted) soon();
  else signal.addEventListener('abort', soon, { once: true });
  return now;
}

/** VoiceDeps.pointStain, with the api call supplied by App.tsx. Rejects only if the api call fails. */
export async function pointStain(
  locate: Locate,
  { onFix, onLocating, onLocated, onHint, onBeep, signal, keepOpen }: StainOptions,
): Promise<StainOutcome> {
  lingering?.(); // the last stain's camera, if still showing, goes off before this one opens
  const landmarker = loadLandmarker(); // loads while the close-up is framed and located
  landmarker.catch(() => {}); // awaited below; a failure there is the one that counts
  if (signal.aborted) return 'aborted';
  const opened = await startCamera(document.createElement('video'));
  if (!opened.ok) return opened.reason;
  const { camera } = opened;
  const motion = startMotion();
  try {
    let lastFix: LastHint = null;
    const shot = await scanOnce(
      camera,
      {
        onState({ issue }) {
          const now = performance.now();
          if (!issue || issue === 'settling' || !shouldSpeak(lastFix, issue, now)) return;
          lastFix = { key: issue, at: now };
          onFix(issue);
        },
      },
      { shot: { frames: 1, annotate: drawGrid, maxB64Chars: CLOSEUP_MAX_B64_CHARS } },
      signal,
    );
    if (signal.aborted) return 'aborted';
    if (!shot.ok) return shot.reason;

    const tiltAtShot = motion.read().tiltDeg;
    onLocating();
    const spot = await locate(shot.shot.framesB64[0]);
    if (signal.aborted) return 'aborted';
    if (spot.cell === null) return 'not_found';
    const target = stainZone(spot.cell);
    onLocated(spot);

    let lastMoved = -Infinity;
    return await followFingertip(camera.video, await landmarker, target, {
      onHint,
      onBeep,
      signal,
      timeoutMs: STAIN_GUIDE_TIMEOUT_MS,
      moved() {
        const tilt = motion.read().tiltDeg;
        return tilt !== null && tiltAtShot !== null && Math.abs(tilt - tiltAtShot) > STAIN_MOVED_TILT_DEG;
      },
      onMoved() {
        const now = performance.now();
        if (now - lastMoved < STAIN_MOVED_REPEAT_MS) return;
        lastMoved = now;
        onHint('moved');
      },
    });
  } finally {
    motion.stop();
    // The demo: the image goes on playing while the flow sends the hand left and says the stain is found.
    if (keepOpen) keepShowing(() => camera.stop(), signal, STAIN_LINGER_MS);
    else camera.stop();
  }
}
