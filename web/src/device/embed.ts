// The fashion model's image half on the phone (Transformers.js, ONNX Runtime Web): a garment's crop becomes a
// vector, compared with the texts' vectors in labels.json (classify.ts). Loaded on first use and kept; the
// library itself is imported only here and only then, so the API version never downloads it.
import { normalize } from './classify';
import { FASHION_MODEL, MODEL_DTYPE_CPU, MODEL_DTYPE_GPU } from './config';
import type { Pixels } from './pixels';

export type Embed = (image: Pixels) => Promise<Float32Array>;

let loading: Promise<Embed> | null = null;

/** WebGPU when the browser has it (Android Chrome does), else WebAssembly on the CPU. */
const hasGpu = () => typeof navigator !== 'undefined' && 'gpu' in navigator;

/** The model on this device and at this precision; `npm run eval:device` runs it on the computer's CPU. */
export async function embedWith(device: 'webgpu' | 'wasm' | 'cpu', dtype: typeof MODEL_DTYPE_GPU | typeof MODEL_DTYPE_CPU): Promise<Embed> {
  const { AutoProcessor, SiglipVisionModel, RawImage } = await import('@huggingface/transformers');
  const [processor, model] = await Promise.all([
    AutoProcessor.from_pretrained(FASHION_MODEL),
    SiglipVisionModel.from_pretrained(FASHION_MODEL, { device, dtype }),
  ]);
  return async (image) => {
    const inputs = await processor(new RawImage(image.data, image.width, image.height, 4).rgb());
    const { pooler_output } = await model(inputs);
    return normalize(pooler_output.data as Float32Array);
  };
}

// A GPU that cannot run it (no 16-bit floats, a driver bug) falls back to the CPU.
const load = (): Promise<Embed> =>
  hasGpu() ? embedWith('webgpu', MODEL_DTYPE_GPU).catch(() => embedWith('wasm', MODEL_DTYPE_CPU)) : embedWith('wasm', MODEL_DTYPE_CPU);

/** The model, loaded once; a failed load is tried again on the next call. */
export function loadEmbed(): Promise<Embed> {
  loading ??= load().catch((error: unknown) => {
    loading = null;
    throw error;
  });
  return loading;
}
