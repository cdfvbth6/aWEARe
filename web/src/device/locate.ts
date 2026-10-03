// Stain pointing's first step on the phone: the close-up, taken without the grid, searched for the mark unlike the
// fabric that stands out the most, answered as the api answers it: the cell of the STAIN_GRID grid it lies in.
// No kind and no tip: the device cannot tell coffee from oil, and says nothing rather than guess.
import type { StainSpot } from '../api/client';
import { STAIN_GRID } from '../camera/config';
import { CLOSEUP_EDGE, CLOSEUP_STAIN_MAX_SHARE, STAIN_MIN_SHARE } from './config';
import { findDefects } from './defects';
import { decodeJpeg, labImage, type Pixels } from './pixels';

/** The frame's outer band is left out: the lens darkens it, and the phone's shadow often starts there. */
const EDGE_SHARE = 0.03;

export function locateIn(image: Pixels): StainSpot {
  const { width: w, height: h } = image;
  const margin = Math.round(EDGE_SHARE * Math.min(w, h));
  const box = { x0: margin, y0: margin, x1: w - margin, y1: h - margin };
  // No surface on a close-up: the whole frame is the garment.
  const { stains } = findDefects(labImage(image), w, { box, inside: () => true }, { colors: [], threshold: 0 }, [
    STAIN_MIN_SHARE,
    CLOSEUP_STAIN_MAX_SHARE,
  ]);
  // The strongest mark, not the biggest: a faint wide one is more likely the phone's shadow.
  const [stain] = [...stains].sort((a, b) => b.contrast - a.contrast);
  if (!stain) return { cell: null, kind: null, cleaning_tip: null };
  const cellOf = (centre: number, size: number) => Math.min(STAIN_GRID - 1, Math.floor((STAIN_GRID * centre) / size));
  const col = cellOf((stain.box.x0 + stain.box.x1) / 2, w);
  const row = cellOf((stain.box.y0 + stain.box.y1) / 2, h);
  return { cell: row * STAIN_GRID + col + 1, kind: null, cleaning_tip: null };
}

/** camera/stain.ts's `locate`, on the phone. */
export const locate = async (closeupB64: string): Promise<StainSpot> => locateIn(await decodeJpeg(closeupB64, CLOSEUP_EDGE));
