// One-shot SpeechRecognition wrapper (Chrome exposes it as webkitSpeechRecognition).
// Chrome ends a recognition when it hears silence, which never comes in a noisy room: then it listens on,
// or gives up with nothing. So we end it ourselves once the words stop changing (SETTLE_MS) or at the latest
// after LISTEN_MAX_MS; stop(), unlike abort(), makes it return what it heard.
import type { ListenFailure } from './types';

export type ListenResult = { ok: true; alternatives: string[] } | { ok: false; reason: ListenFailure };

export type Listener = {
  listen(): Promise<ListenResult>;
  abort(): void;
};

export const MAX_ALTERNATIVES = 5;
/** The words have not changed for this long: the user is done, whatever the room says. [PROVISIONAL] */
export const SETTLE_MS = 1200;
/** Listening never lasts longer than this. [PROVISIONAL] */
export const LISTEN_MAX_MS = 8000;

// Minimal typing: not every TypeScript DOM lib ships SpeechRecognition.
type RecognitionResultEvent = { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> };
type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((event: RecognitionResultEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};
type RecognitionConstructor = new () => Recognition;

function recognitionConstructor(): RecognitionConstructor | undefined {
  if (typeof window === 'undefined') return undefined;
  const w = window as unknown as {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

function toFailure(error: string): ListenFailure {
  switch (error) {
    case 'no-speech':
    case 'aborted':
    case 'network':
      return error;
    case 'not-allowed':
    case 'service-not-allowed':
    case 'audio-capture':
      return 'not-allowed';
    default:
      return 'error';
  }
}

export function createListener(lang: string): Listener {
  let current: Recognition | null = null;

  return {
    listen() {
      const Ctor = recognitionConstructor();
      if (!Ctor) return Promise.resolve({ ok: false, reason: 'unsupported' });
      current?.abort();

      return new Promise<ListenResult>((resolve) => {
        const recognition = new Ctor();
        current = recognition;
        let settled = false;
        // The last words heard so far: what the user said if the recognition ends without a final result.
        let heard: string[] = [];
        let quiet: ReturnType<typeof setTimeout> | undefined;
        const longest = setTimeout(() => recognition.stop(), LISTEN_MAX_MS);
        const settle = (result: ListenResult) => {
          if (settled) return;
          settled = true;
          clearTimeout(quiet);
          clearTimeout(longest);
          if (current === recognition) current = null;
          resolve(result);
        };

        recognition.lang = lang;
        recognition.interimResults = true;
        recognition.continuous = false;
        recognition.maxAlternatives = MAX_ALTERNATIVES;
        // Transcripts stay in memory only: never log them (golden rule 2).
        recognition.onresult = (event) => {
          const first = event.results[0];
          const alternatives = first ? Array.from(first, (alt) => alt.transcript).filter((text) => text.trim()) : [];
          if (first?.isFinal) {
            settle(alternatives.length ? { ok: true, alternatives } : { ok: false, reason: 'no-speech' });
            return;
          }
          if (alternatives.length) heard = alternatives;
          clearTimeout(quiet);
          quiet = setTimeout(() => recognition.stop(), SETTLE_MS);
        };
        recognition.onerror = (event) => {
          // Stopped by us with words already heard: those are the answer.
          if (heard.length && (event.error === 'no-speech' || event.error === 'aborted')) settle({ ok: true, alternatives: heard });
          else settle({ ok: false, reason: toFailure(event.error) });
        };
        recognition.onend = () =>
          settle(heard.length ? { ok: true, alternatives: heard } : { ok: false, reason: 'no-speech' });

        try {
          recognition.start();
        } catch {
          settle({ ok: false, reason: 'error' });
        }
      });
    },
    abort() {
      current?.abort();
      current = null;
    },
  };
}
