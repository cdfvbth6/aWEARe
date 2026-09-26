import { api } from './api/client';
import { createCall } from './call/call';
import { captureCloseUp } from './camera/closeup';
import { requestAccess, watchAccess } from './camera/access';
import { CameraPreview } from './camera/CameraPreview';
import { guide } from './camera/hand';
import { pointStain } from './camera/stain';
import { capture, type LookWithMemory } from './camera/video';
import { langFromUrl } from './i18n';
import type { VoiceDeps } from './voice/deps';
import { createProfile } from './voice/profile';
import { readerFromUrl } from './voice/reader';
import { VoiceScreen } from './voice/VoiceScreen';

// The camera films with the live view on: a fast model names the garments as they come into view and checks
// the framing before the frames are sent.
const look: LookWithMemory = (frameB64, seen, lang) => api.live({ image_b64: frameB64, seen, lang });

const call = createCall();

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
  analyze: api.analyze,
  recommend: api.recommend,
  readLabel: api.careLabel,
  shop: api.shop,
  care: api.care,
  profile: createProfile(),
};

export default function App() {
  return (
    <>
      <VoiceScreen deps={deps} lang={langFromUrl()} reader={readerFromUrl()} />
      <CameraPreview />
    </>
  );
}
