// npm run eval:device -- --dir ../eval/set: the on-device version (src/device/) on the accuracy test set of
// ml/eval_scenes (build.py), through the app's own functions, on this computer's CPU: the analysis on the flat lay
// scenes, the live view, stain pointing on the close-ups without the grid, and the care labels. No model call to any
// api. Writes <out>/results.jsonl in the rows ml/eval_scenes/score.py reads (and a copy of the manifest), so both
// versions are scored the same way:
//   python ml/eval_scenes/score.py --dir ../eval/set-device
// Paths are from the repo root. The first run downloads the fashion model's image half (Hugging Face, 94 MB) and the
// text recognition's English and Greek data; `npm run gen:labels` must have run. A cut run goes on where it stopped.
import { appendFile, copyFile, mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RawImage } from '@huggingface/transformers';
import { createServer } from 'vite';

const web = fileURLToPath(new URL('..', import.meta.url));
const root = resolve(web, '..');
const arg = (name) => {
  const at = process.argv.indexOf(name);
  return at > 0 ? process.argv[at + 1] : undefined;
};
if (!arg('--dir')) {
  console.error('usage: npm run eval:device -- --dir ../eval/set [--out ../eval/set-device]');
  process.exit(2);
}
const dir = resolve(root, arg('--dir'));
const out = resolve(root, arg('--out') ?? `${arg('--dir')}-device`);

const vite = await createServer({ root: web, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const load = (path) => vite.ssrLoadModule(path);
const { analyzeFrames } = await load('/src/device/analyze.ts');
const { lookAt } = await load('/src/device/look.ts');
const { locateIn } = await load('/src/device/locate.ts');
const { readLabel } = await load('/src/device/label.ts');
const { embedWith } = await load('/src/device/embed.ts');
const { decodeLabels } = await load('/src/device/classify.ts');
const { downscale } = await load('/src/device/pixels.ts');
const { CLOSEUP_EDGE, MODEL_DTYPE_CPU } = await load('/src/device/config.ts');
await vite.close();

const manifest = JSON.parse(await readFile(resolve(dir, 'manifest.json'), 'utf8'));
await mkdir(out, { recursive: true });
await copyFile(resolve(dir, 'manifest.json'), resolve(out, 'manifest.json'));
process.chdir(out); // the text recognition keeps its language data in the working folder: here, not in the repo
const results = resolve(out, 'results.jsonl');
const done = new Set(
  (await readFile(results, 'utf8').catch(() => ''))
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .map((row) => `${row.task} ${row.id}`),
);

const pixels = async (path) => {
  const image = (await RawImage.read(path)).rgba();
  return { width: image.width, height: image.height, data: new Uint8ClampedArray(image.data) };
};
const tools = {
  embed: await embedWith('cpu', MODEL_DTYPE_CPU),
  vectors: decodeLabels(JSON.parse(await readFile(resolve(web, 'public/models/fashion-labels.json'), 'utf8'))),
};

async function attempt(task, id, work) {
  if (done.has(`${task} ${id}`)) return;
  const started = performance.now();
  let answer;
  try {
    answer = await work();
  } catch (error) {
    answer = { error: `${error.name}: ${error.message}` };
  }
  const seconds = Math.round(performance.now() - started) / 1000;
  await appendFile(results, `${JSON.stringify({ task, id, seconds, ...answer })}\n`);
  console.log(task, id, seconds, answer.error ? 'error' : 'ok');
}

for (const scene of manifest.scenes) {
  const frame = () => pixels(resolve(dir, 'flatlay', `${scene.id}.jpg`));
  await attempt('analyze', scene.id, async () => {
    const { inventory, stainScores } = await analyzeFrames([await frame()], 'el', tools);
    return { inventory, raw_scores: stainScores };
  });
  await attempt('live', scene.id, async () => ({ view: lookAt(downscale(await frame(), 640), [], 'el') }));
}
for (const shot of manifest.closeups) {
  await attempt('stain', shot.id, async () => ({
    spot: locateIn(downscale(await pixels(resolve(dir, 'closeups_plain', `${shot.id}.jpg`)), CLOSEUP_EDGE)),
  }));
}
for (const label of manifest.labels) {
  await attempt('label', label.id, async () => {
    const b64 = (await readFile(resolve(dir, 'labels', `${label.id}.jpg`))).toString('base64');
    return { label: await readLabel({ images_b64: [b64], lang: 'el' }) };
  });
}
console.log(`Done: python ml/eval_scenes/score.py --dir ${out}`);
process.exit(0); // the text recognition's worker would keep Node running
