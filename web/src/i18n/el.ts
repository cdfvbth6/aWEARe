import type { Category, Condition, Detergent, Garment, GarmentCare, Iron, WashGroup, Zone } from '../api/client';
import { aloneOnItsSide, capitalize, joinList, sideOf, type Side } from './format';
import type { Messages } from './types';

type Noun = {
  one: string; // used when counting: "ένα πουκάμισο"
  many: string; // "τρία πουκάμισα"
  bare: string; // in a list: "πουκάμισο γαλάζιο"
  the: string; // with article: "το πουκάμισο"
  at: string; // "στο πουκάμισο"
  it: 'το' | 'τη' | 'τα' | 'τις'; // "βάλ' το", "βάλ' τις"
  gender: 'n' | 'f';
};

const NOUNS: Record<Category, Noun> = {
  shirt: { one: 'πουκάμισο', many: 'πουκάμισα', bare: 'πουκάμισο', the: 'το πουκάμισο', at: 'στο πουκάμισο', it: 'το', gender: 'n' },
  tshirt: { one: 'μπλούζα', many: 'μπλούζες', bare: 'μπλούζα', the: 'η μπλούζα', at: 'στη μπλούζα', it: 'τη', gender: 'f' },
  sweater: { one: 'πουλόβερ', many: 'πουλόβερ', bare: 'πουλόβερ', the: 'το πουλόβερ', at: 'στο πουλόβερ', it: 'το', gender: 'n' },
  hoodie: { one: 'φούτερ', many: 'φούτερ', bare: 'φούτερ', the: 'το φούτερ', at: 'στο φούτερ', it: 'το', gender: 'n' },
  cardigan: { one: 'ζακέτα', many: 'ζακέτες', bare: 'ζακέτα', the: 'η ζακέτα', at: 'στη ζακέτα', it: 'τη', gender: 'f' },
  jacket: { one: 'μπουφάν', many: 'μπουφάν', bare: 'μπουφάν', the: 'το μπουφάν', at: 'στο μπουφάν', it: 'το', gender: 'n' },
  blazer: { one: 'σακάκι', many: 'σακάκια', bare: 'σακάκι', the: 'το σακάκι', at: 'στο σακάκι', it: 'το', gender: 'n' },
  coat: { one: 'παλτό', many: 'παλτό', bare: 'παλτό', the: 'το παλτό', at: 'στο παλτό', it: 'το', gender: 'n' },
  vest: { one: 'γιλέκο', many: 'γιλέκα', bare: 'γιλέκο', the: 'το γιλέκο', at: 'στο γιλέκο', it: 'το', gender: 'n' },
  trousers: { one: 'παντελόνι', many: 'παντελόνια', bare: 'παντελόνι', the: 'το παντελόνι', at: 'στο παντελόνι', it: 'το', gender: 'n' },
  jeans: { one: 'τζιν', many: 'τζιν', bare: 'τζιν', the: 'το τζιν', at: 'στο τζιν', it: 'το', gender: 'n' },
  shorts: { one: 'σορτς', many: 'σορτς', bare: 'σορτς', the: 'το σορτς', at: 'στο σορτς', it: 'το', gender: 'n' },
  leggings: { one: 'κολάν', many: 'κολάν', bare: 'κολάν', the: 'το κολάν', at: 'στο κολάν', it: 'το', gender: 'n' },
  tights: { one: 'καλσόν', many: 'καλσόν', bare: 'καλσόν', the: 'το καλσόν', at: 'στο καλσόν', it: 'το', gender: 'n' },
  skirt: { one: 'φούστα', many: 'φούστες', bare: 'φούστα', the: 'η φούστα', at: 'στη φούστα', it: 'τη', gender: 'f' },
  dress: { one: 'φόρεμα', many: 'φορέματα', bare: 'φόρεμα', the: 'το φόρεμα', at: 'στο φόρεμα', it: 'το', gender: 'n' },
  jumpsuit: {
    one: 'ολόσωμη φόρμα',
    many: 'ολόσωμες φόρμες',
    bare: 'ολόσωμη φόρμα',
    the: 'η ολόσωμη φόρμα',
    at: 'στην ολόσωμη φόρμα',
    it: 'τη',
    gender: 'f',
  },
  shoes: {
    one: 'ζευγάρι παπούτσια',
    many: 'ζευγάρια παπούτσια',
    bare: 'παπούτσια',
    the: 'τα παπούτσια',
    at: 'στα παπούτσια',
    it: 'τα',
    gender: 'n',
  },
  socks: {
    one: 'ζευγάρι κάλτσες',
    many: 'ζευγάρια κάλτσες',
    bare: 'κάλτσες',
    the: 'οι κάλτσες',
    at: 'στις κάλτσες',
    it: 'τις',
    gender: 'n',
  },
  sleepwear: { one: 'πιτζάμα', many: 'πιτζάμες', bare: 'πιτζάμα', the: 'η πιτζάμα', at: 'στην πιτζάμα', it: 'τη', gender: 'f' },
  underwear: { one: 'εσώρουχο', many: 'εσώρουχα', bare: 'εσώρουχο', the: 'το εσώρουχο', at: 'στο εσώρουχο', it: 'το', gender: 'n' },
  swimwear: { one: 'μαγιό', many: 'μαγιό', bare: 'μαγιό', the: 'το μαγιό', at: 'στο μαγιό', it: 'το', gender: 'n' },

  tie: { one: 'γραβάτα', many: 'γραβάτες', bare: 'γραβάτα', the: 'η γραβάτα', at: 'στη γραβάτα', it: 'τη', gender: 'f' },
  belt: { one: 'ζώνη', many: 'ζώνες', bare: 'ζώνη', the: 'η ζώνη', at: 'στη ζώνη', it: 'τη', gender: 'f' },
  scarf: { one: 'κασκόλ', many: 'κασκόλ', bare: 'κασκόλ', the: 'το κασκόλ', at: 'στο κασκόλ', it: 'το', gender: 'n' },
  hat: { one: 'καπέλο', many: 'καπέλα', bare: 'καπέλο', the: 'το καπέλο', at: 'στο καπέλο', it: 'το', gender: 'n' },
  gloves: {
    one: 'ζευγάρι γάντια',
    many: 'ζευγάρια γάντια',
    bare: 'γάντια',
    the: 'τα γάντια',
    at: 'στα γάντια',
    it: 'τα',
    gender: 'n',
  },
  bag: { one: 'τσάντα', many: 'τσάντες', bare: 'τσάντα', the: 'η τσάντα', at: 'στην τσάντα', it: 'τη', gender: 'f' },
  other: { one: 'άλλο ρούχο', many: 'άλλα ρούχα', bare: 'ρούχο', the: 'το ρούχο', at: 'στο ρούχο', it: 'το', gender: 'n' },
};

