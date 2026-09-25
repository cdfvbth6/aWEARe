import type { Category, Condition, Garment, Zone } from '../api/client';
import { capitalize, groupByCategory, joinList } from './format';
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
    ASK_PLACE: 'Μίλα: πες την πόλη',
    CAPTURE: 'Τράβηξε βίντεο',
    ANALYZING: 'Περίμενε, αναλύω τα ρούχα',
    CONFIRM: 'Μίλα: ναι ή όχι',
    RECOMMEND: 'Περίμενε, ετοιμάζω πρόταση',
    LOCATE: 'Επόμενο ρούχο',
    LABEL: 'Βγάλε φωτογραφία της ετικέτας',
    READING_LABEL: 'Περίμενε, διαβάζω την ετικέτα',
    DONE: 'Ξεκίνα από την αρχή',
  },
  listening: 'Σε ακούω…',
  help: {
    IDLE: 'Πάτα την οθόνη για να ξεκινήσουμε. Όποτε θες, κράτα πατημένο και πες «πιο αργά», «πιο γρήγορα» ή «σταμάτα».',
    ACCESS: 'Χρειάζομαι άδεια για την κάμερα και το μικρόφωνο. Πάτα την οθόνη για να σου τη ζητήσει ξανά το κινητό.',
    ASK_OCCASION: 'Πάτα την οθόνη και πες για ποια περίσταση ντύνεσαι και, αν θες, πώς θες να νιώθεις, για παράδειγμα «δουλειά» ή «βραδινή έξοδος, κάτι άνετο».',
    ASK_PLACE: 'Πάτα την οθόνη και πες σε ποια πόλη θα είσαι σήμερα, για να λάβω υπόψη τον καιρό. Ή πες «παράλειψη».',
    CAPTURE:
      'Άπλωσε τα ρούχα σε μια επιφάνεια και κράτα το κινητό από πάνω, με την οθόνη προς εσένα. Πάτα για βίντεο και κράτα το κινητό σταθερό μέχρι να ακούσεις ότι τελείωσα. Κράτα πατημένο για εντολή.',
    ANALYZING: 'Αναλύω τα ρούχα, περίμενε λίγο.',
    CONFIRM: 'Πάτα και πες «ναι» αν η λίστα είναι σωστή ή «όχι» για νέα λήψη.',
    RECOMMEND: 'Ετοιμάζω την πρόταση, περίμενε λίγο.',
    LOCATE: 'Πάτα για το επόμενο ρούχο. Κράτα πατημένο και πες «επανάλαβε», «τέλος» ή «βρες» και το ρούχο.',
    LABEL: 'Κράτα την ετικέτα του ρούχου περίπου μία παλάμη από την κάμερα, με καλό φως, και πάτα την οθόνη. Πες «πίσω» για να γυρίσεις εκεί που ήμασταν.',
    READING_LABEL: 'Διαβάζω την ετικέτα, περίμενε λίγο.',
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
    label: ['ετικέτα', 'ετικέτα πλυσίματος', 'διάβασε την ετικέτα', 'πλύσιμο'],
    back: ['πίσω', 'άκυρο', 'ακύρωση', 'επιστροφή'],
    skip: ['παράλειψη', 'προσπέρασε', 'δεν ξέρω', 'όχι', 'πουθενά'],
    yes: ['ναι', 'σωστά', 'εντάξει', 'μάλιστα', 'οκ', 'οκέι'],
    no: ['όχι', 'λάθος', 'όχι σωστά'],
    next: ['επόμενο', 'επόμενο ρούχο', 'το βρήκα', 'βρήκα', 'πάμε', 'συνέχισε'],
    shoot: ['τράβα', 'φωτογραφία', 'βγάλε φωτογραφία', 'έτοιμο', 'έτοιμος', 'έτοιμη'],
  },

  accessPrompt:
    'Πρώτα χρειάζομαι άδεια για την κάμερα και το μικρόφωνο. Το κινητό θα σε ρωτήσει αμέσως μετά: διάλεξε να επιτρέπεται.',
  accessDenied: `Δεν έχω άδεια για την κάμερα και το μικρόφωνο. ${ALLOW_STEPS}`,
  askOccasion: 'Για ποια περίσταση ντύνεσαι, και πώς θες να νιώθεις; Πάτα την οθόνη και πες μου.',
  askPlace: 'Σε ποια πόλη θα είσαι σήμερα, για τον καιρό; Πάτα και πες την, ή πες «παράλειψη».',
  weatherSummary: (w) => `Καιρός, ${w.place}: σήμερα από ${w.min_c} έως ${w.max_c} βαθμούς, το βράδυ ${w.evening_c}.`,
  weatherUnknown: 'Δεν βρήκα τον καιρό για αυτή την πόλη, οπότε διαλέγω χωρίς αυτόν.',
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
  search: {
    prefixes: ['βρες μου', 'βρες', 'πού είναι', 'ψάξε για', 'ψάξε'],
    garmentWords: {
      shirt: ['πουκάμισο', 'πουκάμισα'],
      tshirt: ['μπλούζα', 'μπλούζες', 'μπλουζάκι', 'κοντομάνικο'],
      trousers: ['παντελόνι', 'παντελόνια'],
      jeans: ['τζιν', 'παντελόνι', 'παντελόνια'],
      jacket: ['ζακέτα', 'ζακέτες', 'μπουφάν', 'σακάκι', 'πανωφόρι'],
      dress: ['φόρεμα', 'φορέματα'],
      skirt: ['φούστα', 'φούστες'],
      shoes: ['παπούτσια', 'παπούτσι', 'αθλητικά', 'μποτάκια'],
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
