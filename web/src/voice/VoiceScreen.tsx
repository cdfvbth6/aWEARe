import { useEffect, useRef } from 'react';
import { strings, type Lang } from '../i18n';
import type { VoiceDeps } from './deps';
import { ReaderView } from './ReaderView';
import { modeOf } from './screen';
import { Stage } from './Stage';
import { useVoiceFlow } from './useVoiceFlow';
import './VoiceScreen.css';

export const LONG_PRESS_MS = 600;
type Props = { deps: VoiceDeps; lang: Lang; reader: boolean };

const isActivation = (key: string) => key === 'Enter' || key === ' ';

/**
 * One full-screen button: tap = the action of the current step, press and hold = speak a command, with a finger or
 * by holding Enter or Space (WCAG 2.1.1). Its name is the step's label, the same words the Stage shows (WCAG
 * 2.5.3). After it, for screen readers, ReaderView; over it, for the people around, the Stage.
 */
export function VoiceScreen({ deps, lang, reader }: Props) {
  const { state, live, said, tap, longPress } = useVoiceFlow(deps, lang, reader);
  const s = strings(state.lang); // "Greek" or "English" switches it
  const timer = useRef<number | undefined>(undefined);
  const longPressed = useRef(false);
  /** When a key ended a press: the click the browser may add right after is not a second tap. */
  const keyedAt = useRef(-Infinity);

  const label = state.listening ? s.listening : s.buttonLabel[state.phase];

  // The title is the first thing a screen reader says as the page opens, before any sound is allowed: the app's name
  // and what to do now ("tap anywhere to start"). WCAG 2.4.2, 3.1.1.
  useEffect(() => {
    document.documentElement.lang = s.speechLang;
    document.title = `aWEARe: ${label}`;
  }, [s.speechLang, label]);

  const cancelTimer = () => window.clearTimeout(timer.current);
  const pressStart = () => {
    longPressed.current = false;
    cancelTimer();
    timer.current = window.setTimeout(() => {
      longPressed.current = true;
      longPress();
    }, LONG_PRESS_MS);
  };

  return (
    <main className="voice" data-mode={modeOf(state)} data-phase={state.phase}>
      {/* Focused as the page opens, so the screen reader reads its name at once and Enter or Space starts. */}
      <button
        type="button"
        className="voice-button"
        autoFocus
        aria-label={label}
        onPointerDown={pressStart}
        onKeyDown={(event) => {
          if (!isActivation(event.key)) return;
          event.preventDefault();
          if (!event.repeat) pressStart();
        }}
        onKeyUp={(event) => {
          if (!isActivation(event.key)) return;
          event.preventDefault();
          cancelTimer();
          keyedAt.current = performance.now();
          if (longPressed.current) longPressed.current = false;
          else tap();
        }}
        onPointerUp={cancelTimer}
        onPointerLeave={cancelTimer}
        onPointerCancel={cancelTimer}
        onContextMenu={(event) => event.preventDefault()}
        onClick={() => {
          if (performance.now() - keyedAt.current < 100) return; // already handled on the key's release
          if (longPressed.current) {
            longPressed.current = false;
            return;
          }
          tap();
        }}
      />

      <ReaderView state={state} live={live} said={said} lang={state.lang} reader={reader} />
      <Stage state={state} label={label} live={live} lang={state.lang} />
    </main>
  );
}
