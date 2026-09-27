import { describe, expect, it } from 'vitest';
import type { FrameIssue, LiveView } from '../api/client';
import { HINT_INTERVAL_MS, HINT_REPEAT_MS } from './config';
import { hintKey, offCenter, pickHint, shouldSpeak } from './hints';

const view = (garments: number, frame_issues: FrameIssue[] = []): LiveView => ({
  garments: Array.from({ length: garments }, () => ({ category: 'shirt', color: 'άσπρο', zone: 'center', seen_as: null })),
  frame_issues,
  garment_count: garments,
});

describe('pickHint', () => {
  it('asks for a fix on the phone first', () => {
    expect(pickHint('tilted', view(3, ['cut_off_left']), false)).toEqual({ kind: 'fix', issue: 'tilted' });
  });

  it('stays quiet while the camera settles, whatever the live view says', () => {
    expect(pickHint('settling', view(3, ['cut_off_left']), false)).toBeNull();
  });

  it('then says what the live view sees wrong with the framing', () => {
    expect(pickHint(null, view(3, ['cut_off_left', 'blurry']), false)).toEqual({ kind: 'frame', issue: 'cut_off_left' });
  });

  it('says once that it sees no garment yet; garments themselves are named apart, as they come in', () => {
    expect(pickHint(null, view(0), false)).toEqual({ kind: 'empty' });
    expect(pickHint(null, view(0), true)).toBeNull();
    expect(pickHint(null, view(3), false)).toBeNull();
  });

  it('says nothing without a live view and without a problem', () => {
    expect(pickHint(null, null, false)).toBeNull();
  });
});

describe('shouldSpeak', () => {
  const tilted = { kind: 'fix', issue: 'tilted' } as const;
  const shaky = { kind: 'fix', issue: 'shaky' } as const;

  it('speaks the first hint at once', () => {
    expect(shouldSpeak(null, hintKey(tilted), 0)).toBe(true);
  });

  it('never speaks two hints within the interval', () => {
    const last = { key: hintKey(tilted), at: 1000 };
    expect(shouldSpeak(last, hintKey(shaky), 1000 + HINT_INTERVAL_MS - 1)).toBe(false);
    expect(shouldSpeak(last, hintKey(shaky), 1000 + HINT_INTERVAL_MS)).toBe(true);
  });

  it('repeats an unfixed problem, but less often', () => {
    const last = { key: hintKey(tilted), at: 0 };
    expect(shouldSpeak(last, hintKey(tilted), HINT_INTERVAL_MS)).toBe(false);
    expect(shouldSpeak(last, hintKey(tilted), HINT_REPEAT_MS)).toBe(true);
  });
});

describe('which way to move the phone', () => {
  const view = (...zones: LiveView['garments'][number]['zone'][]): LiveView => ({
    garments: zones.map((zone) => ({ category: 'tshirt', name: null, color: 'άσπρο', zone, seen_as: null })),
    frame_issues: [],
    garment_count: zones.length,
  });

  it('says to move towards the side where every garment lies, and nothing when they are spread out', () => {
    expect(offCenter(view('mid-right', 'bottom-right'))).toBe('cut_off_right');
    expect(offCenter(view('top-left', 'top-center'))).toBe('cut_off_top');
    expect(offCenter(view('mid-left', 'mid-right'))).toBeNull();
    expect(pickHint(null, view('mid-left', 'bottom-left'), true)).toEqual({ kind: 'frame', issue: 'cut_off_left' });
  });
});
