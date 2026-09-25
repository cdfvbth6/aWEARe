// One-shot SpeechRecognition wrapper (Chrome exposes it as webkitSpeechRecognition).
import type { ListenFailure } from './types';

export type ListenResult = { ok: true; alternatives: string[] } | { ok: false; reason: ListenFailure };

export type Listener = {
  listen(): Promise<ListenResult>;
  abort(): void;
};

export const MAX_ALTERNATIVES = 3;

// Minimal typing: not every TypeScript DOM lib ships SpeechRecognition.
type RecognitionResultEvent = { results: ArrayLike<ArrayLike<{ transcript: string }>> };
type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((event: RecognitionResultEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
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
        const settle = (result: ListenResult) => {
          if (settled) return;
          settled = true;
          if (current === recognition) current = null;
          resolve(result);
        };

        recognition.lang = lang;
        recognition.interimResults = false;
        recognition.continuous = false;
        recognition.maxAlternatives = MAX_ALTERNATIVES;
        // Transcripts stay in memory only: never log them (golden rule 2).
        recognition.onresult = (event) => {
          const first = event.results[0];
          const alternatives = first ? Array.from(first, (alt) => alt.transcript) : [];
          settle(alternatives.length ? { ok: true, alternatives } : { ok: false, reason: 'no-speech' });
        };
        recognition.onerror = (event) => settle({ ok: false, reason: toFailure(event.error) });
        recognition.onend = () => settle({ ok: false, reason: 'no-speech' });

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
