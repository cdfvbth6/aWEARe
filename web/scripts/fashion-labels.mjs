// npm run gen:labels: the fashion model's text half, run once on this computer. Every text the phone compares a
// garment with (src/device/prompts.ts) becomes the model's vector, in public/models/fashion-labels.json, so the
// phone runs only the image half. Run it again after changing a text there.
// The first run downloads the text model from Hugging Face (Marqo/marqo-fashionSigLIP, onnx/text_model.onnx,
// 441 MB, full precision: done once, so the most exact) into the local cache. App texts only, nothing of a user.
import { mkdir, writeFile } from 'node:fs/promises';
import { AutoTokenizer, SiglipTextModel } from '@huggingface/transformers';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const { allTexts } = await vite.ssrLoadModule('/src/device/prompts.ts');
const { encodeVector, normalize } = await vite.ssrLoadModule('/src/device/classify.ts');
const { FASHION_MODEL } = await vite.ssrLoadModule('/src/device/config.ts');
await vite.close();

const texts = allTexts();
const tokenizer = await AutoTokenizer.from_pretrained(FASHION_MODEL);
const model = await SiglipTextModel.from_pretrained(FASHION_MODEL, { dtype: 'fp32' });
// SigLIP was trained on texts padded to its full length: shorter padding gives other vectors.
const inputs = tokenizer(texts, { padding: 'max_length', truncation: true });
const { pooler_output } = await model(inputs);
const [count, dim] = pooler_output.dims;

const vectors = {};
for (let i = 0; i < count; i++) {
  vectors[texts[i]] = encodeVector(normalize(pooler_output.data.slice(i * dim, (i + 1) * dim)));
}
await mkdir(new URL('../public/models/', import.meta.url), { recursive: true });
await writeFile(
  new URL('../public/models/fashion-labels.json', import.meta.url),
  `${JSON.stringify({ model: FASHION_MODEL, dim, vectors })}\n`,
);
console.log(`${count} texts, ${dim} numbers each: public/models/fashion-labels.json`);
