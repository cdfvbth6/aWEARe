import { langFromUrl } from './i18n';
import { stubDeps } from './voice/devStubs';
import { VoiceScreen } from './voice/VoiceScreen';

// TODO(B, D): swap stubDeps for the real camera capture and api client.
export default function App() {
  return <VoiceScreen deps={stubDeps} lang={langFromUrl()} />;
}
