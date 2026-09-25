import type { Category, Condition, Garment, Zone } from '../api/client';
import { capitalize, groupByCategory, joinList } from './format';
import type { Messages } from './types';

type Noun = {
  one: string; // used when counting: "ένα πουκάμισο"
  many: string; // "τρία πουκάμισα"
  bare: string; // in a list: "πουκάμισο γαλάζιο"
  the: string; // with article: "το πουκάμισο"
  at: string; // "στο πουκάμισο"
  gender: 'n' | 'f';
};

const NOUNS: Record<Category, Noun> = {
  shirt: { one: 'πουκάμισο', many: 'πουκάμισα', bare: 'πουκάμισο', the: 'το πουκάμισο', at: 'στο πουκάμισο', gender: 'n' },
  tshirt: { one: 'μπλούζα', many: 'μπλούζες', bare: 'μπλούζα', the: 'η μπλούζα', at: 'στη μπλούζα', gender: 'f' },
  trousers: { one: 'παντελόνι', many: 'παντελόνια', bare: 'παντελόνι', the: 'το παντελόνι', at: 'στο παντελόνι', gender: 'n' },
  jeans: { one: 'τζιν', many: 'τζιν', bare: 'τζιν', the: 'το τζιν', at: 'στο τζιν', gender: 'n' },
  jacket: { one: 'ζακέτα', many: 'ζακέτες', bare: 'ζακέτα', the: 'η ζακέτα', at: 'στη ζακέτα', gender: 'f' },
  dress: { one: 'φόρεμα', many: 'φορέματα', bare: 'φόρεμα', the: 'το φόρεμα', at: 'στο φόρεμα', gender: 'n' },
  skirt: { one: 'φούστα', many: 'φούστες', bare: 'φούστα', the: 'η φούστα', at: 'στη φούστα', gender: 'f' },
  shoes: {
    one: 'ζευγάρι παπούτσια',
    many: 'ζευγάρια παπούτσια',
    bare: 'παπούτσια',
    the: 'τα παπούτσια',
    at: 'στα παπούτσια',
    gender: 'n',
  },
  other: { one: 'άλλο ρούχο', many: 'άλλα ρούχα', bare: 'ρούχο', the: 'το ρούχο', at: 'στο ρούχο', gender: 'n' },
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

// How to allow camera and microphone in Chrome for Android, for a TalkBack user. [PROVISIONAL] check the
// wording against the demo phone's Chrome.
const ALLOW_STEPS =
  'Στο Chrome, πάτα το εικονίδιο αριστερά από τη διεύθυνση, επίτρεψε κάμερα και μικρόφωνο στις «Άδειες» και πάτα ξανά την οθόνη.';

// Said when the user picks the garment up. "ίσως", "μάλλον": the model can be wrong. Worded to fit any gender.
const CONDITIONS: Record<Condition, string> = {
  wrinkled: 'ίσως θέλει σιδέρωμα',
  inside_out: 'μάλλον είναι από την ανάποδη',
};

const noun = (item: Garment) => NOUNS[item.category];

export const el: Messages = {
  speechLang: 'el-GR',
  buttonLabel: {
    IDLE: 'aWEARe. Ξεκίνα',
    ACCESS: 'Άδεια για κάμερα και μικρόφωνο',
    ASK_OCCASION: 'Μίλα: πες την περίσταση',
    CAPTURE: 'Τράβηξε βίντεο',
    ANALYZING: 'Περίμενε, αναλύω τα ρούχα',
    CONFIRM: 'Μίλα: ναι ή όχι',
    RECOMMEND: 'Περίμενε, ετοιμάζω πρόταση',
    LOCATE: 'Επόμενο ρούχο',
    STAIN: 'Εύρεση λεκέ',
    CALL: 'Βιντεοκλήση με άνθρωπο',
    DONE: 'Ξεκίνα από την αρχή',
  },
  listening: 'Σε ακούω…',
  help: {
    IDLE: 'Πάτα την οθόνη για να ξεκινήσουμε.',
    ACCESS: 'Χρειάζομαι άδεια για την κάμερα και το μικρόφωνο. Πάτα την οθόνη για να σου τη ζητήσει ξανά το κινητό.',
    ASK_OCCASION: 'Πάτα την οθόνη και πες για ποια περίσταση ντύνεσαι, για παράδειγμα «δουλειά» ή «βραδινή έξοδος».',
    CAPTURE:
      'Άπλωσε τα ρούχα σε μια επιφάνεια και κράτα το κινητό από πάνω, με την οθόνη προς εσένα. Πάτα για βίντεο και κράτα το κινητό σταθερό μέχρι να ακούσεις ότι τελείωσα. Κράτα πατημένο για εντολή.',
    ANALYZING: 'Αναλύω τα ρούχα, περίμενε λίγο.',
    CONFIRM: 'Πάτα και πες «ναι» αν η λίστα είναι σωστή ή «όχι» για νέα λήψη.',
    RECOMMEND: 'Ετοιμάζω την πρόταση, περίμενε λίγο.',
    LOCATE: 'Πάτα για το επόμενο ρούχο. Κράτα πατημένο και πες «επανάλαβε» ή «τέλος».',
    STAIN: 'Πάτα για το επόμενο βήμα της εύρεσης του λεκέ. Κράτα πατημένο και πες «όχι» για να σταματήσουμε.',
    CALL: 'Πάτα για να στείλεις σε κάποιον δικό σου σύνδεσμο για βιντεοκλήση. Κράτα πατημένο και πες «όχι» για να συνεχίσουμε χωρίς κλήση.',
    DONE: 'Πάτα την οθόνη για να ξεκινήσουμε από την αρχή.',
  },
  commands: {
    // Not "έξοδος": it collides with the occasion "βραδινή έξοδος".
    end: ['τέλος', 'τελείωσα', 'τελειώσαμε', 'αντίο'],
    repeat: ['επανάλαβε', 'επανέλαβε', 'επανάληψη', 'ξανά', 'ξαναπές', 'πες το ξανά', 'τι είπες'],
    help: ['βοήθεια', 'βοήθησέ με', 'τι κάνω'],
    // Not "βιντεοκλήση": "ντύνομαι για βιντεοκλήση" is an occasion.
    call: ['εθελοντής', 'εθελοντή', 'άνθρωπο', 'άνθρωπος'],
    stain: ['λεκέ', 'λεκές', 'λεκέδες'],
    yes: ['ναι', 'σωστά', 'εντάξει', 'μάλιστα', 'οκ', 'οκέι'],
    no: ['όχι', 'λάθος', 'όχι σωστά'],
    next: ['επόμενο', 'επόμενο ρούχο', 'το βρήκα', 'βρήκα', 'πάμε', 'συνέχισε'],
    shoot: ['τράβα', 'φωτογραφία', 'βγάλε φωτογραφία', 'έτοιμο', 'έτοιμος', 'έτοιμη'],
  },

  accessPrompt:
    'Πρώτα χρειάζομαι άδεια για την κάμερα και το μικρόφωνο. Το κινητό θα σε ρωτήσει αμέσως μετά: διάλεξε να επιτρέπεται.',
  accessDenied: `Δεν έχω άδεια για την κάμερα και το μικρόφωνο. ${ALLOW_STEPS}`,
  askOccasion: 'Για ποια περίσταση ντύνεσαι; Πάτα την οθόνη και πες μου.',
  occasionAck: (occasion) => `Εντάξει: ${occasion}.`,
  captureInstructions: 'Άπλωσε τα ρούχα σε μια επιφάνεια, κράτα το κινητό σταθερά από πάνω τους και πάτα την οθόνη.',
  tooDark: 'Είναι πολύ σκοτεινά. Άναψε ένα φως και πάτα ξανά.',
  noCamera: `Δεν έχω πρόσβαση στην κάμερα. ${ALLOW_STEPS}`,
  captureError: 'Η λήψη δεν πέτυχε. Πάτα ξανά.',
  captureHints: {
    dark: 'Είναι σκοτεινά. Άναψε ένα φως.',
    tilted: 'Κράτα το κινητό πιο ίσια, παράλληλα με την επιφάνεια.',
    shaky: 'Κράτα το κινητό πιο σταθερά.',
    recording: 'Τραβάω, μην το κουνάς.',
  },
  liveCount: (garments) =>
    garments === 0
      ? 'Δεν βλέπω ρούχα ακόμα.'
      : `Βλέπω ${number(garments, 'n')} ${garments === 1 ? 'ρούχο' : 'ρούχα'}.`,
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
  frameIssues: {
    cut_off_left: 'Προσοχή: ένα ρούχο κόβεται αριστερά.',
    cut_off_right: 'Προσοχή: ένα ρούχο κόβεται δεξιά.',
    cut_off_top: 'Προσοχή: ένα ρούχο κόβεται πάνω.',
    cut_off_bottom: 'Προσοχή: ένα ρούχο κόβεται κάτω.',
    too_dark: 'Προσοχή: η εικόνα είναι σκοτεινή.',
    overlapping: 'Προσοχή: κάποια ρούχα πέφτουν το ένα πάνω στο άλλο.',
    blurry: 'Προσοχή: η εικόνα είναι θολή.',
  },
  confirmQuestion: 'Σωστά; Πάτα και πες ναι ή όχι.',
  yesOrNo: 'Δεν κατάλαβα. Πάτα και πες ναι ή όχι.',
  thinking: 'Ωραία. Σκέφτομαι τι να φορέσεις…',
  recommendation: (items) =>
    `Σου προτείνω: ${joinList(
      items.map((item) => `${noun(item).bare} ${item.color}`),
      'και',
    )}.`,
  locatePrompt: 'Πάτα την οθόνη για να σου πω πού είναι το καθένα. Κράτα το κινητό από πάνω τους και θα οδηγώ το χέρι σου.',
  locateItem: (item) => {
    const cue = item.tactile_cue ? `, με ${item.tactile_cue}` : '';
    const where = `${capitalize(noun(item).the)}, ${item.color}, ${ZONES[item.zone]}${cue}.`;
    const condition = item.condition.map((code) => CONDITIONS[code]);
    return condition.length ? `${where} ${capitalize(joinList(condition, 'και'))}.` : where;
  },
  guideHints: {
    left: 'Πιο αριστερά.',
    right: 'Πιο δεξιά.',
    up: 'Πιο πάνω.',
    down: 'Πιο κάτω.',
    noHand: 'Δεν βλέπω το χέρι σου. Άπλωσέ το κάτω από το κινητό.',
    found: 'Εκεί είναι. Πάτα για το επόμενο.',
  },
  stainNeedsList: 'Πρώτα χρειάζομαι λήψη των ρούχων.',
  stainNone: 'Δεν είδα λεκέ στα ρούχα.',
  stainIntro: (item) =>
    `Ο λεκές είναι ${noun(item).at}, ${item.color}${item.stain.location ? `: ${item.stain.location}` : ''}. Θα οδηγήσω το χέρι σου στο ρούχο.`,
  stainCloseup: 'Κράτα το κινητό σταθερά, μια παλάμη πάνω από το ρούχο, και πάτα την οθόνη.',
  stainSearching: 'Ψάχνω τον λεκέ…',
  stainPoint: 'Τον βρήκα. Δείξε με το δάχτυλο και θα σε οδηγήσω.',
  stainMoved: 'Κράτα το κινητό σταθερό, όπως πριν.',
  stainTouched: (kind, tip) => `${kind ? `Εκεί είναι, μάλλον ${kind}.` : 'Εκεί είναι.'}${tip ? ` ${tip}` : ''}`,
  stainNotFound: 'Δεν βρίσκω τον λεκέ σε αυτή την εικόνα. Πάτα για να ξαναδοκιμάσω.',
  stainTimeout: 'Σταμάτησα την καθοδήγηση. Πάτα για να ξαναψάξω τον λεκέ.',
  stainError: 'Η εύρεση του λεκέ δεν πέτυχε. Πάτα για να ξαναδοκιμάσω.',
  callOffer:
    'Μπορώ να στείλω σε κάποιον δικό σου σύνδεσμο για βιντεοκλήση, να δει τα ρούχα μαζί σου. Πάτα για να διαλέξεις σε ποιον.',
  callOfferAfterRejections:
    'Η λίστα δεν βγήκε σωστή δύο φορές: μπορώ να στείλω σε κάποιον δικό σου σύνδεσμο για βιντεοκλήση. Πάτα για να διαλέξεις σε ποιον, ή κράτα πατημένο και πες «όχι» για νέα λήψη.',
  callMessage: 'Γεια! Χρειάζομαι βοήθεια να διαλέξω ρούχα. Μπες στη βιντεοκλήση:',
  callShared: 'Στάλθηκε. Πάτα για να μπεις στην κλήση: το κινητό θα ζητήσει ξανά άδεια για κάμερα και μικρόφωνο.',
  callNotShared: 'Δεν στάλθηκε. Πάτα για να ξαναδοκιμάσεις, ή κράτα πατημένο και πες «όχι».',
  callUnsupported: 'Αυτός ο browser δεν μπορεί να στείλει τον σύνδεσμο. Κράτα πατημένο και πες «όχι» για να συνεχίσουμε.',
  callJoining: 'Ανοίγω την κλήση. Κράτα το κινητό πάνω από τα ρούχα.',
  allDone: 'Αυτά ήταν όλα. Καλή σου μέρα!',
  noOutfit: 'Δεν βρήκα κατάλληλο σύνολο με αυτά τα ρούχα. Πάτα για να ξαναδοκιμάσουμε.',
  failures: {
    bad_request: 'Κάτι πήγε στραβά.',
    bad_image: 'Η εικόνα δεν διαβάστηκε.',
    image_too_dark: 'Η εικόνα είναι πολύ σκοτεινή.',
    llm_failed: 'Η ανάλυση δεν πέτυχε.',
    llm_invalid_json: 'Η ανάλυση δεν πέτυχε.',
    timeout: 'Η απάντηση άργησε πολύ.',
    upstream_unavailable: 'Η υπηρεσία δεν είναι διαθέσιμη αυτή τη στιγμή.',
    internal: 'Κάτι πήγε στραβά.',
    network: 'Δεν υπάρχει σύνδεση στο ίντερνετ.',
  },
  retryAnalyze: 'Πάτα για νέα λήψη.',
  retryRecommend: 'Πάτα και πες «ναι» για να ξαναδοκιμάσω.',
  didntHear: 'Δεν σε άκουσα. Πάτα και ξαναπές το.',
  didntUnderstand: 'Δεν κατάλαβα. Πες «βοήθεια» για οδηγίες.',
  micDenied: `Δεν έχω πρόσβαση στο μικρόφωνο. ${ALLOW_STEPS}`,
  sttUnsupported: 'Αυτός ο browser δεν αναγνωρίζει φωνή. Χρησιμοποίησε το Chrome.',
  listenError: 'Δεν μπόρεσα να σε ακούσω. Έλεγξε τη σύνδεση και πάτα ξανά.',
  goodbye: 'Τα λέμε! Δεν κράτησα τίποτα από αυτή τη συνεδρία.',
  timeout: 'Η συνεδρία έληξε και σβήστηκαν όλα.',
};
