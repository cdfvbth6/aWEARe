import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSpeaker, IDLE_MAX_WAIT_MS } from './tts';

class FakeUtterance {
  lang = '';
  rate = 1;
  voice: unknown = null;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(readonly text: string) {}
}

function fakeSynth(speaking: boolean) {
  return {
    speaking,
    pending: false,
    spoken: [] as string[],
    speak(u: FakeUtterance) {
      this.spoken.push(u.text);
    },
    cancel: vi.fn(),
    getVoices: () => [],
    addEventListener: vi.fn(),
  };
}

describe('createSpeaker', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('speaks synchronously after cancel when nothing was playing (first tap on mobile)', () => {
    const synth = fakeSynth(false);
    vi.stubGlobal('window', { speechSynthesis: synth });
    const speaker = createSpeaker('el-GR');
    speaker.cancel();
    speaker.speak('Για ποια περίσταση ντύνεσαι;');
    expect(synth.spoken).toEqual(['Για ποια περίσταση ντύνεσαι;']);
  });

  it('waits a moment after interrupting speech, then speaks', () => {
    const synth = fakeSynth(true);
    vi.stubGlobal('window', { speechSynthesis: synth });
    const speaker = createSpeaker('el-GR');
    speaker.cancel();
    speaker.speak('next');
    expect(synth.spoken).toEqual([]);
    vi.advanceTimersByTime(150);
    expect(synth.spoken).toEqual(['next']);
  });

  it('uses the new rate for utterances after setRate', () => {
    const rates: number[] = [];
    const synth = { ...fakeSynth(false), speak: (u: FakeUtterance) => rates.push(u.rate) };
    vi.stubGlobal('window', { speechSynthesis: synth });
    const speaker = createSpeaker('el-GR');
    speaker.speak('a');
    speaker.setRate(0.9);
    speaker.speak('b');
    expect(rates).toEqual([1.1, 0.9]);
  });

  it('idle() waits until nothing is speaking, so a system dialog is not talked over', async () => {
    const synth = fakeSynth(true);
    vi.stubGlobal('window', { speechSynthesis: synth });
    let done = false;
    void createSpeaker('el-GR')
      .idle()
      .then(() => (done = true));
    await vi.advanceTimersByTimeAsync(500);
    expect(done).toBe(false);
    synth.speaking = false;
    await vi.advanceTimersByTimeAsync(200);
    expect(done).toBe(true);
  });

  it('idle() gives up on a stuck engine', async () => {
    vi.stubGlobal('window', { speechSynthesis: fakeSynth(true) });
    let done = false;
    void createSpeaker('el-GR')
      .idle()
      .then(() => (done = true));
    await vi.advanceTimersByTimeAsync(IDLE_MAX_WAIT_MS + 200);
    expect(done).toBe(true);
  });
});
