import type { Category, Condition, Detergent, GapKind, Garment, Iron, WashGroup, Zone } from '../api/client';
import { capitalize, euros as price, joinList } from './format';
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

const ZONES: Record<Zone, string> = {
  'top-left': 'top left',
  'top-center': 'top middle',
  'top-right': 'top right',
  'mid-left': 'middle left',
  center: 'in the center',
  'mid-right': 'middle right',
  'bottom-left': 'bottom left',
  'bottom-center': 'bottom middle',
  'bottom-right': 'bottom right',
};

// How to allow camera and microphone in Chrome for Android, for a TalkBack user. [PROVISIONAL] check the
// wording against the demo phone's Chrome.
const ALLOW_STEPS =
  'In Chrome, tap the icon left of the address, allow camera and microphone under Permissions, then tap the screen again.';

// Said when the user picks the garment up. "may", "seems": the model can be wrong.
const CONDITIONS: Record<Condition, string> = {
  wrinkled: 'it may need ironing',
  inside_out: 'it seems to be inside out',
};

/** How a garment is called: by its kind, or for "other" by the name the model gave it ("sunglasses"). */
const noun = (g: { category: Category; name?: string | null }): Noun =>
  g.category === 'other' && g.name ? { ...NOUNS.other, bare: g.name } : NOUNS[g.category];
const euros = (value: number) => price(value, '.');

/** Why an offer is said: what was missing today. */
const SHOP_REASONS: Record<GapKind, string> = {
  more_formal: 'for more formal occasions',
  more_casual: 'for more relaxed times',
  warm_layer: 'for cool evenings',
  rain: 'for the rain',
  unstained: 'for the stain',
  missing: 'since I have not seen one among your clothes yet',
};

// CARE.
const DETERGENT: Record<Detergent, string> = {
  white: 'detergent for whites',
  color: 'detergent for colours',
  dark: 'detergent for darks',
  delicate: 'a gentle detergent for delicates',
  regular: 'your usual detergent',
};
const GROUP: Record<WashGroup, { with: string; name: string }> = {
  white: { with: 'the whites', name: 'The whites' },
  light: { with: 'the light colours', name: 'The light colours' },
  color: { with: 'the colours', name: 'The colours' },
  dark: { with: 'the darks', name: 'The darks' },
};
const IRON: Record<Iron, string> = {
  none: 'and it needs no ironing',
  low: 'and give it a quick iron on low',
  medium: 'and give it an iron on medium',
  high: 'and give it an iron on high',
};
const named = (item: Garment) => `the ${item.color} ${noun(item).bare}`;
// Garment numbers, said the same way everywhere: "item three". Ordinals are understood too ("the third").
const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth'];
const garmentName = (n: number) => `item ${number(n)}`;
/** "item one, the blue shirt": the number and what it is, to tell the garments apart. */
const numbered = (item: Garment, n: number) => `${garmentName(n)}, ${named(item)}`;

