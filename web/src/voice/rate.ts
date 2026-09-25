// Speech rate: the default and the steps "πιο αργά" / "πιο γρήγορα" move between.

/** Screen reader users usually listen faster than 1.0. */
export const DEFAULT_RATE = 1.1;
export const MIN_RATE = 0.7;
export const MAX_RATE = 1.7;
export const RATE_STEP = 0.2;

/** The next rate one step slower (-1) or faster (+1), or null at the limit. */
export function stepRate(rate: number, direction: 1 | -1): number | null {
  const next = Math.round((rate + direction * RATE_STEP) * 100) / 100; // no float drift after many steps
  return next < MIN_RATE || next > MAX_RATE ? null : next;
}
