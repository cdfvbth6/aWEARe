import type { NumberWords } from '../i18n/types';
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
 * Returns the first allowed command whose phrase appears as whole words in any STT alternative. A longer
 * alternative is content; with `trailing`, it still counts when it starts with the command, since in a noisy
 * room other voices trail after it ("ναι" and what the next table said). Off where the user says content (the
 * occasion, the place): "γρήγορα, για δουλειά" is an occasion. `allowed` is in priority order.
 */
export function matchCommand(
  alternatives: string[],
  vocabulary: Record<Command, string[]>,
  allowed: readonly Command[],
  trailing = false,
): Command | null {
  const texts = alternatives.map(normalize).filter(Boolean);
  if (texts.length === 0) return null;
  const found = (text: string, needle: string) =>
    text.split(' ').length <= MAX_COMMAND_WORDS
      ? ` ${text} `.includes(` ${needle} `)
      : trailing && `${text} `.startsWith(`${needle} `);

  for (const command of allowed) {
    for (const phrase of vocabulary[command]) {
      const needle = normalize(phrase);
      if (texts.some((text) => found(text, needle))) return command;
    }
  }
  return null;
}

/** "γύρνα πίσω στο τρίτο ρούχο" fits; anything longer is content, not a garment number. */
export const MAX_NUMBER_WORDS = 6;

/**
 * The garment number an utterance asks for, or null: an ordinal ("το τρίτο", "η τρίτη"), a digit as STT writes
 * it ("3", "3ο"), or a cardinal after a prefix ("νούμερο τρία"). A bare cardinal is not a number here: "βρες ένα
 * τζιν" is not garment one.
 */
export function matchNumber(alternatives: string[], words: NumberWords): number | null {
  const find = (lists: string[][], word: string) => lists.findIndex((list) => list.some((w) => normalize(w) === word));
  const prefixes = words.prefixes.map(normalize);
  for (const alternative of alternatives) {
    const tokens = normalize(alternative).split(' ').filter(Boolean);
    if (tokens.length === 0 || tokens.length > MAX_NUMBER_WORDS) continue;
    for (const [i, token] of tokens.entries()) {
      const digits = /^(\d+)\p{L}{0,2}$/u.exec(token);
      if (digits && Number(digits[1]) > 0) return Number(digits[1]);
      const ordinal = find(words.ordinals, token);
      if (ordinal >= 0) return ordinal + 1;
      const cardinal = prefixes.includes(token) && i + 1 < tokens.length ? find(words.cardinals, tokens[i + 1]) : -1;
      if (cardinal >= 0) return cardinal + 1;
    }
  }
  return null;
}
