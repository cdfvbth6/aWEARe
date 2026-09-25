export type { Garment, Inventory, Recommendation } from '../api/client';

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
