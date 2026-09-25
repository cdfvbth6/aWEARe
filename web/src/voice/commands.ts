import type { Command } from './types';

/** Longer utterances are content (e.g. an occasion), never commands: "ντύνομαι για το τέλος της βδομάδας". */
export const MAX_COMMAND_WORDS = 4;

/** Lowercase, strip accents and punctuation, final sigma → sigma, collapse spaces. */
export function normalize(text: string): string {
  return text
    .toLocaleLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/\u03c2/g, '\u03c3') // final sigma to sigma
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Returns the first allowed command whose phrase appears as whole words in any STT alternative.
 * `allowed` is in priority order.
 */
export function matchCommand(
  alternatives: string[],
  vocabulary: Record<Command, string[]>,
  allowed: readonly Command[],
): Command | null {
  const texts = alternatives
    .map(normalize)
    .filter((text) => text && text.split(' ').length <= MAX_COMMAND_WORDS)
    .map((text) => ` ${text} `);
  if (texts.length === 0) return null;

  for (const command of allowed) {
    for (const phrase of vocabulary[command]) {
      const needle = ` ${normalize(phrase)} `;
      if (texts.some((text) => text.includes(needle))) return command;
    }
  }
  return null;
}
