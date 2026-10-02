import type { Category, Condition, Detergent, Garment, Iron, WashGroup } from '../api/client';
import { capitalize, joinList, manyPhotos, photoOf, sideAmong, type Side, type WeatherBand } from './format';
import type { Messages } from './types';

type Noun = { one: string; many: string; bare: string };

const NOUNS: Record<Category, Noun> = {
  shirt: { one: 'shirt', many: 'shirts', bare: 'shirt' },
  tshirt: { one: 't-shirt', many: 't-shirts', bare: 't-shirt' },
  sweater: { one: 'sweater', many: 'sweaters', bare: 'sweater' },
  hoodie: { one: 'hoodie', many: 'hoodies', bare: 'hoodie' },
  cardigan: { one: 'cardigan', many: 'cardigans', bare: 'cardigan' },
  jacket: { one: 'jacket', many: 'jackets', bare: 'jacket' },
  blazer: { one: 'blazer', many: 'blazers', bare: 'blazer' },
  coat: { one: 'coat', many: 'coats', bare: 'coat' },
  vest: { one: 'vest', many: 'vests', bare: 'vest' },
  trousers: { one: 'pair of trousers', many: 'pairs of trousers', bare: 'trousers' },
  jeans: { one: 'pair of jeans', many: 'pairs of jeans', bare: 'jeans' },
  shorts: { one: 'pair of shorts', many: 'pairs of shorts', bare: 'shorts' },
  leggings: { one: 'pair of leggings', many: 'pairs of leggings', bare: 'leggings' },
  tights: { one: 'pair of tights', many: 'pairs of tights', bare: 'tights' },
  skirt: { one: 'skirt', many: 'skirts', bare: 'skirt' },
  dress: { one: 'dress', many: 'dresses', bare: 'dress' },
  jumpsuit: { one: 'jumpsuit', many: 'jumpsuits', bare: 'jumpsuit' },
  shoes: { one: 'pair of shoes', many: 'pairs of shoes', bare: 'shoes' },
  socks: { one: 'pair of socks', many: 'pairs of socks', bare: 'socks' },
  sleepwear: { one: 'pair of pyjamas', many: 'pairs of pyjamas', bare: 'pyjamas' },
  underwear: { one: 'piece of underwear', many: 'pieces of underwear', bare: 'underwear' },
  swimwear: { one: 'swimsuit', many: 'swimsuits', bare: 'swimsuit' },

  tie: { one: 'tie', many: 'ties', bare: 'tie' },
  belt: { one: 'belt', many: 'belts', bare: 'belt' },
  scarf: { one: 'scarf', many: 'scarves', bare: 'scarf' },
  hat: { one: 'hat', many: 'hats', bare: 'hat' },
  gloves: { one: 'pair of gloves', many: 'pairs of gloves', bare: 'gloves' },
  bag: { one: 'bag', many: 'bags', bare: 'bag' },
  other: { one: 'other item', many: 'other items', bare: 'item' },
};

const NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const number = (n: number) => (n < NUMBERS.length ? NUMBERS[n] : String(n));

const SIDES: Record<Side, string> = { left: 'on the left', center: 'in the center', right: 'on the right' };
// Up to MAX_PHOTOS (voice/flow.ts; a test checks).
const PHOTO_FROM = ['', 'first', 'second', 'third', 'fourth', 'fifth'];
const PHOTO_IN = PHOTO_FROM.map((nth) => (nth ? `in the ${nth} photo` : ''));
/** "from the second photo, on the left"; with two photos only. */
const from = (item: Garment, laidOut: readonly Garment[], photoWord: boolean) =>
  `from the ${PHOTO_FROM[photoOf(item)]}${photoWord ? ' photo' : ''}, ${spot(item, laidOut)}`;
/** Where a garment lies among the others of its photo: left, right, or between them (`sideAmong`). */
const spot = (item: Garment, laidOut: readonly Garment[]) => SIDES[sideAmong(item, laidOut)];
/** Its spot, after its photo when the garments come from two ("στην πρώτη φωτογραφία, αριστερά"). */
const place = (item: Garment, laidOut: readonly Garment[]) =>
  manyPhotos(laidOut) ? `${PHOTO_IN[photoOf(item)]}, ${spot(item, laidOut)}` : spot(item, laidOut);

const WEATHER: Record<WeatherBand, string> = {
  hot: 'It is very hot today.',
  warm: 'It is warm today.',
  mild: 'It is mild today.',
  cold: 'It is cold today.',
  freezing: 'It is very cold today.',
};