// Words, not digits: Greek TTS reads "3 μπλούζες" as "τρία μπλούζες".
const NUMBERS_N = ['μηδέν', 'ένα', 'δύο', 'τρία', 'τέσσερα', 'πέντε', 'έξι', 'επτά', 'οκτώ', 'εννιά', 'δέκα'];
const NUMBERS_F = ['μηδέν', 'μία', 'δύο', 'τρεις', 'τέσσερις', ...NUMBERS_N.slice(5)];

function number(n: number, gender: Noun['gender']): string {
  const words = gender === 'f' ? NUMBERS_F : NUMBERS_N;
  return n < words.length ? words[n] : String(n);
}

const ZONES: Record<Zone, string> = {
  'top-left': 'πάνω αριστερά',
  'top-center': 'πάνω στη μέση',
  'top-right': 'πάνω δεξιά',
  'mid-left': 'αριστερά στη μέση',
  center: 'στο κέντρο',
  'mid-right': 'δεξιά στη μέση',
  'bottom-left': 'κάτω αριστερά',
  'bottom-center': 'κάτω στη μέση',
  'bottom-right': 'κάτω δεξιά',
};

const SIDES: Record<Side, string> = { left: 'αριστερά', center: 'στο κέντρο', right: 'δεξιά' };
/** Where a garment lies: the side alone when no other garment shares it, else the full zone. */
const place = (item: Garment, laidOut: readonly Garment[]) =>
  aloneOnItsSide(item, laidOut) ? SIDES[sideOf(item.zone)] : ZONES[item.zone];

// How to allow camera and microphone in Chrome for Android, for a TalkBack user. [PROVISIONAL] check the
// wording against the demo phone's Chrome.
const ALLOW_STEPS =
  'Στο Chrome, πάτα το εικονίδιο αριστερά από τη διεύθυνση, επίτρεψε κάμερα και μικρόφωνο στις «Άδειες» και πάτα ξανά την οθόνη.';

// Said when the user picks the garment up. "ίσως", "μάλλον": the model can be wrong. Worded to fit any gender.
const CONDITIONS: Record<Condition, string> = {
  wrinkled: 'ίσως θέλει σιδέρωμα',
  inside_out: 'μάλλον είναι από την ανάποδη',
};

/** How a garment is called: by its kind, or for "other" by the name the model gave it ("γυαλιά ηλίου"). */
const noun = (g: { category: Category; name?: string | null }): Noun =>
  g.category === 'other' && g.name ? { ...NOUNS.other, bare: g.name, the: g.name, at: g.name } : NOUNS[g.category];
/** "λεκέ, στο δεξί μανίκι" or "πιθανό λεκέ, στην πίσω πλευρά"; empty when no stain was seen. */
const stainSaid = (item: Garment) => {
  if (item.stain.level === 'none') return '';
  const where = [item.stain.side === 'back' ? 'στην πίσω πλευρά' : '', item.stain.location ?? ''].filter(Boolean).join(', ');
  return `${item.stain.level === 'likely' ? 'λεκέ' : 'πιθανό λεκέ'}${where ? `, ${where}` : ''}`;
};
/** What "διάλεξε" and "από" take: "το πουλόβερ", "τη φούστα", "τα παπούτσια"; a named "other" by its name. */
const picked = (item: Garment) =>
  item.category === 'other' && item.name ? item.name : `${noun(item).it} ${noun(item).bare}`;
/** What is wrong with a garment, as clauses: "έχει τρύπα στη φτέρνα και λεκέ, στο μανίκι", "ίσως θέλει σιδέρωμα". */
const flaws = (item: Garment): string[] => {
  const has = [item.damage ?? '', stainSaid(item)].filter(Boolean);
  return [...(has.length ? [`έχει ${joinList(has, 'και')}`] : []), ...item.condition.map((code) => CONDITIONS[code])];
};
/** "τζιν σκούρο μπλε"; a garment of unknown kind by its colour alone: its number already says "ρούχο". */
const described = (g: { category: Category; name?: string | null; color: string }) =>
  g.category === 'other' && !g.name ? g.color : `${noun(g).bare} ${g.color}`;

