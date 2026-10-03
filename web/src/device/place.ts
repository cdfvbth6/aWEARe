// Where each garment lies, from its box: its zone (the cell of a 3 by 3 grid where its top is), its order from the
// left, which edges cut it off, and its id, numbered as the api numbers them (api/models.py `assign_ids`).
import type { FrameIssue, Zone } from '../api/client';
import type { Box } from './pixels';
import type { Region } from './segment';

const ZONES: Zone[][] = [
  ['top-left', 'top-center', 'top-right'],
  ['mid-left', 'center', 'mid-right'],
  ['bottom-left', 'bottom-center', 'bottom-right'],
];
/** Row by row, as the api reads them. */
export const ZONE_ORDER: Zone[] = ZONES.flat();

const third = (value: number, size: number) => Math.min(2, Math.max(0, Math.floor((3 * value) / size)));

/** The zone of a garment's top: its centre across, a quarter of the way down its box. */
export function zoneOf(box: Box, width: number, height: number): Zone {
  const x = (box.x0 + box.x1) / 2;
  const y = box.y0 + (box.y1 - box.y0) / 4;
  return ZONES[third(y, height)][third(x, width)];
}

/** 1 for the garment furthest to the left, by the centre of its box. */
export function fromLeft(boxes: Box[]): number[] {
  const centre = (b: Box) => (b.x0 + b.x1) / 2;
  const order = boxes.map((_, i) => i).sort((a, b) => centre(boxes[a]) - centre(boxes[b]));
  const ranks = new Array<number>(boxes.length);
  order.forEach((index, rank) => (ranks[index] = rank + 1));
  return ranks;
}

/** The edges a garment is cut off at, as the api says them: a garment touching the frame's edge. */
export function cutOff(regions: Region[]): FrameIssue[] {
  const issues = new Set<FrameIssue>();
  for (const { touches } of regions) {
    if (touches.left) issues.add('cut_off_left');
    if (touches.right) issues.add('cut_off_right');
    if (touches.top) issues.add('cut_off_top');
    if (touches.bottom) issues.add('cut_off_bottom');
  }
  return [...issues];
}

/** Ids g1..gn in reading order: zone row by row, then kind, as the api's `assign_ids` (no live names here). */
export function numbered<T extends { zone: Zone; category: string }>(garments: T[]): (T & { id: string })[] {
  return [...garments]
    .sort((a, b) => ZONE_ORDER.indexOf(a.zone) - ZONE_ORDER.indexOf(b.zone) || (a.category < b.category ? -1 : a.category > b.category ? 1 : 0))
    .map((garment, i) => ({ ...garment, id: `g${i + 1}` }));
}
