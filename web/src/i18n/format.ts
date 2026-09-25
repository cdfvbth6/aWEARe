import type { Garment } from '../voice/types';

export const CATEGORIES = [
  'shirt',
  'tshirt',
  'trousers',
  'jeans',
  'jacket',
  'dress',
  'skirt',
  'shoes',
  'other',
] as const;
export type Category = (typeof CATEGORIES)[number];

export function toCategory(value: string): Category {
  return (CATEGORIES as readonly string[]).includes(value) ? (value as Category) : 'other';
}

/** Counts per category, in the order each category first appears. */
export function groupByCategory(items: Garment[]): { category: Category; count: number }[] {
  const counts = new Map<Category, number>();
  for (const item of items) {
    const category = toCategory(item.category);
    counts.set(category, (counts.get(category) ?? 0) + 1);
  }
  return [...counts].map(([category, count]) => ({ category, count }));
}

/** "a", "a and b", "a, b and c" */
export function joinList(parts: string[], and: string): string {
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} ${and} ${parts[parts.length - 1]}`;
}

export function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase() + text.slice(1);
}
