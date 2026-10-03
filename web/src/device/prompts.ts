// What the fashion model is asked, as short product descriptions: each garment's crop is compared with every one,
// and the closest wins (zero-shot, no training). A kind's variants carry what the rules cannot tell from the kind
// alone (sneakers are for sport, dress shoes are not). `npm run gen:labels` turns every text here into the
// model's vector once (labels.json), so the phone only runs the image half of the model.
import type { Category, Fabric, Pattern, Wear } from '../api/client';
import type { CueKey } from '../i18n/vision';

export type Formality = 1 | 2 | 3 | 4 | 5;

export type Variant = { text: string; formality?: Formality; wear?: Wear[]; cue?: CueKey };

const v = (text: string, more: Omit<Variant, 'text'> = {}): Variant => ({ text, ...more });
const SPORT: Wear[] = ['home', 'sport', 'casual'];
const DRESSY: Wear[] = ['work', 'evening', 'formal'];

/** Every kind but "other", which is what a garment is called when no kind is close enough. */
export const KINDS: Record<Exclude<Category, 'other'>, Variant[]> = {
  shirt: [v('a button-up shirt'), v('a dress shirt with a collar', { formality: 4 }), v('a flannel shirt', { formality: 2 })],
  tshirt: [
    v('a t-shirt'),
    v('a long sleeve t-shirt'),
    v('a polo shirt', { formality: 3, wear: ['casual', 'work'] }),
    v('a blouse', { formality: 3, wear: ['casual', 'work', 'evening'] }),
    v('a tank top', { wear: SPORT }),
    v('a sports top', { formality: 1, wear: SPORT }),
  ],
  sweater: [v('a knitted sweater'), v('a pullover jumper')],
  hoodie: [v('a hoodie'), v('a sweatshirt', { cue: 'soft_jersey' })],
  cardigan: [v('a cardigan')],
  jacket: [v('a jacket'), v('a denim jacket'), v('a puffer jacket'), v('a sports windbreaker', { wear: SPORT })],
  blazer: [v('a blazer'), v('a suit jacket', { formality: 5 })],
  coat: [v('a coat'), v('a trench coat'), v('a long winter coat')],
  vest: [v('a vest'), v('a waistcoat', { formality: 4, wear: DRESSY }), v('a puffer gilet', { formality: 2 })],
  trousers: [
    v('trousers'),
    v('chino pants'),
    v('suit trousers', { formality: 4, wear: DRESSY }),
    v('sweatpants', { formality: 1, wear: SPORT }),
    v('jogger pants', { formality: 1, wear: SPORT }),
  ],
  jeans: [v('jeans'), v('denim jeans')],
  shorts: [v('shorts'), v('denim shorts', { cue: 'thick_denim' }), v('sports shorts', { wear: SPORT })],
  leggings: [v('leggings'), v('sports leggings')],
  tights: [v('tights'), v('pantyhose')],
  skirt: [v('a skirt'), v('a pleated skirt'), v('a denim skirt', { formality: 2, wear: ['casual'] })],
  dress: [v('a dress'), v('an evening dress', { formality: 5, wear: ['evening', 'formal'] }), v('a summer dress', { formality: 2 })],
  jumpsuit: [v('a jumpsuit'), v('denim overalls', { formality: 2 })],
  shoes: [
    v('a pair of shoes'),
    v('a pair of sneakers', { formality: 2, wear: SPORT }),
    v('a pair of dress shoes', { formality: 4, wear: DRESSY }),
    v('a pair of boots'),
    v('a pair of sandals', { formality: 2, wear: ['casual'] }),
    v('a pair of high heels', { formality: 4, wear: ['evening', 'formal'] }),
  ],
  socks: [v('a pair of socks')],
  sleepwear: [v('pajamas'), v('a nightgown'), v('a bathrobe')],
  underwear: [v('underwear briefs'), v('a bra'), v('boxer shorts underwear')],
  swimwear: [v('a swimsuit'), v('a bikini'), v('swim shorts')],
  tie: [v('a necktie')],
  belt: [v('a leather belt')],
  scarf: [v('a scarf')],
  hat: [v('a hat'), v('a baseball cap', { formality: 1, wear: SPORT }), v('a knitted beanie')],
  gloves: [v('a pair of gloves')],
  bag: [v('a handbag'), v('a backpack', { formality: 1 }), v('a tote bag')],
};

export const PATTERNS: Record<Exclude<Pattern, 'other'>, string[]> = {
  solid: ['a plain solid color garment', 'a single color garment with no pattern'],
  striped: ['a striped garment', 'a garment with stripes'],
  checked: ['a plaid checked garment', 'a gingham check garment'],
  printed: ['a floral print garment', 'a garment with a graphic print', 'a patterned garment'],
};

export const FABRICS: Record<Exclude<Fabric, 'other'>, string[]> = {
  cotton: ['cotton fabric', 'cotton jersey'],
  denim: ['denim fabric'],
  knit: ['chunky knit fabric', 'knitted fabric'],
  wool: ['wool fabric', 'tweed wool'],
  linen: ['linen fabric'],
  silk: ['shiny silk satin fabric'],
  leather: ['leather'],
  synthetic: ['sporty polyester fabric', 'fleece fabric', 'nylon puffer fabric'],
};

/** Every text the model is asked, once each: what labels.json must hold a vector for. */
export const allTexts = (): string[] => [
  ...new Set([
    ...Object.values(KINDS).flatMap((variants) => variants.map((variant) => variant.text)),
    ...Object.values(PATTERNS).flat(),
    ...Object.values(FABRICS).flat(),
  ]),
];
