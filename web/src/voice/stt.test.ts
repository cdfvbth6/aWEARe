import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createListener, LISTEN_MAX_MS, SETTLE_MS } from './stt';

/** A fake SpeechRecognition: the test says what it hears; stop() ends it the way Chrome does. */
class FakeRecognition {
  static last: FakeRecognition;
  lang = '';
  interimResults = false;
  continuous = false;
  maxAlternatives = 1;
  onresult: ((event: unknown) => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  stopped = false;

  constructor() {
    FakeRecognition.last = this;
  }
  start() {}
  stop() {
    this.stopped = true;
    this.onend?.();
  }
  abort() {
    this.onerror?.({ error: 'aborted' });
  }
  hear(isFinal: boolean, ...transcripts: string[]) {
    const result = Object.assign(transcripts.map((transcript) => ({ transcript })), { isFinal });
    this.onresult?.({ results: [result] });
  }
  /** Chrome in a noisy room: one utterance split into several results, one transcript each. */
  hearPieces(isFinal: boolean, ...pieces: string[]) {
    const results = pieces.map((piece, i) => Object.assign([{ transcript: piece }], { isFinal: isFinal && i === pieces.length - 1 }));
    this.onresult?.({ results });
  }
}

describe('createListener in a noisy room', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('window', { SpeechRecognition: FakeRecognition });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('a final result is the answer, as before', async () => {
    const result = createListener('el-GR').listen();
    FakeRecognition.last.hear(true, 'ναι', 'να');
    expect(await result).toEqual({ ok: true, alternatives: ['ναι', 'να'] });
    expect(FakeRecognition.last.interimResults).toBe(true);
  });

  it('ends by itself once the words stop changing, with what it heard', async () => {
    const result = createListener('el-GR').listen();
    FakeRecognition.last.hear(false, 'βραδινή');
    await vi.advanceTimersByTimeAsync(SETTLE_MS - 100);
    FakeRecognition.last.hear(false, 'βραδινή έξοδος');
    await vi.advanceTimersByTimeAsync(SETTLE_MS - 100);
    expect(FakeRecognition.last.stopped).toBe(false); // the words were still changing
    await vi.advanceTimersByTimeAsync(100);
    expect(FakeRecognition.last.stopped).toBe(true);
    expect(await result).toEqual({ ok: true, alternatives: ['βραδινή έξοδος'] });
  });

  it('an error after words keeps the words: a noisy recording goes on', async () => {
    const result = createListener('el-GR').listen();
    FakeRecognition.last.hear(false, 'δουλειά κάτι άνετο');
    FakeRecognition.last.onerror?.({ error: 'network' });
    expect(await result).toEqual({ ok: true, alternatives: ['δουλειά κάτι άνετο'] });
  });

  it('pieces of one noisy utterance are joined, none is lost', async () => {
    const result = createListener('el-GR').listen();
    FakeRecognition.last.hearPieces(true, 'βραδινή', 'έξοδος με φίλους');
    expect(await result).toEqual({ ok: true, alternatives: ['βραδινή έξοδος με φίλους'] });
  });

  it('a missing microphone permission is still said, words or not', async () => {
    const result = createListener('el-GR').listen();
    FakeRecognition.last.hear(false, 'ναι');
    FakeRecognition.last.onerror?.({ error: 'not-allowed' });
    expect(await result).toEqual({ ok: false, reason: 'not-allowed' });
  });

  it('never listens longer than LISTEN_MAX_MS, and says so when it heard nothing', async () => {
    const result = createListener('el-GR').listen();
    await vi.advanceTimersByTimeAsync(LISTEN_MAX_MS);
    expect(FakeRecognition.last.stopped).toBe(true);
    expect(await result).toEqual({ ok: false, reason: 'no-speech' });
  });
});
