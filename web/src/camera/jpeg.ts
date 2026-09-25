import { JPEG_QUALITY, MAX_LONG_EDGE } from './config';
import { drawScaled, fitLongEdge } from './frame';
import type { Annotate } from './types';

/** Shrinks the frame to `longEdge` (never enlarges it), lets `annotate` draw on it, and encodes it as JPEG in base64. */
export async function encodeJpeg(
  frame: ImageBitmap,
  longEdge = MAX_LONG_EDGE,
  quality = JPEG_QUALITY,
  annotate?: Annotate,
): Promise<{ b64: string; width: number; height: number }> {
  const { width, height } = fitLongEdge(frame.width, frame.height, longEdge);
  const canvas = drawScaled(frame, width, height);
  if (annotate) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas unavailable');
    annotate(ctx, width, height);
  }
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
  if (!blob) throw new Error('JPEG encoding failed');
  return { b64: await toBase64(blob), width, height };
}

/** Base64 of a Blob, without the data-URL prefix. */
function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result);
      resolve(url.slice(url.indexOf(',') + 1));
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
