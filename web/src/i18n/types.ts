import type { CarePlan, CareSymbol, FailureCode, FrameIssue, Garment, GarmentCare, Offer, SeenGarment, Weather } from '../api/client';
import type { SearchVocabulary } from '../voice/search';
import type { Chip, Step } from '../voice/screen';
import type { Command, DeviceIssue, GuideHint, Phase } from '../voice/types';

/**
 * Words for garment numbers, entry i for number i + 1: ordinals ("τρίτο", "τρίτη"), and cardinals only after a
 * prefix ("νούμερο τρία"). The first ordinal of each entry is the one spoken.
 */
export type NumberWords = { ordinals: string[][]; cardinals: string[][]; prefixes: string[] };

export type Messages = {
  /** BCP-47 tag for speechSynthesis and SpeechRecognition. */
  speechLang: string;
  /** Accessible name of the full-screen button, per phase. */
  buttonLabel: Record<Phase, string>;
  listening: string;
  /** What the screen shows the people around (VoiceScreen), never announced: it is all spoken anyway. */
  screen: {
    tagline: string;
    steps: Record<Step, string>;
    tap: string;
    hold: string;
    /** For screen readers only (ReaderView): the step as text, the list's name, the reader mode switch. */
    stepOf: (n: number, total: number, name: string) => string;
    garments: string;
    readerOn: string;
    readerOff: string;
  };
  /** A garment on the screen, in a few words: "Τζιν σκούρο μπλε". `name` says a garment of kind "other". */
  garmentShort: (category: Garment['category'], color: string, name?: string | null) => string;
  /** A garment for a screen reader: its number, what it is, and whether it is in the outfit, being found, stained. */
  garmentFull: (chip: Chip) => string;
  /** Said half a minute before the session is wiped for inactivity (WCAG 2.2.1): a tap carries on. */
  timeoutWarning: string;
  help: Record<Phase, string>;
  /** Spoken phrases the user can say; matched after normalize() in voice/commands.ts. */
  commands: Record<Command, string[]>;

  /** Before the browser's permission dialog, which TalkBack then reads. */
  accessPrompt: string;
  /** Camera and microphone refused: how to allow them. */
  accessDenied: string;
  askOccasion: string;
  askPlace: string;
  weatherSummary: (weather: Weather) => string;
  weatherUnknown: string;
  occasionAck: (occasion: string) => string;
  captureInstructions: string;
  /** After the front: turn every garment over where it lies, for the back. */
  flipInstructions: string;
  /** The back was skipped: honest about what was not looked at. */
  frontOnlyNote: string;
  tooDark: string;
  noCamera: string;
  captureError: string;
  /** Live guidance while filming, at most one every few seconds. Framing problems use frameIssues. */
  captureHints: Record<DeviceIssue | 'recording', string>;
  /** While filming: once, that no garment is in view yet; then each garment as it comes into view, by number. */
  liveEmpty: string;
  liveGarments: (garments: SeenGarment[]) => string;
  analyzing: string;
  stillWorking: string;
  noClothes: string;
  /** CONFIRM: the garments one by one, each with its number and where it lies. */
  inventoryIntro: string;
  inventoryItem: (item: Garment, n: number) => string;
  frameIssues: Record<FrameIssue, string>;
  confirmQuestion: string;
  yesOrNo: string;
  thinking: string;
  /** The outfit by number and name: "το ρούχο ένα, … ταιριάζει με το ρούχο τρία, …". `numbers[i]` is items[i]'s. */
  recommendation: (items: Garment[], numbers: number[]) => string;
  /** Then the hand guidance, starting with garment `first`. */
  locatePrompt: (first: number) => string;
  /** Garment number `n` (its place in the inventory, counted from the top left) and where it is. */
  locateItem: (item: Garment, n: number) => string;
  /** The session's numbering: said once with the inventory, then "λίστα" and a number work everywhere. */
  numbers: NumberWords;
  numberingNote: string;
  noSuchGarment: (total: number) => string;
  notInOutfit: string;
  /** "πού ήμασταν" before any garment was talked about. */
  nowhereYet: string;
  /** The hand reached a garment asked for by number (outside LOCATE and CARE, where a tap moves on). */
  guideHere: string;
  /** LOCATE: which way to move the hand; 'lost' and 'spotted' when the garment leaves the frame and is back. */
  guideHints: Record<Exclude<GuideHint, 'found'>, string>;
  /** LOCATE and CARE: the fingertip rests on garment `n`, named again so the user knows which it is. */
  garmentFound: (item: Garment, n: number) => string;
  allDone: string;
  /** STAIN: "βρες τον λεκέ". Where it is, the close-up, the search, the pointing and the tip at the spot. */
  needsInventory: string;
  stainNone: string;
  stainIntro: (item: Garment, n: number) => string;
  /** Hold the phone over the garment; turn it over first when the stain is on the back. */
  stainCloseup: (item: Garment) => string;
  stainSearching: string;
  stainPoint: string;
  stainMoved: string;
  /** Touched: hedged kind, then the tip; at most two sentences. */
  stainTouched: (kind: string | null, tip: string | null) => string;
  stainNotFound: string;
  stainTimeout: string;
  stainError: string;
  /** CARE: how to wash each garment, then the loads. Built from the plan's codes, so numbers and genders are right. */
  careAfterOutfit: string;
  careIntro: string;
  /** "πλύσιμο" with no stain seen: washing is only about the garments with a stain. */
  careNoStain: string;
  careLabelNote: string;
  /** Where the garment is and how to wash it: at most two sentences. */
  careItem: (item: Garment, care: GarmentCare, n: number) => string;
  /** Only for a stained garment: the model's treatment, then whether to rub it. */
  careStain: (care: GarmentCare) => string;
  careFindStain: (item: Garment) => string;
  /** One utterance per load, what stays out of the machine, and what never mixes. */
  careLoads: (plan: CarePlan, items: Garment[]) => string[];
  careRetry: string;
  /** CALL: a video call with someone the user chooses, offered on request or after two wrong lists. */
  callOffer: string;
  callOfferAfterMisses: string;
  /** Sent with the link through the share menu; read by the person invited, not spoken. */
  callMessage: string;
  callShared: string;
  callNotShared: string;
  callUnsupported: string;
  callJoining: string;
  /** After the last item when something was missing today: a tap asks the partners. */
  shopOffer: string;
  shopLoading: string;
  /** Before the first offer, every time: partners' products, which never change the outfit. */
  shopDisclosure(demo: boolean): string;
  offer(offer: Offer): string;
  shopNone: string;
  shopNeedsOutfit: string;
  retryShop: string;
  /** "θυμήσου με": what is kept, where, and how to delete it. */
  profileOn: string;
  profileOff: string;
  noOutfit: string;
  /** What went wrong, per api failure code; followed by retryAnalyze or retryRecommend. */
  failures: Record<FailureCode, string>;
  retryAnalyze: string;
  retryRecommend: string;
  didntHear: string;
  didntUnderstand: string;
  micDenied: string;
  sttUnsupported: string;
  listenError: string;
  /** "βρες …": how a search starts and the words for each category. */
  search: SearchVocabulary;
  foundNone: string;
  foundMany: (count: number) => string;
  nothingSeenYet: string;
  /** One phrase per care-label symbol, and the wash temperature. */
  careSymbols: Record<CareSymbol, string>;
  washAt: (celsius: number) => string;
  labelInstructions: string;
  readingLabel: string;
  careLabel: (parts: string[]) => string;
  labelUnreadable: string;
  labelBack: string;
  retryLabel: string;
  slower: string;
  faster: string;
  slowest: string;
  fastest: string;
  captureStopped: string;
  goodbye: string;
  timeout: string;
};
