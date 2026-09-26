import type { FrameIssue, SeenGarment } from '../api/client';

export type { Garment, Inventory, Recommendation } from '../api/client';

export type Phase =
  | 'IDLE'
  | 'ACCESS'
  | 'ASK_OCCASION'
  | 'ASK_PLACE'
  | 'CAPTURE'
  | 'FLIP'
  | 'ANALYZING'
  | 'CONFIRM'
  | 'ASK_MORE'
  | 'RECOMMEND'
  | 'LOCATE'
  | 'LABEL'
  | 'READING_LABEL'
  | 'STAIN'
  | 'CARE'
  | 'CALL'
  | 'CARE'
  | 'DONE';

export type Earcon = 'listening' | 'working' | 'done' | 'error' | 'near';
export type Command =
  | 'end'
  | 'restart'
  | 'greek'
  | 'english'
  | 'call'
  | 'stain'
  | 'care'
  | 'list'
  | 'where'
  | 'repeat'
  | 'help'
  | 'stop'
  | 'slower'
  | 'faster'
  | 'label'
  | 'back'
  | 'skip'
  | 'yes'
  | 'no'
  | 'next'
  | 'shoot';
export type ListenFailure = 'no-speech' | 'not-allowed' | 'unsupported' | 'network' | 'aborted' | 'error';
/** Camera and microphone permission together; 'unknown' until the browser has said. */
export type Access = 'unknown' | 'prompt' | 'granted' | 'denied';
export type CaptureFailure = 'too_dark' | 'no_camera' | 'error';
/** LOCATE: which way to move the hand to reach the garment, or 'found' once the fingertip rests on it. */
/** 'lost': the garment is out of the frame, move the phone; 'spotted': it is back in view. */
export type GuideHint = 'left' | 'right' | 'up' | 'down' | 'noHand' | 'lost' | 'spotted' | 'found';
/** How stain pointing ended: touched, no stain on the close-up, stopped, guidance timed out, or a camera failure. */
export type StainOutcome = 'found' | 'not_found' | 'aborted' | 'timeout' | CaptureFailure;
/** What the phone's own checks ask the user to fix while filming. */
export type DeviceIssue = 'dark' | 'tilted' | 'shaky';
/**
 * Spoken while the camera films: a fix from the phone's checks, a framing problem or the garment count
 * from the live view, or 'recording' once the frames are being taken.
 */
export type CaptureHint =
  | { kind: 'fix'; issue: DeviceIssue }
  | { kind: 'frame'; issue: FrameIssue }
  | { kind: 'empty' }
  /** Garments that just came into view, numbered after the ones remembered. */
  | { kind: 'garments'; garments: SeenGarment[] }
  | { kind: 'recording' };
