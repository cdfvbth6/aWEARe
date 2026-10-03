// The words the on-device version (src/device/) gives a garment, in the request's language: its colour, what the
// hand feels, where a stain or a hole is. The API version gets them from the model instead.
import type { Category, Pattern } from '../api/client';
import { greekForm, type GreekForm } from './el';
import type { Lang } from './index';

/** A colour the device names (`src/device/color.ts` has what each looks like). */
export type ColorKey =
  | 'white'
  | 'cream'
  | 'beige'
  | 'camel'
  | 'light_grey'
  | 'grey'
  | 'dark_grey'
  | 'black'
  | 'brown'
  | 'dark_brown'
  | 'navy'
  | 'blue'
  | 'light_blue'
  | 'teal'
  | 'turquoise'
  | 'green'
  | 'dark_green'
  | 'olive'
  | 'khaki'
  | 'mint'
  | 'lime'
  | 'yellow'
  | 'mustard'
  | 'orange'
  | 'coral'
  | 'red'
  | 'burgundy'
  | 'pink'
  | 'fuchsia'
  | 'purple'
  | 'lilac'
  | 'multi';

/** Greek: one word for every form, or the four forms of an adjective that agrees (n, f, n plural, f plural). */
type Greek = string | Record<GreekForm, string>;
const agree = (n: string, f: string, nPl: string, fPl: string): Greek => ({ n, f, nPl, fPl });

const COLORS: Record<ColorKey, { el: Greek; en: string }> = {
  white: { el: agree('λευκό', 'λευκή', 'λευκά', 'λευκές'), en: 'white' },
  cream: { el: 'κρεμ', en: 'cream' },
  beige: { el: 'μπεζ', en: 'beige' },
  camel: { el: 'καμηλό', en: 'camel' },
  light_grey: { el: 'ανοιχτό γκρι', en: 'light grey' },
  grey: { el: 'γκρι', en: 'grey' },
  dark_grey: { el: 'σκούρο γκρι', en: 'dark grey' },
  black: { el: agree('μαύρο', 'μαύρη', 'μαύρα', 'μαύρες'), en: 'black' },
  brown: { el: 'καφέ', en: 'brown' },
  dark_brown: { el: 'σκούρο καφέ', en: 'dark brown' },
  navy: { el: 'σκούρο μπλε', en: 'navy' },
  blue: { el: 'μπλε', en: 'blue' },
  light_blue: { el: agree('γαλάζιο', 'γαλάζια', 'γαλάζια', 'γαλάζιες'), en: 'light blue' },
  teal: { el: 'πετρόλ', en: 'teal' },
  turquoise: { el: 'τιρκουάζ', en: 'turquoise' },
  green: { el: agree('πράσινο', 'πράσινη', 'πράσινα', 'πράσινες'), en: 'green' },
  dark_green: { el: 'σκούρο πράσινο', en: 'dark green' },
  olive: { el: 'λαδί', en: 'olive' },
  khaki: { el: 'χακί', en: 'khaki' },
  mint: { el: 'μέντα', en: 'mint' },
  lime: { el: 'λαχανί', en: 'lime green' },
  yellow: { el: agree('κίτρινο', 'κίτρινη', 'κίτρινα', 'κίτρινες'), en: 'yellow' },
  mustard: { el: 'μουσταρδί', en: 'mustard' },
  orange: { el: agree('πορτοκαλί', 'πορτοκαλιά', 'πορτοκαλιά', 'πορτοκαλιές'), en: 'orange' },
  coral: { el: 'κοραλλί', en: 'coral' },
  red: { el: agree('κόκκινο', 'κόκκινη', 'κόκκινα', 'κόκκινες'), en: 'red' },
  burgundy: { el: 'μπορντό', en: 'burgundy' },
  pink: { el: 'ροζ', en: 'pink' },
  fuchsia: { el: 'φούξια', en: 'fuchsia' },
  purple: { el: 'μωβ', en: 'purple' },
  lilac: { el: 'λιλά', en: 'lilac' },
  multi: { el: agree('πολύχρωμο', 'πολύχρωμη', 'πολύχρωμα', 'πολύχρωμες'), en: 'multicoloured' },
};

const greek = (word: Greek, form: GreekForm): string => (typeof word === 'string' ? word : word[form]);

/** A garment's colour, agreeing with its noun in Greek: "λευκή" for a μπλούζα, "λευκά" for παπούτσια. */
export function colorText(key: ColorKey, category: Category, lang: Lang): string {
  return lang === 'el' ? greek(COLORS[key].el, greekForm(category)) : COLORS[key].en;
}

// The pattern's second colour, after the main one: "λευκό με μπλε ρίγες", "white with blue stripes".
const PATTERN_WORDS: Record<Exclude<Pattern, 'solid' | 'other'>, { el: string; form: GreekForm; en: string }> = {
  striped: { el: 'ρίγες', form: 'fPl', en: 'stripes' },
  checked: { el: 'καρό', form: 'n', en: 'checks' },
  printed: { el: 'σχέδια', form: 'nPl', en: 'print' },
};

/** "λευκό με μπλε ρίγες": the main colour, and the second one of a stripe, a check or a print. */
export function patternedText(main: ColorKey, second: ColorKey, pattern: Pattern, category: Category, lang: Lang): string {
  if (pattern === 'solid' || pattern === 'other') return colorText(main, category, lang);
  const words = PATTERN_WORDS[pattern];
  if (lang === 'el') return `${colorText(main, category, lang)} με ${greek(COLORS[second].el, words.form)} ${words.el}`;
  return `${COLORS[main].en} with ${pattern === 'printed' ? 'a ' : ''}${COLORS[second].en} ${words.en}`;
}

