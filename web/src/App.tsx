import { api } from './api/client';
import { capture } from './camera/capture';
import { langFromUrl } from './i18n';
import type { VoiceDeps } from './voice/deps';
import { VoiceScreen } from './voice/VoiceScreen';

const deps: VoiceDeps = { capture, analyze: api.analyze, recommend: api.recommend };

export default function App() {
  return <VoiceScreen deps={deps} lang={langFromUrl()} />;
}
