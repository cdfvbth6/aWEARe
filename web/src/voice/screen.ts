// What the screen shows the people around (a sighted helper, the demo audience): the step, the garments by
// the number the user hears, the outfit and the garment being found. Pure, so it is tested without a browser.
// None of it is announced: VoiceScreen hides it from TalkBack, and everything in it is also spoken.
import type { Garment } from '../api/client';
import { isBusy, type FlowState } from './flow';
import type { Phase } from './types';

/** The main steps of a session, as dots across the top of the screen. */
export const STEPS = ['occasion', 'scan', 'outfit', 'find', 'care'] as const;
export type Step = (typeof STEPS)[number];

const STEP_OF: Partial<Record<Phase, Step>> = {
  ACCESS: 'occasion',
  ASK_OCCASION: 'occasion',
  ASK_PLACE: 'occasion',
  CAPTURE: 'scan',
  FLIP: 'scan',
  ANALYZING: 'scan',
  CONFIRM: 'scan',
  ASK_MORE: 'scan',
  CALL: 'scan',
  RECOMMEND: 'outfit',
  LOCATE: 'find',
  STAIN: 'find',
  LABEL: 'care',
  READING_LABEL: 'care',
  CARE: 'care',
};

/** The step of `phase`, or null before the session starts and once it is over. */
export const stepOf = (phase: Phase): Step | null => STEP_OF[phase] ?? null;

/** How the orb in the middle moves: listening to the user, waiting for the backend, or at rest. */
export type Mode = 'listening' | 'working' | 'idle';

export function modeOf(state: FlowState): Mode {
  if (state.listening) return 'listening';
  return isBusy(state) || state.capturing ? 'working' : 'idle';
}

export type Chip = {
  number: number;
  category: Garment['category'];
  /** What a garment of kind "other" is, when the model said it. */
  name?: string | null;
  color: string;
  /** Unknown while filming: the live view only names the colour. */
  family: Garment['color_family'] | null;
  inOutfit: boolean;
  current: boolean;
  /** A hole or a tear the analysis saw: the list tells the user not to wear it. */
  damaged: boolean;
  stained: boolean;
  /** The analysis saw creases: it may need ironing. */
  wrinkled: boolean;
};

/**
 * The garments to show, by number: the list once analysed (the outfit and the garment being found marked), and
 * before that the ones named while filming, as they come into view.
 */
export function chips(state: FlowState): Chip[] {
  const outfit = new Set(state.recommendation?.outfit ?? []);
  // While a photo is being filmed, only what this filming sees; from its list to the outfit, only its garments; from
  // the outfit on, all of them. An earlier attempt's garments never show.
  const filming = state.phase === 'CAPTURE' || state.phase === 'FLIP' || state.phase === 'ANALYZING';
  if (state.inventory && !filming) {
    const all = state.inventory.items;
    const shown = state.recommendation ? all : all.filter((item) => (item.photo ?? 1) === state.photo);
    return shown.map((item) => ({
      number: all.indexOf(item) + 1,
      category: item.category,
      name: item.name,
      color: item.color,
      family: item.color_family,
      inOutfit: outfit.has(item.id),
      current: state.guiding && item.id === state.current,
      damaged: Boolean(item.damage),
      stained: item.stain.level !== 'none',
      wrinkled: item.condition.includes('wrinkled'),
    }));
  }
  return state.seen.map((garment) => ({
    ...garment,
    family: null,
    inOutfit: false,
    current: false,
    damaged: false,
    stained: false,
    wrinkled: false,
  }));
}

/** The swatch drawn for each colour family; several colours are a wheel. */
export const SWATCHES: Record<Garment['color_family'], string> = {
  black: '#1c1c1e',
  white: '#f5f5f0',
  grey: '#9a9aa0',
  beige: '#d9c6a5',
  brown: '#7a5234',
  navy: '#1f2f5c',
  blue: '#3b82f6',
  green: '#3fa66b',
  red: '#d94141',
  pink: '#f08fb4',
  purple: '#8b5cf6',
  yellow: '#f5c542',
  orange: '#f08a3c',
  multi: 'conic-gradient(#d94141, #f5c542, #3fa66b, #3b82f6, #8b5cf6, #d94141)',
};
