import { describe, expect, it } from 'vitest';
import { DEMO_INVENTORY, garment } from '../voice/testData';
import { el } from './el';
import { en } from './en';
import { langFromUrl } from './index';

describe('inventorySummary', () => {
  it('reads counts grouped by category with Greek number gender', () => {
    const items = [
      garment('g1', 'tshirt', 'άσπρη'),
      garment('g2', 'trousers', 'μαύρο'),
      garment('g3', 'tshirt', 'μπλε'),
      garment('g4', 'jacket', 'γκρι'),
      garment('g5', 'tshirt', 'κόκκινη'),
      garment('g6', 'trousers', 'μπεζ'),
      garment('g7', 'jacket', 'μαύρη'),
    ];
    expect(el.inventorySummary(items)).toBe('Βλέπω επτά ρούχα: τρεις μπλούζες, δύο παντελόνια και δύο ζακέτες.');
  });

  it('handles a single item and the "other" category', () => {
    expect(el.inventorySummary([garment('g1', 'other', 'κόκκινο')])).toBe('Βλέπω ένα ρούχο: ένα άλλο ρούχο.');
    expect(el.inventorySummary([garment('g1', 'tshirt', 'άσπρη')])).toBe('Βλέπω ένα ρούχο: μία μπλούζα.');
  });

  it('works in English', () => {
    expect(en.inventorySummary(DEMO_INVENTORY.items)).toBe(
      'I see five items: two shirts, one jacket, one pair of jeans and one pair of shoes.',
    );
  });
});

describe('locateItem', () => {
  it('gives position and tactile cue in one sentence', () => {
    expect(el.locateItem(DEMO_INVENTORY.items[0])).toBe(
      'Το πουκάμισο, γαλάζιο, πάνω αριστερά, με κουμπάκια στον γιακά.',
    );
  });

  it('leaves out the tactile cue when there is none', () => {
    const item = garment('g1', 'skirt', 'μαύρη', { zone: 'mid-left' });
    expect(el.locateItem(item)).toBe('Η φούστα, μαύρη, αριστερά στη μέση.');
  });

  it('adds the condition as a second, hedged sentence', () => {
    const wrinkled = garment('g2', 'skirt', 'μαύρη', { zone: 'mid-left', condition: ['wrinkled'] });
    expect(el.locateItem(wrinkled)).toBe('Η φούστα, μαύρη, αριστερά στη μέση. Ίσως θέλει σιδέρωμα.');
    const both = garment('g2', 'shirt', 'white', { zone: 'center', condition: ['wrinkled', 'inside_out'] });
    expect(en.locateItem(both)).toBe('The white shirt, in the center. It may need ironing and it seems to be inside out.');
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
    expect(el.careItem(shirt, care)).toBe(
      'Το πουκάμισο, γαλάζιο, είναι πάνω δεξιά. Βάλ\' το στο πλυντήριο στους σαράντα με απορρυπαντικό για χρωματιστά, ' +
        'μαζί με τα ανοιχτόχρωμα, και θέλει ένα σιδέρωμα σε μέτρια θερμοκρασία.',
    );
    expect(el.careItem(garment('g2', 'tshirt', 'λευκή'), care)).toContain("Βάλ' τη στο πλυντήριο");
    expect(el.careItem(garment('g5', 'shoes', 'λευκά'), { ...care, machine_washable: false })).toContain(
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