// CARE. Temperatures as words, as for counts; everything worded to fit any gender of garment and of user.
const DEGREES: Record<GarmentCare['temperature_c'], string> = { 20: 'είκοσι', 30: 'τριάντα', 40: 'σαράντα', 60: 'εξήντα' };
const DETERGENT: Record<Detergent, string> = {
  white: 'απορρυπαντικό για λευκά',
  color: 'απορρυπαντικό για χρωματιστά',
  dark: 'απορρυπαντικό για σκούρα',
  delicate: 'ήπιο απορρυπαντικό για ευαίσθητα',
  regular: 'το απορρυπαντικό που έχεις',
};
const GROUP: Record<WashGroup, { with: string; name: string }> = {
  white: { with: 'τα λευκά', name: 'Τα λευκά' },
  light: { with: 'τα ανοιχτόχρωμα', name: 'Τα ανοιχτόχρωμα' },
  color: { with: 'τα χρωματιστά', name: 'Τα χρωματιστά' },
  dark: { with: 'τα σκούρα', name: 'Τα σκούρα' },
};
const IRON: Record<Iron, string> = {
  none: 'και δεν θέλει σιδέρωμα',
  low: 'και θέλει ένα σιδέρωμα σε χαμηλή θερμοκρασία',
  medium: 'και θέλει ένα σιδέρωμα σε μέτρια θερμοκρασία',
  high: 'και θέλει ένα σιδέρωμα σε υψηλή θερμοκρασία',
};

// Garment numbers, said the same way everywhere so the user can keep them in mind: "ρούχο τρία". Ordinals
// are understood too ("το τρίτο", "η τρίτη").
const ORDINALS = ['πρώτο', 'δεύτερο', 'τρίτο', 'τέταρτο', 'πέμπτο', 'έκτο', 'έβδομο', 'όγδοο', 'ένατο', 'δέκατο', 'ενδέκατο', 'δωδέκατο'];
const garmentName = (n: number) => `ρούχο ${number(n, 'n')}`;
/** "το ρούχο ένα, το πουκάμισο": the number and what it is, to tell the garments apart. */
const numbered = (item: Garment, n: number) => `το ${garmentName(n)}, ${noun(item).the}`;

