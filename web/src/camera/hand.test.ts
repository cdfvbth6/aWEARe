import { describe, expect, it } from 'vitest';
import { guideHint } from './hand';

describe('guideHint', () => {
  it('is found anywhere inside the zone', () => {
    expect(guideHint({ x: 0.9, y: 0.1 }, 'top-right')).toBe('found');
    expect(guideHint({ x: 0.5, y: 0.5 }, 'center')).toBe('found');
    expect(guideHint({ x: 0.34, y: 0.66 }, 'center')).toBe('found');
  });

  it('points left or right when the hand is beside the zone', () => {
    expect(guideHint({ x: 0.1, y: 0.1 }, 'top-right')).toBe('right');
    expect(guideHint({ x: 0.9, y: 0.5 }, 'mid-left')).toBe('left');
  });

  it('points up or down when the hand is above or below it (up is the top of the frame)', () => {
    expect(guideHint({ x: 0.5, y: 0.9 }, 'top-center')).toBe('up');
    expect(guideHint({ x: 0.1, y: 0.1 }, 'bottom-left')).toBe('down');
  });

  it('moves along the axis where the hand is further off', () => {
    expect(guideHint({ x: 0.2, y: 0.95 }, 'top-center')).toBe('up'); // far below, a little to the left
    expect(guideHint({ x: 0.05, y: 0.7 }, 'mid-right')).toBe('right'); // far left, a little too low
  });

  it('says there is no hand when none is seen', () => {
    expect(guideHint(null, 'center')).toBe('noHand');
  });
});
