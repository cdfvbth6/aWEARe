// The live view on the phone, for the guided filming: where the garments lie in the frame and which edge cuts one
// off, from the segmentation alone (quick enough for every live frame; no model). What a garment is waits for the
// analysis, as in the API version, where the garments are said only after it.
import type { LiveView, SeenGarment } from '../api/client';
import type { Lang } from '../i18n';
import { colorText } from '../i18n/vision';
import { kmeans, nameColor, type Lab } from './color';
import { SEGMENT_EDGE } from './config';
import { cutOff, fromLeft, zoneOf } from './place';
import { decodeJpeg, downscale, labImage, type Pixels } from './pixels';
import { segment } from './segment';

/**
 * What the live view sees in one frame. A garment keeps the number of the one at its place from the left among
 * those already remembered (`seen`), so the scan memory holds as many garments as the fullest frame showed.
 */
export function lookAt(frame: Pixels, seen: SeenGarment[], lang: Lang): LiveView {
  const small = downscale(frame, SEGMENT_EDGE);
  const seg = segment(small);
  const lab = labImage(small);
  const order = fromLeft(seg.regions.map((region) => region.box));
  const garments = seg.regions.map((region, index) => {
    const points: Lab[] = [];
    for (let i = 0; i < seg.labels.length; i++) {
      if (seg.labels[i] === index + 1) points.push([lab[i * 3], lab[i * 3 + 1], lab[i * 3 + 2]]);
    }
    const [main] = kmeans(points, 2);
    return {
      category: 'other' as const,
      name: null,
      color: colorText(nameColor(main.center).key, 'other', lang),
      zone: zoneOf(region.box, seg.width, seg.height),
      seen_as: order[index] <= seen.length ? seen[order[index] - 1].number : null,
    };
  });
  return { garments, frame_issues: cutOff(seg.regions), garment_count: garments.length };
}

/** camera/video.ts's `look`, on the phone. */
export const look = async (frameB64: string, seen: SeenGarment[], lang: Lang): Promise<LiveView> =>
  lookAt(await decodeJpeg(frameB64, SEGMENT_EDGE), seen, lang);
