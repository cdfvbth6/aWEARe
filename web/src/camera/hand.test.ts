import { describe, expect, it } from 'vitest';
import { BEEP_FAR_MS, BEEP_NEAR_MS } from './config';
import { cellRect } from './grid';
import { beepInterval, guideHint, zoneRect } from './hand';

describe('guideHint to a zone', () => {
  it('is found anywhere inside the zone', () => {
    expect(guideHint({ x: 0.9, y: 0.1 }, zoneRect('top-right'))).toBe('found');
    expect(guideHint({ x: 0.5, y: 0.5 }, zoneRect('center'))).toBe('found');
    expect(guideHint({ x: 0.34, y: 0.66 }, zoneRect('center'))).toBe('found');
  });

  it('points left or right when the hand is beside the zone', () => {
    expect(guideHint({ x: 0.1, y: 0.1 }, zoneRect('top-right'))).toBe('right');
    expect(guideHint({ x: 0.9, y: 0.5 }, zoneRect('mid-left'))).toBe('left');
  });

  it('points up or down when the hand is above or below it (up is the top of the frame)', () => {
    expect(guideHint({ x: 0.5, y: 0.9 }, zoneRect('top-center'))).toBe('up');
    expect(guideHint({ x: 0.1, y: 0.1 }, zoneRect('bottom-left'))).toBe('down');
  });

  it('moves along the axis where the hand is further off', () => {
    expect(guideHint({ x: 0.2, y: 0.95 }, zoneRect('top-center'))).toBe('up'); // far below, a little to the left
    expect(guideHint({ x: 0.05, y: 0.7 }, zoneRect('mid-right'))).toBe('right'); // far left, a little too low
  });

  it('says there is no hand when none is seen', () => {
    expect(guideHint(null, zoneRect('center'))).toBe('noHand');
  });
});

describe('guideHint to a stain cell', () => {
  it('guides to one fifth of the frame', () => {
    const cell8 = cellRect(8); // row 2, column 3 of 5
    expect(guideHint({ x: 0.5, y: 0.3 }, cell8)).toBe('found');
    expect(guideHint({ x: 0.5, y: 0.1 }, cell8)).toBe('down');
    expect(guideHint({ x: 0.75, y: 0.3 }, cell8)).toBe('left');
  });
});

describe('beepInterval', () => {
  const cell = cellRect(13); // the middle of the frame

  it('is quickest on the stain and slowest far from it', () => {
    expect(beepInterval({ x: 0.5, y: 0.5 }, cell)).toBe(BEEP_NEAR_MS);
    expect(beepInterval({ x: 0, y: 0 }, cell)).toBe(BEEP_FAR_MS);
  });

  it('quickens as the fingertip nears', () => {
    const far = beepInterval({ x: 0.1, y: 0.5 }, cell);
    const near = beepInterval({ x: 0.35, y: 0.5 }, cell);
    expect(near).toBeLessThan(far);
  });
});
