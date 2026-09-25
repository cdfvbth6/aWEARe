import { api } from './api/client';
import { createCall } from './call/call';
import { captureCloseUp } from './camera/closeup';
import { requestAccess, watchAccess } from './camera/access';
import { CameraPreview } from './camera/CameraPreview';
import { guide } from './camera/hand';
import { pointStain } from './camera/stain';
import { capture } from './camera/video';
import { langFromUrl } from './i18n';
import type { VoiceDeps } from './voice/deps';
import { createProfile } from './voice/profile';
import { VoiceScreen } from './voice/VoiceScreen';

// The camera films with the live view on: a fast model checks the framing before the frames are sent.
const look = (frameB64: string) => api.live({ image_b64: frameB64 });

const call = createCall();

const deps: VoiceDeps = {
  watchAccess,
  requestAccess,
  capture: (options) => capture(options, look),
  captureCloseUp,

  guide,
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
      <VoiceScreen deps={deps} lang={langFromUrl()} />
      <CameraPreview />
    </>
  );
}
