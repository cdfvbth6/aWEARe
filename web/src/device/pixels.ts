// An image as plain RGBA pixels, so everything on the device works the same in the browser and in tests.
import { labInto } from './color';

export interface Pixels {
  width: number;
  height: number;
  /** RGBA, row by row. */
  data: Uint8ClampedArray;
}

/** A part of an image in its pixels: x0, y0 included, x1, y1 excluded. */
export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export function blank(width: number, height: number, rgb: [number, number, number]): Pixels {
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let i = 0; i < width * height * 4; i += 4) [data[i], data[i + 1], data[i + 2]] = rgb;
  return { width, height, data };
}

/** The image with its long edge at most `maxEdge`, each new pixel the mean of the ones it covers. */
export function downscale(image: Pixels, maxEdge: number): Pixels {
  const scale = Math.min(1, maxEdge / Math.max(image.width, image.height));
  if (scale === 1) return image;
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const sy0 = Math.floor((y * image.height) / height);
    const sy1 = Math.max(sy0 + 1, Math.floor(((y + 1) * image.height) / height));
    for (let x = 0; x < width; x++) {
      const sx0 = Math.floor((x * image.width) / width);
      const sx1 = Math.max(sx0 + 1, Math.floor(((x + 1) * image.width) / width));
      const n = (sy1 - sy0) * (sx1 - sx0);
      for (let c = 0; c < 4; c++) {
        let sum = 0;
        for (let sy = sy0; sy < sy1; sy++) {
          for (let sx = sx0; sx < sx1; sx++) sum += image.data[(sy * image.width + sx) * 4 + c];
        }
        data[(y * width + x) * 4 + c] = sum / n;
      }
    }
  }
  return { width, height, data };
}

// Lab of every colour at 6 bits a channel, worked out the first time it is met: four times quicker than for every
// pixel, and at most 2 levels of 255 off (under 1 CIEDE2000, far below any threshold here).
const CACHE = new Float32Array(64 ** 3 * 3);
const KNOWN = new Uint8Array(64 ** 3);

/** Lab of every pixel: L, a, b in a row. */
export function labImage(image: Pixels): Float32Array {
  const { data } = image;
  const lab = new Float32Array(image.width * image.height * 3);
  for (let i = 0; i < image.width * image.height; i++) {
    const key = ((data[i * 4] >> 2) << 12) | ((data[i * 4 + 1] >> 2) << 6) | (data[i * 4 + 2] >> 2);
    if (!KNOWN[key]) {
      // The middle of the 4 levels the key stands for.
      labInto(CACHE, key * 3, (data[i * 4] & 252) + 2, (data[i * 4 + 1] & 252) + 2, (data[i * 4 + 2] & 252) + 2);
      KNOWN[key] = 1;
    }
    lab[i * 3] = CACHE[key * 3];
    lab[i * 3 + 1] = CACHE[key * 3 + 1];
    lab[i * 3 + 2] = CACHE[key * 3 + 2];
  }
  return lab;
}

/** Each colour channel multiplied by its gain (white balance), clamped. */
export function balanced(image: Pixels, gains: [number, number, number]): Pixels {
  const data = new Uint8ClampedArray(image.data);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = image.data[i] * gains[0];
    data[i + 1] = image.data[i + 1] * gains[1];
    data[i + 2] = image.data[i + 2] * gains[2];
  }
  return { ...image, data };
}

/**
 * The part of `image` in `box`, with every pixel the mask leaves out made white, as a product photo: the
 * fashion model was trained on those. `mask(x, y)` is in the image's own pixels.
 */
export function cutOut(image: Pixels, box: Box, mask: (x: number, y: number) => boolean): Pixels {
  const width = box.x1 - box.x0;
  const height = box.y1 - box.y0;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!mask(box.x0 + x, box.y0 + y)) continue;
      const o = (y * width + x) * 4;
      const i = ((box.y0 + y) * image.width + box.x0 + x) * 4;
      data[o] = image.data[i];
      data[o + 1] = image.data[i + 1];
      data[o + 2] = image.data[i + 2];
    }
  }
  return { width, height, data };
}

/** The image in the middle of a white square with a margin of `margin` of its long edge: the model's input is
 * square, and stretching a garment to fill it would change its shape. */
export function padSquare(image: Pixels, margin: number): Pixels {
  const side = Math.round(Math.max(image.width, image.height) * (1 + 2 * margin));
  const square = blank(side, side, [255, 255, 255]);
  const left = Math.floor((side - image.width) / 2);
  const top = Math.floor((side - image.height) / 2);
  for (let y = 0; y < image.height; y++) {
    const row = image.data.subarray(y * image.width * 4, (y + 1) * image.width * 4);
    square.data.set(row, ((top + y) * side + left) * 4);
  }
  return square;
}

/** A JPEG in base64 (no data: prefix) as pixels, its long edge at most `maxEdge`. Browser only. */
export async function decodeJpeg(b64: string, maxEdge: number): Promise<Pixels> {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }));
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no 2d canvas');
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  return { width, height, data: ctx.getImageData(0, 0, width, height).data };
}
