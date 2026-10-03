// The fashion model's answer: a garment's image vector compared with every text's vector (labels.json), the
// closest kind, pattern and fabric, with how sure it is. Pure: the model itself is in embed.ts.
import type { Category, Fabric, Pattern } from '../api/client';
import { MIN_KIND_PROBABILITY, SIMILARITY_SCALE } from './config';
import { FABRICS, KINDS, PATTERNS, type Variant } from './prompts';

/** labels.json: each text's vector, as 8-bit numbers with their own scale (`npm run gen:labels`). */
export type LabelsFile = { model: string; dim: number; vectors: Record<string, { scale: number; data: string }> };
export type Vectors = Map<string, Float32Array>;

export function normalize(vector: Float32Array): Float32Array {
  const norm = Math.hypot(...vector);
  return norm ? vector.map((x) => x / norm) : vector;
}

/** A unit vector as base64 8-bit numbers and the scale that brings them back. */
export function encodeVector(vector: Float32Array): { scale: number; data: string } {
  const max = Math.max(...vector.map(Math.abs)) || 1;
  const bytes = Int8Array.from(vector, (x) => Math.round((x / max) * 127));
  let binary = '';
  new Uint8Array(bytes.buffer).forEach((b) => (binary += String.fromCharCode(b)));
  return { scale: max / 127, data: btoa(binary) };
}

export function decodeVector({ scale, data }: { scale: number; data: string }): Float32Array {
  const bytes = new Int8Array(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer);
  return normalize(Float32Array.from(bytes, (b) => b * scale));
}

export const decodeLabels = (file: LabelsFile): Vectors =>
  new Map(Object.entries(file.vectors).map(([text, vector]) => [text, decodeVector(vector)]));

const dot = (a: Float32Array, b: Float32Array) => a.reduce((sum, x, i) => sum + x * b[i], 0);

/**
 * The option whose texts are closest to `image`: a softmax over every text's similarity, summed per option, so an
 * option with several ways to say it is not favoured or punished for them. Also its closest text.
 */
export function closest<K extends string>(
  image: Float32Array,
  options: Record<K, string[]>,
  vectors: Vectors,
): { key: K; text: string; p: number } {
  const scored = (Object.entries(options) as [K, string[]][]).flatMap(([key, texts]) =>
    texts.flatMap((text) => {
      const vector = vectors.get(text);
      return vector ? [{ key, text, logit: SIMILARITY_SCALE * dot(image, vector) }] : [];
    }),
  );
  if (!scored.length) throw new Error('no label vectors');
  const top = Math.max(...scored.map((s) => s.logit));
  const weights = scored.map((s) => Math.exp(s.logit - top));
  const total = weights.reduce((a, b) => a + b, 0);
  const perKey = new Map<K, number>();
  scored.forEach((s, i) => perKey.set(s.key, (perKey.get(s.key) ?? 0) + weights[i] / total));
  const [key, p] = [...perKey].sort((a, b) => b[1] - a[1])[0];
  const text = scored.filter((s) => s.key === key).sort((a, b) => b.logit - a.logit)[0].text;
  return { key, text, p };
}

export type Fashion = { category: Category; variant?: Variant; pattern: Pattern; fabric: Fabric };

/** What a garment is, by the fashion model: "other" when no kind is close enough to trust. */
export function fashionOf(image: Float32Array, vectors: Vectors): Fashion {
  const kinds = Object.fromEntries(Object.entries(KINDS).map(([k, variants]) => [k, variants.map((x) => x.text)]));
  const kind = closest(image, kinds as Record<Exclude<Category, 'other'>, string[]>, vectors);
  const pattern = closest(image, PATTERNS, vectors).key;
  let fabric: Fabric = closest(image, FABRICS, vectors).key;
  let category: Category = kind.p >= MIN_KIND_PROBABILITY ? kind.key : 'other';
  // Denim trousers are jeans, and jeans are denim, whatever the fabric's own guess.
  if (category === 'trousers' && fabric === 'denim') category = 'jeans';
  if (category === 'jeans') fabric = 'denim';
  const variant = category === 'other' ? undefined : KINDS[category].find((x) => x.text === kind.text);
  return { category, variant, pattern, fabric };
}
