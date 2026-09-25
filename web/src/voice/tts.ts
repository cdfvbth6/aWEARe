// speechSynthesis wrapper. Utterances queue natively; cancel() clears the queue.
export type Speaker = {
  speak(text: string): void;
  cancel(): void;
};

export const SPEECH_RATE = 1.0;

// Chrome drops an utterance queued right after cancel(); wait this long before speaking again.
const AFTER_CANCEL_MS = 100;

export function createSpeaker(lang: string): Speaker {
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
  if (!synth) return { speak() {}, cancel() {} };

  // Chrome can garbage-collect an utterance mid-speech unless something holds a reference.
  const alive = new Set<SpeechSynthesisUtterance>();
  let cancelledAt = 0;

  const pickVoice = () => {
    const prefix = lang.toLowerCase().split('-')[0];
    return synth.getVoices().find((voice) => voice.lang.toLowerCase().replace('_', '-').startsWith(prefix));
  };

  const say = (text: string) => {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    utterance.rate = SPEECH_RATE;
    const voice = pickVoice();
    if (voice) utterance.voice = voice;
    alive.add(utterance);
    utterance.onend = utterance.onerror = () => alive.delete(utterance);
    synth.speak(utterance);
  };

  return {
    speak(text) {
      const wait = cancelledAt + AFTER_CANCEL_MS - Date.now();
      if (wait > 0) setTimeout(() => say(text), wait);
      else say(text);
    },
    cancel() {
      cancelledAt = Date.now();
      synth.cancel();
    },
  };
}
