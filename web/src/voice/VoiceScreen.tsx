import { useEffect, useRef } from 'react';
import { strings, type Lang } from '../i18n';
import type { VoiceDeps } from './deps';
import { useVoiceFlow } from './useVoiceFlow';
import './VoiceScreen.css';

export const LONG_PRESS_MS = 600;
/**
 * Our own TTS is the only speech channel. The on-screen transcript is for sighted helpers and is not
 * announced, otherwise TalkBack reads everything a second time. Flip to 'polite' to hand speech to the
 * screen reader instead.
 */
const LIVE_REGION: 'polite' | 'off' = 'off';

type Props = { deps: VoiceDeps; lang: Lang };

/** One full-screen button: tap = the action of the current step, press and hold = speak a command. */
export function VoiceScreen({ deps, lang }: Props) {
  const s = strings(lang);
  const { state, live, tap, longPress } = useVoiceFlow(deps, lang);
  const timer = useRef<number | undefined>(undefined);
  const longPressed = useRef(false);

  useEffect(() => {
    document.documentElement.lang = s.speechLang;
  }, [s.speechLang]);

  const cancelTimer = () => window.clearTimeout(timer.current);
  const label = state.listening ? s.listening : s.buttonLabel[state.phase];

  return (
    <main className="voice">
      <button
        type="button"
        className="voice-button"
        data-phase={state.phase}
        data-listening={state.listening || undefined}
        aria-label={label}
        onPointerDown={() => {
          longPressed.current = false;
          cancelTimer();
          timer.current = window.setTimeout(() => {
            longPressed.current = true;
            longPress();
          }, LONG_PRESS_MS);
        }}
        onPointerUp={cancelTimer}
        onPointerLeave={cancelTimer}
        onPointerCancel={cancelTimer}
        onContextMenu={(event) => event.preventDefault()}
        onClick={() => {
          if (longPressed.current) {
            longPressed.current = false;
            return;
          }
          tap();
        }}
      >
        <span aria-hidden="true" className="voice-label">
          {label}
        </span>
      </button>
      <p className="voice-live" aria-live={LIVE_REGION}>
        {live}
      </p>
    </main>
  );
}
