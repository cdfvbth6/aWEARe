// Contract types mirrored from CLAUDE.md "API contract v0".
// TODO(D): replace with the generated types from src/api/schema.ts once the contract lands.
export type Garment = {
  id: string;
  category: string; // shirt | tshirt | trousers | jeans | jacket | dress | skirt | shoes | other
  color: string;
  pattern: string;
  formality: 1 | 2 | 3 | 4 | 5;
  tactile_cue: string;
  position: { label: string; bbox: [number, number, number, number] };
  stain: { present: boolean; confidence: number; location?: string; kind?: string };
  cleaning_tip?: string;
  condition?: { wrinkled?: boolean; inside_out?: boolean };
};
export type Inventory = { items: Garment[]; count: number; frame_issues: string[] };
export type Recommendation = {
  outfit: string[];
  rationale: string;
  warnings: string[];
  alternatives?: string[][];
};

export type Phase =
  | 'IDLE'
  | 'ASK_OCCASION'
  | 'CAPTURE'
  | 'ANALYZING'
  | 'CONFIRM'
  | 'RECOMMEND'
  | 'LOCATE'
  | 'DONE';

export type Earcon = 'listening' | 'working' | 'done' | 'error';
export type Command = 'end' | 'repeat' | 'help' | 'yes' | 'no' | 'next' | 'shoot';
export type ListenFailure = 'no-speech' | 'not-allowed' | 'unsupported' | 'network' | 'aborted' | 'error';
export type CaptureFailure = 'too_dark' | 'no_camera' | 'error';
