// Earcons synthesized with WebAudio so they work before we have sound files.
// To use recorded sounds later, put them in web/public/sounds/ and swap play() for an <audio> call.
import type { Earcon } from './types';

export type Earcons = { play(name: Earcon): void };

type Tone = { hz: number; at: number; seconds: number };

const TONES: Record<Earcon, Tone[]> = {
  listening: [
    { hz: 660, at: 0, seconds: 0.08 },
    { hz: 880, at: 0.1, seconds: 0.12 },
  ],
  working: [{ hz: 520, at: 0, seconds: 0.06 }],
  // Two soft notes, not a fanfare: it plays at every step.
  done: [
    { hz: 660, at: 0, seconds: 0.1 },
    { hz: 880, at: 0.1, seconds: 0.16 },
  ],
  error: [
    { hz: 300, at: 0, seconds: 0.15 },
    { hz: 220, at: 0.18, seconds: 0.25 },
  ],
  // Stain pointing: one short high blip, repeated faster as the fingertip nears the stain.
  near: [{ hz: 1320, at: 0, seconds: 0.04 }],
};

export const EARCON_VOLUME = 0.15;

export function createEarcons(): Earcons {
  let context: AudioContext | null = null;

  const getContext = () => {
    if (context) return context;
    const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
    const Ctor = w.AudioContext ?? w.webkitAudioContext;
    context = Ctor ? new Ctor() : null;
    return context;
  };

  return {
    play(name) {
      const ctx = getContext();
      if (!ctx) return;
      if (ctx.state === 'suspended') void ctx.resume();
      const now = ctx.currentTime;
      for (const tone of TONES[name]) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = tone.hz;
        const start = now + tone.at;
        const end = start + tone.seconds;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(EARCON_VOLUME, start + 0.02); // a soft start, no click
        gain.gain.exponentialRampToValueAtTime(0.0001, end);
        osc.connect(gain).connect(ctx.destination);
        osc.start(start);
        osc.stop(end + 0.02);
      }
    },
  };
}
