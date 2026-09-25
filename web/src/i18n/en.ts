import type { Category, Condition, Detergent, GapKind, Garment, Iron, WashGroup, Zone } from '../api/client';
import { capitalize, euros as price, groupByCategory, joinList } from './format';
import type { Messages } from './types';

type Noun = { one: string; many: string; bare: string };

const NOUNS: Record<Category, Noun> = {
  shirt: { one: 'shirt', many: 'shirts', bare: 'shirt' },
  tshirt: { one: 't-shirt', many: 't-shirts', bare: 't-shirt' },
  trousers: { one: 'pair of trousers', many: 'pairs of trousers', bare: 'trousers' },
  jeans: { one: 'pair of jeans', many: 'pairs of jeans', bare: 'jeans' },
  jacket: { one: 'jacket', many: 'jackets', bare: 'jacket' },
  dress: { one: 'dress', many: 'dresses', bare: 'dress' },
  skirt: { one: 'skirt', many: 'skirts', bare: 'skirt' },
  shoes: { one: 'pair of shoes', many: 'pairs of shoes', bare: 'shoes' },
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

const noun = (item: Garment) => NOUNS[item.category];
const euros = (value: number) => price(value, '.');

const named = (item: Garment) => `the ${item.color} ${noun(item).bare}`;
const ORDINALS = ['first wash', 'second wash', 'third wash', 'fourth wash'];
const WASH_GROUPS: Record<WashGroup, string> = {
  white: 'the whites',
  light: 'the light colours',
  color: 'the colours',
  dark: 'the darks',
};
const DETERGENTS: Record<Detergent, string> = {
  white: 'detergent for whites',
  color: 'colour detergent',
  dark: 'detergent for darks',
  delicate: 'detergent for delicates',
  regular: 'regular detergent',
};
const IRON_LEVELS: Record<Exclude<Iron, 'none'>, string> = { low: 'low', medium: 'medium', high: 'high' };

/** Why an offer is said: what was missing today. */
const SHOP_REASONS: Record<GapKind, string> = {
  more_formal: 'for more formal occasions',
  more_casual: 'for more relaxed times',
  warm_layer: 'for cool evenings',
  rain: 'for the rain',
  unstained: 'for the stain',
  missing: 'since I have not seen one among your clothes yet',
};

export const en: Messages = {
  speechLang: 'en-US',
  buttonLabel: {
    IDLE: 'aWEARe. Start',
    ACCESS: 'Camera and microphone access',
    ASK_OCCASION: 'Speak: say the occasion',
    ASK_PLACE: 'Speak: say the city',
    CAPTURE: 'Record video',
    ANALYZING: 'Please wait, analyzing clothes',
    CONFIRM: 'Speak: yes or no',
    RECOMMEND: 'Please wait, preparing a suggestion',
    LOCATE: 'Next item',
    LABEL: 'Take a photo of the label',
    READING_LABEL: 'Please wait, reading the label',
    STAIN: 'Find the stain',
    CALL: 'Video call with a person',
    SHOP: 'Shopping ideas',
    CARE: 'Washing instructions',
    DONE: 'Start over',
  },
  listening: 'Listening…',
  help: {
    IDLE: 'Tap the screen to start. At any time, press and hold and say "slower", "faster" or "stop".',
    ACCESS: 'I need access to the camera and microphone. Tap the screen and your phone will ask again.',
    ASK_OCCASION: 'Tap the screen and say the occasion and, if you like, how you want to feel, for example "work" or "night out, something comfy".',
    ASK_PLACE: 'Tap the screen and say which city you will be in today, so I can check the weather. Or say "skip".',
    CAPTURE:
      'Lay the clothes on a surface and hold the phone above them, screen facing you. Tap to record and hold the phone still until I say I am done. Press and hold for a command.',
    ANALYZING: 'Analyzing the clothes, one moment.',
    CONFIRM: 'Tap and say "yes" if the list is right, or "no" to record again.',
    RECOMMEND: 'Preparing the suggestion, one moment.',
    LOCATE: 'Tap for the next item. Press and hold and say "repeat", "end" or "find" and the item.',
    LABEL: 'Hold the care label about a palm away from the camera, in good light, and tap the screen. Say "back" to return to where we were.',
    READING_LABEL: 'Reading the label, one moment.',
    STAIN: 'Tap for the next step of finding the stain. Press and hold and say "no" to stop.',
    CALL: 'Tap to send a video call link to someone you know. Press and hold and say "no" to go on without a call.',
    SHOP: 'Tap for the next idea. Press and hold and say "no" or "end" to finish.',
    CARE: 'Tap for the next washing step. Press and hold and say "back" to return to where we were.',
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
    skip: ['skip', 'no', 'nowhere', 'not sure'],
    // Not "video call": dressing for a video call is an occasion.
    call: ['volunteer', 'human', 'a person', 'someone to help'],
    care: ['how do i wash them', 'how to wash', 'washing machine', 'washing instructions'],
    shop: ['shopping', 'what to buy', 'shopping ideas'],
    remember: ['remember me', 'keep my profile'],
    forget: ['forget me', 'delete my profile'],
    stain: ['stain', 'stains'],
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
  tooDark: 'It is too dark. Turn on a light and tap again.',
  noCamera: `I cannot access the camera. ${ALLOW_STEPS}`,
  captureError: 'Recording failed. Tap again.',
  captureHints: {
    dark: 'It is dark. Turn on a light.',
    tilted: 'Hold the phone flatter, level with the surface.',
    shaky: 'Hold the phone steadier.',
    recording: 'Recording, keep still.',
  },
  liveCount: (garments) =>
    garments === 0 ? 'I do not see any clothes yet.' : `I see ${number(garments)} ${garments === 1 ? 'item' : 'items'}.`,
  analyzing: 'Analyzing the clothes…',
  stillWorking: 'Still working, one moment.',
  noClothes: 'I do not see any clothes. Lay them under the phone and tap again.',
  inventorySummary: (items) => {
    const total = `${number(items.length)} ${items.length === 1 ? 'item' : 'items'}`;
    const groups = groupByCategory(items).map(({ category, count }) => {
      const n = NOUNS[category];
      return `${number(count)} ${count === 1 ? n.one : n.many}`;
    });
    return `I see ${total}: ${joinList(groups, 'and')}.`;
  },
  frameIssues: {
    cut_off_left: 'Note: an item is cut off on the left.',
    cut_off_right: 'Note: an item is cut off on the right.',
    cut_off_top: 'Note: an item is cut off at the top.',
    cut_off_bottom: 'Note: an item is cut off at the bottom.',
    too_dark: 'Note: the image is dark.',
    overlapping: 'Note: some items overlap.',
    blurry: 'Note: the image is blurry.',
  },
  confirmQuestion: 'Is that right? Tap and say yes or no.',
  yesOrNo: 'I did not understand. Tap and say yes or no.',
  thinking: 'Great. Thinking about what you could wear…',
  recommendation: (items) =>
    `I suggest: ${joinList(
      items.map((item) => `the ${item.color} ${noun(item).bare}`),
      'and',
    )}.`,
  locatePrompt: 'Tap the screen and I will tell you where each one is. Hold the phone above them and I will guide your hand.',
  locateItem: (item) => {
    const cue = item.tactile_cue ? `, with ${item.tactile_cue}` : '';
    const where = `${capitalize(`the ${item.color} ${noun(item).bare}`)}, ${ZONES[item.zone]}${cue}.`;
    const condition = item.condition.map((code) => CONDITIONS[code]);
    return condition.length ? `${where} ${capitalize(joinList(condition, 'and'))}.` : where;
  },
  guideHints: {
    left: 'Further left.',
    right: 'Further right.',
    up: 'Further up.',
    down: 'Further down.',
    noHand: 'I do not see your hand. Reach under the phone.',
    found: 'That is it. Tap for the next one.',
  },
  stainNeedsList: 'First I need to film the clothes.',
  stainNone: 'I did not see a stain on the clothes.',
  stainIntro: (item) =>
    `The stain is on the ${item.color} ${noun(item).bare}${item.stain.location ? `: ${item.stain.location}` : ''}. I will guide your hand to it.`,
  stainCloseup: 'Hold the phone steady, a hand above the garment, and tap the screen.',
  stainSearching: 'Looking for the stain…',
  stainPoint: 'Found it. Point with your finger and I will guide you.',
  stainMoved: 'Keep the phone still, as before.',
  stainTouched: (kind, tip) => `${kind ? `That is it, probably ${kind}.` : 'That is it.'}${tip ? ` ${tip}` : ''}`,
  stainNotFound: 'I cannot find the stain in this image. Tap to try again.',
  stainTimeout: 'I stopped guiding. Tap to look for the stain again.',
  stainError: 'Finding the stain failed. Tap to try again.',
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
  careLoading: 'Working out how to wash the clothes…',
  careLoads: (count) =>
    count === 0
      ? 'None of these go in the washing machine.'
      : `${count === 1 ? 'One wash is needed' : `${capitalize(number(count))} washes are needed`}. Tap for each one.`,
  careLoad: (index, load, detergent, items) =>
    `${capitalize(ORDINALS[index] ?? `wash ${index + 1}`)}: ${WASH_GROUPS[load.group]} at ${load.temperature_c} degrees, with ${DETERGENTS[detergent]}. ${capitalize(joinList(items.map(named), 'and'))}.`,
  careByHand: (items) => `Not in the machine: ${joinList(items.map(named), 'and')}. Wash these by hand or take them to the dry cleaner.`,
  careStain: (item, advice, noRubbing) =>
    `For the stain on the ${item.color} ${noun(item).bare}: ${advice}${noRubbing ? ' Do not rub it.' : ''}`,
  careIron: (level, items) => `Iron at ${IRON_LEVELS[level]} heat: ${joinList(items.map(named), 'and')}.`,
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
      trousers: ['trousers', 'pants', 'slacks'],
      jeans: ['jeans', 'pants', 'trousers'],
      jacket: ['jacket', 'coat', 'cardigan', 'blazer'],
      dress: ['dress'],
      skirt: ['skirt'],
      shoes: ['shoes', 'shoe', 'sneakers', 'boots'],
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
