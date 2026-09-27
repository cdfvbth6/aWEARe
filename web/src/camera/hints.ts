import type { FrameIssue, LiveView } from '../api/client';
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
    case 'garments':
      return `garments:${hint.garments.map((g) => g.number).join(',')}`;
    case 'empty':
    case 'recording':
      return hint.kind;
  }
}

/**
 * What to say now, most useful first: a fix the phone's own checks ask for, then a framing problem the live
 * view sees, then, once, that it sees no garment yet, then which way to move the phone when every garment lies
 * off to one side (`offCenter`). New garments are named apart, as they come into view (`memory.ts`). Nothing
 * while the camera settles: its picture is not worth judging yet.
 */
export function pickHint(issue: GuidanceIssue | null, view: LiveView | null, emptySpoken: boolean): CaptureHint | null {
  if (issue === 'settling') return null;
  if (issue) return { kind: 'fix', issue };
  if (!view) return null;
  const [frameIssue] = view.frame_issues;
  if (frameIssue) return { kind: 'frame', issue: frameIssue };
  if (view.garments.length === 0 && !emptySpoken) return { kind: 'empty' };
  const off = offCenter(view);
  return off ? { kind: 'frame', issue: off } : null;
}

/**
 * Every garment in view lies in the same outer column or row: the phone should move that way to centre them. Said
 * as the edge a garment would be cut off at ("Λίγο πιο αριστερά το κινητό."), since the move is the same.
 */
export function offCenter(view: LiveView): FrameIssue | null {
  const zones = view.garments.map((g) => g.zone);
  if (zones.length === 0) return null;
  if (zones.every((z) => z.endsWith('left'))) return 'cut_off_left';
  if (zones.every((z) => z.endsWith('right'))) return 'cut_off_right';
  if (zones.every((z) => z.startsWith('top'))) return 'cut_off_top';
  if (zones.every((z) => z.startsWith('bottom'))) return 'cut_off_bottom';
  return null;
}

/** Never two hints within `interval`, and the same one (same key) again only after `repeat`. */
export function shouldSpeak(
  last: LastHint,
  key: string,
  now: number,
  interval = HINT_INTERVAL_MS,
  repeat = HINT_REPEAT_MS,
): boolean {
  if (!last) return true;
  const since = now - last.at;
  return since >= interval && (key !== last.key || since >= repeat);
}
