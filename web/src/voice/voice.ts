// The app's voice: Gemini's speech instead of the browser's robotic one. The fixed phrases were made once, as
// files (`npm run gen:voice`, public/voice/): they play at once, with no call. Anything else is asked of /api/speak
// as soon as it is queued, and kept in memory, so "επανάληψη" plays at once; `prepare` asks early for what comes
// next. One that is not ready within VOICE_WAIT_MS, or fails (the speech model's rate limit is low), is said by the
// browser's voice instead (`fallback`): the app is never silent. The texts stay in memory only.
import type { Messages } from '../i18n/types';
import { DEFAULT_RATE } from './rate';
import { IDLE_MAX_WAIT_MS, type Speaker } from './tts';

/** How long an utterance may keep the user waiting before the browser's voice says it. [PROVISIONAL] */
export const VOICE_WAIT_MS = 4000;
/** What comes next is asked for a couple at a time: the speech model's rate limit is low. */
export const PREPARE_AT_ONCE = 2;
const IDLE_POLL_MS = 100;

export type Synthesize = (text: string) => Promise<Blob>;

/** What the voice needs of an <audio> element; a fake in tests. */
export type Player = Pick<HTMLAudioElement, 'play' | 'pause' | 'src' | 'playbackRate' | 'onended' | 'onerror'> & {
  preservesPitch?: boolean;
};

/** The phrase files made by `npm run gen:voice`: text to URL. */
export type Phrases = Promise<Map<string, string>>;

export function createVoice(
  synthesize: Synthesize,
  fallback: Speaker,
  phrases: Phrases = Promise.resolve(new Map()),
  player: Player = new Audio(),
): Speaker {
  const cache = new Map<string, Promise<string | null>>();
  let queue: { text: string; audio: Promise<string | null> }[] = [];
  let playing = false;
  let generation = 0;
  let rate = DEFAULT_RATE;
  let unlocked = false;

  /** The audio of `text` as an object URL, asked for once; null when it failed (asked again next time). */
  const load = (text: string): Promise<string | null> => {
    let audio = cache.get(text);
    if (!audio) {
      audio = phrases.then(
        (files) =>
          files.get(text) ??
          synthesize(text).then(
            (blob) => URL.createObjectURL(blob),
            () => {
              cache.delete(text);
              return null;
            },
          ),
      );
      cache.set(text, audio);
    }
    return audio;
  };

  const next = async (): Promise<void> => {
    const line = queue.shift();
    if (!line) {
      playing = false;
      return;
    }
    playing = true;
    const mine = generation;
    const url = await Promise.race([line.audio, new Promise<null>((resolve) => setTimeout(() => resolve(null), VOICE_WAIT_MS))]);
    if (mine !== generation) return;
    if (url && (await play(url, mine))) return;
    if (mine !== generation) return;
    fallback.speak(line.text);
    await fallback.idle();
    if (mine === generation) void next();
  };

  /** True once the audio started; its end plays the next line. False when the browser refused to play it. */
  const play = async (url: string, mine: number): Promise<boolean> => {
    player.src = url;
    player.playbackRate = rate;
    player.preservesPitch = true; // faster or slower speech, same voice
    const done = () => {
      if (mine === generation) void next();
    };
    player.onended = done;
    player.onerror = done; // a broken file is skipped rather than stopping the voice
    try {
      await player.play();
      return true;
    } catch {
      return false;
    }
  };

  return {
    speak(text) {
      if (!unlocked) {
        // The first utterance comes inside a tap: playing then unlocks the element for the rest of the session on
        // phones that only allow sound started by a gesture.
        unlocked = true;
        player.src = SILENT_WAV;
        void player.play().catch(() => {});
      }
      queue.push({ text, audio: load(text) });
      if (!playing) void next();
    },
    cancel() {
      generation += 1;
      queue = [];
      playing = false;
      player.pause();
      fallback.cancel();
    },
    setRate(next) {
      rate = next;
      player.playbackRate = next;
      fallback.setRate(next);
    },
    idle() {
      const until = Date.now() + IDLE_MAX_WAIT_MS;
      return new Promise((resolve) => {
        const check = () =>
          (!playing && queue.length === 0) || Date.now() >= until ? resolve() : setTimeout(check, IDLE_POLL_MS);
        check();
      });
    },
    prepare(texts) {
      const waiting = [...new Set(texts)].filter((text) => !cache.has(text));
      const worker = async () => {
        for (let text = waiting.shift(); text !== undefined; text = waiting.shift()) await load(text);
      };
      for (let i = 0; i < PREPARE_AT_ONCE; i++) void worker();
    },
  };
}

/** What the app says often, whatever the clothes: ready before the first tap needs it. */
export function fixedPhrases(s: Messages): string[] {
  return [
    s.welcome,
    s.accessPrompt,
    s.accessDenied,
    s.noCamera,
    s.tooDark,
    s.captureError,
    s.noClothes,
    s.stainNotFound,
    ...Object.values(s.frameIssues),
    s.askOccasion,
    s.askPlace,
    s.captureInstructions,
    s.flipInstructions,
    s.analyzing,
    s.stillWorking,
    s.inventoryIntro,
    s.confirmQuestion,
    s.thinking,
    s.guideHere,
    s.garmentFound,
    s.stainSearching,
    s.stainPoint,
    s.allDone,
    s.didntHear,
    s.didntUnderstand,
    s.yesOrNo,
    s.liveEmpty,
    ...Object.values(s.guideHints),
    ...Object.values(s.captureHints),
    ...new Set(Object.values(s.failures)),
  ];
}

/** Longest utterance asked for in one call: a few lines of the list. The api takes up to 500 characters. */
export const MAX_UTTERANCE_CHARS = 300;

/**
 * What one speak effect becomes for Gemini's voice: its fixed phrases on their own (they have files), and the
 * lines between them joined, up to MAX_UTTERANCE_CHARS, so the list of three garments is one call, not three:
 * the speech model's rate limit is about ten calls a minute.
 */
export function utterances(texts: string[], fixed: ReadonlySet<string>, max = MAX_UTTERANCE_CHARS): string[] {
  const out: string[] = [];
  let open = false; // the last one can take more lines
  for (const text of texts) {
    const last = out[out.length - 1];
    if (!fixed.has(text) && open && last.length + 1 + text.length <= max) {
      out[out.length - 1] = `${last} ${text}`;
    } else {
      out.push(text);
      open = !fixed.has(text);
    }
  }
  return out;
}

/** The phrase files for `lang`, or none: then every phrase is asked for live. */
export function loadPhrases(lang: string): Phrases {
  return fetch(`/voice/${lang}.json`)
    .then((response) => (response.ok ? (response.json() as Promise<Record<string, string>>) : {}))
    .then((files) => new Map(Object.entries(files).map(([text, file]) => [text, `/voice/${lang}/${file}`])))
    .catch(() => new Map());
}

/** One silent sample as a WAV file: what unlocks the element inside the first tap. */
const SILENT_WAV =
  'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAwF0AAIC7AAACABAAZGF0YQIAAAAAAA==';
