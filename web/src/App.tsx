import { api } from './api/client';
import { createCall } from './call/call';
import { captureCloseUp } from './camera/closeup';
import { requestAccess, watchAccess } from './camera/access';
import { CameraPreview } from './camera/CameraPreview';
import { guide } from './camera/hand';
import { pointStain } from './camera/stain';
import { withStainMarks } from './camera/stainMarks';
import { loadStainDetector } from './camera/stainDetector';
import { capture, type LookWithMemory } from './camera/video';
import { langFromUrl } from './i18n';
import type { VoiceDeps } from './voice/deps';
import { readerFromUrl } from './voice/reader';
import { VoiceScreen } from './voice/VoiceScreen';

// The camera films with the live view on: a fast model names the garments as they come into view and checks
// the framing before the frames are sent.
const look: LookWithMemory = (frameB64, seen, lang) => api.live({ image_b64: frameB64, seen, lang });

const call = createCall();
// Loaded as the app opens, so the stain marks on the analysis photos never wait for the model file.
void loadStainDetector();

const deps: VoiceDeps = {
  watchAccess,
  requestAccess,
  capture: (options) => capture(options, look),
  captureCloseUp,

  guide: (target, options) => guide(target, options, look),
  pointStain: (garment, lang, options) =>
    pointStain((closeupB64) => api.stain({ image_b64: closeupB64, garment, lang }), options),
  shareCall: call.share,
  joinCall: call.join,
  // Our stain detector marks the photos on the phone first; the model checks its marks.
  analyze: (request) => withStainMarks(request).then(api.analyze),
  recommend: api.recommend,
  readLabel: api.careLabel,
  care: api.care,
  voice: (text, lang) => api.speak({ text, lang }),
};

export default function App() {
  return (
    <>
      <VoiceScreen deps={deps} lang={langFromUrl()} reader={readerFromUrl()} />
      <CameraPreview />
    </>
  );
}
