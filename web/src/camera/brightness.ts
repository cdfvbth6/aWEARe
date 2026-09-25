import { BRIGHTNESS_SAMPLE_SIZE } from './config';
import { luma, readPixels } from './frame';

/** Mean luminance (0–255) of RGBA pixels. */
export function meanLuminance(rgba: Uint8ClampedArray): number {
  const pixels = rgba.length / 4;
  if (!pixels) return 0;
  let sum = 0;
  for (let i = 0; i < rgba.length; i += 4) sum += luma(rgba[i], rgba[i + 1], rgba[i + 2]);
  return sum / pixels;
}

/** Mean luminance of a frame, measured on a tiny copy so it is cheap enough for every guidance check. */
export function measureBrightness(src: CanvasImageSource): number {
  return meanLuminance(readPixels(src, BRIGHTNESS_SAMPLE_SIZE, BRIGHTNESS_SAMPLE_SIZE));
}
