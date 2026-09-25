import type { Garment } from '../voice/types';
import { capitalize, groupByCategory, joinList, toCategory, type Category } from './format';
import type { Messages } from './types';

type Noun = {
  one: string; // used when counting: "ένα πουκάμισο"
  many: string; // "τρία πουκάμισα"
  bare: string; // in a list: "πουκάμισο γαλάζιο"
  the: string; // with article: "το πουκάμισο"
  gender: 'n' | 'f';
};

const NOUNS: Record<Category, Noun> = {
  shirt: { one: 'πουκάμισο', many: 'πουκάμισα', bare: 'πουκάμισο', the: 'το πουκάμισο', gender: 'n' },
  tshirt: { one: 'μπλούζα', many: 'μπλούζες', bare: 'μπλούζα', the: 'η μπλούζα', gender: 'f' },
  trousers: { one: 'παντελόνι', many: 'παντελόνια', bare: 'παντελόνι', the: 'το παντελόνι', gender: 'n' },
  jeans: { one: 'τζιν', many: 'τζιν', bare: 'τζιν', the: 'το τζιν', gender: 'n' },
  jacket: { one: 'ζακέτα', many: 'ζακέτες', bare: 'ζακέτα', the: 'η ζακέτα', gender: 'f' },
  dress: { one: 'φόρεμα', many: 'φορέματα', bare: 'φόρεμα', the: 'το φόρεμα', gender: 'n' },
  skirt: { one: 'φούστα', many: 'φούστες', bare: 'φούστα', the: 'η φούστα', gender: 'f' },
  shoes: {
    one: 'ζευγάρι παπούτσια',
    many: 'ζευγάρια παπούτσια',
    bare: 'παπούτσια',
    the: 'τα παπούτσια',
    gender: 'n',
  },
  other: { one: 'άλλο ρούχο', many: 'άλλα ρούχα', bare: 'ρούχο', the: 'το ρούχο', gender: 'n' },
};

// Words, not digits: Greek TTS reads "3 μπλούζες" as "τρία μπλούζες".
const NUMBERS_N = ['μηδέν', 'ένα', 'δύο', 'τρία', 'τέσσερα', 'πέντε', 'έξι', 'επτά', 'οκτώ', 'εννιά', 'δέκα'];
const NUMBERS_F = ['μηδέν', 'μία', 'δύο', 'τρεις', 'τέσσερις', ...NUMBERS_N.slice(5)];

function number(n: number, gender: Noun['gender']): string {
  const words = gender === 'f' ? NUMBERS_F : NUMBERS_N;
  return n < words.length ? words[n] : String(n);
}

const POSITIONS: Record<string, string> = {
  'top-left': 'πάνω αριστερά',
  top: 'πάνω στη μέση',
  'top-center': 'πάνω στη μέση',
  'top-right': 'πάνω δεξιά',
  left: 'αριστερά στη μέση',
  'center-left': 'αριστερά στη μέση',
  center: 'στο κέντρο',
  middle: 'στο κέντρο',
  right: 'δεξιά στη μέση',
  'center-right': 'δεξιά στη μέση',
  'bottom-left': 'κάτω αριστερά',
  bottom: 'κάτω στη μέση',
  'bottom-center': 'κάτω στη μέση',
  'bottom-right': 'κάτω δεξιά',
};

const noun = (item: Garment) => NOUNS[toCategory(item.category)];

