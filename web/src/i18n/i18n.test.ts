import { describe, expect, it } from 'vitest';
import { DEMO_CARE_PLAN, DEMO_INVENTORY, garment } from '../voice/testData';
import { el } from './el';
import { en } from './en';
import { langFromUrl } from './index';

describe('inventorySummary', () => {
  it('reads counts grouped by category with Greek number gender', () => {
    const items = [
      garment('g1', 'tshirt', 'άσπρη'),
      garment('g2', 'trousers', 'μαύρο'),
      garment('g3', 'tshirt', 'μπλε'),
      garment('g4', 'cardigan', 'γκρι'),
      garment('g5', 'tshirt', 'κόκκινη'),
      garment('g6', 'trousers', 'μπεζ'),
      garment('g7', 'cardigan', 'μαύρη'),
    ];
    expect(el.inventorySummary(items)).toBe('Βλέπω επτά ρούχα: τρεις μπλούζες, δύο παντελόνια και δύο ζακέτες.');
  });

  it('counts the newer kinds with their own words and gender', () => {
    const items = [
      garment('g1', 'sweater', 'γκρι'),
      garment('g2', 'sweater', 'μπλε'),
      garment('g3', 'shorts', 'μπεζ'),
      garment('g4', 'jumpsuit', 'μαύρη'),
      garment('g5', 'belt', 'καφέ'),
      garment('g6', 'bag', 'κόκκινη'),
    ];
    expect(el.inventorySummary(items)).toBe(
      'Βλέπω έξι ρούχα: δύο πουλόβερ, ένα σορτς, μία ολόσωμη φόρμα, μία ζώνη και μία τσάντα.',
    );
    expect(en.inventorySummary(items)).toBe(
      'I see six items: two sweaters, one pair of shorts, one jumpsuit, one belt and one bag.',
    );
  });

  it('handles a single item and the "other" category', () => {
    expect(el.inventorySummary([garment('g1', 'other', 'κόκκινο')])).toBe('Βλέπω ένα ρούχο: ένα άλλο ρούχο.');
    expect(el.inventorySummary([garment('g1', 'tshirt', 'άσπρη')])).toBe('Βλέπω ένα ρούχο: μία μπλούζα.');
  });

  it('works in English', () => {
    expect(en.inventorySummary(DEMO_INVENTORY.items)).toBe(
      'I see five items: two shirts, one cardigan, one pair of jeans and one pair of shoes.',
    );
  });
});

describe('locateItem', () => {
  it('gives the garment number, position and tactile cue in one sentence', () => {
    expect(el.locateItem(DEMO_INVENTORY.items[0], 1)).toBe(
      'Το πρώτο ρούχο: το πουκάμισο, γαλάζιο, πάνω αριστερά, με κουμπάκια στον γιακά.',
    );
  });

  it('leaves out the tactile cue when there is none', () => {
    const item = garment('g1', 'skirt', 'μαύρη', { zone: 'mid-left' });
    expect(el.locateItem(item, 3)).toBe('Το τρίτο ρούχο: η φούστα, μαύρη, αριστερά στη μέση.');
  });

  it('adds the condition as a second, hedged sentence', () => {
    const wrinkled = garment('g2', 'skirt', 'μαύρη', { zone: 'mid-left', condition: ['wrinkled'] });
    expect(el.locateItem(wrinkled, 2)).toBe('Το δεύτερο ρούχο: η φούστα, μαύρη, αριστερά στη μέση. Ίσως θέλει σιδέρωμα.');
    const both = garment('g2', 'shirt', 'white', { zone: 'center', condition: ['wrinkled', 'inside_out'] });
    expect(en.locateItem(both, 2)).toBe(
      'The second item: the white shirt, in the center. It may need ironing and it seems to be inside out.',
    );
  });
});

describe('every api code has a phrase in both languages', () => {
  it('failures and frame issues', () => {
    for (const messages of [el, en]) {
      expect(Object.values(messages.failures).every(Boolean)).toBe(true);
      expect(Object.values(messages.frameIssues).every(Boolean)).toBe(true);
    }
  });
});

describe('langFromUrl', () => {
  it('reads ?lang= and falls back to Greek', () => {
    expect(langFromUrl('?lang=en')).toBe('en');
    expect(langFromUrl('?lang=fr')).toBe('el');
    expect(langFromUrl('')).toBe('el');
  });
});

