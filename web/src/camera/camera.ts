import type { CaptureResult } from '../voice/deps';
import type { CaptureFailure } from '../voice/types';
import { VIDEO_IDEAL_HEIGHT, VIDEO_IDEAL_WIDTH } from './config';
import { hidePreview, showPreview } from './preview';

export interface Camera {
  readonly video: HTMLVideoElement;
  readonly track: MediaStreamTrack;
  /** performance.now() when frames started; exposure and focus need WARMUP_MS after this. */
  readonly startedAt: number;
  /** The flashlight can be switched from the browser (Android Chrome). */
  readonly hasTorch: boolean;
  /** Resolves false if the torch could not be switched. */
  setTorch(on: boolean): Promise<boolean>;
  stop(): void;
}

export type StartResult = { ok: true; camera: Camera } | Extract<CaptureResult, { ok: false }>;

type TorchCapabilities = MediaTrackCapabilities & { torch?: boolean };
type TorchConstraints = MediaTrackConstraintSet & { torch?: boolean };

/** Opens the rear camera and plays it into `video`, which does not need to be on the page. */
export async function startCamera(video: HTMLVideoElement): Promise<StartResult> {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    return { ok: false, reason: 'no_camera' };
  }
  let stream: MediaStream;
  try {
    stream = await openRearStream();
  } catch (err) {
    return { ok: false, reason: failureReason(err) };
  }

  const track = stream.getVideoTracks()[0];
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  try {
    if (!track) throw new Error('no video track');
    await video.play();
  } catch {
    stopStream(stream, video);
    return { ok: false, reason: 'error' };
  }
  showPreview(stream);

  const hasTorch = (track.getCapabilities?.() as TorchCapabilities | undefined)?.torch === true;
  return {
    ok: true,
    camera: {
      video,
      track,
      startedAt: performance.now(),
      hasTorch,
      async setTorch(on) {
        if (!hasTorch) return false;
        const torch: TorchConstraints = { torch: on };
        try {
          await track.applyConstraints({ advanced: [torch] });
          return true;
        } catch {
          return false;
        }
      },
      stop: () => stopStream(stream, video),
    },
  };
}

/**
 * The rear camera's stream. `exact` first: an `ideal` facing mode is only weighed against the resolution,
 * and some phones then open the selfie camera. Only a device without a rear camera (a laptop) gets the
 * second, `ideal` request; a refused permission is never asked twice. `audio` adds the microphone, so
 * one browser dialog asks for both.
 */
export async function openRearStream(audio = false): Promise<MediaStream> {
  const size = { width: { ideal: VIDEO_IDEAL_WIDTH }, height: { ideal: VIDEO_IDEAL_HEIGHT } };
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio,
      video: { ...size, facingMode: { exact: 'environment' } },
    });
  } catch (err) {
    if (!noRearCamera(err)) throw err;
  }
  return navigator.mediaDevices.getUserMedia({ audio, video: { ...size, facingMode: { ideal: 'environment' } } });
}

/** getUserMedia found no camera matching `exact: 'environment'`. */
function noRearCamera(err: unknown): boolean {
  const name = errorName(err);
  return name === 'OverconstrainedError' || name === 'NotFoundError';
}

/** The DOMException name of a getUserMedia error, or '' for anything else. */
export function errorName(err: unknown): string {
  return typeof err === 'object' && err !== null && 'name' in err ? String(err.name) : '';
}

/**
 * The voice flow's code for a getUserMedia error: a blocked, missing or unreachable camera is
 * 'no_camera' (the user is told to check permissions), anything else is 'error' (tap again).
 */
export function failureReason(err: unknown): CaptureFailure {
  switch (errorName(err)) {
    case 'NotAllowedError':
    case 'SecurityError':
    case 'NotFoundError':
    case 'OverconstrainedError':
    case 'TypeError': // no secure context, or constraints the browser cannot read
      return 'no_camera';
    default:
      return 'error'; // NotReadableError, AbortError: another app has the camera, or it failed
  }
}

function stopStream(stream: MediaStream, video: HTMLVideoElement): void {
  for (const t of stream.getTracks()) t.stop();
  video.srcObject = null;
  hidePreview(stream);
}