// How to allow camera and microphone in Chrome for Android, for a TalkBack user. [PROVISIONAL] check the
// wording against the demo phone's Chrome.
const ALLOW_STEPS =
  'In Chrome, tap the icon left of the address, allow camera and microphone under Permissions, then tap the screen again.';
// How to answer and how to say a command, in the same words everywhere: the user cannot see that the app waits.
const TAP_SAY = 'Tap the screen and, after the beep,';
const HOLD_SAY = 'press and hold the screen and, after the beep, say';

// Said when the user picks the garment up. "may", "seems": the model can be wrong.
const CONDITIONS: Record<Condition, string> = {
  wrinkled: 'may need ironing',
  inside_out: 'seems inside out',
};

/** How a garment is called: by its kind, or for "other" by the name the model gave it ("sunglasses"). */
const noun = (g: { category: Category; name?: string | null }): Noun =>
  g.category === 'other' && g.name ? { ...NOUNS.other, bare: g.name } : NOUNS[g.category];

// CARE.
// The usual detergent is not said: only one that matters.
const DETERGENT: Record<Detergent, string> = {
  white: 'detergent for whites',
  color: 'detergent for colours',
  dark: 'detergent for darks',
  delicate: 'gentle detergent',
  regular: '',
};
const GROUP: Record<WashGroup, { with: string; name: string }> = {
  white: { with: 'the whites', name: 'The whites' },
  light: { with: 'the light colours', name: 'The light colours' },
  color: { with: 'the colours', name: 'The colours' },
  dark: { with: 'the darks', name: 'The darks' },
};
const IRON: Record<Iron, string> = {
  none: 'no ironing',
  low: 'iron on low',
  medium: 'iron on medium',
  high: 'iron on high',
};
const named = (item: Garment) => `the ${item.color} ${noun(item).bare}`;
// Garments are said by where they lie, never by number; "the third" is still understood (the reading order).
const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth'];
/** "On the left: the blue shirt." */
const placed = (item: Garment, laidOut: readonly Garment[]) => `${capitalize(place(item, laidOut))}: ${named(item)}`;

/** "a stain on the right sleeve" or "a possible stain on the back"; empty when no stain was seen. */
const stainSaid = (item: Garment) => {
  if (item.stain.level === 'none') return '';
  const where = [item.stain.side === 'back' ? 'on the back' : '', item.stain.location ?? ''].filter(Boolean).join(', ');
  return `${item.stain.level === 'likely' ? 'a stain' : 'a possible stain'}${where ? ` ${where}` : ''}`;
};

/** What is wrong with a garment, as clauses: "with a hole at the heel and a stain", "may need ironing". */
const flaws = (item: Garment): string[] => {
  const has = [item.damage ?? '', stainSaid(item)].filter(Boolean);
  return [...(has.length ? [`with ${joinList(has, 'and')}`] : []), ...item.condition.map((code) => CONDITIONS[code])];
};

