import { api } from './api/client';
import { captureCloseUp } from './camera/closeup';

import { requestAccess, watchAccess } from './camera/access';
import { guide } from './camera/hand';
import { capture } from './camera/video';
import { langFromUrl } from './i18n';
import type { VoiceDeps } from './voice/deps';
import { VoiceScreen } from './voice/VoiceScreen';

// The camera films with the live view on: a fast model checks the framing before the frames are sent.
const look = (frameB64: string) => api.live({ image_b64: frameB64 });

const deps: VoiceDeps = {
  watchAccess,
  requestAccess,
  capture: (options) => capture(options, look),
  captureCloseUp,

  guide,
  analyze: api.analyze,
  recommend: api.recommend,
  readLabel: api.careLabel,
};

export default function App() {
  return <VoiceScreen deps={deps} lang={langFromUrl()} />;
}
