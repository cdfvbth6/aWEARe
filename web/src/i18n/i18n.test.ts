import { describe, expect, it } from 'vitest';
import { DEMO_CARE_PLAN, DEMO_INVENTORY, garment } from '../voice/testData';
import { el } from './el';
import { en } from './en';
import { utterances } from '../voice/voice';
import { langFromUrl } from './index';

describe('inventory, one by one', () => {
  it('says each garment by where it lies, then what it is, never by number', () => {
    expect(el.inventoryItem(garment('g1', 'tshirt', 'άσπρη', { zone: 'top-left' }), [])).toBe('Αριστερά: μπλούζα άσπρη.');
    expect(el.inventoryItem(garment('g2', 'jumpsuit', 'μαύρη'), [])).toBe('Στο κέντρο: ολόσωμη φόρμα μαύρη.');
    expect(en.inventoryItem(garment('g1', 'shirt', 'blue', { zone: 'top-left' }), [])).toBe('On the left: the blue shirt.');
  });

  it('while filming, a framing problem is said as which way to move the phone', () => {
    expect(el.frameFixes.cut_off_left).toBe('Λίγο πιο αριστερά το κινητό.');
    expect(el.frameFixes.cut_off_top).toBe('Λίγο πιο πάνω το κινητό.');
    expect(en.frameFixes.cut_off_bottom).toBe('Move the phone a little down.');
    expect(el.captureHints.recording).toMatch(/^Κράτα το σταθερό/);
  });

  it('says the newer kinds, and a garment of kind "other" by the name the model gave it', () => {
    expect(el.inventoryItem(garment('g1', 'socks', 'λευκές'), [])).toBe('Στο κέντρο: κάλτσες λευκές.');
    expect(el.inventoryItem(garment('g1', 'swimwear', 'μπλε'), [])).toBe('Στο κέντρο: μαγιό μπλε.');
    const sunglasses = garment('g1', 'other', 'μαύρα', { name: 'γυαλιά ηλίου' });
    expect(el.inventoryItem(sunglasses, [])).toBe('Στο κέντρο: γυαλιά ηλίου μαύρα.');
    expect(el.inventoryItem(garment('g1', 'other', 'μαύρο'), [])).toBe('Στο κέντρο: ρούχο μαύρο.');
    expect(el.garmentShort('gloves', 'γκρι')).toBe('Γάντια γκρι');
    expect(el.garmentShort('other', 'χρυσό', 'ρολόι')).toBe('Ρολόι χρυσό');
  });

  it('says a hole or a tear plainly, with the pronoun of the garment, and not to wear it', () => {
    const holed = garment('g1', 'socks', 'λευκές', { damage: 'τρύπα στη φτέρνα' });
    expect(el.inventoryItem(holed, [])).toBe(
      'Στο κέντρο: κάλτσες λευκές. Έχει τρύπα στη φτέρνα, οπότε καλύτερα να μην τις φορέσεις.',
    );
    const torn = garment('g2', 'shirt', 'γαλάζιο', { damage: 'σκίσιμο στον αγκώνα' });
    expect(el.inventoryItem(torn, [])).toContain('καλύτερα να μην το φορέσεις.');
    expect(en.inventoryItem({ ...holed, color: 'white', damage: 'a hole at the heel' }, [])).toContain(
      'It has a hole at the heel, so better not wear it.',
    );
  });
});

describe('locateItem', () => {
  it('gives the position, the garment and its tactile cue in one sentence', () => {
    expect(el.locateItem(DEMO_INVENTORY.items[0], [])).toBe(
      'Αριστερά: το πουκάμισο, με κουμπάκια στον γιακά.',
    );
  });

  it('leaves out the tactile cue when there is none', () => {
    const item = garment('g1', 'skirt', 'μαύρη', { zone: 'mid-left' });
    expect(el.locateItem(item, [])).toBe('Αριστερά: η φούστα.');
  });

  it('adds the condition as a second, hedged sentence', () => {
    const wrinkled = garment('g2', 'skirt', 'μαύρη', { zone: 'mid-left', condition: ['wrinkled'] });
    expect(el.locateItem(wrinkled, [])).toBe('Αριστερά: η φούστα. Ίσως θέλει σιδέρωμα.');
    const both = garment('g2', 'shirt', 'white', { zone: 'center', condition: ['wrinkled', 'inside_out'] });
    expect(en.locateItem(both, [])).toBe(
      'In the center: the white shirt. It may need ironing and it seems to be inside out.',
    );
  });
});

