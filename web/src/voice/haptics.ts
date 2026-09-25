// Vibration next to the earcons. Android Chrome only: feature-detected, silent everywhere else.
import type { Earcon } from './types';

/** No pattern for 'working': it ticks every 1.5 s while waiting, and a phone buzzing that often is noise. */
const PATTERNS: Partial<Record<Earcon, number[]>> = {
  listening: [30],
  done: [40, 60, 40],
  error: [200],
};

export function vibrate(name: Earcon): void {
  const pattern = PATTERNS[name];
  if (pattern && typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(pattern);
}