export const el: Messages = {
  speechLang: 'el-GR',
  buttonLabel: {
    IDLE: 'aWEARe. Ξεκίνα',
    ASK_OCCASION: 'Μίλα: πες την περίσταση',
    CAPTURE: 'Βγάλε φωτογραφία',
    ANALYZING: 'Περίμενε, αναλύω τα ρούχα',
    CONFIRM: 'Μίλα: ναι ή όχι',
    RECOMMEND: 'Περίμενε, ετοιμάζω πρόταση',
    LOCATE: 'Επόμενο ρούχο',
    DONE: 'Ξεκίνα από την αρχή',
  },
  listening: 'Σε ακούω…',
  help: {
    IDLE: 'Πάτα την οθόνη για να ξεκινήσουμε.',
    ASK_OCCASION: 'Πάτα την οθόνη και πες για ποια περίσταση ντύνεσαι, για παράδειγμα «δουλειά» ή «βραδινή έξοδος».',
    CAPTURE:
      'Άπλωσε τα ρούχα σε μια επιφάνεια και κράτα το κινητό από πάνω, με την οθόνη προς εσένα. Πάτα για φωτογραφία ή κράτα πατημένο για εντολή.',
    ANALYZING: 'Αναλύω τα ρούχα, περίμενε λίγο.',
    CONFIRM: 'Πάτα και πες «ναι» αν η λίστα είναι σωστή ή «όχι» για νέα φωτογραφία.',
    RECOMMEND: 'Ετοιμάζω την πρόταση, περίμενε λίγο.',
    LOCATE: 'Πάτα για το επόμενο ρούχο. Κράτα πατημένο και πες «επανάλαβε» ή «τέλος».',
    DONE: 'Πάτα την οθόνη για να ξεκινήσουμε από την αρχή.',
  },
  commands: {
    // Not "έξοδος": it collides with the occasion "βραδινή έξοδος".
    end: ['τέλος', 'τελείωσα', 'τελειώσαμε', 'αντίο'],
    repeat: ['επανάλαβε', 'επανέλαβε', 'επανάληψη', 'ξανά', 'ξαναπές', 'πες το ξανά', 'τι είπες'],
    help: ['βοήθεια', 'βοήθησέ με', 'τι κάνω'],
    yes: ['ναι', 'σωστά', 'εντάξει', 'μάλιστα', 'οκ', 'οκέι'],
    no: ['όχι', 'λάθος', 'όχι σωστά'],
    next: ['επόμενο', 'επόμενο ρούχο', 'το βρήκα', 'βρήκα', 'πάμε', 'συνέχισε'],
    shoot: ['τράβα', 'φωτογραφία', 'βγάλε φωτογραφία', 'έτοιμο', 'έτοιμος', 'έτοιμη'],
  },

  askOccasion: 'Για ποια περίσταση ντύνεσαι; Πάτα την οθόνη και πες μου.',
  occasionAck: (occasion) => `Εντάξει: ${occasion}.`,
  captureInstructions: 'Άπλωσε τα ρούχα σε μια επιφάνεια, κράτα το κινητό από πάνω τους και πάτα την οθόνη.',
  tooDark: 'Είναι πολύ σκοτεινά. Άναψε ένα φως και πάτα ξανά.',
  noCamera: 'Δεν έχω πρόσβαση στην κάμερα. Έλεγξε τις άδειες του browser.',
  captureError: 'Η φωτογραφία δεν πέτυχε. Πάτα ξανά.',
  analyzing: 'Αναλύω τα ρούχα…',
  stillWorking: 'Δουλεύω ακόμα, περίμενε λίγο.',
  noClothes: 'Δεν βλέπω ρούχα. Άπλωσέ τα κάτω από το κινητό και πάτα ξανά.',
  inventorySummary: (items) => {
    const total = `${number(items.length, 'n')} ${items.length === 1 ? 'ρούχο' : 'ρούχα'}`;
    const groups = groupByCategory(items).map(({ category, count }) => {
      const n = NOUNS[category];
      return `${number(count, n.gender)} ${count === 1 ? n.one : n.many}`;
    });
    return `Βλέπω ${total}: ${joinList(groups, 'και')}.`;
  },
  frameIssue: (issue) => `Προσοχή: ${issue}.`,
  confirmQuestion: 'Σωστά; Πάτα και πες ναι ή όχι.',
  yesOrNo: 'Δεν κατάλαβα. Πάτα και πες ναι ή όχι.',
  thinking: 'Ωραία. Σκέφτομαι τι να φορέσεις…',
  recommendation: (items) =>
    `Σου προτείνω: ${joinList(
      items.map((item) => `${noun(item).bare} ${item.color}`),
      'και',
    )}.`,
  locatePrompt: 'Πάτα την οθόνη για να σου πω πού είναι το καθένα.',
  locateItem: (item) => {
    const position = POSITIONS[item.position.label] ?? item.position.label;
    const cue = item.tactile_cue ? `, με ${item.tactile_cue}` : '';
    return `${capitalize(noun(item).the)}, ${item.color}, ${position}${cue}.`;
  },
  allDone: 'Αυτά ήταν όλα. Καλή σου μέρα!',
  noOutfit: 'Δεν βρήκα κατάλληλο σύνολο με αυτά τα ρούχα. Πάτα για να ξαναδοκιμάσουμε.',
  analyzeError: 'Κάτι πήγε στραβά στην ανάλυση. Πάτα για νέα φωτογραφία.',
  recommendError: 'Κάτι πήγε στραβά στην πρόταση. Πάτα και πες «ναι» για να ξαναδοκιμάσω.',
  didntHear: 'Δεν σε άκουσα. Πάτα και ξαναπές το.',
  didntUnderstand: 'Δεν κατάλαβα. Πες «βοήθεια» για οδηγίες.',
  micDenied: 'Χρειάζομαι πρόσβαση στο μικρόφωνο. Έλεγξε τις άδειες του browser.',
  sttUnsupported: 'Αυτός ο browser δεν αναγνωρίζει φωνή. Χρησιμοποίησε το Chrome.',
  listenError: 'Δεν μπόρεσα να σε ακούσω. Έλεγξε τη σύνδεση και πάτα ξανά.',
  goodbye: 'Τα λέμε! Δεν κράτησα τίποτα από αυτή τη συνεδρία.',
  timeout: 'Η συνεδρία έληξε και σβήστηκαν όλα.',
};
