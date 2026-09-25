import type { LiveView } from '../api/client';
import type { CaptureHint } from '../voice/types';
import { HINT_INTERVAL_MS, HINT_REPEAT_MS } from './config';
import type { GuidanceIssue } from './types';

/** The last hint spoken and when (performance.now()). */
export type LastHint = { key: string; at: number } | null;

/** Two hints with the same key say the same thing. */
export function hintKey(hint: CaptureHint): string {
  switch (hint.kind) {
    case 'fix':
    case 'frame':
      return `${hint.kind}:${hint.issue}`;
    case 'count':
      return `count:${hint.garments}`;
    case 'recording':
      return hint.kind;
  }
}

/**
 * What to say now, most useful first: a fix the phone's own checks ask for, then a framing problem the live
 * view sees, then the live garment count when it differs from the one last spoken. Nothing while the camera
 * settles: its picture is not worth judging yet.
 */
export function pickHint(issue: GuidanceIssue | null, view: LiveView | null, spokenCount: number | null): CaptureHint | null {
  if (issue === 'settling') return null;
  if (issue) return { kind: 'fix', issue };
  if (!view) return null;
  const [frameIssue] = view.frame_issues;
  if (frameIssue) return { kind: 'frame', issue: frameIssue };
  if (view.garment_count !== spokenCount) return { kind: 'count', garments: view.garment_count };
  return null;
}

/** Never two hints within HINT_INTERVAL_MS, and the same one again only after HINT_REPEAT_MS. */
export function shouldSpeak(last: LastHint, hint: CaptureHint, now: number): boolean {
  if (!last) return true;
  const since = now - last.at;
  return since >= HINT_INTERVAL_MS && (hintKey(hint) !== last.key || since >= HINT_REPEAT_MS);
}
