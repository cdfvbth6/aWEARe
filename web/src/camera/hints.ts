import type { CaptureHint } from '../voice/types';
import { HINT_INTERVAL_MS, HINT_REPEAT_MS } from './config';
import type { GuidanceIssue } from './types';

/** The last hint spoken and when (performance.now()). */
export type LastHint = { hint: CaptureHint; at: number } | null;

/**
 * The hint to speak for this guidance check, or null to stay quiet: nothing while the camera settles or
 * the view is good, never two hints within HINT_INTERVAL_MS, and the same one again only after HINT_REPEAT_MS.
 */
export function nextHint(last: LastHint, issue: GuidanceIssue | null, now: number): CaptureHint | null {
  if (issue === null || issue === 'settling') return null;
  if (last) {
    const since = now - last.at;
    if (since < HINT_INTERVAL_MS || (issue === last.hint && since < HINT_REPEAT_MS)) return null;
  }
  return issue;
}
