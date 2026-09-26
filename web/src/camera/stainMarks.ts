// Our stain detector on the analysis photos too: before they are sent, it looks at the first frame of each side,
// on the phone, and its marks go with them (`stain_marks`). A sure mark only asks the api for a second look at that
// garment, which decides: the detector is often fooled, and misses faint stains. Any failure, or more than
// STAIN_MARKS_MS, means no marks, as before.
import type { AnalyzeRequest, StainMark, Zone } from '../api/client';
import { STAIN_MARKS_MAX, STAIN_MARKS_MS } from './config';
import { ZONE_CELLS } from './hand';
import { cellOf, detectStains, loadStainDetector, type Found } from './stainDetector';

const ZONE_OF_CELL = Object.fromEntries(Object.entries(ZONE_CELLS).map(([zone, cell]) => [cell, zone])) as Record<
  number,
  Zone
>;

/** The detector's stains on one side's first frame, as marks: zone of the 3 by 3 grid and score. */
export function toMarks(found: Found[], side: StainMark['side']): StainMark[] {
  return found.map((f) => ({ side, zone: ZONE_OF_CELL[cellOf(f.rect, 3)], score: Math.round(f.score * 100) / 100 }));
}

/** The request with the phone's stain marks added, most confident first; unchanged when there are none. */
export async function withStainMarks(request: AnalyzeRequest): Promise<AnalyzeRequest> {
  const marks = await Promise.race([
    mark(request),
    new Promise<StainMark[]>((resolve) => setTimeout(() => resolve([]), STAIN_MARKS_MS)),
  ]);
  return marks.length ? { ...request, stain_marks: marks } : request;
}

async function mark(request: AnalyzeRequest): Promise<StainMark[]> {
  try {
    const detector = await loadStainDetector();
    if (!detector) return [];
    const sides: [StainMark['side'], string | undefined][] = [
      ['front', request.images_b64[0]],
      ['back', request.back_images_b64?.[0]],
    ];
    const marks: StainMark[] = [];
    for (const [side, frame] of sides) {
      if (frame) marks.push(...toMarks(detectStains(detector, await photo(frame)), side));
    }
    return marks.sort((a, b) => b.score - a.score).slice(0, STAIN_MARKS_MAX);
  } catch {
    return [];
  }
}

function photo(jpegB64: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = `data:image/jpeg;base64,${jpegB64}`;
  return image.decode().then(() => image);
}
