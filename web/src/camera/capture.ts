import { measureBrightness } from './brightness';
import type { Camera } from './camera';
import {
  BURST_FRAMES,
  BURST_INTERVAL_MS,
  FRAMES_SENT,
  MAX_UPLOAD_B64_CHARS,
  MIN_BRIGHTNESS,
  PHOTO_BURST,
  SHARPNESS_GRID,
  SHARPNESS_SAMPLE_EDGE,
  WARMUP_MS,
} from './config';
import { fitLongEdge, readPixels } from './frame';
import { encodeJpeg } from './jpeg';
import { rankSharpest, regionSharpness, toGray } from './sharpness';
import type { CaptureSource, ShotOptions, ShotResult } from './types';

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

/** True where the browser can take full-resolution photos (Chrome's ImageCapture). */
export function canTakePhoto(): boolean {
  return imageCaptureClass() !== undefined;
}

/**
 * Waits for the camera to settle, checks the light, takes about a second of video and returns its
 * `frames` sharpest frames as JPEGs, sharpest first, within MAX_UPLOAD_B64_CHARS. Nothing is sent when
 * it is too dark. Every frame is released before this returns.
 */
export async function captureBest(
  camera: Camera,
  { source = 'video', frames: wanted = FRAMES_SENT, annotate }: ShotOptions = {},
): Promise<ShotResult> {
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
    const { order, scores } = rankSharpest(frames.map(sharpnessOf));
    const framesB64: string[] = [];
    const chosen: number[] = [];
    let size = { width: 0, height: 0 };
    let total = 0;
    for (const index of order.slice(0, wanted)) {
      const jpeg = await encodeJpeg(frames[index], undefined, undefined, annotate);
      // Sharpest first, so only the least sharp frames are dropped to fit the upload.
      if (total + jpeg.b64.length > MAX_UPLOAD_B64_CHARS) break;
      total += jpeg.b64.length;
      framesB64.push(jpeg.b64);
      chosen.push(index);
      size = { width: jpeg.width, height: jpeg.height };
    }
    if (framesB64.length === 0) return { ok: false, reason: 'error' };
    return { ok: true, shot: { framesB64, ...size, brightness, source: used, scores, chosen } };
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
