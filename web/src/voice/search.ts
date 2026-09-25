// Voice search over the garments already seen ("βρες μακρύ παντελόνι"), matched in the app: no model call.
import type { Category, Garment } from '../api/client';
import { normalize } from './commands';

export type SearchVocabulary = {
  /** Phrases that start a search: "βρες", "πού είναι". */
  prefixes: string[];
  /** Words for each category, as a user would say them. A word may belong to several ("παντελόνι"). */
  garmentWords: Record<Category, string[]>;
};

/** Enough letters to match "μαύρο" with "μαύρη" or "μαύρα" without matching unrelated words. */
const STEM = 4;
const stem = (word: string) => word.slice(0, STEM);

/** The words after a search prefix, or null when the utterance is not a search. */
export function searchQuery(alternatives: string[], prefixes: string[]): string | null {
  for (const text of alternatives.map(normalize)) {
    for (const prefix of prefixes.map(normalize)) {
      if (text === prefix || text.startsWith(`${prefix} `)) return text.slice(prefix.length).trim();
    }
  }
  return null;
}

/**
 * Garments matching the query: every category the query names (if it names one) and every color word it
 * shares with the garment (if it shares any). An empty query matches nothing.
 */
export function findGarments(items: Garment[], query: string, vocabulary: SearchVocabulary): Garment[] {
  const words = normalize(query).split(' ').filter(Boolean);
  if (words.length === 0) return [];
  const text = ` ${words.join(' ')} `;

  const named = (Object.keys(vocabulary.garmentWords) as Category[]).filter((category) =>
    vocabulary.garmentWords[category].some((word) => text.includes(` ${normalize(word)} `)),
  );
  const byCategory = named.length ? items.filter((g) => named.includes(g.category)) : items;

  const queryStems = new Set(words.map(stem));
  const byColor = byCategory.filter((g) =>
    normalize(g.color)
      .split(' ')
      .some((word) => queryStems.has(stem(word))),
  );
  // A color the user named narrows the result; one that matches nothing is ignored rather than
  // hiding the garments of the named category.
  if (byColor.length) return byColor;
  return named.length ? byCategory : [];
}
