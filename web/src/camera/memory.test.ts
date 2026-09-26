import { describe, expect, it } from 'vitest';
import type { LiveView, SeenGarment } from '../api/client';
import { SCAN_FRAME_MAX_B64_CHARS } from './config';
import { numberView, pickScanFrames } from './memory';

const jeans: SeenGarment = { number: 1, category: 'jeans', color: 'σκούρο μπλε' };

describe('numberView', () => {
  it('numbers new garments after the remembered ones, in the order they came into view', () => {
    const view: LiveView = {
      garments: [
        { category: 'shirt', color: 'γαλάζιο', zone: 'center', seen_as: null },
        { category: 'jeans', color: 'σκούρο μπλε', zone: 'center', seen_as: 1 },
        { category: 'shoes', color: 'λευκά', zone: 'center', seen_as: null },
      ],
      frame_issues: [],
      garment_count: 3,
    };
    expect(numberView(view, [jeans])).toEqual({
      numbers: [2, 1, 3],
      fresh: [
        { number: 2, category: 'shirt', color: 'γαλάζιο' },
        { number: 3, category: 'shoes', color: 'λευκά' },
      ],
    });
  });

  it('a garment that left the frame and came back keeps its number and is not named again', () => {
    const view: LiveView = { garments: [{ category: 'jeans', color: 'μπλε', zone: 'center', seen_as: 1 }], frame_issues: [], garment_count: 1 };
    expect(numberView(view, [jeans])).toEqual({ numbers: [1], fresh: [] });
  });

  it('a garment of kind "other" is remembered with its name, so it is said the same way later', () => {
    const watch = { category: 'other', name: 'ρολόι', color: 'χρυσό', zone: 'center', seen_as: null } as const;
    const view: LiveView = { garments: [watch], frame_issues: [], garment_count: 1 };
    expect(numberView(view, [jeans]).fresh).toEqual([{ number: 2, category: 'other', name: 'ρολόι', color: 'χρυσό' }]);
  });

  it('a number the phone never gave counts as a new garment', () => {
    const view: LiveView = { garments: [{ category: 'hat', color: 'κόκκινο', zone: 'center', seen_as: 9 }], frame_issues: [], garment_count: 1 };
    expect(numberView(view, [jeans]).fresh).toEqual([{ number: 2, category: 'hat', color: 'κόκκινο' }]);
  });
});

describe('pickScanFrames', () => {
  const frame = (frameB64: string, numbers: number[]) => ({ frameB64, numbers });

  it('sends the frames that show what the shot misses, most first', () => {
    const frames = [frame('a', [1, 2]), frame('b', [3]), frame('c', [3, 4, 5])];
    expect(pickScanFrames(frames, [1, 2], 2)).toEqual(['c']); // then nothing is left to show
    expect(pickScanFrames(frames, [], 2)).toEqual(['c', 'a']);
  });

  it('sends none when the shot shows every garment, and never an oversized frame', () => {
    expect(pickScanFrames([frame('a', [1])], [1])).toEqual([]);
    expect(pickScanFrames([frame('x'.repeat(SCAN_FRAME_MAX_B64_CHARS + 1), [2])], [1])).toEqual([]);
  });
});
