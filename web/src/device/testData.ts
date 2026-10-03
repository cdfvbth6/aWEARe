// Synthetic scenes for the on-device tests: a surface, garments painted on it as shapes, marks on them, and a
// little noise as a camera gives. Never a photo of a person.
import { normalize, type Vectors } from './classify';
import { blank, type Box, type Pixels } from './pixels';

export type Rgb = [number, number, number];

export function paint(image: Pixels, box: Box, rgb: Rgb): Pixels {
  for (let y = box.y0; y < box.y1; y++) {
    for (let x = box.x0; x < box.x1; x++) image.data.set(rgb, (y * image.width + x) * 4);
  }
  return image;
}

export function disc(image: Pixels, cx: number, cy: number, r: number, rgb: Rgb): Pixels {
  for (let y = Math.max(0, cy - r); y < Math.min(image.height, cy + r + 1); y++) {
    for (let x = Math.max(0, cx - r); x < Math.min(image.width, cx + r + 1); x++) {
      if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) image.data.set(rgb, (y * image.width + x) * 4);
    }
  }
  return image;
}

/** Up to `amount` levels of noise on every channel, the same for the same seed. */
export function noisy(image: Pixels, amount: number, seed = 1): Pixels {
  let state = seed;
  const random = () => ((state = (state * 1103515245 + 12345) % 2 ** 31) / 2 ** 31) * 2 - 1;
  for (let i = 0; i < image.data.length; i += 4) {
    for (let c = 0; c < 3; c++) image.data[i + c] += Math.round(random() * amount);
  }
  return image;
}

export const surface = (width = 400, height = 300, rgb: Rgb = [232, 230, 226]) => blank(width, height, rgb);

/** A unit vector along axis `axis` of `dim`. */
export const axis = (index: number, dim = 16): Float32Array => Float32Array.from({ length: dim }, (_, i) => (i === index ? 1 : 0));

/** The texts' vectors: each text named here along its own axis, in that order. */
export const vectorsFor = (texts: string[]): Vectors => new Map(texts.map((text, i) => [text, axis(i)]));

/** An image vector close to these axes, equally. */
export const towards = (...indexes: number[]): Float32Array =>
  normalize(Float32Array.from({ length: 16 }, (_, i) => (indexes.includes(i) ? 1 : 0)));
