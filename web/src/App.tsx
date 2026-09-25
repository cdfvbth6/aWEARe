import { api } from './api/client';
import { captureCloseUp } from './camera/closeup';
import { capture } from './camera/video';
import { langFromUrl } from './i18n';
import type { VoiceDeps } from './voice/deps';
import { VoiceScreen } from './voice/VoiceScreen';

const deps: VoiceDeps = {
  capture,
  captureCloseUp,
  analyze: api.analyze,
  recommend: api.recommend,
  readLabel: api.careLabel,
};

export default function App() {
  return <VoiceScreen deps={deps} lang={langFromUrl()} />;
}
