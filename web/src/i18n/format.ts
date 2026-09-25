import type { Category, Garment } from '../api/client';

/** Counts per category, in the order each category first appears. */
export function groupByCategory(items: Garment[]): { category: Category; count: number }[] {
  const counts = new Map<Category, number>();
  for (const item of items) counts.set(item.category, (counts.get(item.category) ?? 0) + 1);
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

/** A price as the TTS reads it best: whole euros as they are, cents with the language's decimal mark. */
export function euros(price: number, decimalMark: string): string {
  return Number.isInteger(price) ? String(price) : price.toFixed(2).replace('.', decimalMark);
}