/** What the hand can feel, by kind of garment or by fabric. */
export type CueKey =
  | 'buttons_front'
  | 'soft_jersey'
  | 'knitted'
  | 'hood'
  | 'open_knit'
  | 'zip_front'
  | 'lapels'
  | 'long_heavy'
  | 'sleeveless'
  | 'long_legs'
  | 'denim_fly'
  | 'short_legs'
  | 'stretchy'
  | 'fine_sheer'
  | 'no_legs'
  | 'one_piece'
  | 'top_and_legs'
  | 'soles'
  | 'soft_tubes'
  | 'soft_thin'
  | 'small_soft'
  | 'swim_stretch'
  | 'narrow_band'
  | 'buckle'
  | 'long_soft'
  | 'brim'
  | 'fingers'
  | 'handles'
  | 'soft_fabric'
  | 'smooth_leather'
  | 'thick_denim'
  | 'woolly'
  | 'smooth_shiny';

const CUES: Record<CueKey, { el: string; en: string }> = {
  buttons_front: { el: 'κουμπιά μπροστά', en: 'buttons down the front' },
  soft_jersey: { el: 'μαλακό ελαστικό ύφασμα', en: 'soft stretchy jersey' },
  knitted: { el: 'πλεκτό ύφασμα', en: 'a knitted feel' },
  hood: { el: 'κουκούλα', en: 'a hood' },
  open_knit: { el: 'πλεκτό που ανοίγει μπροστά', en: 'knit that opens down the front' },
  zip_front: { el: 'φερμουάρ μπροστά', en: 'a zip down the front' },
  lapels: { el: 'πέτα στον γιακά', en: 'lapels at the collar' },
  long_heavy: { el: 'μακρύ και βαρύ ύφασμα', en: 'long, heavy fabric' },
  sleeveless: { el: 'χωρίς μανίκια', en: 'no sleeves' },
  long_legs: { el: 'μακριά μπατζάκια', en: 'long legs' },
  denim_fly: { el: 'χοντρό τζιν και φερμουάρ στο καβάλο', en: 'thick denim and a zip fly' },
  short_legs: { el: 'κοντά μπατζάκια', en: 'short legs' },
  stretchy: { el: 'ελαστικό και εφαρμοστό', en: 'stretchy and tight' },
  fine_sheer: { el: 'λεπτό και διάφανο', en: 'fine and sheer' },
  no_legs: { el: 'χωρίς μπατζάκια', en: 'no legs' },
  one_piece: { el: 'ένα κομμάτι από τους ώμους', en: 'one piece from the shoulders' },
  top_and_legs: { el: 'μπλούζα ενωμένη με παντελόνι', en: 'a top joined to legs' },
  soles: { el: 'σόλες', en: 'soles' },
  soft_tubes: { el: 'μαλακό πλεκτό με φτέρνα', en: 'soft knit with a heel' },
  soft_thin: { el: 'μαλακό λεπτό ύφασμα', en: 'soft thin fabric' },
  small_soft: { el: 'μικρό και μαλακό', en: 'small and soft' },
  swim_stretch: { el: 'λείο ελαστικό ύφασμα', en: 'smooth stretchy fabric' },
  narrow_band: { el: 'μακριά στενή λωρίδα', en: 'a long narrow band' },
  buckle: { el: 'αγκράφα', en: 'a buckle' },
  long_soft: { el: 'μακρύ μαλακό ύφασμα', en: 'a long soft piece' },
  brim: { el: 'γείσο ή στρογγυλό σχήμα', en: 'a brim or a round crown' },
  fingers: { el: 'δάχτυλα', en: 'fingers' },
  handles: { el: 'χερούλια ή λουρί', en: 'handles or a strap' },
  soft_fabric: { el: 'μαλακό ύφασμα', en: 'soft fabric' },
  smooth_leather: { el: 'λείο δέρμα', en: 'smooth leather' },
  thick_denim: { el: 'χοντρό τζιν ύφασμα', en: 'thick denim' },
  woolly: { el: 'μάλλινο ύφασμα', en: 'a woolly feel' },
  smooth_shiny: { el: 'λείο γυαλιστερό ύφασμα', en: 'smooth shiny fabric' },
};

export const cueText = (key: CueKey, lang: Lang): string => CUES[key][lang];

/** Where on a garment a stain or a hole is: its third across and down. */
export type SpotKey =
  | 'top_left'
  | 'top'
  | 'top_right'
  | 'left'
  | 'middle'
  | 'right'
  | 'bottom_left'
  | 'bottom'
  | 'bottom_right';

// After "λεκέ" / "a stain": "λεκέ πάνω αριστερά", "a stain on the upper left".
const SPOTS: Record<SpotKey, { el: string; en: string }> = {
  top_left: { el: 'πάνω αριστερά', en: 'on the upper left' },
  top: { el: 'στο πάνω μέρος', en: 'at the top' },
  top_right: { el: 'πάνω δεξιά', en: 'on the upper right' },
  left: { el: 'αριστερά', en: 'on the left' },
  middle: { el: 'στη μέση', en: 'in the middle' },
  right: { el: 'δεξιά', en: 'on the right' },
  bottom_left: { el: 'κάτω αριστερά', en: 'on the lower left' },
  bottom: { el: 'στο κάτω μέρος', en: 'at the bottom' },
  bottom_right: { el: 'κάτω δεξιά', en: 'on the lower right' },
};

export const spotText = (key: SpotKey, lang: Lang): string => SPOTS[key][lang];

/** A hole the device sees: what and where, as `Garment.damage` says it. */
export const holeText = (key: SpotKey, lang: Lang): string =>
  lang === 'el' ? `τρύπα ${SPOTS[key].el}` : `a hole ${SPOTS[key].en}`;
