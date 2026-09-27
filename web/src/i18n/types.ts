import type { CarePlan, CareSymbol, FailureCode, FrameIssue, Garment, GarmentCare } from '../api/client';
import type { WeatherBand } from './format';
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
  /** A garment for a screen reader: what it is, and whether it is in the outfit, being found, stained. */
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
  /** Said once, before the first question: how to switch to the other language. */
  welcome: string;
  askOccasion: string;
  askPlace: string;
  /** Today's weather in words (`weatherBand`), a fixed phrase; the place is not said. */
  weather: Record<WeatherBand, string>;
  /** The same for a city the user named and that was found: said with its name (not a fixed phrase). */
  weatherIn: (place: string, band: WeatherBand) => string;
  /** Said as soon as the outfit comes, before it: the voice starts at once. */
  outfitIntro: string;
  weatherUnknown: string;
  /** Right after an answer, from its file, so the voice starts at once. */
  gotIt: string;
  captureInstructions: string;
  /** After the front: turn every garment over where it lies, for the back. */
  flipInstructions: string;
  /** The back was skipped: honest about what was not looked at. */
  frontOnlyNote: string;
  tooDark: string;
  noCamera: string;
  captureError: string;
  /** Live guidance while filming, at most one every few seconds. Framing problems use frameFixes. */
  captureHints: Record<DeviceIssue | 'recording', string>;
  /** While filming: once, that no garment is in view yet; then each garment as it comes into view. */
  liveEmpty: string;
  analyzing: string;
  stillWorking: string;
  noClothes: string;
  /** CONFIRM: the garments one by one, each by where it lies among `laidOut`, never by a number. */
  inventoryIntro: string;
  inventoryItem: (item: Garment, laidOut: readonly Garment[]) => string;
  /** While filming, what to do about a framing problem: which way to move the phone, or to hold it still. */
  frameFixes: Record<FrameIssue, string>;
  confirmQuestion: string;
  /** After a list: another photo of other clothes (up to MAX_PHOTOS), or choose from these. */
  askMore: string;
  captureMore: string;
  yesOrNo: string;
  thinking: string;
  /** The outfit, what to pick and where: "Διάλεξε το πουλόβερ αριστερά, το τζιν στο κέντρο και τα παπούτσια δεξιά." */
  recommendation: (items: Garment[], laidOut: readonly Garment[]) => string;
  /** Where the garment is, then what it is and how it feels. */
  locateItem: (item: Garment, laidOut: readonly Garment[]) => string;
  /** Garments are never said by number, but "το τρίτο" is still understood (the reading order). */
  numbers: NumberWords;
  noSuchGarment: (total: number) => string;
  notInOutfit: string;
  /** "πού ήμασταν" before any garment was talked about. */
  nowhereYet: string;
  /** The hand reached a garment asked for by number (outside LOCATE and CARE, where a tap moves on). */
  guideHere: string;
  /** LOCATE: which way to move the hand; 'lost' and 'spotted' when the garment leaves the frame and is back. */
  guideHints: Record<Exclude<GuideHint, 'found'>, string>;
  /** The fingertip reached the garment being walked to; its name was said just before. */
  garmentFound: string;
  allDone: string;
  /** STAIN: "βρες τον λεκέ". Where it is, the close-up, the search, the pointing and the tip at the spot. */
  needsInventory: string;
  stainNone: string;
  stainIntro: (item: Garment, laidOut: readonly Garment[]) => string;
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
  careItem: (item: Garment, care: GarmentCare, laidOut: readonly Garment[]) => string;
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
  /** After the outfit, for a garment in it with a flaw (hole, stain, needs ironing, inside out); null without. */
  /** A chosen garment's flaw, and to remove the stain or iron it first: none could take its place. Null without one. */
  outfitNote: (item: Garment, laidOut: readonly Garment[]) => string | null;
  noOutfit: string;
  /**
   * What went wrong, per api failure code: "no connection" only when the network failed, else that it did not work
   * this time. Said on its own (a file), then retryAnalyze, retryRecommend, retryLabel or careRetry, which ask
   * to send it again.
   */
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
