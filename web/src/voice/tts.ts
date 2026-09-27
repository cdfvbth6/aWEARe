// speechSynthesis wrapper. Utterances queue natively; cancel() clears the queue.
import { DEFAULT_RATE } from './rate';

export type Speaker = {
  speak(text: string): void;
  cancel(): void;
  /** Applies to utterances spoken from now on. */
  setRate(rate: number): void;

  /** Resolves once nothing is speaking or queued, e.g. before a system dialog that TalkBack must read. */
  idle(): Promise<void>;
  /** Gets these ready to be said at once, later (Gemini's voice, `voice.ts`); nothing for the browser's voice. */
  prepare?(texts: string[]): void;
  /**
   * Says these one after the other with no gap (Gemini's voice): the first starts once all are ready, so the voice
   * never stops after a word to wait for the rest. Without it, each is `speak`.
   */
  say?(texts: string[]): void;
  /** The browser has a voice for this language; without one it reads, say, Greek with an English voice. */
  hasVoice?(): boolean;
};

// Chrome drops an utterance queued right after cancelling one that was playing; wait this long first.
const AFTER_CANCEL_MS = 100;
/** How often idle() checks, and how long at most it waits: a stuck engine must not block the flow. */
const IDLE_POLL_MS = 100;
export const IDLE_MAX_WAIT_MS = 15_000;

export function createSpeaker(lang: string): Speaker {
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
  if (!synth) return { speak() {}, cancel() {}, setRate() {}, idle: () => Promise.resolve(), hasVoice: () => false };

  // Chrome can garbage-collect an utterance mid-speech unless something holds a reference.
  const alive = new Set<SpeechSynthesisUtterance>();
  let interruptedAt = 0;
  let rate = DEFAULT_RATE;

  // getVoices() is often empty until voiceschanged fires. Without a matching voice the utterance still
  // carries `lang`, so the platform picks its default voice for it.
  let voice: SpeechSynthesisVoice | undefined;
  const pickVoice = () => {
    const prefix = lang.toLowerCase().split('-')[0];
    voice = synth.getVoices().find((v) => v.lang.toLowerCase().replace('_', '-').startsWith(prefix));
  };
  pickVoice();
  synth.addEventListener('voiceschanged', pickVoice);

  const say = (text: string) => {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    utterance.rate = rate;
    if (voice) utterance.voice = voice;
    alive.add(utterance);
    utterance.onend = utterance.onerror = () => alive.delete(utterance);
    synth.speak(utterance);
  };

  return {
    speak(text) {
      // Speak synchronously when possible: on mobile the first utterance must start inside the tap
      // handler, or the browser blocks it and the user has to tap twice.
      const wait = interruptedAt + AFTER_CANCEL_MS - Date.now();
      if (wait > 0) setTimeout(() => say(text), wait);
      else say(text);
    },
    cancel() {
      if (synth.speaking || synth.pending) interruptedAt = Date.now();
      synth.cancel();
    },
    setRate(next) {
      rate = next;
    },
    hasVoice() {
      pickVoice();
      return voice !== undefined;
    },
    idle() {
      const until = Date.now() + IDLE_MAX_WAIT_MS;
      // A speak() still waiting out AFTER_CANCEL_MS is not in the engine yet: count it as busy.
      const busy = () => synth.speaking || synth.pending || Date.now() < interruptedAt + AFTER_CANCEL_MS;
      return new Promise((resolve) => {
        const check = () => (!busy() || Date.now() >= until ? resolve() : setTimeout(check, IDLE_POLL_MS));
        check();
      });
    },
  };
}
