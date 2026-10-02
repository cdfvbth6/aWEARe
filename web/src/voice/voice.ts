// The app's voice: Gemini's speech instead of the browser's robotic one. The fixed phrases were made once, as
// files (`npm run gen:voice`, public/voice/): they play at once, with no call. Anything else is asked of /api/speak
// as soon as it is queued, and kept in memory, so "επανάληψη" plays at once; `prepare` asks early for what comes
// next. What is said together (`say`, one speak effect) starts once all of it is ready and runs on with no gap: the
// owner did not want a word, then silence while the rest loaded. The same voice everywhere: while one is not ready a
// soft tick plays (`waiting`), a failed one is asked once more, and only one not ready within VOICE_WAIT_MS, or
// failed twice, is said by the browser's voice (`fallback`). The texts stay in memory only.
import type { Messages } from '../i18n/types';
import { DEFAULT_RATE } from './rate';
import { IDLE_MAX_WAIT_MS, type Speaker } from './tts';

/** How long an utterance may keep the user waiting (ticking) before the browser's voice says it. [PROVISIONAL] */
export const VOICE_WAIT_MS = 10000;
/**
 * The same when the browser has no voice for the language (a computer without Greek reads Greek with an English
 * voice, which the user does not understand): Gemini's voice is waited for longer, and asked once more. A Greek
 * sentence takes Gemini 4 to 6 s. [PROVISIONAL]
 */
export const VOICE_WAIT_NO_FALLBACK_MS = 20000;
/** While waiting for Gemini's voice, a tick this often: never silent for more than 2 s. */
export const WAIT_TICK_MS = 1500;
/** A failed utterance is asked for once more after this: the speech model's rate limit is per minute. */
export const RETRY_MS = 1500;
/** What comes next is asked for a couple at a time: the speech model's rate limit is low. */
export const PREPARE_AT_ONCE = 2;
/**
 * A breath between two lines said one after the other: the files are cut close to the speech, and back to back
 * they ran together, which did not sound natural. None before the first line, so the voice still starts at once.
 */
export const LINE_PAUSE_MS = 120;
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
  waiting: () => void = () => {},
): Speaker {
  const cache = new Map<string, Promise<string | null>>();
  /** `together`, on the first line of what is said together: all of its lines' audio, waited for before it plays. */
  let queue: { text: string; audio: Promise<string | null>; together?: Promise<unknown> }[] = [];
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
          synthesize(text)
            .catch(() => new Promise<Blob>((resolve) => setTimeout(resolve, RETRY_MS)).then(() => synthesize(text)))
            .then(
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
    const tick = setInterval(() => mine === generation && waiting(), WAIT_TICK_MS);
    const noFallback = fallback.hasVoice?.() === false;
    const wait = noFallback ? VOICE_WAIT_NO_FALLBACK_MS : VOICE_WAIT_MS;
    const giveUp = new Promise<null>((resolve) => setTimeout(() => resolve(null), wait));
    // Said together: the first line waits for all of them, so they then run on while none is still loading.
    if (line.together) await Promise.race([line.together, giveUp]);
    let url = await Promise.race([line.audio, giveUp]);
    // No voice of its own to fall back on: one more try at Gemini's before the wrong accent.
    if (url === null && noFallback && mine === generation) url = await load(line.text);
    clearInterval(tick);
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
      if (mine !== generation) return;
      if (queue.length === 0) return void next();
      setTimeout(() => mine === generation && void next(), LINE_PAUSE_MS);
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

  const say = (texts: string[]) => {
    if (!texts.length) return;
    if (!unlocked) {
      // The first utterance comes inside a tap: playing then unlocks the element for the rest of the session on
      // phones that only allow sound started by a gesture.
      unlocked = true;
      player.src = SILENT_WAV;
      void player.play().catch(() => {});
    }
    const lines = texts.map((text) => ({ text, audio: load(text) }));
    queue.push({ ...lines[0], together: Promise.all(lines.map((line) => line.audio)) }, ...lines.slice(1));
    if (!playing) void next();
  };

  return {
    speak(text) {
      say([text]);
    },
    say,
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
    s.startPrompt,
    s.welcome,
    s.accessPrompt,
    s.accessDenied,
    s.noCamera,
    s.tooDark,
    s.captureError,
    s.noClothes,
    s.stainNotFound,
    ...Object.values(s.frameFixes),
    s.askOccasion,
    s.outfitIntro,
    s.gotIt,
    s.askPlace,
    s.captureInstructions,
    s.flipInstructions,
    s.analyzing,
    s.stillWorking,
    s.inventoryIntro,
    s.askMore,
    s.captureMore,
    s.thinking,
    s.guideHere,
    s.guideStart,
    s.garmentFound,
    s.stainSearching,
    s.stainPoint,
    s.allDone,
    s.tapToRestart,
    s.tapToContinue,
    s.didntHear,
    s.didntUnderstand,
    s.yesOrNo,
    s.liveEmpty,
    ...Object.values(s.guideHints),
    ...Object.values(s.captureHints),
    ...new Set(Object.values(s.failures)),
    s.retryAnalyze,
    s.retryRecommend,
    s.retryLabel,
    s.careRetry,
    s.frontOnlyNote,
    s.weatherUnknown,
    s.careAfterOutfit,
    s.careLabelNote,
    s.careNoStain,
    s.stainNone,
  ];
}

/** Longest utterance asked for in one call: a few sentences, read as one. The api takes up to 500. */
export const MAX_UTTERANCE_CHARS = 300;

/** "Α. Β;" as ["Α.", "Β;"]: Gemini's voice makes a short sentence faster than a long text. */
const sentences = (text: string): string[] => text.split(/(?<=[.!?;…])\s+/).filter(Boolean);

/**
 * What one speak effect becomes for Gemini's voice: its fixed phrases on their own (they have files), and the
 * sentences between them joined, up to MAX_UTTERANCE_CHARS: one call or few (the speech model's rate limit is per
 * minute), read as one, naturally. They are said together (`say`), so no line waits for the next to load.
 */
export function utterances(texts: string[], fixed: ReadonlySet<string>, max = MAX_UTTERANCE_CHARS): string[] {
  const out: string[] = [];
  let open = false; // the last one can take more sentences
  for (const text of texts) {
    const isFixed = fixed.has(text);
    for (const part of isFixed ? [text] : sentences(text)) {
      const last = out[out.length - 1];
      if (!isFixed && open && last.length + 1 + part.length <= max) {
        out[out.length - 1] = `${last} ${part}`;
      } else {
        out.push(part);
        open = !isFixed;
      }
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

/**
 * Whether the browser lets the page play a sound before any touch, tried with a silent one: Chrome does for an app
 * added to the home screen, and for a site often used on a computer. Only then can the app speak as it opens.
 */
export async function soundAllowed(player: Pick<HTMLAudioElement, 'play' | 'src'> = new Audio()): Promise<boolean> {
  player.src = SILENT_WAV;
  try {
    const playing = player.play() as Promise<void> | undefined; // undefined in older browsers: no way to tell
    if (!playing) return false;
    await playing;
    return true;
  } catch {
    return false;
  }
}

/** One silent sample as a WAV file: what unlocks the element inside the first tap. */
const SILENT_WAV =
  'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAwF0AAIC7AAACABAAZGF0YQIAAAAAAA==';