export const en: Messages = {
  speechLang: 'en-US',
  buttonLabel: {
    IDLE: 'Let us get dressed: tap to start',
    ACCESS: 'Camera and microphone access',
    ASK_OCCASION: 'Speak: say the occasion',
    ASK_PLACE: 'Speak: say the city',
    CAPTURE: 'Record video',
    FLIP: 'Record the back',
    ANALYZING: 'Please wait, analyzing clothes',
    CONFIRM: 'Speak: yes or no',
    RECOMMEND: 'Please wait, preparing a suggestion',
    LOCATE: 'Next item',
    LABEL: 'Take a photo of the label',
    READING_LABEL: 'Please wait, reading the label',
    STAIN: 'Find the stain',
    CARE: 'Next item to wash',
    CALL: 'Video call with a person',
    SHOP: 'Shopping ideas',
    DONE: 'Start over',
  },
  listening: 'Listening…',
  screen: {
    tagline: 'Your voice stylist',
    steps: { occasion: 'Occasion', scan: 'Clothes', outfit: 'Outfit', find: 'Find', care: 'Care' },
    tap: 'Tap anywhere',
    hold: 'Press and hold for a command',
    stepOf: (n, total, name) => `Step ${number(n)} of ${number(total)}: ${name}.`,
    garments: 'Your clothes, by number',
    readerOn: 'Screen reader mode: the app goes quiet and your screen reader reads everything',
    readerOff: 'Leave screen reader mode: the app speaks again',
  },
  garmentShort: (category, color, name) => capitalize(`${color} ${noun({ category, name }).bare}`),
  garmentFull: (chip) => {
    const marks = [chip.inOutfit && 'in the outfit', chip.current && 'the one we are finding', chip.stained && 'may have a stain'];
    const name = `${capitalize(garmentName(chip.number))}: the ${chip.color} ${noun(chip).bare}`;
    return `${[name, ...marks.filter(Boolean)].join(', ')}.`;
  },
  timeoutWarning: 'The session will close in half a minute, for your privacy. Tap anywhere to carry on.',
  help: {
    IDLE: 'Tap the screen to start. At any time, press and hold and say "slower", "faster" or "stop".',
    ACCESS: 'I need access to the camera and microphone. Tap the screen and your phone will ask again.',
    ASK_OCCASION: 'Tap the screen and say the occasion and, if you like, how you want to feel, for example "work" or "night out, something comfy".',
    ASK_PLACE: 'Tap the screen and say which city you will be in today, so I can check the weather. Or say "skip".',
    CAPTURE:
      'Lay the clothes on a surface and hold the phone above them, screen facing you. Tap to record and hold the phone still until I say I am done. Press and hold for a command.',
    FLIP: 'Turn every item over where it lies and tap for the second recording. To skip it, press and hold and say "skip".',
    ANALYZING: 'Analyzing the clothes, one moment.',
    CONFIRM: 'Tap and say "yes" if the list is right, or "no" to record again.',
    RECOMMEND: 'Preparing the suggestion, one moment.',
    LOCATE: 'Tap for the next item. Press and hold and say "repeat", "end" or "find" and the item.',
    LABEL: 'Hold the care label about a palm away from the camera, in good light, and tap the screen. Say "back" to return to where we were.',
    READING_LABEL: 'Reading the label, one moment.',
    STAIN: 'Tap for the next step of finding the stain. Press and hold and say "no" to stop.',
    CARE: 'Tap for the next item. If it has a stain, press and hold and say "find the stain", and say "end" whenever you want to stop.',
    CALL: 'Tap to send a video call link to someone you know. Press and hold and say "no" to go on without a call.',
    SHOP: 'Tap for the next idea. Press and hold and say "no" or "end" to finish.',
    DONE: 'Tap the screen to start over.',
  },
  commands: {
    end: ['end', 'quit', 'exit', 'goodbye', 'finish'],
    repeat: ['repeat', 'again', 'say again', 'say that again', 'what'],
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
    shop: ['shopping', 'what to buy', 'shopping ideas'],
    remember: ['remember me', 'keep my profile'],
    forget: ['forget me', 'delete my profile'],
    stain: ['stain', 'stains'],
    care: ['washing', 'laundry', 'care', 'how do i wash them', 'washing instructions'],
    yes: ['yes', 'yeah', 'yep', 'correct', 'right', 'ok', 'okay'],
    no: ['no', 'nope', 'wrong'],
    next: ['next', 'found it', 'got it', 'continue', 'go on'],
    shoot: ['shoot', 'photo', 'take photo', 'take a photo', 'ready', 'go'],
  },

  accessPrompt: 'First I need access to the camera and microphone. Your phone will ask right after this: choose allow.',
  accessDenied: `I have no access to the camera and microphone. ${ALLOW_STEPS}`,
  askOccasion: 'What is the occasion, and how do you want to feel? Tap the screen and tell me.',
  askPlace: 'Which city will you be in today, for the weather? Tap and say it, or say "skip".',
  weatherSummary: (w) => `Weather in ${w.place}: ${w.min_c} to ${w.max_c} degrees today, ${w.evening_c} in the evening.`,
  weatherUnknown: 'I could not find the weather for that city, so I am choosing without it.',
  occasionAck: (occasion) => `Okay: ${occasion}.`,
  captureInstructions: 'Lay the clothes on a surface, hold the phone still above them and tap the screen.',
  flipInstructions: 'Good, that was the front. Now turn every item over where it lies and tap, so I can see the back too.',
  frontOnlyNote: 'I only looked at the front, so a stain on the back may have escaped me.',
  tooDark: 'It is too dark. Turn on a light and tap again.',
  noCamera: `I cannot access the camera. ${ALLOW_STEPS}`,
  captureError: 'Recording failed. Tap again.',
  captureHints: {
    dark: 'It is dark. Turn on a light.',
    tilted: 'Hold the phone flatter, level with the surface.',
    shaky: 'Hold the phone steadier.',
    recording: 'Recording, keep still.',
  },
  liveEmpty: 'I do not see any clothes yet.',
  liveGarments: (garments) =>
    `${capitalize(joinList(garments.map((g) => `${garmentName(g.number)}, the ${g.color} ${noun(g).bare}`), 'and'))}.`,
  analyzing: 'Analyzing the clothes…',
  stillWorking: 'Still working, one moment.',
  noClothes: 'I do not see any clothes. Lay them under the phone and tap again.',
  inventoryIntro: 'Here they are one by one.',
  inventoryItem: (item, n) => `${capitalize(garmentName(n))}: ${named(item)}, ${ZONES[item.zone]}.`,
  frameIssues: {
    cut_off_left: 'Note: an item is cut off on the left.',
    cut_off_right: 'Note: an item is cut off on the right.',
    cut_off_top: 'Note: an item is cut off at the top.',
    cut_off_bottom: 'Note: an item is cut off at the bottom.',
    too_dark: 'Note: the image is dark.',
    overlapping: 'Note: some items overlap.',
    blurry: 'Note: the image is blurry.',
  },
  numbers: {
    ordinals: ORDINALS.map((word) => [word]),
    cardinals: [['one'], ['two'], ['three'], ['four'], ['five'], ['six'], ['seven'], ['eight'], ['nine'], ['ten'], ['eleven'], ['twelve']],
    prefixes: ['item', 'number'],
  },
  numberingNote: 'To hear them again, say "list", or ask by number, like "item three".',
  noSuchGarment: (total) => `I only see ${number(total)} ${total === 1 ? 'item' : 'items'}. Say "list" to hear them.`,
  notInOutfit: 'That one is not in the outfit I suggested.',
  nowhereYet: 'We have not been to any item yet. Say "list" to hear them.',
  guideHere: 'That is it.',
  confirmQuestion: 'Is that right? Tap and say yes or no.',
  yesOrNo: 'I did not understand. Tap and say yes or no.',
  thinking: 'Great. Thinking about what you could wear…',
  recommendation: (items, numbers) => {
    const [first, ...rest] = items.map((item, i) => numbered(item, numbers[i]));
    return rest.length ? `${capitalize(first)}, goes with ${joinList(rest, 'and')}.` : `I suggest ${first}.`;
  },
  locatePrompt: (first) =>
    `Tap the screen and let us find them, starting with ${garmentName(first)}. Hold the phone above them and I will guide your hand.`,
  locateItem: (item, n) => {
    const cue = item.tactile_cue ? `, with ${item.tactile_cue}` : '';
    const where = `${capitalize(garmentName(n))}: ${named(item)}, ${ZONES[item.zone]}${cue}.`;
    const condition = item.condition.map((code) => CONDITIONS[code]);
    return condition.length ? `${where} ${capitalize(joinList(condition, 'and'))}.` : where;
  },
  guideHints: {
    left: 'Further left.',
    right: 'Further right.',
    up: 'Further up.',
    down: 'Further down.',
    noHand: 'I do not see your hand. Reach under the phone.',
    lost: 'I do not see that item here. Move the phone slowly over the clothes.',
    spotted: 'I see it. Now reach under the phone.',
  },
  garmentFound: (item, n) => `That is ${numbered(item, n)}. Tap for the next one.`,
  needsInventory: 'First I need to film the clothes.',
  stainNone: 'I did not see a stain on the clothes.',
  stainIntro: (item, n) =>
    `The stain is on ${garmentName(n)}, ${named(item)}${item.stain.side === 'back' ? ', on the back' : ''}${item.stain.location ? `: ${item.stain.location}` : ''}. I will guide your hand to it.`,
  stainCloseup: (item) =>
    item.stain.side === 'back'
      ? 'Turn it over to its back, hold the phone steady a hand above it, and tap the screen.'
      : 'Hold the phone steady, a hand above the garment, and tap the screen.',
  stainSearching: 'Looking for the stain…',
  stainPoint: 'Found it. Point with your finger and I will guide you.',
  stainMoved: 'Keep the phone still, as before.',
  stainTouched: (kind, tip) => `${kind ? `That is it, probably ${kind}.` : 'That is it.'}${tip ? ` ${tip}` : ''}`,
  stainNotFound: 'I cannot find the stain in this image. Tap to try again.',
  stainTimeout: 'I stopped guiding. Tap to look for the stain again.',
  stainError: 'Finding the stain failed. Tap to try again.',
  careAfterOutfit: 'You are dressed, well done! Now the clothes that may have a stain, one by one, for washing: getting the advice ready.',
  careIntro: 'Let us go one by one through the clothes that may have a stain, for washing. One moment while I get the advice ready…',
  careNoStain: 'I saw no stain on the clothes, so I have no washing instructions for today.',
  careLabelNote: 'A small note before we start: if a care label says something different, do what the label says.',
  careItem: (item, care, n) => {
    const where = `${capitalize(garmentName(n))}, ${named(item)}, ${ZONES[item.zone]}.`;
    if (!care.machine_washable) return `${where} It does not go in the washing machine: wipe it with a damp cloth.`;
    return `${where} Wash it at ${care.temperature_c} degrees with ${DETERGENT[care.detergent]}, together with ${GROUP[care.wash_group].with}, ${IRON[care.iron]}.`;
  },
  careStain: (care) => {
    const rub =
      care.scrub_stain === null ? '' : care.scrub_stain ? ' You can rub it gently.' : ' Do not rub it: dab it gently with a cloth.';
    return `${care.stain_care ?? ''}${rub}`;
  },
  careFindStain: (item) =>
    `${item.stain.side === 'back' ? 'The stain is on the back. ' : ''}If you want me to guide you to it, press and hold and say "find the stain".`,
  careLoads: (plan, items) => {
    // By number and name: the user sorts them into piles by it, and hears again which one is which.
    const names = (ids: string[]) =>
      ids.flatMap((id) => {
        const index = items.findIndex((item) => item.id === id);
        return index < 0 ? [] : [numbered(items[index], index + 1)];
      });
    const texts = ['And now, how to split them for the washing machine, by their numbers.'];
    for (const load of plan.loads) {
      texts.push(`${GROUP[load.group].name} together, at ${load.temperature_c} degrees: ${joinList(names(load.garment_ids), 'and')}.`);
    }
    const outside = names(plan.garments.filter((care) => !care.machine_washable).map((care) => care.id));
    if (outside.length) texts.push(`Not for the washing machine: ${joinList(outside, 'and')}.`);
    const groups = new Set(plan.loads.map((load) => load.group));
    const whites = groups.has('white') || groups.has('light');
    if (whites && (groups.has('dark') || groups.has('color'))) {
      texts.push('And remember: never whites together with darks or colours, the colours run.');
    }
    texts.push('Say "repeat" to hear it again, or tap to finish.');
    return texts;
  },
  careRetry: 'Tap to try again, or say "end".',
  callOffer: 'I can send a video call link to someone you know, so they can look at the clothes with you. Tap to choose who.',
  callOfferAfterMisses:
    'I am not managing to see the clothes right: I can send a video call link to someone you know. Tap to choose who, or press and hold and say "no" to record again.',
  callMessage: 'Hi! I need help choosing clothes. Join the video call:',
  callShared: 'Sent. Tap to join the call: your phone will ask again for camera and microphone.',
  callNotShared: 'Not sent. Tap to try again, or press and hold and say "no".',
  callUnsupported: 'This browser cannot send the link. Press and hold and say "no" to go on.',
  callJoining: 'Opening the call. Hold the phone above the clothes.',
  shopOffer: 'That is all. Tap for shopping ideas from partner stores for what was missing today, or press and hold and say "end".',
  shopLoading: 'Asking the partner stores…',
  shopDisclosure: (demo) =>
    demo
      ? 'Ideas from example stores, not signed partners yet: they never change the suggestions from your own clothes.'
      : 'Ideas from partner stores: they never change the suggestions from your own clothes.',
  offer: (offer) =>
    `${capitalize(offer.name)}${offer.color ? `, ${offer.color}` : ''}, from ${offer.partner}, ${euros(offer.price_eur)} euros, ${SHOP_REASONS[offer.reason]}.`,
  shopNone: 'I found nothing at the partner stores for today. Have a good day!',
  shopNeedsOutfit: 'Let us pick your clothes first: then I can give shopping ideas.',
  retryShop: 'Tap to try again, or say "end".',
  profileOn:
    'OK: I will remember, on this phone only, what kinds of clothes you have and what you are missing, never photos. Say "forget me" to delete it.',
  profileOff: 'I deleted what I remembered about you from this phone.',
  allDone: 'That is everything. Have a great day!',
  noOutfit: 'I could not find a matching outfit with these clothes. Tap to try again.',
  failures: {
    bad_request: 'Something went wrong.',
    bad_image: 'The image could not be read.',
    image_too_dark: 'The image is too dark.',
    llm_failed: 'The analysis failed.',
    llm_invalid_json: 'The analysis failed.',
    timeout: 'The answer took too long.',
    upstream_unavailable: 'The service is not available right now.',
    internal: 'Something went wrong.',
    network: 'There is no internet connection.',
  },
  retryAnalyze: 'Tap to record again.',
  retryRecommend: 'Tap and say "yes" to try again.',
  didntHear: 'I did not hear you. Tap and say it again.',
  didntUnderstand: 'I did not understand. Say "help" for instructions.',
  micDenied: `I cannot access the microphone. ${ALLOW_STEPS}`,
  sttUnsupported: 'This browser cannot recognize speech. Please use Chrome.',
  listenError: 'I could not listen. Check the connection and tap again.',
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
  labelInstructions: 'Hold the label about a palm away from the camera and tap the screen.',
  readingLabel: 'Reading the label…',
  careLabel: (parts) => `The label says: ${joinList(parts, 'and')}.`,
  labelUnreadable: 'I could not read the label. Bring it closer, in good light, and tap again.',
  labelBack: 'Tap the screen to carry on from where we were.',
  retryLabel: 'Tap to photograph the label again.',
  slower: 'Okay, slower.',
  faster: 'Okay, faster.',
  slowest: 'This is the slowest I can go.',
  fastest: 'This is the fastest I can go.',
  captureStopped: 'I stopped filming. Tap to start again.',
  goodbye: 'Goodbye! I kept nothing from this session.',
  timeout: 'The session timed out and everything was cleared.',
};