describe('every api code has a phrase in both languages', () => {
  it('failures and frame issues', () => {
    for (const messages of [el, en]) {
      expect(Object.values(messages.failures).every(Boolean)).toBe(true);
      expect(Object.values(messages.frameFixes).every(Boolean)).toBe(true);
    }
  });
});

describe('langFromUrl', () => {
  it('reads ?lang= and falls back to Greek', () => {
    expect(langFromUrl('?lang=en')).toBe('en');
    expect(langFromUrl('?lang=el')).toBe('el');
    expect(langFromUrl('?lang=fr')).toBe('en');
    expect(langFromUrl('')).toBe('en');
  });
});

describe('care', () => {
  const care = {
    id: 'g1', machine_washable: true, wash_group: 'light', temperature_c: 40, detergent: 'color', iron: 'medium',
    scrub_stain: false, stain_care: 'Βάλε λίγο υγρό πιάτων.',
  } as const;

  it('fits the pronoun to the garment and says temperatures in words', () => {
    const shirt = garment('g1', 'shirt', 'γαλάζιο', { zone: 'top-right' });
    expect(el.careItem(shirt, care, [])).toBe(
      "Δεξιά: το πουκάμισο. Βάλ' το στους σαράντα, με τα ανοιχτόχρωμα, και θέλει ένα σιδέρωμα σε μέτρια θερμοκρασία.",
    );
    expect(el.careItem(garment('g2', 'tshirt', 'λευκή'), care, [])).toContain("Βάλ' τη στους σαράντα");
    expect(el.careItem(garment('g5', 'shoes', 'λευκά'), { ...care, machine_washable: false }, [])).toContain(
      'Δεν τα βάζουμε στο πλυντήριο',
    );
  });

  it('says whether to rub the stain after how to treat it', () => {
    expect(el.careStain(care)).toBe('Βάλε λίγο υγρό πιάτων. Μην τον τρίψεις: πίεσέ τον απαλά με ένα πανί.');
    expect(el.careStain({ ...care, scrub_stain: true })).toContain('Μπορείς να τον τρίψεις απαλά.');
  });

  it('warns never to mix whites with darks only when both are there', () => {
    const items = DEMO_INVENTORY.items;
    const warning = 'Τα λευκά ποτέ με σκούρα ή χρωματιστά.';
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

describe('garment places', () => {
  it('says what to pick and on which side, with at most three garments in a row', () => {
    const sweater = garment('g1', 'sweater', 'μπλε', { zone: 'mid-left' });
    const jeans = garment('g2', 'jeans', 'σκούρο μπλε', { zone: 'center' });
    const shoes = garment('g3', 'shoes', 'λευκά', { zone: 'mid-right' });
    const row = [sweater, jeans, shoes];
    expect(el.recommendation(row, row)).toBe('Διάλεξε το πουλόβερ αριστερά, το τζιν στο κέντρο και τα παπούτσια δεξιά.');
    // The shoes lie on the right too, lower: the row alone tells them apart.
    expect(el.recommendation([garment('g4', 'skirt', 'μαύρη', { zone: 'top-right' })], row)).toBe('Διάλεξε τη φούστα πάνω.');
    expect(en.recommendation(row, row)).toBe('Pick the sweater on the left, the jeans in the center and the shoes on the right.');
  });

  it('says the row when another garment shares the side, a top above the trousers', () => {
    const top = garment('g1', 'shirt', 'λευκό', { zone: 'top-left' });
    const bottom = garment('g2', 'jeans', 'μπλε', { zone: 'bottom-left' });
    expect(el.inventoryItem(top, [top, bottom])).toBe('Πάνω: πουκάμισο λευκό.');
    expect(el.inventoryItem(bottom, [top, bottom])).toBe('Κάτω: τζιν μπλε.');
    const middle = garment('g3', 'tshirt', 'γκρι', { zone: 'top-center' });
    expect(en.inventoryItem(middle, [middle, { ...middle, id: 'g4', zone: 'bottom-center' }])).toMatch(/^At the top: /);
    expect(el.inventoryItem(top, [top])).toBe('Αριστερά: πουκάμισο λευκό.');
  });

  it('says the hand is there in a fixed phrase, played from its file: the garment was named just before', () => {
    expect(el.garmentFound).toBe('Εκεί είναι. Πάτα για το επόμενο.');
  });

  it('says the first sentence alone so the voice starts at once, joins the rest, and keeps fixed phrases alone', () => {
    const fixed = new Set(['Βλέπω:', 'Σωστά; Πες ναι ή όχι.']);
    const lines = ['Βλέπω:', 'Αριστερά: τζιν.', 'Στο κέντρο: πουκάμισο.', 'Δεξιά: παπούτσια.', 'Σωστά; Πες ναι ή όχι.'];
    expect(utterances(lines, fixed)).toEqual([
      'Βλέπω:',
      'Αριστερά: τζιν.',
      'Στο κέντρο: πουκάμισο. Δεξιά: παπούτσια.',
      'Σωστά; Πες ναι ή όχι.',
    ]);
    expect(utterances(['Διάλεξε το τζιν. Ταιριάζει; Ναι.'], fixed)).toEqual(['Διάλεξε το τζιν.', 'Ταιριάζει; Ναι.']);
    expect(utterances(['α'.repeat(200), 'β'.repeat(200)], fixed)).toHaveLength(2); // never over MAX_UTTERANCE_CHARS
  });

  it('says the loads by name and place, so the user hears which one is which', () => {
    const loads = el.careLoads(DEMO_CARE_PLAN, DEMO_INVENTORY.items);
    expect(loads).toContain('Τα ανοιχτόχρωμα μαζί, στους σαράντα: το πουκάμισο πάνω αριστερά και το πουκάμισο πάνω δεξιά.');
    expect(loads).toContain('Εκτός πλυντηρίου: τα παπούτσια κάτω δεξιά.');
  });
});

describe('stain on the back', () => {
  const back = garment('g1', 'shirt', 'γαλάζιο', { stain: { level: 'likely', side: 'back', location: 'πλάτη' } });
  const front = garment('g1', 'shirt', 'γαλάζιο', { stain: { level: 'likely', side: 'front' } });

  it('says the stain is on the back, and to turn the garment over for the close-up', () => {
    // Where it is, in words, then the fingertip is guided onto it.
    expect(el.stainIntro(back, [back])).toBe('Ο λεκές: στο πουκάμισο στο κέντρο, από πίσω, πλάτη. Πάμε εκεί.');
    expect(el.stainCloseup(back)).toMatch(/^Γύρισέ το ανάποδα/);
    expect(el.careFindStain(back)).toMatch(/^Ο λεκές είναι από πίσω\./);
  });

  it('says nothing about sides for a stain on the front', () => {
    expect(el.stainIntro(front, [front])).not.toContain('πίσω');
    expect(el.stainCloseup(front)).not.toContain('πίσω');
    expect(el.careFindStain(front)).not.toContain('πίσω');
  });
});

describe('for screen readers', () => {
  const chip = {
    number: 2,
    category: 'shirt',
    color: 'γαλάζιο',
    family: 'blue',
    inOutfit: true,
    current: true,
    damaged: false,
    stained: true,
    wrinkled: false,
  } as const;

  it('says a garment and every mark the screen shows, never by number', () => {
    expect(el.garmentFull(chip)).toBe('Πουκάμισο γαλάζιο, στο σύνολο, αυτό ψάχνουμε τώρα, ίσως έχει λεκέ.');
    expect(el.garmentFull({ ...chip, inOutfit: false, current: false, stained: false })).toBe('Πουκάμισο γαλάζιο.');
    expect(en.garmentFull({ ...chip, color: 'light blue', current: false, stained: false })).toBe(
      'Light blue shirt, in the outfit.',
    );
    const watch = { ...chip, category: 'other', name: 'ρολόι', color: 'χρυσό', inOutfit: false, current: false } as const;
    expect(el.garmentFull(watch)).toBe('Ρολόι χρυσό, ίσως έχει λεκέ.');
    expect(el.garmentFull({ ...chip, inOutfit: false, current: false, damaged: true, stained: false })).toBe(
      'Πουκάμισο γαλάζιο, έχει φθορά.',
    );
    expect(el.garmentFull({ ...chip, inOutfit: false, current: false, stained: false, wrinkled: true })).toBe(
      'Πουκάμισο γαλάζιο, ίσως θέλει σιδέρωμα.',
    );
  });

  it('says the step as text, and the start label is the words shown (WCAG 2.5.3)', () => {
    expect(el.screen.stepOf(3, 5, el.screen.steps.outfit)).toBe('Βήμα τρία από πέντε: Πρόταση.');
    expect(el.buttonLabel.IDLE).toMatch(/^Ας ντυθούμε μαζί/);
  });
});

describe('socks and underwear', () => {
  it('are their own garments, with their own words, never shoes', () => {
    const socks = garment('g1', 'socks', 'μαύρες', { zone: 'bottom-left' });
    expect(el.inventoryItem(socks, [])).toBe('Αριστερά: κάλτσες μαύρες.');
    expect(el.garmentShort('underwear', 'λευκό')).toBe('Εσώρουχο λευκό');
    expect(en.inventoryItem({ ...socks, color: 'black' }, [])).toBe('On the left: the black socks.');
  });

  it('get the right pronoun for washing', () => {
    const care = {
      id: 'g1', machine_washable: true, wash_group: 'dark', temperature_c: 40, detergent: 'dark', iron: 'none',
      scrub_stain: null, stain_care: null,
    } as const;
    expect(el.careItem(garment('g1', 'socks', 'μαύρες'), care, [])).toContain("Βάλ' τις στους σαράντα");
  });

  it('says a stain with the list, right after the scan, hedged when only possible', () => {
    const shirt = garment('g1', 'shirt', 'λευκό');
    expect(el.inventoryItem({ ...shirt, stain: { level: 'likely', location: 'στο δεξί μανίκι' } }, [])).toBe(
      'Στο κέντρο: πουκάμισο λευκό. Έχει λεκέ, στο δεξί μανίκι.',
    );
    expect(el.inventoryItem({ ...shirt, stain: { level: 'possible', side: 'back' } }, [])).toBe(
      'Στο κέντρο: πουκάμισο λευκό. Έχει πιθανό λεκέ, στην πίσω πλευρά.',
    );
    expect(el.inventoryItem({ ...shirt, stain: { level: 'none' } }, [])).toBe('Στο κέντρο: πουκάμισο λευκό.');
    expect(en.inventoryItem({ ...garment('g1', 'shirt', 'white'), stain: { level: 'possible' } }, [])).toContain('It has a possible stain.');
  });

  it('says a need for ironing with the list, and every flaw of a chosen garment with the outfit', () => {
    const shirt = garment('g1', 'shirt', 'λευκό', { zone: 'top-right', condition: ['wrinkled'] });
    expect(el.inventoryItem(shirt, [shirt])).toBe('Δεξιά: πουκάμισο λευκό. Ίσως θέλει σιδέρωμα.');
    const both = { ...shirt, stain: { level: 'likely', location: 'στο μανίκι' } } as const;
    expect(el.inventoryItem(both, [both])).toBe('Δεξιά: πουκάμισο λευκό. Έχει λεκέ, στο μανίκι και ίσως θέλει σιδέρωμα.');
    expect(el.outfitNote(shirt, [shirt])).toBe('Προσοχή, στο πουκάμισο δεξιά: ίσως θέλει σιδέρωμα. Σιδέρωσέ το πριν το φορέσεις.');
    expect(el.outfitNote(both, [both])).toBe(
      'Προσοχή, στο πουκάμισο δεξιά: έχει λεκέ, στο μανίκι και ίσως θέλει σιδέρωμα. Καθάρισε τον λεκέ και σιδέρωσέ το πριν το φορέσεις.',
    );
    const jeans = garment('g4', 'jeans', 'μπλε', { zone: 'center', condition: ['wrinkled'] });
    expect(el.outfitNote(jeans, [jeans])).toMatch(/Σιδέρωσέ το πριν το φορέσεις\.$/);
    const trousers = garment('g5', 'trousers', 'μαύρο', { zone: 'center', stain: { level: 'possible' } });
    expect(el.outfitNote(trousers, [trousers])).toMatch(/Καθάρισε τον λεκέ πριν το φορέσεις\.$/);
    const shoes = garment('g2', 'shoes', 'λευκά', { zone: 'center', damage: 'σκισμένη σόλα' });
    expect(el.outfitNote(shoes, [shoes])).toBe('Προσοχή, στα παπούτσια στο κέντρο: έχει σκισμένη σόλα.');
    expect(el.outfitNote(garment('g3', 'jeans', 'μπλε'), [])).toBeNull();
    expect(en.outfitNote({ ...shirt, color: 'white' }, [shirt])).toBe(
      'Note, the shirt on the right: it may need ironing. Iron it before you wear it.',
    );
  });
});

describe('the weather in words', () => {
  it("is a fixed phrase by the day's high, the place never said", async () => {
    const { weatherBand } = await import('./format');
    const day = (max_c: number) => ({ place: 'Αθήνα', now_c: max_c, min_c: max_c - 8, max_c, evening_c: max_c - 5, rain_prob: 0 });
    expect([31, 25, 18, 10, 2].map((max) => weatherBand(day(max)))).toEqual(['hot', 'warm', 'mild', 'cold', 'freezing']);
    expect(el.weather.cold).toBe('Σήμερα κάνει κρύο.');
    expect(en.confirmQuestion).toBe('Shall we continue? Say yes or no.');
  });
});

describe('where a garment lies, from one to the other', () => {
  it('says left and right for garments hanging side by side at the same height, whatever their length', () => {
    const shirt = garment('g1', 'shirt', 'λευκό', { zone: 'top-center', from_left: 1 });
    const jeans = garment('g2', 'jeans', 'μπλε', { zone: 'top-center', from_left: 2 }); // the same cell: from_left
    expect(el.inventoryItem(shirt, [shirt, jeans])).toBe('Αριστερά: πουκάμισο λευκό.');
    expect(el.inventoryItem(jeans, [shirt, jeans])).toBe('Δεξιά: τζιν μπλε.');
    const long = garment('g3', 'trousers', 'μαύρο', { zone: 'top-right' }); // no from_left: by column
    expect(el.inventoryItem(long, [shirt, long])).toBe('Δεξιά: παντελόνι μαύρο.');
  });

  it('says top and bottom only for a top laid above the trousers, in one column', () => {
    const top = garment('g1', 'tshirt', 'λευκή', { zone: 'top-center' });
    const trousers = garment('g2', 'jeans', 'μπλε', { zone: 'center' }); // its waistband in the middle row
    expect(el.inventoryItem(top, [top, trousers])).toBe('Πάνω: μπλούζα λευκή.');
    expect(el.inventoryItem(trousers, [top, trousers])).toBe('Κάτω: τζιν μπλε.');
  });

  it('from two photos, one sentence a garment, its photo first', () => {
    const shirt = garment('g1', 'shirt', 'λευκό', { zone: 'mid-left', photo: 1 });
    const jeans = garment('g4', 'jeans', 'μπλε', { zone: 'mid-right', photo: 2 });
    const all = [shirt, garment('g2', 'jeans', 'μαύρο', { zone: 'mid-right', photo: 1 }), garment('g3', 'tshirt', 'γκρι', { zone: 'mid-left', photo: 2 }), jeans];
    expect(el.recommendation([shirt, jeans], all)).toBe(
      'Πάρε το πουκάμισο από την πρώτη φωτογραφία, αριστερά. Πάρε το τζιν από τη δεύτερη φωτογραφία, δεξιά.',
    );
    expect(en.recommendation([shirt, jeans], all)).toMatch(/^Take the shirt from the first photo, on the left[.] /);
  });
});
