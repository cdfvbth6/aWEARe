import { describe, expect, it } from 'vitest';
import { HINT_INTERVAL_MS, HINT_REPEAT_MS } from './config';
import { hintKey, pickHint, shouldSpeak } from './hints';

const clean = { garment_count: 3, frame_issues: [] };

describe('pickHint', () => {
  it('asks for a fix on the phone first', () => {
    expect(pickHint('tilted', { garment_count: 3, frame_issues: ['cut_off_left'] }, null)).toEqual({
      kind: 'fix',
      issue: 'tilted',
    });
  });

  it('stays quiet while the camera settles, whatever the live view says', () => {
    expect(pickHint('settling', { garment_count: 3, frame_issues: ['cut_off_left'] }, null)).toBeNull();
  });

  it('then says what the live view sees wrong with the framing', () => {
    expect(pickHint(null, { garment_count: 3, frame_issues: ['cut_off_left', 'blurry'] }, null)).toEqual({
      kind: 'frame',
      issue: 'cut_off_left',
    });
  });

  it('then the garment count, only when it changed', () => {
    expect(pickHint(null, clean, null)).toEqual({ kind: 'count', garments: 3, before: 0 });
    expect(pickHint(null, clean, 2)).toEqual({ kind: 'count', garments: 3, before: 2 });
    expect(pickHint(null, clean, 3)).toBeNull();
  });

  it('says nothing without a live view and without a problem', () => {
    expect(pickHint(null, null, null)).toBeNull();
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

  it('treats a different count as a different hint', () => {
    expect(hintKey({ kind: 'count', garments: 2, before: 0 })).not.toBe(hintKey({ kind: 'count', garments: 3, before: 0 }));
  });
});
