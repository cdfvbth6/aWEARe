// The on-device version (VITE_VISION=device): the same app, but no image ever leaves the phone. Seeing is done here:
// the garments, their kind, colour, stains and holes, the live framing, the stain's spot and the care label. Only
// words go to the api: the outfit and its colours, the washing, the voice. Run locally (`python scripts/dev.py
// --device`); Vercel builds the API version.
import { ApiFailure } from '../api/client';
import { guide } from '../camera/hand';
import { pointStain } from '../camera/stain';
import { capture } from '../camera/video';
import type { VoiceDeps } from '../voice/deps';
import { analyzeOnDevice, type Tools } from './analyze';
import { decodeLabels, type LabelsFile } from './classify';
import { loadEmbed } from './embed';
import { readLabel } from './label';
import { locate } from './locate';
import { look } from './look';

/** The texts' vectors (`npm run gen:labels`), served with the app. */
const LABELS_URL = '/models/fashion-labels.json';

let loading: Promise<Tools> | null = null;

/** The fashion model and the texts' vectors, loaded once; a failed load is tried again on the next analysis. */
function loadTools(): Promise<Tools> {
  loading ??= Promise.all([
    loadEmbed(),
    fetch(LABELS_URL).then((response) => {
      if (!response.ok) throw new Error(`labels: ${response.status}`);
      return response.json() as Promise<LabelsFile>;
    }),
  ]).then(([embed, labels]) => ({ embed, vectors: decodeLabels(labels) }));
  loading.catch(() => {
    loading = null;
  });
  return loading;
}

/** The model is downloaded once (then cached by the browser): offline the first time, that is "no connection". */
async function tools(): Promise<Tools> {
  try {
    return await loadTools();
  } catch (error) {
    throw navigator.onLine ? error : new ApiFailure('network');
  }
}

export function deviceDeps(apiDeps: VoiceDeps): VoiceDeps {
  void loadTools().catch(() => {}); // as the app opens, so the first analysis does not wait for the download
  return {
    ...apiDeps,
    capture: (options) => capture(options, look),
    // No live view while guiding: the hand in the frame would look like one more garment. The analysis's zone.
    guide: (target, options) => guide(target, options),
    pointStain: (_garment, _lang, options) => pointStain(locate, options, false),
    analyze: async (request) => analyzeOnDevice(request, await tools()),
    readLabel,
  };
}
