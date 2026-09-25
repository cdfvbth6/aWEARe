import type { CareSymbol, Detergent, FailureCode, FrameIssue, Garment, Iron, Offer, WashLoad, Weather } from '../api/client';
import type { SearchVocabulary } from '../voice/search';
import type { Command, DeviceIssue, GuideHint, Phase } from '../voice/types';

export type Messages = {
  /** BCP-47 tag for speechSynthesis and SpeechRecognition. */
  speechLang: string;
  /** Accessible name of the full-screen button, per phase. */
  buttonLabel: Record<Phase, string>;
  listening: string;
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
  tooDark: string;
  noCamera: string;
  captureError: string;
  /** Live guidance while filming, at most one every few seconds. Framing problems use frameIssues. */
  captureHints: Record<DeviceIssue | 'recording', string>;
  /** How many garments the live view sees while filming. */
  liveCount: (garments: number) => string;
  analyzing: string;
  stillWorking: string;
  noClothes: string;
  inventorySummary: (items: Garment[]) => string;
  frameIssues: Record<FrameIssue, string>;
  confirmQuestion: string;
  yesOrNo: string;
  thinking: string;
  recommendation: (items: Garment[]) => string;
  locatePrompt: string;
  locateItem: (item: Garment) => string;
  /** LOCATE: which way to move the hand, and what is said once the fingertip rests on the garment. */
  guideHints: Record<GuideHint, string>;
  allDone: string;
  /** STAIN: "βρες τον λεκέ". Where it is, the close-up, the search, the pointing and the tip at the spot. */
  stainNeedsList: string;
  stainNone: string;
  stainIntro: (item: Garment) => string;
  stainCloseup: string;
  stainSearching: string;
  stainPoint: string;
  stainMoved: string;
  /** Touched: hedged kind, then the tip; at most two sentences. */
  stainTouched: (kind: string | null, tip: string | null) => string;
  stainNotFound: string;
  stainTimeout: string;
  stainError: string;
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
  /** "πώς τα πλένω": the care plan, one utterance per tap. */
  careLoading: string;
  careLoads(count: number): string;
  careLoad(index: number, load: WashLoad, detergent: Detergent, items: Garment[]): string;
  careByHand(items: Garment[]): string;
  careStain(item: Garment, advice: string, noRubbing: boolean): string;
  careIron(level: Exclude<Iron, 'none'>, items: Garment[]): string;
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
