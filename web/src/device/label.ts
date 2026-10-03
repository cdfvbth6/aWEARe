// The care label on the phone: text recognition (Tesseract.js, Apache-2.0) reads the words printed on it, in English
// and Greek, and the washing temperature; the symbols are found by the words that often stand next to them. The
// pictograms alone cannot be read without a model: then the label is said unreadable, never guessed.
import type { CareLabel, CareLabelRequest, CareSymbol } from '../api/client';

/** The temperatures a care label prints. */
const TEMPERATURES = [20, 30, 40, 50, 60, 70, 90, 95];

// The negative forms first: once matched, their words are removed, so "do not tumble dry" is not also "tumble dry".
const WORDS: [CareSymbol, RegExp][] = [
  ['do_not_wash', /do not wash|μην πλένετε|όχι πλύσιμο/],
  ['no_bleach', /do not bleach|no bleach|non[- ]?chlorine|μη χρησιμοποιείτε χλώριο|όχι χλώριο|χωρίς χλώριο/],
  ['do_not_tumble_dry', /do not tumble dry|no tumble dry|όχι στεγνωτήριο|μη στεγνώνετε στο στεγνωτήριο/],
  ['do_not_iron', /do not iron|no iron|μη σιδερώνετε|όχι σιδέρωμα/],
  ['do_not_dry_clean', /do not dry clean|no dry clean|όχι στεγνό καθάρισμα/],
  ['hand_wash', /hand wash|πλύσιμο στο χέρι|στο χέρι/],
  ['machine_wash', /machine wash|πλυντήριο ρούχων|πλύσιμο στο πλυντήριο/],
  ['tumble_dry_low', /tumble dry low|tumble dry,? low heat/],
  ['tumble_dry_normal', /tumble dry/],
  ['dry_flat', /dry flat|στέγνωμα σε οριζόντια/],
  ['line_dry', /line dry|hang to dry|drip dry|στέγνωμα σε σχοινί|κρεμαστό/],
  ['iron_low', /cool iron|iron low|iron at low/],
  ['iron_high', /hot iron|iron high|iron at high/],
  ['iron_medium', /warm iron|iron medium|iron at medium/],
  ['dry_clean', /dry clean|στεγνό καθάρισμα/],
];

/** The washing temperature: a number the label prints with degrees ("40°", "30 °C"), never a size or a price. */
export function temperatureIn(text: string): number | null {
  for (const match of text.matchAll(/(\d{2})\s*[°º]\s*c?|(\d{2})\s*c\b/g)) {
    const value = Number(match[1] ?? match[2]);
    if (TEMPERATURES.includes(value)) return value;
  }
  return null;
}

/** What the label's text says: its temperature and the symbols named in words. */
export function parseLabel(raw: string): CareLabel {
  let text = raw.toLowerCase().replace(/\s+/g, ' ');
  const symbols: CareSymbol[] = [];
  for (const [symbol, words] of WORDS) {
    if (!words.test(text)) continue;
    symbols.push(symbol);
    text = text.replace(new RegExp(words.source, 'g'), ' ');
  }
  const wash_temp_c = temperatureIn(raw.toLowerCase());
  return { readable: symbols.length > 0 || wash_temp_c !== null, wash_temp_c, symbols };
}

type Reader = (imageUrl: string) => Promise<string>;
let reading: Promise<Reader> | null = null;

/** Tesseract and its English and Greek data, loaded on first use and kept; a failed load is tried again. */
function loadReader(): Promise<Reader> {
  reading ??= import('tesseract.js')
    .then(({ createWorker }) => createWorker(['eng', 'ell']))
    .then((worker) => async (image) => (await worker.recognize(image)).data.text);
  reading.catch(() => {
    reading = null;
  });
  return reading;
}

/** /api/care-label's request, answered on the phone: every frame read, what they say together. */
export async function readLabel(request: CareLabelRequest): Promise<CareLabel> {
  const read = await loadReader();
  const texts: string[] = [];
  for (const b64 of request.images_b64) texts.push(await read(`data:image/jpeg;base64,${b64}`));
  return parseLabel(texts.join('\n'));
}
