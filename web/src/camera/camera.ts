import type { CaptureResult } from '../voice/deps';
import type { CaptureFailure } from '../voice/types';
import { VIDEO_IDEAL_HEIGHT, VIDEO_IDEAL_WIDTH } from './config';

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
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: 'environment' }, // ideal, not exact: laptops only have a front camera
        width: { ideal: VIDEO_IDEAL_WIDTH },
        height: { ideal: VIDEO_IDEAL_HEIGHT },
      },
    });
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
 * The voice flow's code for a getUserMedia error: a blocked, missing or unreachable camera is
 * 'no_camera' (the user is told to check permissions), anything else is 'error' (tap again).
 */
export function failureReason(err: unknown): CaptureFailure {
  const name = typeof err === 'object' && err !== null && 'name' in err ? String(err.name) : '';
  switch (name) {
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
}
