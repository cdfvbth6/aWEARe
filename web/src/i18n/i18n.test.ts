import { describe, expect, it } from 'vitest';
import { DEMO_CARE_PLAN, DEMO_INVENTORY, garment } from '../voice/testData';
import { el } from './el';
import { en } from './en';
import { utterances } from '../voice/voice';
import { langFromUrl } from './index';

describe('inventory, one by one', () => {
  it('says each garment with its number, what it is and where it lies', () => {
    expect(el.inventoryItem(garment('g1', 'tshirt', 'άσπρη', { zone: 'top-left' }), 1, [])).toBe('Ρούχο ένα: μπλούζα άσπρη, αριστερά.');
    expect(el.inventoryItem(garment('g2', 'jumpsuit', 'μαύρη'), 7, [])).toBe('Ρούχο επτά: ολόσωμη φόρμα μαύρη, στο κέντρο.');
    expect(en.inventoryItem(garment('g1', 'shirt', 'blue', { zone: 'top-left' }), 3, [])).toBe('Item three: the blue shirt, on the left.');
  });

  it('while filming, names each garment as it comes into view, never "I see three", and never with a hedge', () => {
    const jeans = { number: 3, category: 'jeans', color: 'σκούρο μπλε' } as const;
    const shoes = { number: 4, category: 'shoes', color: 'λευκά' } as const;
    expect(el.liveGarments([jeans])).toBe('Ρούχο τρία, τζιν σκούρο μπλε.');
    expect(el.liveGarments([jeans, shoes])).toBe('Ρούχο τρία, τζιν σκούρο μπλε και ρούχο τέσσερα, παπούτσια λευκά.');
    expect(en.liveGarments([{ ...jeans, color: 'dark blue' }])).toBe('Item three, the dark blue jeans.');
  });

  it('while filming, a garment the fast model cannot tell is said by its colour alone, never by a guessed kind', () => {
    expect(el.liveGarments([{ number: 2, category: 'other', color: 'λευκό με μπλε ρίγες' }])).toBe(
      'Ρούχο δύο, λευκό με μπλε ρίγες.',
    );
  });

  it('says the newer kinds, and a garment of kind "other" by the name the model gave it', () => {
    expect(el.inventoryItem(garment('g1', 'socks', 'λευκές'), 2, [])).toBe('Ρούχο δύο: κάλτσες λευκές, στο κέντρο.');
    expect(el.inventoryItem(garment('g1', 'swimwear', 'μπλε'), 3, [])).toBe('Ρούχο τρία: μαγιό μπλε, στο κέντρο.');
    const sunglasses = garment('g1', 'other', 'μαύρα', { name: 'γυαλιά ηλίου' });
    expect(el.inventoryItem(sunglasses, 5, [])).toBe('Ρούχο πέντε: γυαλιά ηλίου μαύρα, στο κέντρο.');
    expect(el.inventoryItem(garment('g1', 'other', 'μαύρο'), 5, [])).toBe('Ρούχο πέντε: μαύρο, στο κέντρο.');
    expect(el.garmentShort('gloves', 'γκρι')).toBe('Γάντια γκρι');
    expect(el.garmentShort('other', 'χρυσό', 'ρολόι')).toBe('Ρολόι χρυσό');
    expect(en.liveGarments([{ number: 1, category: 'other', name: 'watch', color: 'gold' }])).toBe('Item one, the gold watch.');
  });

  it('says a hole or a tear plainly, with the pronoun of the garment, and not to wear it', () => {
    const holed = garment('g1', 'socks', 'λευκές', { damage: 'τρύπα στη φτέρνα' });
    expect(el.inventoryItem(holed, 2, [])).toBe(
      'Ρούχο δύο: κάλτσες λευκές, στο κέντρο. Έχει τρύπα στη φτέρνα, οπότε καλύτερα να μην τις φορέσεις.',
    );
    const torn = garment('g2', 'shirt', 'γαλάζιο', { damage: 'σκίσιμο στον αγκώνα' });
    expect(el.inventoryItem(torn, 1, [])).toContain('καλύτερα να μην το φορέσεις.');
    expect(en.inventoryItem({ ...holed, color: 'white', damage: 'a hole at the heel' }, 2, [])).toContain(
      'It has a hole at the heel, so better not wear it.',
    );
  });
});

