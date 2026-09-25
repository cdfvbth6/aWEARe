import { useEffect, useRef } from 'react';
import { strings, type Lang } from '../i18n';
import type { VoiceDeps } from './deps';
import { modeOf } from './screen';
import { Stage } from './Stage';
import { useVoiceFlow } from './useVoiceFlow';
import './VoiceScreen.css';

export const LONG_PRESS_MS = 600;
type Props = { deps: VoiceDeps; lang: Lang };

/**
 * One full-screen button: tap = the action of the current step, press and hold = speak a command. Over it, for
 * the people around, the Stage: never touched, and never announced beyond what is spoken.
 */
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
    <main className="voice" data-mode={modeOf(state)} data-phase={state.phase}>
      <button
        type="button"
        className="voice-button"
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
      />

      <Stage state={state} live={live} lang={lang} />
    </main>
  );
}
