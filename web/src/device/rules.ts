// What the device cannot see but knows from the kind of garment: how dressy it is, what it suits, what the hand
// feels. The kind's variant (prompts.ts) and the fabric refine it. The API version gets these from the model.
import type { Category, Fabric, Wear } from '../api/client';
import type { CueKey } from '../i18n/vision';
import type { Formality, Variant } from './prompts';

const ALL_DAY: Wear[] = ['casual', 'work', 'evening'];
const SPORT: Wear[] = ['home', 'sport', 'casual'];

const KIND: Record<Category, { formality: Formality; wear: Wear[]; cue: CueKey }> = {
  shirt: { formality: 3, wear: ['casual', 'work', 'evening', 'formal'], cue: 'buttons_front' },
  tshirt: { formality: 2, wear: SPORT, cue: 'soft_jersey' },
  sweater: { formality: 3, wear: ALL_DAY, cue: 'knitted' },
  hoodie: { formality: 1, wear: SPORT, cue: 'hood' },
  cardigan: { formality: 3, wear: ALL_DAY, cue: 'open_knit' },
  jacket: { formality: 2, wear: ['casual', 'sport'], cue: 'zip_front' },
  blazer: { formality: 4, wear: ['work', 'evening', 'formal'], cue: 'lapels' },
  coat: { formality: 3, wear: ['casual', 'work', 'evening', 'formal'], cue: 'long_heavy' },
  vest: { formality: 3, wear: ALL_DAY, cue: 'sleeveless' },
  trousers: { formality: 3, wear: ['casual', 'work', 'evening', 'formal'], cue: 'long_legs' },
  jeans: { formality: 2, wear: ['casual', 'evening'], cue: 'denim_fly' },
  shorts: { formality: 1, wear: SPORT, cue: 'short_legs' },
  leggings: { formality: 1, wear: SPORT, cue: 'stretchy' },
  tights: { formality: 3, wear: ['casual', 'work', 'evening', 'formal'], cue: 'fine_sheer' },
  skirt: { formality: 3, wear: ALL_DAY, cue: 'no_legs' },
  dress: { formality: 3, wear: ['casual', 'work', 'evening', 'formal'], cue: 'one_piece' },
  jumpsuit: { formality: 3, wear: ['casual', 'evening'], cue: 'top_and_legs' },
  shoes: { formality: 3, wear: ALL_DAY, cue: 'soles' },
  socks: { formality: 2, wear: ['home', 'sport', 'casual', 'work'], cue: 'soft_tubes' },
  sleepwear: { formality: 1, wear: ['home'], cue: 'soft_thin' },
  underwear: { formality: 1, wear: ['home'], cue: 'small_soft' },
  swimwear: { formality: 1, wear: ['sport', 'casual'], cue: 'swim_stretch' },
  tie: { formality: 4, wear: ['work', 'evening', 'formal'], cue: 'narrow_band' },
  belt: { formality: 3, wear: ALL_DAY, cue: 'buckle' },
  scarf: { formality: 3, wear: ALL_DAY, cue: 'long_soft' },
  hat: { formality: 2, wear: ['casual', 'sport'], cue: 'brim' },
  gloves: { formality: 3, wear: ['casual', 'work'], cue: 'fingers' },
  bag: { formality: 3, wear: ALL_DAY, cue: 'handles' },
  other: { formality: 2, wear: [], cue: 'soft_fabric' },
};

// A fabric the hand tells at once, over the kind's own cue; never over a part (a hood, buttons, a zip, soles).
const FABRIC_CUE: Partial<Record<Fabric, CueKey>> = {
  leather: 'smooth_leather',
  denim: 'thick_denim',
  wool: 'woolly',
  knit: 'knitted',
  silk: 'smooth_shiny',
};
const PARTS: CueKey[] = ['buttons_front', 'hood', 'zip_front', 'lapels', 'denim_fly', 'soles', 'buckle', 'fingers', 'handles'];

const clampFormality = (n: number): Formality => Math.min(5, Math.max(1, n)) as Formality;

export function wornAs(category: Category, fabric: Fabric, variant?: Variant): { formality: Formality; wear: Wear[]; cue: CueKey } {
  const kind = KIND[category];
  let formality = variant?.formality ?? kind.formality;
  // Shiny silk dresses a garment up; sporty fabric dresses it down (joggers, a sports top).
  if (fabric === 'silk') formality = clampFormality(formality + 1);
  if (fabric === 'synthetic' && !variant?.formality) formality = clampFormality(formality - 1);
  const fabricCue = FABRIC_CUE[fabric];
  const cue = variant?.cue ?? (fabricCue && !PARTS.includes(kind.cue) ? fabricCue : kind.cue);
  return { formality, wear: variant?.wear ?? kind.wear, cue };
}
