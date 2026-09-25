import type { Command, Garment, Phase } from '../voice/types';

export type Messages = {
  /** BCP-47 tag for speechSynthesis and SpeechRecognition. */
  speechLang: string;
  /** Accessible name of the full-screen button, per phase. */
  buttonLabel: Record<Phase, string>;
  listening: string;
  help: Record<Phase, string>;
  /** Spoken phrases the user can say; matched after normalize() in voice/commands.ts. */
  commands: Record<Command, string[]>;

  askOccasion: string;
  occasionAck: (occasion: string) => string;
  captureInstructions: string;
  tooDark: string;
  noCamera: string;
  captureError: string;
  analyzing: string;
  stillWorking: string;
  noClothes: string;
  inventorySummary: (items: Garment[]) => string;
  frameIssue: (issue: string) => string;
  confirmQuestion: string;
  yesOrNo: string;
  thinking: string;
  recommendation: (items: Garment[]) => string;
  locatePrompt: string;
  locateItem: (item: Garment) => string;
  allDone: string;
  noOutfit: string;
  analyzeError: string;
  recommendError: string;
  didntHear: string;
  didntUnderstand: string;
  micDenied: string;
  sttUnsupported: string;
  listenError: string;
  goodbye: string;
  timeout: string;
};