export const en: Messages = {
  speechLang: 'en-US',
  buttonLabel: {
    IDLE: 'Let us get dressed: tap anywhere to start',
    ACCESS: 'Camera and microphone access',
    ASK_OCCASION: 'Speak: say the occasion',
    ASK_PLACE: 'Speak: which city are you going to?',
    CAPTURE: 'Record video',
    FLIP: 'Record the back',
    ANALYZING: 'Please wait, analyzing clothes',
    CONFIRM: 'Speak: yes or no',
    ASK_MORE: 'Speak: more clothes?',
    RECOMMEND: 'Please wait, preparing a suggestion',
    LOCATE: 'Next item',
    LABEL: 'Take a photo of the label',
    READING_LABEL: 'Please wait, reading the label',
    STAIN: 'Find the stain',
    CARE: 'Next item to wash',
    CALL: 'Video call with a person',
    DONE: 'Start over',
  },
  listening: 'Listening…',
  screen: {
    tagline: 'Your voice stylist',
    steps: { occasion: 'Occasion', scan: 'Clothes', outfit: 'Outfit', find: 'Find', care: 'Care' },
    tap: 'Tap anywhere',
    hold: 'Press and hold for a command',
    stepOf: (n, total, name) => `Step ${number(n)} of ${number(total)}: ${name}.`,
    garments: 'Your clothes',
    readerOn: 'Screen reader mode: the app goes quiet and your screen reader reads everything',
    readerOff: 'Leave screen reader mode: the app speaks again',
  },
  garmentShort: (category, color, name) => capitalize(`${color} ${noun({ category, name }).bare}`),
  garmentFull: (chip) => {
    const marks = [
      chip.inOutfit && 'in the outfit',
      chip.current && 'the one we are finding',
      chip.damaged && 'is damaged',
      chip.stained && 'may have a stain',
      chip.wrinkled && 'may need ironing',
    ];
    const name = capitalize(`${chip.color} ${noun(chip).bare}`);
    return `${[name, ...marks.filter(Boolean)].join(', ')}.`;
  },
  timeoutWarning: 'The session will close in half a minute, for your privacy. Tap anywhere to carry on.',
  help: {
    IDLE: 'Tap the screen to start. At any time, press and hold the screen and say "slower", "faster", "stop", "repeat" or "restart".',
    ACCESS: 'I need access to the camera and microphone. Tap the screen and your phone will ask again.',
    ASK_OCCASION: 'Tap the screen and say the occasion and, if you like, how you want to feel, for example "work" or "night out, something comfy".',
    ASK_PLACE: 'Tap the screen and say which city you are going to today, so I can check the weather. Or say "skip".',
    CAPTURE:
      'Lay the clothes on a surface and hold the phone above them, screen facing you. Tap the screen to record and hold the phone still until I say I am done. Press and hold for a command.',
    FLIP: 'Turn every item over where it lies and tap for the second recording. To skip it, press and hold the screen and say "skip".',
    ANALYZING: 'Analyzing the clothes, one moment.',
    CONFIRM: 'Tap the screen and say "yes" to continue, or "no" to record again.',
    ASK_MORE: 'Tap the screen and say "yes" to photograph your other clothes too, or "no" and I will choose from these.',
    RECOMMEND: 'Preparing the suggestion, one moment.',
    LOCATE: 'Tap the screen for the next item. Press and hold the screen and say "repeat", "end" or "find" and the item.',
    LABEL: 'Hold the care label about a palm away from the camera, in good light, and tap the screen. Press and hold the screen and say "back" to return to where we were.',
    READING_LABEL: 'Reading the label, one moment.',
    STAIN: 'Tap the screen for the next step of finding the stain. Press and hold the screen and say "no" to stop.',
    CARE: 'Tap the screen for the next item. If it has a stain, press and hold the screen and say "find the stain", and say "end" whenever you want to stop.',
    CALL: 'Tap the screen to send a video call link to someone you know. Press and hold the screen and say "no" to go on without a call.',
    DONE: 'Tap the screen to start over.',
  },
  commands: {
    end: ['end', 'quit', 'exit', 'goodbye', 'finish'],
    restart: ['restart', 'start again', 'start over', 'from the beginning', 'from the start', 'redo'],
    repeat: ['repeat', 'again', 'say again', 'say that again', 'what'],
    greek: ['greek', 'in greek', 'greek please', 'ελληνικά'],
    english: ['english', 'in english'],
    help: ['help', 'what do i do'],
    stop: ['stop', 'quiet', 'be quiet', 'silence'],
    slower: ['slower', 'slow down', 'more slowly'],
    faster: ['faster', 'speed up', 'more quickly'],
    label: ['label', 'care label', 'washing label', 'read the label'],
    back: ['back', 'go back', 'cancel'],

    list: ['list', 'which are they', 'all the clothes'],
    where: ['where were we', 'where am i'],
    // Not "video call": dressing for a video call is an occasion.
    call: ['volunteer', 'human', 'a person', 'someone to help'],
    skip: ['skip', 'no', 'nowhere', 'not sure', 'front only'],
    stain: ['stain', 'stains'],
    care: ['washing', 'laundry', 'care', 'how do i wash them', 'washing instructions'],
    yes: ['yes', 'yeah', 'yep', 'correct', 'right', 'ok', 'okay'],
    no: ['no', 'nope', 'wrong'],
    next: ['next', 'found it', 'got it', 'continue', 'go on'],
    shoot: ['shoot', 'photo', 'take photo', 'take a photo', 'ready', 'go'],
  },

  startPrompt: 'Hi, I am your voice stylist. Tap anywhere on the screen to start.',
  accessPrompt: 'Your phone will ask for the camera and microphone: choose allow.',
  accessDenied: `I have no access to the camera and microphone. ${ALLOW_STEPS}`,
  welcome: `Welcome! Whenever you need help, ${HOLD_SAY} "help".`,
  askOccasion: `What are you dressing for? ${TAP_SAY} tell me.`,
  askPlace: `Which city will you be in today, for the weather? ${TAP_SAY} say the city or "skip".`,
  weatherIn: (place, band) => `In ${place} today, ${WEATHER[band].charAt(0).toLowerCase()}${WEATHER[band].slice(1, -7)}.`,
  outfitIntro: 'Here is your outfit.',
  weatherUnknown: 'No weather found.',
  gotIt: 'Okay, got it.',
  captureInstructions: 'Lay the clothes flat on a bed or table, side by side, not touching. Hold the phone level above them at chest height, tap the screen and follow my directions until I say "Analyzing".',
  flipInstructions: 'Turn them over and tap the screen.',
  frontOnlyNote: 'I only saw the front.',
  tooDark: 'Too dark. Turn on a light and tap the screen.',
  noCamera: `I cannot access the camera. ${ALLOW_STEPS}`,
  captureError: 'Recording failed. Tap the screen to try again.',
  captureHints: {
    dark: 'Turn on a light.',
    tilted: 'Hold the phone level.',
    shaky: 'Steadier.',
    recording: 'Steady, recording.',
  },
  liveEmpty: 'No clothes in view. Move the phone slowly over them.',
  analyzing: 'Analyzing the clothes, it takes a few seconds. You can lower the phone.',
  stillWorking: 'One moment more.',
  noClothes: 'I see no clothes. Tap the screen to record again.',
  inventoryIntro: 'I see:',
  // One short sentence: "On the left, the white t-shirt, with a possible stain on the chest."
  inventoryItem: (item, laidOut) => {
    const said = flaws(item);
    const where = `${capitalize(place(item, laidOut))}, ${named(item)}`;
    return `${where}${said.length ? `, ${joinList(said, 'and')}` : ''}${item.damage ? ': better not' : ''}.`;
  },
  frameFixes: {
    cut_off_left: 'Move the phone a little to the left.',
    cut_off_right: 'Move the phone a little to the right.',
    cut_off_top: 'Move the phone a little up.',
    cut_off_bottom: 'Move the phone a little down.',
    too_dark: 'Turn on a light.',
    overlapping: 'Spread the clothes a little apart.',
    blurry: 'Hold the phone steady.',
  },
  numbers: {
    ordinals: ORDINALS.map((word) => [word]),
    cardinals: [['one'], ['two'], ['three'], ['four'], ['five'], ['six'], ['seven'], ['eight'], ['nine'], ['ten'], ['eleven'], ['twelve']],
    prefixes: ['item', 'number'],
  },
  noSuchGarment: (total) => `I only see ${number(total)} ${total === 1 ? 'item' : 'items'}. ${capitalize(HOLD_SAY)} "list" to hear them.`,
  notInOutfit: 'That one is not in the outfit I suggested.',
  nowhereYet: `We have not been to any item yet. ${capitalize(HOLD_SAY)} "list" to hear them.`,
  guideHere: 'That is it.',
  askMore: `Do you have more clothes? ${TAP_SAY} say "yes" or "no".`,
  captureMore: 'Put these clothes aside and lay out the next ones the same way. Then hold the phone above them and tap the screen.',
  yesOrNo: `${TAP_SAY} say "yes" or "no".`,
  thinking: 'Thinking…',
  // From two photos, each garment with its photo: "Take the t-shirt from the second photo, on the left, and the
  // shorts from the first, on the right." The word "photo" once.
  recommendation: (items, laidOut) => {
    if (!manyPhotos(laidOut)) return `Pick ${joinList(items.map((item) => `the ${noun(item).bare} ${place(item, laidOut)}`), 'and')}.`;
    const parts = items.map((item, i) => `the ${noun(item).bare} ${from(item, laidOut, i === 0)}`);
    return `Take ${parts.length > 1 ? `${parts.slice(0, -1).join(', ')}, and ${parts[parts.length - 1]}` : parts[0]}.`;
  },
  locateItem: (item, laidOut) => {
    const cue = item.tactile_cue ? `, with ${item.tactile_cue}` : '';
    const where = `${placed(item, laidOut)}${cue}.`;
    const condition = item.condition.map((code) => CONDITIONS[code]);
    return condition.length ? `${where} ${capitalize(joinList(condition, 'and'))}.` : where;
  },
  guideHints: {
    left: 'Further left.',
    right: 'Further right.',
    up: 'Further up.',
    down: 'Further down.',
    noHand: 'Bring your hand under the phone.',
    lost: 'Move the phone slowly.',
    spotted: 'I see it. Reach out.',
  },
  guideStart: 'Hold the phone above the clothes and put your hand under it: I will guide you.',
  garmentFound: 'That is it. Tap the screen for the next one.',
  needsInventory: 'First I need to film the clothes.',
  stainNone: 'I did not see a stain on the clothes.',
  stainIntro: (item, laidOut) => {
    const where = [item.stain.side === 'back' ? 'on the back' : '', item.stain.location ?? ''].filter(Boolean).join(', ');
    return `The stain: on the ${noun(item).bare} ${place(item, laidOut)}${where ? `, ${where}` : ''}.`;
  },
  stainCloseup: (item) =>
    item.stain.side === 'back'
      ? "Turn it over, hold the phone a hand's length above it and tap the screen."
      : "Find that spot with your hand, hold the phone a hand's length above it and tap the screen.",
  stainSearching: 'Looking for the stain…',
  stainPoint: 'Found it. Keep the phone still and bring one finger under it: I will guide you.',
  stainMoved: 'Keep the phone still.',
  stainTouched: (kind, tip) => `${kind ? `That is it, probably ${kind}.` : 'That is it.'}${tip ? ` ${tip}` : ''}`,
  stainNotFound: 'I see no stain there. Moving on.',
  stainTimeout: 'I stopped. Tap the screen to continue.',
  stainError: 'That did not work. Tap the screen to try again.',
  careAfterOutfit: 'Well done! Now, the washing.',
  careIntro: 'On to the washing…',
  careNoStain: 'I saw no stain, nothing to wash.',
  careLabelNote: 'The care label has the last word.',
  // Everything the plan says, in few words: "The white t-shirt: 40 degrees, with the light colours, no ironing."
  careItem: (item, care) => {
    const name = capitalize(named(item));
    if (!care.machine_washable) return `${name}: no washing machine, a damp cloth only.`;
    const parts = [`${care.temperature_c} degrees`, `with ${GROUP[care.wash_group].with}`, DETERGENT[care.detergent], IRON[care.iron]];
    return `${name}: ${parts.filter(Boolean).join(', ')}.`;
  },
  careStain: (care) => {
    const rub = care.scrub_stain === null ? '' : care.scrub_stain ? ' Rub gently.' : ' Do not rub, dab with a cloth.';
    return `${care.stain_care ?? ''}${rub}`.trim();
  },
  careFindStain: (item) =>
    `${item.stain.side === 'back' ? 'The stain is on the back. ' : ''}To go there, ${HOLD_SAY} "find the stain".`,
  careLoads: (plan, items) => {
    // By name and place: the user sorts them into piles, and hears again which one is which.
    const names = (ids: string[]) =>
      ids.flatMap((id) => {
        const item = items.find((garment) => garment.id === id);
        return item ? [`${named(item)} ${place(item, items)}`] : [];
      });
    const texts = ['For the machine:'];
    for (const load of plan.loads) {
      texts.push(`${GROUP[load.group].name} together, at ${load.temperature_c} degrees: ${joinList(names(load.garment_ids), 'and')}.`);
    }
    const outside = names(plan.garments.filter((care) => !care.machine_washable).map((care) => care.id));
    if (outside.length) texts.push(`Not for the washing machine: ${joinList(outside, 'and')}.`);
    const groups = new Set(plan.loads.map((load) => load.group));
    const whites = groups.has('white') || groups.has('light');
    if (whites && (groups.has('dark') || groups.has('color'))) {
      texts.push('Never whites with darks or colours.');
    }
    return texts;
  },
  careRetry: 'Can you send it again? Tap the screen, or press and hold it and say "end".',
  callOffer: 'I can send a video call link to someone you know, so they can look at the clothes with you. Tap the screen to choose who.',
  callOfferAfterMisses:
    'I am not managing to see the clothes right: I can send a video call link to someone you know. Tap the screen to choose who, or press and hold the screen and say "no" to record again.',
  callMessage: 'Hi! I need help choosing clothes. Join the video call:',
  callShared: 'Sent. Tap the screen to join the call: your phone will ask again for camera and microphone.',
  callNotShared: 'Not sent. Tap the screen to try again, or press and hold the screen and say "no".',
  callUnsupported: 'This browser cannot send the link. Press and hold the screen and say "no" to go on.',
  callJoining: 'Opening the call. Hold the phone above the clothes.',
  allDone: 'Have a great day!',
  tapToRestart: 'Tap the screen to restart.',
  tapToContinue: 'Tap the screen to continue.',
  noOutfit: 'No outfit found.',
  failures: {
    bad_request: 'That did not work this time.',
    bad_image: 'The image could not be read.',
    image_too_dark: 'The image is too dark.',
    llm_failed: 'That did not work this time.',
    llm_invalid_json: 'That did not work this time.',
    timeout: 'That did not work this time.',
    upstream_unavailable: 'That did not work this time.',
    internal: 'That did not work this time.',
    network: 'There is no connection.',
  },
  retryAnalyze: 'Can you send it again? Tap the screen to record.',
  retryRecommend: `Can you send it again? ${TAP_SAY} say "yes".`,
  didntHear: `I did not hear you. ${TAP_SAY} say it again.`,
  didntUnderstand: `I did not understand. ${TAP_SAY} say it again, or say "help".`,
  micDenied: `I cannot access the microphone. ${ALLOW_STEPS}`,
  sttUnsupported: 'This browser cannot recognize speech. Please use Chrome.',
  listenError: 'I could not listen. Check the connection and tap the screen again.',
  search: {
    prefixes: ['find me', 'find', 'where is', 'where are', 'look for'],
    garmentWords: {
      shirt: ['shirt', 'shirts', 'blouse'],
      tshirt: ['t-shirt', 'tshirt', 'tee', 'top'],
      sweater: ['sweater', 'jumper', 'pullover'],
      hoodie: ['hoodie', 'sweatshirt'],
      cardigan: ['cardigan'],
      jacket: ['jacket'],
      blazer: ['blazer'],
      coat: ['coat', 'overcoat'],
      vest: ['vest', 'waistcoat', 'gilet'],
      trousers: ['trousers', 'pants', 'slacks'],
      jeans: ['jeans', 'pants', 'trousers'],
      shorts: ['shorts'],
      leggings: ['leggings'],
      tights: ['tights', 'stockings', 'pantyhose'],
      skirt: ['skirt'],
      dress: ['dress'],
      jumpsuit: ['jumpsuit', 'overalls'],
      shoes: ['shoes', 'shoe', 'sneakers', 'boots', 'slippers'],
      socks: ['socks', 'sock'],
      sleepwear: ['pyjamas', 'pajamas', 'nightgown', 'bathrobe'],
      underwear: ['underwear', 'briefs', 'boxers', 'knickers', 'bra'],
      swimwear: ['swimsuit', 'swimwear', 'bikini', 'trunks'],

      tie: ['tie'],
      belt: ['belt'],
      scarf: ['scarf', 'scarves'],
      hat: ['hat', 'cap', 'beanie'],
      gloves: ['gloves', 'glove'],
      bag: ['bag', 'handbag', 'backpack'],
      other: [],
    },
  },
  foundNone: 'I found nothing like that among the clothes I saw.',
  foundMany: (count) => `I found ${number(count)}:`,
  nothingSeenYet: 'I have not seen your clothes yet. Take the video first.',
  careSymbols: {
    machine_wash: 'machine wash',
    hand_wash: 'hand wash only',
    do_not_wash: 'do not wash in water',
    bleach_ok: 'bleach allowed',
    no_bleach: 'no bleach',
    tumble_dry_low: 'tumble dry low',
    tumble_dry_normal: 'tumble dry normal',
    do_not_tumble_dry: 'do not tumble dry',
    line_dry: 'hang to dry',
    dry_flat: 'dry flat',
    iron_low: 'iron on low',
    iron_medium: 'iron on medium',
    iron_high: 'iron on high',
    do_not_iron: 'do not iron',
    dry_clean: 'dry clean',
    do_not_dry_clean: 'do not dry clean',
  },
  washAt: (celsius) => `wash at up to ${celsius} degrees`,
  labelInstructions:
    'Find the label, usually inside the collar or on a side seam. Hold it a palm away from the camera on the back of the phone, and tap the screen.',
  readingLabel: 'Reading the label…',
  careLabel: (parts) => `The label says: ${joinList(parts, 'and')}.`,
  labelUnreadable: 'I could not read the label. Bring it closer, in good light, and tap the screen again.',
  labelBack: 'Tap the screen to carry on from where we were.',
  retryLabel: 'Can you send it again? Tap the screen to photograph the label.',
  slower: 'Okay, slower.',
  faster: 'Okay, faster.',
  slowest: 'This is the slowest I can go.',
  fastest: 'This is the fastest I can go.',
  captureStopped: 'I stopped filming. Tap the screen to start again.',
  goodbye: 'Goodbye! I kept nothing from this session.',
  timeout: 'The session timed out and everything was cleared.',
};
