import { el } from './el';
import { en } from './en';
import type { Messages } from './types';

export type { Messages } from './types';
export type Lang = 'el' | 'en';

export const DEFAULT_LANG: Lang = 'en'; // English, at the owner's request; ?lang=el or saying "Greek" for Greek

const MESSAGES: Record<Lang, Messages> = { el, en };

export function strings(lang: Lang): Messages {
  return MESSAGES[lang];
}

/** `?lang=el` or `?lang=en` picks the language; anything else falls back to the default. */
export function langFromUrl(search: string = window.location.search): Lang {
  const value = new URLSearchParams(search).get('lang');
  return value === 'el' || value === 'en' ? value : DEFAULT_LANG;
}