describe('locateItem', () => {
  it('gives the garment number, position and tactile cue in one sentence', () => {
    expect(el.locateItem(DEMO_INVENTORY.items[0], 1, [])).toBe(
      'Ρούχο ένα: το πουκάμισο αριστερά, με κουμπάκια στον γιακά.',
    );
  });

  it('leaves out the tactile cue when there is none', () => {
    const item = garment('g1', 'skirt', 'μαύρη', { zone: 'mid-left' });
    expect(el.locateItem(item, 3, [])).toBe('Ρούχο τρία: η φούστα αριστερά.');
  });

  it('adds the condition as a second, hedged sentence', () => {
    const wrinkled = garment('g2', 'skirt', 'μαύρη', { zone: 'mid-left', condition: ['wrinkled'] });
    expect(el.locateItem(wrinkled, 2, [])).toBe('Ρούχο δύο: η φούστα αριστερά. Ίσως θέλει σιδέρωμα.');
    const both = garment('g2', 'shirt', 'white', { zone: 'center', condition: ['wrinkled', 'inside_out'] });
    expect(en.locateItem(both, 2, [])).toBe(
      'Item two: the white shirt, in the center. It may need ironing and it seems to be inside out.',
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
    expect(el.careItem(shirt, care, 1, [])).toBe(
      "Ρούχο ένα: το πουκάμισο δεξιά. Βάλ' το στους σαράντα, με τα ανοιχτόχρωμα, και θέλει ένα σιδέρωμα σε μέτρια θερμοκρασία.",
    );
    expect(el.careItem(garment('g2', 'tshirt', 'λευκή'), care, 2, [])).toContain("Βάλ' τη στους σαράντα");
    expect(el.careItem(garment('g5', 'shoes', 'λευκά'), { ...care, machine_washable: false }, 5, [])).toContain(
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

describe('garment numbers', () => {
  it('says what to pick and on which side, with at most three garments in a row', () => {
    const sweater = garment('g1', 'sweater', 'μπλε', { zone: 'mid-left' });
    const jeans = garment('g2', 'jeans', 'σκούρο μπλε', { zone: 'center' });
    const shoes = garment('g3', 'shoes', 'λευκά', { zone: 'mid-right' });
    const row = [sweater, jeans, shoes];
    expect(el.recommendation(row, row)).toBe('Διάλεξε το πουλόβερ αριστερά, το τζιν στο κέντρο και τα παπούτσια δεξιά.');
    expect(el.recommendation([garment('g4', 'skirt', 'μαύρη', { zone: 'top-right' })], row)).toBe('Διάλεξε τη φούστα πάνω δεξιά.');
    expect(en.recommendation(row, row)).toBe('Pick the sweater on the left, the jeans in the center and the shoes on the right.');
    expect(el.locatePrompt(sweater)).toBe('Πάτα και σε πάω στο πουλόβερ.');
    expect(el.locatePrompt(garment('g5', 'skirt', 'μαύρη'))).toBe('Πάτα και σε πάω στη φούστα.');
  });

  it('says the full place only when another garment shares the side', () => {
    const top = garment('g1', 'shirt', 'λευκό', { zone: 'top-left' });
    const bottom = garment('g2', 'jeans', 'μπλε', { zone: 'bottom-left' });
    expect(el.inventoryItem(top, 1, [top, bottom])).toBe('Ρούχο ένα: πουκάμισο λευκό, πάνω αριστερά.');
    expect(el.inventoryItem(top, 1, [top])).toBe('Ρούχο ένα: πουκάμισο λευκό, αριστερά.');
  });

  it('says the hand is there in a fixed phrase, played from its file: the garment was named just before', () => {
    expect(el.garmentFound).toBe('Εκεί είναι. Πάτα για το επόμενο.');
  });

  it('joins the lines said together into few calls, and keeps the fixed phrases on their own', () => {
    const fixed = new Set(['Βλέπω:', 'Σωστά; Πες ναι ή όχι.']);
    const lines = ['Βλέπω:', 'Ρούχο ένα: τζιν, αριστερά.', 'Ρούχο δύο: πουκάμισο, δεξιά.', 'Σωστά; Πες ναι ή όχι.'];
    expect(utterances(lines, fixed)).toEqual([
      'Βλέπω:',
      'Ρούχο ένα: τζιν, αριστερά. Ρούχο δύο: πουκάμισο, δεξιά.',
      'Σωστά; Πες ναι ή όχι.',
    ]);
    expect(utterances(['α'.repeat(200), 'β'.repeat(200)], fixed)).toHaveLength(2); // never over MAX_UTTERANCE_CHARS
  });

  it('numbers past the ordinals it knows', () => {
    expect(el.locateItem(DEMO_INVENTORY.items[0], 13, [])).toMatch(/^Ρούχο 13: /);
  });

  it('says the loads by number and name, so the user hears which one is which', () => {
    const loads = el.careLoads(DEMO_CARE_PLAN, DEMO_INVENTORY.items);
    expect(loads).toContain('Τα ανοιχτόχρωμα μαζί, στους σαράντα: το ρούχο ένα, το πουκάμισο και το ρούχο δύο, το πουκάμισο.');
    expect(loads).toContain('Εκτός πλυντηρίου μένει το ρούχο πέντε, τα παπούτσια.');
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

  it('says a garment with its number and every mark the screen shows, never by colour alone', () => {
    expect(el.garmentFull(chip)).toBe('Ρούχο δύο: πουκάμισο γαλάζιο, στο σύνολο, αυτό ψάχνουμε τώρα, ίσως έχει λεκέ.');
    expect(el.garmentFull({ ...chip, inOutfit: false, current: false, stained: false })).toBe('Ρούχο δύο: πουκάμισο γαλάζιο.');
    expect(en.garmentFull({ ...chip, color: 'light blue', current: false, stained: false })).toBe(
      'Item two: the light blue shirt, in the outfit.',
    );
    const watch = { ...chip, category: 'other', name: 'ρολόι', color: 'χρυσό', inOutfit: false, current: false } as const;
    expect(el.garmentFull(watch)).toBe('Ρούχο δύο: ρολόι χρυσό, ίσως έχει λεκέ.');
    expect(el.garmentFull({ ...chip, inOutfit: false, current: false, damaged: true, stained: false })).toBe(
      'Ρούχο δύο: πουκάμισο γαλάζιο, έχει φθορά.',
    );
    expect(el.garmentFull({ ...chip, inOutfit: false, current: false, stained: false, wrinkled: true })).toBe(
      'Ρούχο δύο: πουκάμισο γαλάζιο, ίσως θέλει σιδέρωμα.',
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
    expect(el.inventoryItem(socks, 1, [])).toBe('Ρούχο ένα: κάλτσες μαύρες, αριστερά.');
    expect(el.garmentShort('underwear', 'λευκό')).toBe('Εσώρουχο λευκό');
    expect(en.inventoryItem({ ...socks, color: 'black' }, 1, [])).toBe('Item one: the black socks, on the left.');
  });

  it('get the right pronoun for washing', () => {
    const care = {
      id: 'g1', machine_washable: true, wash_group: 'dark', temperature_c: 40, detergent: 'dark', iron: 'none',
      scrub_stain: null, stain_care: null,
    } as const;
    expect(el.careItem(garment('g1', 'socks', 'μαύρες'), care, 1, [])).toContain("Βάλ' τις στους σαράντα");
  });

  it('says a stain with the list, right after the scan, hedged when only possible', () => {
    const shirt = garment('g1', 'shirt', 'λευκό');
    expect(el.inventoryItem({ ...shirt, stain: { level: 'likely', location: 'στο δεξί μανίκι' } }, 1, [])).toBe(
      'Ρούχο ένα: πουκάμισο λευκό, στο κέντρο. Έχει λεκέ, στο δεξί μανίκι.',
    );
    expect(el.inventoryItem({ ...shirt, stain: { level: 'possible', side: 'back' } }, 1, [])).toBe(
      'Ρούχο ένα: πουκάμισο λευκό, στο κέντρο. Έχει πιθανό λεκέ, στην πίσω πλευρά.',
    );
    expect(el.inventoryItem({ ...shirt, stain: { level: 'none' } }, 1, [])).toBe('Ρούχο ένα: πουκάμισο λευκό, στο κέντρο.');
    expect(en.inventoryItem({ ...garment('g1', 'shirt', 'white'), stain: { level: 'possible' } }, 1, [])).toContain('It has a possible stain.');
  });

  it('says a need for ironing with the list, and every flaw of a chosen garment with the outfit', () => {
    const shirt = garment('g1', 'shirt', 'λευκό', { zone: 'top-right', condition: ['wrinkled'] });
    expect(el.inventoryItem(shirt, 1, [shirt])).toBe('Ρούχο ένα: πουκάμισο λευκό, δεξιά. Ίσως θέλει σιδέρωμα.');
    const both = { ...shirt, stain: { level: 'likely', location: 'στο μανίκι' } } as const;
    expect(el.inventoryItem(both, 1, [both])).toBe('Ρούχο ένα: πουκάμισο λευκό, δεξιά. Έχει λεκέ, στο μανίκι και ίσως θέλει σιδέρωμα.');
    expect(el.outfitNote(shirt, [shirt])).toBe('Προσοχή, στο πουκάμισο δεξιά: ίσως θέλει σιδέρωμα.');
    const shoes = garment('g2', 'shoes', 'λευκά', { zone: 'center', damage: 'σκισμένη σόλα' });
    expect(el.outfitNote(shoes, [shoes])).toBe('Προσοχή, στα παπούτσια στο κέντρο: έχει σκισμένη σόλα.');
    expect(el.outfitNote(garment('g3', 'jeans', 'μπλε'), [])).toBeNull();
    expect(en.outfitNote({ ...shirt, color: 'white' }, [shirt])).toBe('Note, the shirt on the right: it may need ironing.');
  });
});
