import { api } from './api/client';
import { createCall } from './call/call';
import { requestAccess, watchAccess } from './camera/access';
import { guide } from './camera/hand';
import { pointStain } from './camera/stain';
import { capture } from './camera/video';
import { langFromUrl } from './i18n';
import type { VoiceDeps } from './voice/deps';
import { VoiceScreen } from './voice/VoiceScreen';

// The camera films with the live view on: a fast model checks the framing before the frames are sent.
const look = (frameB64: string) => api.live({ image_b64: frameB64 });

const call = createCall();

const deps: VoiceDeps = {
  watchAccess,
  requestAccess,
  capture: (options) => capture(options, look),
  guide,
  pointStain: (garment, lang, options) =>
    pointStain((closeupB64) => api.stain({ image_b64: closeupB64, garment, lang }), options),
  shareCall: call.share,
  joinCall: call.join,
  analyze: api.analyze,
  recommend: api.recommend,
  care: api.care,
};

export default function App() {
  return <VoiceScreen deps={deps} lang={langFromUrl()} />;
}
