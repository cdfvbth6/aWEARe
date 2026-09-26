// npm run gen:voice (the api must be running, with its Gemini key): the fixed phrases (`fixedPhrases` in
// src/voice/voice.ts) in Gemini's voice, once, as files in public/voice/<lang>/, and public/voice/<lang>.json
// mapping each text to its file. The app plays these at once, with no call, no cost and no rate limit; a text
// that is not here (a changed phrase, anything about the user's clothes) is asked of /api/speak as it is said.
// Run it again after changing a fixed phrase. App phrases only: never anything the user said or showed.
import { createHash } from 'node:crypto';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'vite';

const API = process.env.API ?? 'http://localhost:8000';
const LANGS = (process.env.LANGS ?? 'el').split(',');
/** One phrase at a time, well apart: the speech model allows about ten calls a minute. */
const GAP_MS = 6000;

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const { fixedPhrases } = await vite.ssrLoadModule('/src/voice/voice.ts');
const { strings } = await vite.ssrLoadModule('/src/i18n/index.ts');
await vite.close();

for (const lang of LANGS) {
  const texts = [...new Set(fixedPhrases(strings(lang)))];
  await mkdir(new URL(`../public/voice/${lang}/`, import.meta.url), { recursive: true });
  // Kept: the phrases already made whose text is still a fixed phrase; the rest are made now, the unused dropped.
  const made = await readFile(new URL(`../public/voice/${lang}.json`, import.meta.url), 'utf8').then(JSON.parse, () => ({}));
  const manifest = {};
  for (const [i, text] of texts.entries()) {
    const file = `${createHash('sha1').update(text).digest('hex').slice(0, 12)}.wav`;
    const exists = await access(new URL(`../public/voice/${lang}/${file}`, import.meta.url)).then(() => true, () => false);
    if (made[text] === file && exists) {
      manifest[text] = file;
      continue;
    }
    const response = await fetch(`${API}/api/speak`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, lang }),
    });
    if (!response.ok) {
      console.error(`${lang} ${i + 1}/${texts.length} failed with ${response.status}; it will be asked for live`);
    } else {
      await writeFile(new URL(`../public/voice/${lang}/${file}`, import.meta.url), Buffer.from(await response.arrayBuffer()));
      manifest[text] = file;
      console.log(`${lang} ${i + 1}/${texts.length}`);
    }
    await new Promise((resolve) => setTimeout(resolve, GAP_MS));
  }
  await writeFile(new URL(`../public/voice/${lang}.json`, import.meta.url), `${JSON.stringify(manifest, null, 2)}\n`);
}