describe('care', () => {
  const care = {
    id: 'g1', machine_washable: true, wash_group: 'light', temperature_c: 40, detergent: 'color', iron: 'medium',
    scrub_stain: false, stain_care: 'Βάλε λίγο υγρό πιάτων.',
  } as const;

  it('fits the pronoun to the garment and says temperatures in words', () => {
    const shirt = garment('g1', 'shirt', 'γαλάζιο', { zone: 'top-right' });
    expect(el.careItem(shirt, care, 1)).toBe(
      'Το πρώτο ρούχο, το πουκάμισο, γαλάζιο, είναι πάνω δεξιά. Βάλ\' το στο πλυντήριο στους σαράντα με απορρυπαντικό για χρωματιστά, ' +
        'μαζί με τα ανοιχτόχρωμα, και θέλει ένα σιδέρωμα σε μέτρια θερμοκρασία.',
    );
    expect(el.careItem(garment('g2', 'tshirt', 'λευκή'), care, 2)).toContain("Βάλ' τη στο πλυντήριο");
    expect(el.careItem(garment('g5', 'shoes', 'λευκά'), { ...care, machine_washable: false }, 5)).toContain(
      'Δεν τα βάζουμε στο πλυντήριο',
    );
  });

  it('says whether to rub the stain after how to treat it', () => {
    expect(el.careStain(care)).toBe('Βάλε λίγο υγρό πιάτων. Μην τον τρίψεις: πίεσέ τον απαλά με ένα πανί.');
    expect(el.careStain({ ...care, scrub_stain: true })).toContain('Μπορείς να τον τρίψεις απαλά.');
  });

  it('warns never to mix whites with darks only when both are there', () => {
    const items = DEMO_INVENTORY.items;
    const warning = 'Και να θυμάσαι: τα λευκά ποτέ μαζί με σκούρα ή χρωματιστά, γιατί ξεβάφουν.';
    const mixed = {
      garments: [],
      loads: [
        { group: 'white', temperature_c: 40, garment_ids: ['g5'] },
        { group: 'dark', temperature_c: 30, garment_ids: ['g4'] },
      ],
    } as const;
    expect(el.careLoads(mixed as never, items)).toContain(warning);
    expect(el.careLoads({ garments: [], loads: [mixed.loads[1]] } as never, items)).not.toContain(warning);
  });
});

describe('garment numbers', () => {
  it('lists the garments by category with their numbers, to sort them by', () => {
    expect(el.inventoryByNumber(DEMO_INVENTORY.items)).toEqual([
      'Δύο πουκάμισα: το πρώτο και το δεύτερο.',
      'Μία ζακέτα: το τρίτο.',
      'Ένα τζιν: το τέταρτο.',
      'Ένα ζευγάρι παπούτσια: το πέμπτο.',
    ]);
  });

  it('numbers past the ordinals it knows', () => {
    expect(el.locateItem(DEMO_INVENTORY.items[0], 13)).toMatch(/^Το ρούχο νούμερο 13: /);
  });

  it('says the loads by number', () => {
    const loads = el.careLoads(DEMO_CARE_PLAN, DEMO_INVENTORY.items);
    expect(loads).toContain('Τα ανοιχτόχρωμα μαζί, στους σαράντα: το πρώτο και το δεύτερο.');
    expect(loads).toContain('Εκτός πλυντηρίου μένει το πέμπτο.');
  });
});

describe('stain on the back', () => {
  const back = garment('g1', 'shirt', 'γαλάζιο', { stain: { level: 'likely', side: 'back', location: 'πλάτη' } });
  const front = garment('g1', 'shirt', 'γαλάζιο', { stain: { level: 'likely', side: 'front' } });

  it('says the stain is on the back, and to turn the garment over for the close-up', () => {
    expect(el.stainIntro(back, 1)).toContain('στην πίσω πλευρά: πλάτη');
    expect(el.stainCloseup(back)).toMatch(/^Γύρισε το πουκάμισο από την πίσω πλευρά/);
    expect(el.careFindStain(back)).toMatch(/^Ο λεκές είναι στην πίσω πλευρά\./);
  });

  it('says nothing about sides for a stain on the front', () => {
    expect(el.stainIntro(front, 1)).not.toContain('πίσω');
    expect(el.stainCloseup(front)).not.toContain('πίσω');
    expect(el.careFindStain(front)).not.toContain('πίσω');
  });
});
