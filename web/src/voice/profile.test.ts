import { describe, expect, it } from 'vitest';
import { DEMO_INVENTORY } from './testData';
import { createProfile, MISSING_AFTER, RECURRING_FROM } from './profile';

function memory() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

describe('on-device profile', () => {
  it('keeps nothing until the user turns it on', () => {
    const storage = memory();
    const profile = createProfile(storage);
    profile.noteClothes(DEMO_INVENTORY);
    profile.noteGaps([{ kind: 'rain' }]);
    expect(storage.data.size).toBe(0);
    expect(profile.recurring()).toEqual([]);
  });

  it('keeps only counts: no colors, no zones, no words', () => {
    const storage = memory();
    const profile = createProfile(storage);
    profile.enable();
    profile.noteClothes(DEMO_INVENTORY);
    const saved = [...storage.data.values()].join();
    for (const item of DEMO_INVENTORY.items) {
      expect(saved).not.toContain(item.color);
      expect(saved).not.toContain(item.tactile_cue);
    }
  });

  it('a gap seen on enough days recurs, and a core kind never seen counts as missing', () => {
    const profile = createProfile(memory());
    profile.enable();
    const noLayer = { ...DEMO_INVENTORY, items: DEMO_INVENTORY.items.filter((item) => item.category !== 'cardigan') };
    for (let day = 0; day < Math.max(RECURRING_FROM, MISSING_AFTER); day++) {
      profile.noteClothes(noLayer);
      profile.noteGaps([{ kind: 'more_formal' }, { kind: 'more_formal' }]); // twice in a day counts once
    }
    expect(profile.recurring()).toEqual([{ kind: 'more_formal' }, { kind: 'missing', category: 'jacket' }]);
  });

  it('any layer counts for the core: a cardigan means no jacket is missing', () => {
    const profile = createProfile(memory());
    profile.enable();
    for (let day = 0; day < MISSING_AFTER; day++) profile.noteClothes(DEMO_INVENTORY); // a cardigan, no jacket
    expect(profile.recurring()).toEqual([]);
  });

  it('"ξέχασέ με" deletes it all, and a broken storage never throws', () => {
    const storage = memory();
    const profile = createProfile(storage);
    profile.enable();
    profile.clear();
    expect(storage.data.size).toBe(0);
    expect(profile.enabled()).toBe(false);
    const broken = createProfile({
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    });
    expect(() => {
      broken.enable();
      broken.noteGaps([{ kind: 'rain' }]);
      broken.clear();
    }).not.toThrow();
    expect(broken.recurring()).toEqual([]);
  });
});
