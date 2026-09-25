// The on-device profile, only after the user says "θυμήσου με": which kinds of clothes they have and what
// was missing on past days, as counts. Never images, never anything the user said, never sent anywhere except
// as gap codes when the user asks for shopping ideas. "ξέχασέ με" deletes it. Browser storage can be missing
// or throw (private mode, blocked site data): the app then works as if the profile were off.
import type { Category, Gap, Inventory } from '../api/client';

const KEY = 'aweare.profile.v1';
/** A gap seen on this many days is recurring, and goes along with today's to the partners. */
export const RECURRING_FROM = 2;
/** After this many confirmed lists, a core kind never seen is taken as missing. */
export const MISSING_AFTER = 2;
/** Core kinds, as groups: missing when none of the group was ever seen, and then asked for as the first one. */
const CORE: readonly (readonly [Category, ...Category[]])[] = [['jacket', 'coat', 'cardigan', 'blazer'], ['shoes']];

export type Profile = {
  /** Confirmed lists so far. */
  sessions: number;
  /** The most of each category seen in one list. */
  owned: Partial<Record<Category, number>>;
  /** Days each gap was found, keyed "kind" or "kind:category". */
  gaps: Record<string, number>;
};

export type ProfileStore = {
  enabled(): boolean;
  enable(): void;
  /** Deletes everything. */
  clear(): void;
  noteClothes(inventory: Inventory): void;
  noteGaps(gaps: Gap[]): void;
  /** What keeps missing, for the partners; empty while the profile is off. */
  recurring(): Gap[];
};

const key = (gap: Gap) => (gap.category ? `${gap.kind}:${gap.category}` : gap.kind);

function fromKey(text: string): Gap {
  const [kind, category] = text.split(':');
  return category ? ({ kind, category } as Gap) : ({ kind } as Gap);
}

export function createProfile(storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null = safeStorage()): ProfileStore {
  const read = (): Profile | null => {
    try {
      const raw = storage?.getItem(KEY);
      return raw ? (JSON.parse(raw) as Profile) : null;
    } catch {
      return null;
    }
  };
  const write = (profile: Profile) => {
    try {
      storage?.setItem(KEY, JSON.stringify(profile));
    } catch {
      // Storage full or blocked: the profile simply does not grow.
    }
  };
  const update = (change: (profile: Profile) => void) => {
    const profile = read();
    if (!profile) return; // off: nothing is kept
    change(profile);
    write(profile);
  };

  return {
    enabled: () => read() !== null,
    enable: () => {
      if (!read()) write({ sessions: 0, owned: {}, gaps: {} });
    },
    clear: () => {
      try {
        storage?.removeItem(KEY);
      } catch {
        // Nothing to delete if storage cannot be reached.
      }
    },
    noteClothes: (inventory) =>
      update((profile) => {
        profile.sessions += 1;
        const counts: Partial<Record<Category, number>> = {};
        for (const item of inventory.items) counts[item.category] = (counts[item.category] ?? 0) + 1;
        for (const [category, count] of Object.entries(counts) as [Category, number][]) {
          profile.owned[category] = Math.max(profile.owned[category] ?? 0, count);
        }
      }),
    noteGaps: (gaps) =>
      update((profile) => {
        for (const gap of new Set(gaps.map(key))) profile.gaps[gap] = (profile.gaps[gap] ?? 0) + 1;
      }),
    recurring: () => {
      const profile = read();
      if (!profile) return [];
      const often = Object.entries(profile.gaps)
        .filter(([, days]) => days >= RECURRING_FROM)
        .sort(([, a], [, b]) => b - a)
        .map(([text]) => fromKey(text));
      const missing: Gap[] =
        profile.sessions >= MISSING_AFTER
          ? CORE.filter((kinds) => kinds.every((kind) => !profile.owned[kind])).map(([category]) => ({ kind: 'missing', category }))
          : [];
      return [...often, ...missing];
    },
  };
}

function safeStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