export const el: Messages = {
  speechLang: 'el-GR',
  buttonLabel: {
    IDLE: 'Ας ντυθούμε μαζί: πάτα για να ξεκινήσουμε',
    ACCESS: 'Άδεια για κάμερα και μικρόφωνο',
    ASK_OCCASION: 'Μίλα: πες την περίσταση',
    ASK_PLACE: 'Μίλα: σε ποια πόλη πας;',
    CAPTURE: 'Τράβηξε βίντεο',
    FLIP: 'Τράβηξε την πίσω πλευρά',
    ANALYZING: 'Περίμενε, αναλύω τα ρούχα',
    CONFIRM: 'Μίλα: ναι ή όχι',
    RECOMMEND: 'Περίμενε, ετοιμάζω πρόταση',
    LOCATE: 'Επόμενο ρούχο',
    LABEL: 'Βγάλε φωτογραφία της ετικέτας',
    READING_LABEL: 'Περίμενε, διαβάζω την ετικέτα',
    STAIN: 'Εύρεση λεκέ',
    CARE: 'Επόμενο ρούχο για πλύσιμο',
    CALL: 'Βιντεοκλήση με άνθρωπο',
    DONE: 'Ξεκίνα από την αρχή',
  },
  listening: 'Σε ακούω…',
  screen: {
    tagline: 'Ο φωνητικός σου στυλίστας',
    steps: { occasion: 'Περίσταση', scan: 'Ρούχα', outfit: 'Πρόταση', find: 'Εύρεση', care: 'Φροντίδα' },
    tap: 'Πάτα οπουδήποτε',
    hold: 'Κράτα πατημένο για εντολή',
    stepOf: (n, total, name) => `Βήμα ${number(n, 'n')} από ${number(total, 'n')}: ${name}.`,
    garments: 'Τα ρούχα σου, με τους αριθμούς τους',
    readerOn: 'Λειτουργία αναγνώστη οθόνης: η εφαρμογή σωπαίνει και σου τα διαβάζει ο αναγνώστης οθόνης σου',
    readerOff: 'Έξοδος από τη λειτουργία αναγνώστη οθόνης: μιλάει ξανά η εφαρμογή',
  },
  garmentShort: (category, color, name) => capitalize(described({ category, name, color })),
  garmentFull: (chip) => {
    const marks = [
      chip.inOutfit && 'στο σύνολο',
      chip.current && 'αυτό ψάχνουμε τώρα',
      chip.damaged && 'έχει φθορά',
      chip.stained && 'ίσως έχει λεκέ',
      chip.wrinkled && 'ίσως θέλει σιδέρωμα',
    ];
    return `${[`${capitalize(garmentName(chip.number))}: ${described(chip)}`, ...marks.filter(Boolean)].join(', ')}.`;
  },
  timeoutWarning: 'Η συνεδρία θα κλείσει σε μισό λεπτό, για το απόρρητό σου. Πάτα οπουδήποτε για να συνεχίσουμε.',
  help: {
    IDLE: 'Πάτα την οθόνη για να ξεκινήσουμε. Όποτε θες, κράτα πατημένο και πες «πιο αργά», «πιο γρήγορα» ή «σταμάτα».',
    ACCESS: 'Χρειάζομαι άδεια για την κάμερα και το μικρόφωνο. Πάτα την οθόνη για να σου τη ζητήσει ξανά το κινητό.',
    ASK_OCCASION: 'Πάτα την οθόνη και πες για ποια περίσταση ντύνεσαι και, αν θες, πώς θες να νιώθεις, για παράδειγμα «δουλειά» ή «βραδινή έξοδος, κάτι άνετο».',
    ASK_PLACE: 'Πάτα την οθόνη και πες σε ποια πόλη πας σήμερα, για να λάβω υπόψη τον καιρό. Ή πες «παράλειψη».',
    CAPTURE:
      'Άπλωσε τα ρούχα σε μια επιφάνεια και κράτα το κινητό από πάνω, με την οθόνη προς εσένα. Πάτα για βίντεο και κράτα το κινητό σταθερό μέχρι να ακούσεις ότι τελείωσα. Κράτα πατημένο για εντολή.',
    FLIP: 'Γύρισε κάθε ρούχο από την άλλη πλευρά, στην ίδια θέση, και πάτα για τη δεύτερη λήψη. Αν θες να την προσπεράσεις, κράτα πατημένο και πες «προσπέρασε».',
    ANALYZING: 'Αναλύω τα ρούχα, περίμενε λίγο.',
    CONFIRM: 'Πάτα και πες «ναι» αν η λίστα είναι σωστή ή «όχι» για νέα λήψη.',
    RECOMMEND: 'Ετοιμάζω την πρόταση, περίμενε λίγο.',
    LOCATE: 'Πάτα για το επόμενο ρούχο. Κράτα πατημένο και πες «επανάλαβε», «τέλος» ή «βρες» και το ρούχο.',
    LABEL: 'Κράτα την ετικέτα του ρούχου περίπου μία παλάμη από την κάμερα, με καλό φως, και πάτα την οθόνη. Πες «πίσω» για να γυρίσεις εκεί που ήμασταν.',
    READING_LABEL: 'Διαβάζω την ετικέτα, περίμενε λίγο.',
    STAIN: 'Πάτα για το επόμενο βήμα της εύρεσης του λεκέ. Κράτα πατημένο και πες «όχι» για να σταματήσουμε.',
    CARE: 'Πάτα για το επόμενο ρούχο. Αν έχει λεκέ, κράτα πατημένο και πες «βρες τον λεκέ», και πες «τέλος» όποτε θες να σταματήσουμε.',
    CALL: 'Πάτα για να στείλεις σε κάποιον δικό σου σύνδεσμο για βιντεοκλήση. Κράτα πατημένο και πες «όχι» για να συνεχίσουμε χωρίς κλήση.',
    DONE: 'Πάτα την οθόνη για να ξεκινήσουμε από την αρχή.',
  },
  commands: {
    // Not "έξοδος": it collides with the occasion "βραδινή έξοδος".
    end: ['τέλος', 'τελείωσα', 'τελειώσαμε', 'αντίο'],
    repeat: ['επανάλαβε', 'επανέλαβε', 'επανάληψη', 'ξανά', 'ξαναπές', 'πες το ξανά', 'τι είπες'],
    help: ['βοήθεια', 'βοήθησέ με', 'τι κάνω'],
    stop: ['σταμάτα', 'σταμάτησε', 'σώπα', 'σιωπή', 'φτάνει'],
    slower: ['πιο αργά', 'πιο σιγά', 'αργά', 'σιγά'],
    faster: ['πιο γρήγορα', 'γρήγορα'],
    label: ['ετικέτα', 'ετικέτα πλυσίματος', 'διάβασε την ετικέτα'],
    back: ['πίσω', 'άκυρο', 'ακύρωση', 'επιστροφή'],

    list: ['λίστα', 'ποια είναι', 'όλα τα ρούχα'],
    where: ['πού ήμασταν', 'πού είμαστε', 'πού ήμουν'],
    // Not "βιντεοκλήση": "ντύνομαι για βιντεοκλήση" is an occasion.
    call: ['εθελοντής', 'εθελοντή', 'άνθρωπο', 'άνθρωπος'],
    skip: ['παράλειψη', 'προσπέρασε', 'δεν ξέρω', 'όχι', 'πουθενά', 'μόνο μπροστά', 'χωρίς πίσω'],
    stain: ['λεκέ', 'λεκές', 'λεκέδες'],
    care: ['πλύσιμο', 'πλυντήριο', 'φροντίδα', 'πώς τα πλένω', 'οδηγίες πλυσίματος'],
    yes: ['ναι', 'σωστά', 'εντάξει', 'μάλιστα', 'οκ', 'οκέι'],
    no: ['όχι', 'λάθος', 'όχι σωστά'],
    next: ['επόμενο', 'επόμενο ρούχο', 'το βρήκα', 'βρήκα', 'πάμε', 'συνέχισε'],
    shoot: ['τράβα', 'φωτογραφία', 'βγάλε φωτογραφία', 'έτοιμο', 'έτοιμος', 'έτοιμη'],
  },

  accessPrompt:
    'Πρώτα χρειάζομαι άδεια για την κάμερα και το μικρόφωνο. Το κινητό θα σε ρωτήσει αμέσως μετά: διάλεξε να επιτρέπεται.',
  accessDenied: `Δεν έχω άδεια για την κάμερα και το μικρόφωνο. ${ALLOW_STEPS}`,
  askOccasion: 'Για ποια περίσταση ντύνεσαι, και πώς θες να νιώθεις; Πάτα την οθόνη και πες μου.',
  askPlace: 'Σε ποια πόλη πας σήμερα, για τον καιρό; Πάτα και πες την, ή πες «παράλειψη».',
  weatherSummary: (w) => `Καιρός, ${w.place}: σήμερα από ${w.min_c} έως ${w.max_c} βαθμούς, το βράδυ ${w.evening_c}.`,
  weatherUnknown: 'Δεν βρήκα τον καιρό για αυτή την πόλη, οπότε διαλέγω χωρίς αυτόν.',
  occasionAck: (occasion) => `Εντάξει: ${occasion}.`,
  captureInstructions: 'Άπλωσε τα ρούχα σε μια επιφάνεια, κράτα το κινητό σταθερά από πάνω τους και πάτα την οθόνη.',
  flipInstructions:
    'Ωραία, αυτή ήταν η μπροστινή πλευρά. Τώρα γύρισε κάθε ρούχο από την άλλη πλευρά, στην ίδια θέση, και πάτα για να δω και την πίσω.',
  frontOnlyNote: 'Κοίταξα μόνο τη μπροστινή πλευρά, οπότε ένας λεκές από πίσω μπορεί να μου ξέφυγε.',
  tooDark: 'Είναι πολύ σκοτεινά. Άναψε ένα φως και πάτα ξανά.',
  noCamera: `Δεν έχω πρόσβαση στην κάμερα. ${ALLOW_STEPS}`,
  captureError: 'Η λήψη δεν πέτυχε. Πάτα ξανά.',
  captureHints: {
    dark: 'Είναι σκοτεινά. Άναψε ένα φως.',
    tilted: 'Κράτα το κινητό πιο ίσια, παράλληλα με την επιφάνεια.',
    shaky: 'Κράτα το κινητό πιο σταθερά.',
    recording: 'Τραβάω, μην το κουνάς.',
  },
  liveEmpty: 'Δεν βλέπω ρούχα ακόμα.',
  liveGarments: (garments) =>
    `${capitalize(joinList(garments.map((g) => `${garmentName(g.number)}, ${described(g)}`), 'και'))}.`,
  analyzing: 'Αναλύω τα ρούχα…',
  stillWorking: 'Δουλεύω ακόμα, περίμενε λίγο.',
  noClothes: 'Δεν βλέπω ρούχα. Άπλωσέ τα κάτω από το κινητό και πάτα ξανά.',
  inventoryIntro: 'Σου τα λέω ένα ένα.',
  inventoryItem: (item, n, laidOut) => {
    const where = `${capitalize(garmentName(n))}: ${described(item)}, ${place(item, laidOut)}.`;
    // A hole, a stain (hedged when only possible), a need for ironing: said at once, since the user cannot see
    // them; nothing when none is seen. With a hole, not to wear it: the outfit never picks it.
    const said = flaws(item);
    if (!said.length) return where;
    const advice = item.damage ? `, οπότε καλύτερα να μην ${noun(item).it} φορέσεις` : '';
    return `${where} ${capitalize(joinList(said, 'και'))}${advice}.`;
  },
  frameIssues: {
    cut_off_left: 'Προσοχή: ένα ρούχο κόβεται αριστερά.',
    cut_off_right: 'Προσοχή: ένα ρούχο κόβεται δεξιά.',
    cut_off_top: 'Προσοχή: ένα ρούχο κόβεται πάνω.',
    cut_off_bottom: 'Προσοχή: ένα ρούχο κόβεται κάτω.',
    too_dark: 'Προσοχή: η εικόνα είναι σκοτεινή.',
    overlapping: 'Προσοχή: κάποια ρούχα πέφτουν το ένα πάνω στο άλλο.',
    blurry: 'Προσοχή: η εικόνα είναι θολή.',
  },
  numbers: {
    ordinals: ORDINALS.map((word) => [word, `${word.slice(0, -1)}η`]),
    cardinals: [['ένα', 'μία', 'μια'], ['δύο'], ['τρία', 'τρεις'], ['τέσσερα', 'τέσσερις'], ['πέντε'], ['έξι'], ['επτά', 'εφτά'], ['οκτώ', 'οχτώ'], ['εννιά', 'εννέα'], ['δέκα'], ['έντεκα'], ['δώδεκα']],
    prefixes: ['ρούχο', 'νούμερο', 'αριθμό', 'αριθμός'],
  },
  numberingNote: 'Για να τα ξανακούσεις, πες «λίστα», ή ρώτα με τον αριθμό, όπως «ρούχο τρία».',
  noSuchGarment: (total) => `Βλέπω μόνο ${number(total, 'n')} ${total === 1 ? 'ρούχο' : 'ρούχα'}. Πες «λίστα» για να τα ακούσεις.`,
  notInOutfit: 'Αυτό δεν είναι στο σύνολο που σου πρότεινα.',
  nowhereYet: 'Δεν έχουμε πιάσει ακόμα κάποιο ρούχο. Πες «λίστα» για να τα ακούσεις.',
  guideHere: 'Εκεί είναι.',
  confirmQuestion: 'Σωστά; Πάτα και πες ναι ή όχι.',
  yesOrNo: 'Δεν κατάλαβα. Πάτα και πες ναι ή όχι.',
  thinking: 'Ωραία. Σκέφτομαι τι να φορέσεις…',
  recommendation: (items, laidOut) =>
    `Διάλεξε ${joinList(items.map((item) => `${picked(item)} ${place(item, laidOut)}`), 'και')}.`,
  locatePrompt: (first) =>
    `Πάτα την οθόνη και πάμε να τα βρεις, ξεκινώντας από ${picked(first)}. Κράτα το κινητό από πάνω τους και θα οδηγώ το χέρι σου.`,
  locateItem: (item, n, laidOut) => {
    const cue = item.tactile_cue ? `, με ${item.tactile_cue}` : '';
    const where = `${capitalize(garmentName(n))}: ${noun(item).the}, ${item.color}, ${place(item, laidOut)}${cue}.`;
    const condition = item.condition.map((code) => CONDITIONS[code]);
    return condition.length ? `${where} ${capitalize(joinList(condition, 'και'))}.` : where;
  },
  guideHints: {
    left: 'Πιο αριστερά.',
    right: 'Πιο δεξιά.',
    up: 'Πιο πάνω.',
    down: 'Πιο κάτω.',
    noHand: 'Δεν βλέπω το χέρι σου. Άπλωσέ το κάτω από το κινητό.',
    lost: 'Δεν βλέπω αυτό το ρούχο εδώ. Κούνα αργά το κινητό πάνω από τα ρούχα.',
    spotted: 'Το βλέπω. Τώρα άπλωσε το χέρι σου από κάτω.',
  },
  garmentFound: (item, n) => `Εκεί είναι ${numbered(item, n)}. Πάτα για το επόμενο.`,
  needsInventory: 'Πρώτα χρειάζομαι λήψη των ρούχων.',
  stainNone: 'Δεν είδα λεκέ στα ρούχα.',
  stainIntro: (item, n) =>
    `Ο λεκές είναι στο ${garmentName(n)}, ${noun(item).at}, ${item.color}${item.stain.side === 'back' ? ', στην πίσω πλευρά' : ''}${item.stain.location ? `: ${item.stain.location}` : ''}. Θα οδηγήσω το χέρι σου στο ρούχο.`,
  stainCloseup: (item) =>
    item.stain.side === 'back'
      ? `Γύρισε ${noun(item).the} από την πίσω πλευρά, κράτα το κινητό σταθερά μια παλάμη από πάνω, και πάτα την οθόνη.`
      : 'Κράτα το κινητό σταθερά, μια παλάμη πάνω από το ρούχο, και πάτα την οθόνη.',
  stainSearching: 'Ψάχνω τον λεκέ…',
  stainPoint: 'Τον βρήκα. Δείξε με το δάχτυλο και θα σε οδηγήσω.',
  stainMoved: 'Κράτα το κινητό σταθερό, όπως πριν.',
  stainTouched: (kind, tip) => `${kind ? `Εκεί είναι, μάλλον ${kind}.` : 'Εκεί είναι.'}${tip ? ` ${tip}` : ''}`,
  stainNotFound: 'Δεν βρίσκω τον λεκέ σε αυτή την εικόνα. Πάτα για να ξαναδοκιμάσω.',
  stainTimeout: 'Σταμάτησα την καθοδήγηση. Πάτα για να ξαναψάξω τον λεκέ.',
  stainError: 'Η εύρεση του λεκέ δεν πέτυχε. Πάτα για να ξαναδοκιμάσω.',
  careAfterOutfit: 'Ντύθηκες, μπράβο! Πάμε τώρα ένα ένα τα ρούχα που ίσως έχουν λεκέ, για το πλύσιμο: ετοιμάζω τις οδηγίες.',
  careIntro: 'Πάμε ένα ένα τα ρούχα που ίσως έχουν λεκέ, για το πλύσιμο. Μια στιγμή να ετοιμάσω τις οδηγίες…',
  careNoStain: 'Δεν είδα λεκέ στα ρούχα, οπότε δεν έχω οδηγίες πλυσίματος για σήμερα.',
  careLabelNote: 'Μια μικρή σημείωση πριν ξεκινήσουμε: αν η ετικέτα κάποιου ρούχου λέει κάτι άλλο, κάνε ό,τι λέει η ετικέτα.',
  careItem: (item, care, number, laidOut) => {
    const n = noun(item);
    const where = `${capitalize(garmentName(number))}, ${n.the}, ${item.color}, είναι ${place(item, laidOut)}.`;
    if (!care.machine_washable) return `${where} Δεν ${n.it} βάζουμε στο πλυντήριο: καθάρισέ ${n.it} με ένα υγρό πανί.`;
    const wash = `στους ${DEGREES[care.temperature_c]} με ${DETERGENT[care.detergent]}, μαζί με ${GROUP[care.wash_group].with}`;
    return `${where} Βάλ' ${n.it} στο πλυντήριο ${wash}, ${IRON[care.iron]}.`;
  },
  careStain: (care) => {
    const rub =
      care.scrub_stain === null ? '' : care.scrub_stain ? ' Μπορείς να τον τρίψεις απαλά.' : ' Μην τον τρίψεις: πίεσέ τον απαλά με ένα πανί.';
    return `${care.stain_care ?? ''}${rub}`;
  },
  careFindStain: (item) =>
    `${item.stain.side === 'back' ? 'Ο λεκές είναι στην πίσω πλευρά. ' : ''}Αν θες να σε οδηγήσω ως αυτόν, κράτα πατημένο και πες «βρες τον λεκέ».`,
  careLoads: (plan, items) => {
    // By number and name: the user sorts them into piles by it, and hears again which one is which.
    const names = (ids: string[]) =>
      ids.flatMap((id) => {
        const index = items.findIndex((item) => item.id === id);
        return index < 0 ? [] : [numbered(items[index], index + 1)];
      });
    const texts = ['Και τώρα, πώς τα χωρίζεις στο πλυντήριο, με τους αριθμούς τους.'];
    for (const load of plan.loads) {
      texts.push(`${GROUP[load.group].name} μαζί, στους ${DEGREES[load.temperature_c]}: ${joinList(names(load.garment_ids), 'και')}.`);
    }
    const outside = names(plan.garments.filter((care) => !care.machine_washable).map((care) => care.id));
    if (outside.length) texts.push(`Εκτός πλυντηρίου ${outside.length === 1 ? 'μένει' : 'μένουν'} ${joinList(outside, 'και')}.`);
    const groups = new Set(plan.loads.map((load) => load.group));
    const whites = groups.has('white') || groups.has('light');
    if (whites && (groups.has('dark') || groups.has('color'))) {
      texts.push('Και να θυμάσαι: τα λευκά ποτέ μαζί με σκούρα ή χρωματιστά, γιατί ξεβάφουν.');
    }
    texts.push('Πες «επανάλαβε» αν θες να τα ξανακούσεις, ή πάτα για να κλείσουμε.');
    return texts;
  },
  careRetry: 'Πάτα για να ξαναδοκιμάσω, ή πες «τέλος».',
  callOffer:
    'Μπορώ να στείλω σε κάποιον δικό σου σύνδεσμο για βιντεοκλήση, να δει τα ρούχα μαζί σου. Πάτα για να διαλέξεις σε ποιον.',
  callOfferAfterMisses:
    'Δεν καταφέρνω να δω σωστά τα ρούχα: μπορώ να στείλω σε κάποιον δικό σου σύνδεσμο για βιντεοκλήση. Πάτα για να διαλέξεις σε ποιον, ή κράτα πατημένο και πες «όχι» για νέα λήψη.',
  callMessage: 'Γεια! Χρειάζομαι βοήθεια να διαλέξω ρούχα. Μπες στη βιντεοκλήση:',
  callShared: 'Στάλθηκε. Πάτα για να μπεις στην κλήση: το κινητό θα ζητήσει ξανά άδεια για κάμερα και μικρόφωνο.',
  callNotShared: 'Δεν στάλθηκε. Πάτα για να ξαναδοκιμάσεις, ή κράτα πατημένο και πες «όχι».',
  callUnsupported: 'Αυτός ο browser δεν μπορεί να στείλει τον σύνδεσμο. Κράτα πατημένο και πες «όχι» για να συνεχίσουμε.',
  callJoining: 'Ανοίγω την κλήση. Κράτα το κινητό πάνω από τα ρούχα.',
  allDone: 'Αυτά ήταν όλα. Καλή σου μέρα!',
  outfitNote: (item, laidOut) => {
    const said = flaws(item);
    // "στο πουκάμισο δεξιά: έχει λεκέ", impersonal, so it reads right for "στα παπούτσια" too.
    return said.length ? `Προσοχή, ${noun(item).at} ${place(item, laidOut)}: ${joinList(said, 'και')}.` : null;
  },
  noOutfit: 'Δεν βρήκα κατάλληλο σύνολο με αυτά τα ρούχα. Πάτα για να ξαναδοκιμάσουμε.',
  failures: {
    bad_request: 'Δεν υπάρχει σύνδεση.',
    bad_image: 'Η εικόνα δεν διαβάστηκε.',
    image_too_dark: 'Η εικόνα είναι πολύ σκοτεινή.',
    llm_failed: 'Δεν υπάρχει σύνδεση.',
    llm_invalid_json: 'Δεν υπάρχει σύνδεση.',
    timeout: 'Δεν υπάρχει σύνδεση.',
    upstream_unavailable: 'Δεν υπάρχει σύνδεση.',
    internal: 'Δεν υπάρχει σύνδεση.',
    network: 'Δεν υπάρχει σύνδεση.',
  },
  retryAnalyze: 'Πάτα για νέα λήψη.',
  retryRecommend: 'Πάτα και πες «ναι» για να ξαναδοκιμάσω.',
  didntHear: 'Δεν σε άκουσα. Πάτα και ξαναπές το.',
  didntUnderstand: 'Δεν κατάλαβα. Πες «βοήθεια» για οδηγίες.',
  micDenied: `Δεν έχω πρόσβαση στο μικρόφωνο. ${ALLOW_STEPS}`,
  sttUnsupported: 'Αυτός ο browser δεν αναγνωρίζει φωνή. Χρησιμοποίησε το Chrome.',
  listenError: 'Δεν μπόρεσα να σε ακούσω. Έλεγξε τη σύνδεση και πάτα ξανά.',
  search: {
    prefixes: ['βρες μου', 'βρες', 'πού είναι', 'ψάξε για', 'ψάξε'],
    garmentWords: {
      shirt: ['πουκάμισο', 'πουκάμισα'],
      tshirt: ['μπλούζα', 'μπλούζες', 'μπλουζάκι', 'κοντομάνικο'],
      sweater: ['πουλόβερ', 'πλεκτό', 'πλεκτά'],
      hoodie: ['φούτερ', 'κουκούλα'],
      // "πανωφόρι" is any of the four layers.
      cardigan: ['ζακέτα', 'ζακέτες', 'πανωφόρι'],
      jacket: ['μπουφάν', 'πανωφόρι'],
      blazer: ['σακάκι', 'σακάκια', 'πανωφόρι'],
      coat: ['παλτό', 'πανωφόρι'],
      vest: ['γιλέκο', 'γιλέκα'],
      trousers: ['παντελόνι', 'παντελόνια'],
      jeans: ['τζιν', 'παντελόνι', 'παντελόνια'],
      shorts: ['σορτς', 'βερμούδα'],
      leggings: ['κολάν'],
      tights: ['καλσόν'],
      skirt: ['φούστα', 'φούστες'],
      dress: ['φόρεμα', 'φορέματα'],
      // Not "φόρμα" alone: joggers are trousers.
      jumpsuit: ['ολόσωμη φόρμα', 'ολόσωμη', 'ολόσωμο'],
      shoes: ['παπούτσια', 'παπούτσι', 'αθλητικά', 'μποτάκια', 'παντόφλες'],
      socks: ['κάλτσες', 'κάλτσα', 'καλτσάκια'],
      sleepwear: ['πιτζάμα', 'πιτζάμες', 'νυχτικό', 'ρόμπα'],
      underwear: ['εσώρουχο', 'εσώρουχα', 'σλιπ', 'μπόξερ', 'κιλότα', 'σουτιέν'],
      swimwear: ['μαγιό', 'μπικίνι'],

      tie: ['γραβάτα', 'γραβάτες'],
      belt: ['ζώνη', 'ζώνες'],
      scarf: ['κασκόλ', 'φουλάρι', 'φουλάρια'],
      hat: ['καπέλο', 'καπέλα', 'σκουφί'],
      gloves: ['γάντια', 'γάντι'],
      bag: ['τσάντα', 'τσάντες'],
      other: [],
    },
  },
  foundNone: 'Δεν βρήκα κάτι τέτοιο στα ρούχα που είδα.',
  foundMany: (count) => `Βρήκα ${number(count, 'n')}:`,
  nothingSeenYet: 'Δεν έχω δει ακόμα τα ρούχα σου. Κάνε πρώτα τη λήψη.',
  careSymbols: {
    machine_wash: 'πλύσιμο στο πλυντήριο',
    hand_wash: 'πλύσιμο μόνο στο χέρι',
    do_not_wash: 'όχι πλύσιμο με νερό',
    bleach_ok: 'επιτρέπεται χλωρίνη',
    no_bleach: 'όχι χλωρίνη',
    tumble_dry_low: 'στεγνωτήριο σε χαμηλή θερμοκρασία',
    tumble_dry_normal: 'στεγνωτήριο κανονικά',
    do_not_tumble_dry: 'όχι στεγνωτήριο',
    line_dry: 'στέγνωμα κρεμασμένο',
    dry_flat: 'στέγνωμα απλωμένο οριζόντια',
    iron_low: 'σιδέρωμα σε χαμηλή θερμοκρασία',
    iron_medium: 'σιδέρωμα σε μέτρια θερμοκρασία',
    iron_high: 'σιδέρωμα σε υψηλή θερμοκρασία',
    do_not_iron: 'όχι σιδέρωμα',
    dry_clean: 'στεγνό καθάρισμα',
    do_not_dry_clean: 'όχι στεγνό καθάρισμα',
  },
  washAt: (celsius) => `πλύσιμο έως ${celsius} βαθμούς`,
  labelInstructions: 'Κράτα την ετικέτα περίπου μία παλάμη από την κάμερα και πάτα την οθόνη.',
  readingLabel: 'Διαβάζω την ετικέτα…',
  careLabel: (parts) => `Η ετικέτα λέει: ${joinList(parts, 'και')}.`,
  labelUnreadable: 'Δεν μπόρεσα να διαβάσω την ετικέτα. Φέρε την πιο κοντά, με καλό φως, και πάτα ξανά.',
  labelBack: 'Πάτα την οθόνη για να συνεχίσουμε από εκεί που ήμασταν.',
  retryLabel: 'Πάτα για νέα λήψη της ετικέτας.',
  slower: 'Εντάξει, πιο αργά.',
  faster: 'Εντάξει, πιο γρήγορα.',
  slowest: 'Πιο αργά δεν γίνεται.',
  fastest: 'Πιο γρήγορα δεν γίνεται.',
  captureStopped: 'Σταμάτησα τη λήψη. Πάτα για να ξαναρχίσεις.',
  goodbye: 'Τα λέμε! Δεν κράτησα τίποτα από αυτή τη συνεδρία.',
  timeout: 'Η συνεδρία έληξε και σβήστηκαν όλα.',
};
