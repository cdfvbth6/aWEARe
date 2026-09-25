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
