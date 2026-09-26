// Stain pointing (Roadmap Step 2, priority). The phone is held a hand's width above the stained garment, and
// one camera session does it all, so the frame the stain was found on is the frame the fingertip is guided on:
// 1. the guided scan waits for a steady, well lit view and takes one sharp close-up with a numbered grid on
//    it; our own detector (stainDetector.ts) looks first, on the device, and a stain it is sure of is guided to
//    directly; otherwise the model answers the grid cell with the stain (a code, never coordinates), its kind
//    and a tip, and a detection in or next to that cell makes the target finer;
// 2. MediaPipe follows the fingertip to that cell, with directions and a quickening beep, on the device;
// 3. found: the caller speaks the tip. The motion sensors watch that the phone stays where it was.
import type { StainSpot } from '../api/client';
import type { StainOptions } from '../voice/deps';
import type { StainOutcome } from '../voice/types';
import { startCamera } from './camera';
import { CLOSEUP_MAX_B64_CHARS, STAIN_ALONE_SCORE, STAIN_MOVED_REPEAT_MS, STAIN_MOVED_TILT_DEG } from './config';
import { cellRect, drawGrid, type Rect } from './grid';
import { followFingertip, loadLandmarker } from './hand';
import { shouldSpeak, type LastHint } from './hints';
import { startMotion } from './motion';
import { cellOf, detectStains, loadStainDetector, nearCell, widen } from './stainDetector';
import { scanOnce } from './scan';

/** Sends the close-up (JPEG base64 with the grid drawn on it) and resolves with where the stain is. */
export type Locate = (closeupB64: string) => Promise<StainSpot>;

/** VoiceDeps.pointStain, with the api call supplied by App.tsx. Rejects only if the api call fails. */
export async function pointStain(
  locate: Locate,
  { onFix, onLocating, onLocated, onHint, onBeep, signal }: StainOptions,
): Promise<StainOutcome> {
  const landmarker = loadLandmarker(); // loads while the close-up is framed and located
  landmarker.catch(() => {}); // awaited below; a failure there is the one that counts
  const detector = loadStainDetector(); // null without a model file: then only the model is asked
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
    // The video still shows the close-up, without the grid: our detector first, then the model.
    const own = await detector;
    const found = own ? detectStains(own, camera.video) : [];
    const sure = found[0] && found[0].score >= STAIN_ALONE_SCORE ? found[0] : undefined;
    let target: Rect;
    let spot: StainSpot;
    if (sure) {
      target = widen(sure.rect); // the stain itself, finer than a grid cell; no kind or tip without the model
      spot = { cell: cellOf(sure.rect), kind: null, cleaning_tip: null };
    } else {
      spot = await locate(shot.shot.framesB64[0]);
      if (signal.aborted) return 'aborted';
      if (spot.cell === null) return 'not_found'; // the model sees no stain: a less sure detection is not enough
      const agreed = nearCell(found, spot.cell);
      target = agreed ? widen(agreed.rect) : cellRect(spot.cell);
    }
    onLocated(spot);

    let lastMoved = -Infinity;
    return await followFingertip(camera.video, await landmarker, target, {
      onHint,
      onBeep,
      signal,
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
    camera.stop();
  }
}
