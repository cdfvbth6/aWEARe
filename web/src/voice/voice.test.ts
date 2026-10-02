import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { el } from '../i18n/el';
import type { Speaker } from './tts';
import {
  createVoice,
  fixedPhrases,
  LINE_PAUSE_MS,
  PREPARE_AT_ONCE,
  RETRY_MS,
  soundAllowed,
  VOICE_WAIT_MS,
  VOICE_WAIT_NO_FALLBACK_MS,
  WAIT_TICK_MS,
  type Player,
} from './voice';

/** An <audio> element that records what it plays; `end()` finishes the current sound. */
function fakePlayer() {
  const played: string[] = [];
  const player = {
    src: '',
    playbackRate: 1,
    preservesPitch: false,
    onended: null,
    onerror: null,
    play: vi.fn(async function (this: void) {
      played.push(player.src);
    }),
    pause: vi.fn(),
  } as unknown as Player & { src: string };
  const end = () => (player.onended as (() => void) | null)?.();
  return { player, played, end };
}

/** The browser's voice: records what it said, done at once. */
function fakeBrowser() {
  const said: string[] = [];
  const speaker: Speaker = {
    speak: (text) => void said.push(text),
    cancel: vi.fn(),
    setRate: vi.fn(),
    idle: () => Promise.resolve(),
  };
  return { speaker, said };
}

const settle = () => vi.advanceTimersByTimeAsync(0);

