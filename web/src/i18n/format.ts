import type { Garment, Weather, Zone } from '../api/client';

export type Side = 'left' | 'center' | 'right';

/** The column of the 3 by 3 grid a zone is in. */
export const sideOf = (zone: Zone): Side => (zone.endsWith('left') ? 'left' : zone.endsWith('right') ? 'right' : 'center');

/** Which photo a garment was in: 1 when there was only one. */
export const photoOf = (garment: Garment): number => garment.photo ?? 1;

/** Garments from more than one photo: each place then names its photo too ("αριστερά της πρώτης φωτογραφίας"). */
export const manyPhotos = (laidOut: readonly Garment[]): boolean => new Set(laidOut.map(photoOf)).size > 1;

export type Row = 'top' | 'middle' | 'bottom';

/** The row of the 3 by 3 grid a zone is in. */
export const rowOf = (zone: Zone): Row => (zone.startsWith('top') ? 'top' : zone.startsWith('bottom') ? 'bottom' : 'middle');

export type Spot = { kind: 'side'; side: Side } | { kind: 'row'; row: Row } | { kind: 'zone' };

const COLUMN: Record<Side, number> = { left: 0, center: 1, right: 2 };
const ROW: Record<Row, number> = { top: 0, middle: 1, bottom: 2 };
const column = (g: Garment) => COLUMN[sideOf(g.zone)];

/**
 * Where a garment lies among the others of its photo, in the simplest words, from one to the other rather than by
 * fixed thirds (zones are where a garment's top is: collar, waistband, hanger). Stacked in one column (a top laid
 * above the trousers): the higher "πάνω", the lower "κάτω". Otherwise side by side, by its order from the left
 * (the model's `from_left`, else its column): the first "αριστερά", the last "δεξιά", the middle of three "στο
 * κέντρο". With more than three, its side or row when no other shares it, else the full zone.
 */
export function spotOf(item: Garment, laidOut: readonly Garment[]): Spot {
  const photo = [item, ...laidOut.filter((g) => g.id !== item.id && photoOf(g) === photoOf(item))];
  if (photo.length === 1) return { kind: 'side', side: sideOf(item.zone) };
  if (photo.length > 3) {
    if (!photo.some((g) => g !== item && sideOf(g.zone) === sideOf(item.zone))) return { kind: 'side', side: sideOf(item.zone) };
    if (!photo.some((g) => g !== item && rowOf(g.zone) === rowOf(item.zone))) return { kind: 'row', row: rowOf(item.zone) };
    return { kind: 'zone' };
  }
  const oneColumn = photo.every((g) => sideOf(g.zone) === sideOf(item.zone));
  if (oneColumn && new Set(photo.map((g) => rowOf(g.zone))).size === photo.length) {
    const byRow = [...photo].sort((a, b) => ROW[rowOf(a.zone)] - ROW[rowOf(b.zone)]);
    const i = byRow.indexOf(item);
    return { kind: 'row', row: i === 0 ? 'top' : i === byRow.length - 1 ? 'bottom' : 'middle' };
  }
  const order = [...photo].sort((a, b) => (a.from_left ?? column(a) + 1) - (b.from_left ?? column(b) + 1) || column(a) - column(b));
  const i = order.indexOf(item);
  return { kind: 'side', side: i === 0 ? 'left' : i === order.length - 1 ? 'right' : 'center' };
}

/** Today's weather in a word, by the day's high: said from a file, in the app's voice, with no call. [PROVISIONAL] */
export type WeatherBand = 'hot' | 'warm' | 'mild' | 'cold' | 'freezing';
export const weatherBand = (weather: Weather): WeatherBand =>
  weather.max_c >= 30 ? 'hot' : weather.max_c >= 23 ? 'warm' : weather.max_c >= 16 ? 'mild' : weather.max_c >= 8 ? 'cold' : 'freezing';

/** "a", "a and b", "a, b and c" */
export function joinList(parts: string[], and: string): string {
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} ${and} ${parts[parts.length - 1]}`;
}

export function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase() + text.slice(1);
}

