export type { Garment, Inventory, Recommendation } from '../api/client';

export type Phase =
  | 'IDLE'
  | 'ASK_OCCASION'
  | 'CAPTURE'
  | 'ANALYZING'
  | 'CONFIRM'
  | 'RECOMMEND'
  | 'LOCATE'
  | 'LABEL'
  | 'READING_LABEL'
  | 'DONE';

export type Earcon = 'listening' | 'working' | 'done' | 'error';
export type Command =
  | 'end'
  | 'repeat'
  | 'help'
  | 'stop'
  | 'slower'
  | 'faster'
  | 'label'
  | 'back'
  | 'yes'
  | 'no'
  | 'next'
  | 'shoot';
export type ListenFailure = 'no-speech' | 'not-allowed' | 'unsupported' | 'network' | 'aborted' | 'error';
export type CaptureFailure = 'too_dark' | 'no_camera' | 'error';
/** Spoken while the camera films: what to fix, or 'recording' once the frames are being taken. */
export type CaptureHint = 'dark' | 'tilted' | 'shaky' | 'recording';
