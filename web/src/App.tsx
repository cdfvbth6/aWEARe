import { api } from './api/client';
import { capture } from './camera/video';
import { langFromUrl } from './i18n';
import type { VoiceDeps } from './voice/deps';
import { VoiceScreen } from './voice/VoiceScreen';

// The camera films with the live view on: a fast model checks the framing before the frames are sent.
const look = (frameB64: string) => api.live({ image_b64: frameB64 });

const deps: VoiceDeps = {
  capture: (options) => capture(options, look),
  analyze: api.analyze,
  recommend: api.recommend,
};

export default function App() {
  return <VoiceScreen deps={deps} lang={langFromUrl()} />;
}
