// Scores the frames of a burst so that only the sharpest ones are sent.
import { luma } from './frame';

/** Share of a frame's regions (its worst ones) that decides its score. */
const WORST_SHARE = 0.25;

/** Luma (0–255) of RGBA pixels. */
export function toGray(rgba: Uint8ClampedArray): Float32Array {
  const gray = new Float32Array(rgba.length / 4);
  for (let p = 0, i = 0; p < gray.length; p++, i += 4) gray[p] = luma(rgba[i], rgba[i + 1], rgba[i + 2]);
  return gray;
}

/**
 * Variance of the Laplacian in each region of a grid × grid grid (row by row).
 * Fine edges give high values and blur low ones. The values depend on the scene,
 * so only compare frames of the same scene.
 */
export function regionSharpness(gray: Float32Array, width: number, height: number, grid: number): number[] {
  const regions = grid * grid;
  const sum = new Float64Array(regions);
  const sumSq = new Float64Array(regions);
  const count = new Uint32Array(regions);
  for (let y = 1; y < height - 1; y++) {
    const rowRegion = Math.floor((y * grid) / height) * grid;
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const lap = gray[i - 1] + gray[i + 1] + gray[i - width] + gray[i + width] - 4 * gray[i];
      const r = rowRegion + Math.floor((x * grid) / width);
      sum[r] += lap;
      sumSq[r] += lap * lap;
      count[r]++;
    }
  }
  return Array.from({ length: regions }, (_, r) => {
    if (!count[r]) return 0;
    const mean = sum[r] / count[r];
    return sumSq[r] / count[r] - mean * mean;
  });
}

/**
 * Ranks the frames of a burst from each frame's region sharpness: `order` lists their indices,
 * sharpest first (earlier frame on a tie).
 * Every region is compared across frames (sharpness ÷ the sharpest frame there), so a plain
 * sheet counts as much as a patterned shirt. A frame scores the mean of its worst quarter of
 * regions: the winner has no blurry area where a stain could hide, rather than the best average.
 */
export function rankSharpest(frames: number[][]): { order: number[]; scores: number[] } {
  const regions = frames[0]?.length ?? 0;
  const best = Array.from({ length: regions }, (_, r) => Math.max(...frames.map((f) => f[r])));
  const scores = frames.map((f) => {
    const relative = f.map((s, r) => (best[r] > 0 ? s / best[r] : 1)).sort((a, b) => a - b);
    const worst = relative.slice(0, Math.max(1, Math.round(relative.length * WORST_SHARE)));
    return worst.reduce((a, b) => a + b, 0) / worst.length;
  });
  const order = scores.map((_, i) => i).sort((a, b) => scores[b] - scores[a] || a - b);
  return { order, scores };
}
