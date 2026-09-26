// Scan memory: while the user films, every garment the live view sees is numbered once, in the order it came
// into view, and remembered for the session even after it leaves the frame. These are the numbers the user hears
// ("ρούχο τρία") and the analysis keeps (`seen` in /api/analyze). Only category and colour words are kept; the
// few scan frames go with the analysis and are dropped with the capture.
import type { LiveView, SeenGarment } from '../api/client';
import { MAX_SEEN, SCAN_FRAME_MAX_B64_CHARS, SCAN_FRAMES_SENT } from './config';

/** A live frame where garments came into view, with the numbers of all the garments it shows. */
export type ScanFrame = { frameB64: string; numbers: number[] };

/**
 * The view's garments by number: a remembered one keeps its number, a new one gets the next free number (at
 * most MAX_SEEN). `fresh` are the new ones, to name and remember.
 */
export function numberView(view: LiveView, memory: SeenGarment[]): { numbers: number[]; fresh: SeenGarment[] } {
  const known = new Set(memory.map((g) => g.number));
  const fresh: SeenGarment[] = [];
  const numbers: number[] = [];
  for (const garment of view.garments) {
    if (garment.seen_as != null && known.has(garment.seen_as)) {
      numbers.push(garment.seen_as);
      continue;
    }
    const number = memory.length + fresh.length + 1;
    if (number > MAX_SEEN) continue;
    fresh.push({ number, category: garment.category, name: garment.name, color: garment.color });
    numbers.push(number);
  }
  return { numbers, fresh };
}

/**
 * Up to SCAN_FRAMES_SENT scan frames that together show the most garments the shot itself does not (`inShot`),
 * picked greedily; none when the shot shows them all. Oversized frames are never sent again.
 */
export function pickScanFrames(frames: ScanFrame[], inShot: number[], max = SCAN_FRAMES_SENT): string[] {
  const covered = new Set(inShot);
  const left = frames.filter((frame) => frame.frameB64.length <= SCAN_FRAME_MAX_B64_CHARS);
  const picked: string[] = [];
  while (picked.length < max) {
    const gain = (frame: ScanFrame) => frame.numbers.filter((n) => !covered.has(n)).length;
    const best = left.reduce<ScanFrame | null>((top, frame) => (gain(frame) > (top ? gain(top) : 0) ? frame : top), null);
    if (!best) break;
    picked.push(best.frameB64);
    best.numbers.forEach((n) => covered.add(n));
    left.splice(left.indexOf(best), 1);
  }
  return picked;
}
