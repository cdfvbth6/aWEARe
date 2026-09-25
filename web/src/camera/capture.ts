import type { CaptureResult } from '../voice/deps';
import { measureBrightness } from './brightness';
import { startCamera, type Camera } from './camera';
import {
  BURST_FRAMES,
  BURST_INTERVAL_MS,
  MIN_BRIGHTNESS,
  PHOTO_BURST,
  SHARPNESS_GRID,
  SHARPNESS_SAMPLE_EDGE,
  WARMUP_MS,
} from './config';
import { fitLongEdge, readPixels } from './frame';
import { encodeJpeg } from './jpeg';
import { pickSharpest, regionSharpness, toGray } from './sharpness';
import type { CaptureSource, ShotResult } from './types';

// ImageCapture (takePhoto) exists only in Chromium, so TypeScript's DOM types lack it.
interface PhotoSettingsLike {
  imageWidth?: number;
  imageHeight?: number;
  fillLightMode?: string;
}
interface ImageCaptureLike {
  takePhoto(settings?: PhotoSettingsLike): Promise<Blob>;
  getPhotoCapabilities(): Promise<{
    imageWidth?: { max?: number };
    imageHeight?: { max?: number };
    fillLightMode?: string[];
  }>;
}
type ImageCaptureClass = new (track: MediaStreamTrack) => ImageCaptureLike;

function imageCaptureClass(): ImageCaptureClass | undefined {
  return (globalThis as unknown as { ImageCapture?: ImageCaptureClass }).ImageCapture;
}

/** VoiceDeps.capture: opens the camera, takes one photo and turns the camera off again. */
export async function capture(): Promise<CaptureResult> {
  const opened = await startCamera(document.createElement('video'));
  if (!opened.ok) return opened;
  try {
    const shot = await captureBest(opened.camera);
    return shot.ok ? { ok: true, imageB64: shot.photo.imageB64 } : shot;
  } finally {
    opened.camera.stop();
  }
}

/** True where the browser can take full-resolution photos (Chrome's ImageCapture). */
export function canTakePhoto(): boolean {
  return imageCaptureClass() !== undefined;
}

/**
 * Waits for the camera to settle, checks the light, takes a short burst and returns the sharpest
 * frame as one JPEG. Nothing is sent when it is too dark. Every frame is released before this returns.
 */
export async function captureBest(camera: Camera, source: CaptureSource = 'video'): Promise<ShotResult> {
  const warming = camera.startedAt + WARMUP_MS - performance.now();
  if (warming > 0) await sleep(warming);
  if (camera.video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || camera.track.readyState !== 'live') {
    return { ok: false, reason: 'error' };
  }
  const brightness = measureBrightness(camera.video);
  if (brightness < MIN_BRIGHTNESS) return { ok: false, reason: 'too_dark' };

  let used: CaptureSource = 'video';
  let frames = source === 'photo' ? await photoBurst(camera) : null;
  if (frames) used = 'photo';
  else frames = await videoBurst(camera.video);
  try {
    const { index, scores } = pickSharpest(frames.map(sharpnessOf));
    const jpeg = await encodeJpeg(frames[index]);
    return {
      ok: true,
      photo: { imageB64: jpeg.b64, width: jpeg.width, height: jpeg.height, brightness, source: used, scores, chosen: index },
    };
  } finally {
    for (const f of frames) f.close();
  }
}

function sharpnessOf(frame: ImageBitmap): number[] {
  const { width, height } = fitLongEdge(frame.width, frame.height, SHARPNESS_SAMPLE_EDGE);
  return regionSharpness(toGray(readPixels(frame, width, height)), width, height, SHARPNESS_GRID);
}

async function videoBurst(video: HTMLVideoElement): Promise<ImageBitmap[]> {
  const frames: ImageBitmap[] = [];
  try {
    for (let i = 0; i < BURST_FRAMES; i++) {
      if (i > 0) await sleep(BURST_INTERVAL_MS);
      frames.push(await createImageBitmap(video));
    }
  } catch (err) {
    for (const f of frames) f.close();
    throw err;
  }
  return frames;
}

/** Full-resolution photos, or null if unsupported, failed, or rotated differently from the preview. */
async function photoBurst(camera: Camera): Promise<ImageBitmap[] | null> {
  const ImageCapture = imageCaptureClass();
  if (!ImageCapture) return null;
  const photos: ImageBitmap[] = [];
  try {
    const imageCapture = new ImageCapture(camera.track);
    const caps = await imageCapture.getPhotoCapabilities();
    const settings: PhotoSettingsLike = {
      imageWidth: caps.imageWidth?.max,
      imageHeight: caps.imageHeight?.max,
      // No flash: it causes glare on fabric and differs from the light the brightness check measured.
      fillLightMode: caps.fillLightMode?.includes('off') ? 'off' : undefined,
    };
    for (let i = 0; i < PHOTO_BURST; i++) {
      photos.push(await createImageBitmap(await imageCapture.takePhoto(settings)));
    }
  } catch {
    for (const p of photos) p.close();
    return null;
  }
  // A photo rotated differently from the preview would break the zones ("top left"): use the video.
  const portrait = camera.video.videoHeight > camera.video.videoWidth;
  if (photos.some((p) => p.height > p.width !== portrait)) {
    for (const p of photos) p.close();
    return null;
  }
  return photos;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