describe("Gemini's voice", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('plays each utterance in order, asks for each text once, and keeps it for "επανάληψη"', async () => {
    const synthesize = vi.fn(async (text: string) => new Blob([text]));
    const { player, played, end } = fakePlayer();
    const voice = createVoice(synthesize, fakeBrowser().speaker, undefined, player);
    voice.speak('Ένα.');
    voice.speak('Δύο.');
    await settle();
    expect(played.slice(1)).toHaveLength(1); // the first sound; the silent unlock came before it
    end();
    await settle();
    expect(played.slice(1)).toHaveLength(1); // a breath between two lines, as people speak
    await vi.advanceTimersByTimeAsync(LINE_PAUSE_MS);
    expect(played.slice(1)).toHaveLength(2);
    voice.speak('Ένα.');
    end();
    await settle();
    expect(synthesize).toHaveBeenCalledTimes(2); // "Ένα." again came from memory
    expect(played[0]).toMatch(/^data:audio\/wav/); // the first tap unlocked the element
  });

  it('says what goes together with no gap: the first waits, ticking, until all of it is ready', async () => {
    let finish = (_blob: Blob) => {};
    const late = new Promise<Blob>((resolve) => (finish = resolve));
    const synthesize = vi.fn((text: string) => (text === 'Δεύτερο.' ? late : Promise.resolve(new Blob([text]))));
    const { player, played, end } = fakePlayer();
    const waiting = vi.fn();
    const voice = createVoice(synthesize, fakeBrowser().speaker, undefined, player, waiting);
    voice.say?.(['Πρώτο.', 'Δεύτερο.']);
    await vi.advanceTimersByTimeAsync(WAIT_TICK_MS);
    expect(played.slice(1)).toEqual([]); // "Πρώτο." is ready, but waits for "Δεύτερο."
    expect(waiting).toHaveBeenCalled(); // never silent meanwhile
    finish(new Blob(['Δεύτερο.']));
    await settle();
    expect(played.slice(1)).toHaveLength(1);
    end();
    await vi.advanceTimersByTimeAsync(LINE_PAUSE_MS);
    expect(played.slice(1)).toHaveLength(2); // right after, only a breath between them
  });

  it('asks once more when Gemini fails, and only then says it with the browser voice, never silent', async () => {
    const browser = fakeBrowser();
    const synthesize = vi.fn(() => Promise.reject(new Error('503')));
    const voice = createVoice(synthesize, browser.speaker, undefined, fakePlayer().player);
    voice.speak('Άπλωσε τα ρούχα.');
    await settle();
    expect(browser.said).toEqual([]);
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    expect(synthesize).toHaveBeenCalledTimes(2);
    expect(browser.said).toEqual(['Άπλωσε τα ρούχα.']);
  });

  it('keeps the same voice while it is made, ticking, and past VOICE_WAIT_MS the browser voice says it', async () => {
    const browser = fakeBrowser();
    const waiting = vi.fn();
    const voice = createVoice(() => new Promise<Blob>(() => {}), browser.speaker, undefined, fakePlayer().player, waiting);
    voice.speak('Σκέφτομαι…');
    await vi.advanceTimersByTimeAsync(WAIT_TICK_MS);
    expect(waiting).toHaveBeenCalledTimes(1); // never silent for more than 2 s
    await vi.advanceTimersByTimeAsync(VOICE_WAIT_MS - WAIT_TICK_MS - 1);
    expect(browser.said).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(browser.said).toEqual(['Σκέφτομαι…']);
  });

  it('a tap stops it and drops what was queued', async () => {
    const { player, played } = fakePlayer();
    const browser = fakeBrowser();
    const voice = createVoice(async (text) => new Blob([text]), browser.speaker, undefined, player);
    voice.speak('Ένα.');
    voice.speak('Δύο.');
    await settle();
    voice.cancel();
    (player.onended as () => void)();
    await settle();
    expect(played.slice(1)).toHaveLength(1);
    expect(player.pause).toHaveBeenCalled();
    expect(browser.speaker.cancel).toHaveBeenCalled();
  });

  it('gets what comes next ready a couple at a time', async () => {
    const pending: ((blob: Blob) => void)[] = [];
    const synthesize = vi.fn(() => new Promise<Blob>((resolve) => pending.push(resolve)));
    const voice = createVoice(synthesize, fakeBrowser().speaker, undefined, fakePlayer().player);
    voice.prepare?.(fixedPhrases(el));
    await settle();
    expect(synthesize).toHaveBeenCalledTimes(PREPARE_AT_ONCE);
    pending[0](new Blob(['x']));
    await settle();
    expect(synthesize).toHaveBeenCalledTimes(PREPARE_AT_ONCE + 1);
  });

  it('plays a fixed phrase from its file, with no call', async () => {
    const synthesize = vi.fn(async (text: string) => new Blob([text]));
    const { player, played } = fakePlayer();
    const files = Promise.resolve(new Map([['Για πού ντύνεσαι;', '/voice/el/abc.wav']]));
    const voice = createVoice(synthesize, fakeBrowser().speaker, files, player);
    voice.speak('Για πού ντύνεσαι;');
    await settle();
    expect(played.slice(1)).toEqual(['/voice/el/abc.wav']);
    expect(synthesize).not.toHaveBeenCalled();
  });

  it('without a browser voice for the language, waits longer for Gemini instead of the wrong accent', async () => {
    const browser = fakeBrowser();
    browser.speaker.hasVoice = () => false; // a computer with no Greek voice
    const pending: ((blob: Blob) => void)[] = [];
    const voice = createVoice(
      () => new Promise<Blob>((resolve) => pending.push(resolve)),
      browser.speaker,
      undefined,
      fakePlayer().player,
    );
    voice.speak('Σε ποια πόλη πας;');
    await vi.advanceTimersByTimeAsync(VOICE_WAIT_MS + 1);
    expect(browser.said).toEqual([]); // still waiting for Gemini's voice
    pending[0](new Blob(['x']));
    await vi.advanceTimersByTimeAsync(0);
    expect(browser.said).toEqual([]);
    expect(VOICE_WAIT_NO_FALLBACK_MS).toBeGreaterThan(VOICE_WAIT_MS);
  });
});

describe('a sound before any touch', () => {
  const player = (play: () => Promise<void> | undefined) => ({ src: '', play }) as unknown as HTMLAudioElement;

  it('is allowed only when the browser plays one', async () => {
    expect(await soundAllowed(player(() => Promise.resolve()))).toBe(true);
    expect(await soundAllowed(player(() => Promise.reject(new DOMException('', 'NotAllowedError'))))).toBe(false);
    expect(await soundAllowed(player(() => undefined))).toBe(false); // an older browser: no way to tell
  });
});
