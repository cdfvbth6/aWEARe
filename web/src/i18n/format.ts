import type { Garment, Zone } from '../api/client';

export type Side = 'left' | 'center' | 'right';

/** The column of the 3 by 3 grid a zone is in. */
export const sideOf = (zone: Zone): Side => (zone.endsWith('left') ? 'left' : zone.endsWith('right') ? 'right' : 'center');

/**
 * With at most three garments in a row (the demo's stage), the side alone tells where one lies: "αριστερά". Only
 * when another garment laid out shares its side does the full zone ("πάνω αριστερά") tell them apart.
 */
export const aloneOnItsSide = (item: Garment, laidOut: readonly Garment[]): boolean =>
  laidOut.filter((g) => g.id !== item.id && sideOf(g.zone) === sideOf(item.zone)).length === 0;

/** "a", "a and b", "a, b and c" */
export function joinList(parts: string[], and: string): string {
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} ${and} ${parts[parts.length - 1]}`;
}

export function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase() + text.slice(1);
}

