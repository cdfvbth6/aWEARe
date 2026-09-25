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
      'I see five items: two shirts, one pair of jeans, one jacket and one pair of shoes.',
    );
  });
});

describe('locateItem', () => {
  it('gives position and tactile cue in one sentence', () => {
    expect(el.locateItem(DEMO_INVENTORY.items[0])).toBe(
      'Το πουκάμισο, γαλάζιο, πάνω αριστερά, με κουμπάκια στον γιακά.',
    );
  });

  it('falls back to the raw label for free-text positions', () => {
    const item = garment('g1', 'skirt', 'μαύρη', { position: { label: 'δίπλα στο τραπέζι', bbox: [0, 0, 1, 1] } });
    expect(el.locateItem(item)).toBe('Η φούστα, μαύρη, δίπλα στο τραπέζι.');
  });
});

describe('langFromUrl', () => {
  it('reads ?lang= and falls back to Greek', () => {
    expect(langFromUrl('?lang=en')).toBe('en');
    expect(langFromUrl('?lang=fr')).toBe('el');
    expect(langFromUrl('')).toBe('el');
  });
});
