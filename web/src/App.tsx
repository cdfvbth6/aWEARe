import { api } from './api/client';
import { langFromUrl } from './i18n';
import type { VoiceDeps } from './voice/deps';
import { stubCapture } from './voice/devStubs';
import { VoiceScreen } from './voice/VoiceScreen';

// TODO(B): swap stubCapture for the real camera capture.
const deps: VoiceDeps = { capture: stubCapture, analyze: api.analyze, recommend: api.recommend };

export default function App() {
  return <VoiceScreen deps={deps} lang={langFromUrl()} />;
}
