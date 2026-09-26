import { describe, expect, it } from 'vitest';
import { el } from '../i18n/el';
import { en } from '../i18n/en';
import { findGarments, searchQuery } from './search';
import { DEMO_INVENTORY, garment } from './testData';

const items = DEMO_INVENTORY.items; // g1 + g2 light blue shirts, g3 black cardigan, g4 dark blue jeans, g5 white shoes
const ids = (query: string, vocabulary = el.search) => findGarments(items, query, vocabulary).map((g) => g.id);

describe('searchQuery', () => {
  it('takes the words after a search phrase, accents and case ignored', () => {
    expect(searchQuery(['Βρες μου το μαύρο μπουφάν'], el.search.prefixes)).toBe('το μαυρο μπουφαν');
    expect(searchQuery(['πού είναι τα παπούτσια;'], el.search.prefixes)).toBe('τα παπουτσια');
    expect(searchQuery(['Where are my shoes'], en.search.prefixes)).toBe('my shoes');
  });

  it('is null for anything else', () => {
    expect(searchQuery(['βραδινή έξοδος'], el.search.prefixes)).toBeNull();
    expect(searchQuery(['βρεστε'], el.search.prefixes)).toBeNull();
  });
});

describe('findGarments', () => {
  it('"μακρύ παντελόνι" finds trousers and jeans alike', () => {
    expect(ids('μακρυ παντελονι')).toEqual(['g4']);
  });

  it('a color narrows, whatever its gender', () => {
    expect(ids('το μαυρο')).toEqual(['g3']); // "μαύρη" ζακέτα
    expect(ids('γαλαζιο πουκαμισο')).toEqual(['g1', 'g2']);
    expect(ids('μπλε παντελονι')).toEqual(['g4']); // "σκούρο μπλε"
  });

  it('a color that matches nothing does not hide the named category', () => {
    expect(ids('κοκκινο πουκαμισο')).toEqual(['g1', 'g2']); // each is then spoken with its real color
  });

  it('finds nothing for unknown words or an empty query', () => {
    expect(ids('ομπρελα')).toEqual([]);
    expect(ids('')).toEqual([]);
  });

  it('a cardigan is not a jacket, and "πανωφόρι" is any layer', () => {
    expect(ids('τη ζακετα')).toEqual(['g3']);
    expect(ids('το μπουφαν')).toEqual([]);
    expect(ids('το πανωφορι')).toEqual(['g3']);
  });

  it('works in English', () => {
    const english = [garment('g1', 'jeans', 'dark blue'), garment('g2', 'shoes', 'white')];
    expect(findGarments(english, 'my pants', en.search).map((g) => g.id)).toEqual(['g1']);
    expect(findGarments(english, 'white sneakers', en.search).map((g) => g.id)).toEqual(['g2']);
  });
});

describe('socks', () => {
  it('"βρες τις κάλτσες" finds the socks, not the shoes', () => {
    const items = [garment('g1', 'shoes', 'λευκά'), garment('g2', 'socks', 'μαύρες')];
    expect(findGarments(items, 'κάλτσες', el.search).map((item) => item.id)).toEqual(['g2']);
  });
});
