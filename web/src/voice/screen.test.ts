import { describe, expect, it } from 'vitest';
import { initialState, type FlowState } from './flow';
import { DEFAULT_RATE } from './rate';
import { chips, modeOf, stepOf } from './screen';
import { DEMO_INVENTORY, DEMO_RECOMMENDATION } from './testData';

const start = initialState('el', {
  seq: 0,
  rate: DEFAULT_RATE,
  access: 'granted',
});

describe('stepOf', () => {
  it('groups the phases into the five steps shown, none before the start or at the end', () => {
    expect(stepOf('ASK_PLACE')).toBe('occasion');
    expect(stepOf('FLIP')).toBe('scan');
    expect(stepOf('LOCATE')).toBe('find');
    expect(stepOf('IDLE')).toBeNull();
    expect(stepOf('DONE')).toBeNull();
  });
});

describe('modeOf', () => {
  it('listens, works while the backend or the camera does, and rests otherwise', () => {
    expect(modeOf({ ...start, listening: true })).toBe('listening');
    expect(modeOf({ ...start, phase: 'ANALYZING', pendingRequest: 1 })).toBe('working');
    expect(modeOf({ ...start, phase: 'CAPTURE', capturing: true })).toBe('working');
    expect(modeOf(start)).toBe('idle');
  });
});

describe('chips', () => {
  it('shows the garments named while filming, by number', () => {
    const seen = [{ number: 1, category: 'jeans', color: 'σκούρο μπλε' }] as const;
    expect(chips({ ...start, seen: [...seen] })).toEqual([
      {
        number: 1,
        category: 'jeans',
        color: 'σκούρο μπλε',
        family: null,
        inOutfit: false,
        current: false,
        damaged: false,
        stained: false,
        wrinkled: false,
      },
    ]);
  });

  it('once analysed, the list with the outfit and the garment being found marked', () => {
    const state: FlowState = {
      ...start,
      phase: 'LOCATE',
      inventory: DEMO_INVENTORY,
      recommendation: DEMO_RECOMMENDATION,
      guiding: true,
      current: DEMO_RECOMMENDATION.outfit[0],
    };
    const shown = chips(state);
    expect(shown.map((c) => c.number)).toEqual([1, 2, 3, 4, 5]);
    expect(shown.filter((c) => c.inOutfit).map((c) => c.number)).toEqual([2, 4, 5]);
    expect(shown.filter((c) => c.current).map((c) => c.number)).toEqual([2]);
    expect(shown[0].stained).toBe(true);
    expect(shown[0].family).toBe(DEMO_INVENTORY.items[0].color_family);
    expect(shown.some((c) => c.damaged)).toBe(false);
    const holed = { ...DEMO_INVENTORY.items[2], damage: 'τρύπα στον αγκώνα' };
    const worn = chips({ ...state, inventory: { ...DEMO_INVENTORY, items: [holed] } });
    expect(worn[0].damaged).toBe(true);
  });
});
