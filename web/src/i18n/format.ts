import type { Garment, Weather, Zone } from '../api/client';

export type Side = 'left' | 'center' | 'right';

/** The column of the 3 by 3 grid a zone is in. */
export const sideOf = (zone: Zone): Side => (zone.endsWith('left') ? 'left' : zone.endsWith('right') ? 'right' : 'center');

/** Which photo a garment was in: 1 when there was only one. */
export const photoOf = (garment: Garment): number => garment.photo ?? 1;

/** Garments from more than one photo: each place then names its photo too ("αριστερά της πρώτης φωτογραφίας"). */
export const manyPhotos = (laidOut: readonly Garment[]): boolean => new Set(laidOut.map(photoOf)).size > 1;

const COLUMN: Record<Side, number> = { left: 0, center: 1, right: 2 };
const column = (g: Garment) => COLUMN[sideOf(g.zone)];

/**
 * Where a garment lies among the others of its photo: only left and right (the owner's choice: never "πάνω" or
 * "κάτω", which a longer garment hanging beside a shorter one used to get). By its order from the left (the
 * model's `from_left`): the first "αριστερά", the last "δεξιά", any between "στο κέντρο". A garment alone in its
 * photo, or without that order from the model, by its column.
 */
export function sideAmong(item: Garment, laidOut: readonly Garment[]): Side {
  const photo = [item, ...laidOut.filter((g) => g.id !== item.id && photoOf(g) === photoOf(item))];
  if (photo.length === 1 || photo.some((g) => g.from_left == null)) return sideOf(item.zone);
  const order = [...photo].sort((a, b) => (a.from_left ?? 0) - (b.from_left ?? 0) || column(a) - column(b));
  const i = order.indexOf(item);
  return i === 0 ? 'left' : i === order.length - 1 ? 'right' : 'center';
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

