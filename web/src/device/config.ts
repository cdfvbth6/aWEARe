// Every tunable value of the on-device version (no image goes to the api). [PROVISIONAL] all of them: settle them
// with `npm run eval:device` on the accuracy test set (ml/eval_scenes), not by preference.

/** The fashion model (Marqo-FashionSigLIP, Apache-2.0), loaded from Hugging Face on first use, then cached. */
export const FASHION_MODEL = 'Marqo/marqo-fashionSigLIP';
/** Its weights: 4-bit with 16-bit floats on a GPU that has them (54 MB), else 8-bit (94 MB). */
export const MODEL_DTYPE_GPU = 'q4f16';
export const MODEL_DTYPE_CPU = 'q8';

/** Long edge of the frame the garments are found on: small, so it is quick, also live. */
export const SEGMENT_EDGE = 256;
/** Long edge of the frame colours, stains and holes are judged on. */
export const DETAIL_EDGE = 1024;
/** The surface is sampled on a band this share of the short side wide, all around the frame. */
export const BORDER_SHARE = 0.04;
/** A colour of the band is the surface's when it covers at least this share of it: a garment cut off at a corner
 * covers about a quarter of the band, a surface of two colours (a striped bedspread) half each. */
export const SURFACE_MIN_SHARE = 0.3;
/** A pixel is a garment's when its Lab distance to every surface colour is above this, or above SPREAD_FACTOR
 * times the surface's own variation when that is higher (wood, a bedspread), but never above MAX. */
export const GARMENT_MIN_DELTA = 14;
export const SPREAD_FACTOR = 3;
export const GARMENT_MAX_DELTA = 40;
/** A garment covers at least this share of the frame; anything smaller is a crumb or a shadow. */
export const MIN_GARMENT_SHARE = 0.012;
/** Two pieces of the same kind (a pair of shoes, socks or gloves) closer than this share of the frame's width,
 * and of nearly the same colour (CIEDE2000), are one garment. */
export const PAIR_GAP_SHARE = 0.12;
export const PAIR_MAX_DELTA = 12;

/** A colour of a garment counts as a second one (a stripe, a print) from this share of its pixels, and when it
 * differs from the main one by at least this much (CIEDE2000). */
export const SECOND_COLOR_SHARE = 0.18;
export const SECOND_COLOR_DELTA = 15;
/** The surface corrects the light (white balance) only when it is nearly grey: below this chroma. */
export const NEUTRAL_SURFACE_CHROMA = 16;
/** The light is never corrected by more than this factor per colour channel. */
export const MAX_GAIN = 1.25;

/** A stain differs from the garment's own colours (Lab distance) by at least this, or STAIN_SPREAD_FACTOR
 * times the fabric's own variation when that is higher. */
export const STAIN_MIN_DELTA = 12;
export const STAIN_SPREAD_FACTOR = 3.5;
/** A stain covers at least and at most this share of its garment. */
export const STAIN_MIN_SHARE = 0.0004;
export const STAIN_MAX_SHARE = 0.05;
/** How solid a blob must be (its pixels over its box) to be a stain, not a seam or a fold's line. */
export const STAIN_MIN_FILL = 0.35;
/** Contrast (over its own threshold) from which a stain is likely rather than possible. */
export const STAIN_LIKELY_FROM = 1.8;
/** Long edge of the stain's close-up as it is searched. */
export const CLOSEUP_EDGE = 640;
/** On the close-up of one stain (a hand's width above it), the stain may cover up to this share of the frame. */
export const CLOSEUP_STAIN_MAX_SHARE = 0.25;
/** A stain is kept only when the second frame shows it too, this close (share of the frame): glare moves. */
export const SAME_SPOT_SHARE = 0.04;
/** A hole (the surface seen through a garment) covers at least and at most this share of its garment, and is
 * at most this many times longer than wide: the long thin gap between a sleeve and the body is no hole. */
export const HOLE_MIN_SHARE = 0.0003;
export const HOLE_MAX_SHARE = 0.03;
export const HOLE_MAX_ASPECT = 3;
/** The surface seen through a hole lies in the garment's shade: up to this much darker (Lab L) and still the
 * surface. Its colour must match: a grey grease mark on a white shirt is far darker than this. */
export const HOLE_SHADE = 15;
/** The crop the fashion model sees has this margin of white around the garment, as a product photo. */
export const CROP_MARGIN = 0.06;

/** Below this probability the fashion model's kind is not trusted, and the garment is called "other". */
export const MIN_KIND_PROBABILITY = 0.2;
/** Softmax temperature over the fashion model's cosine similarities (the model's own logit scale). */
export const SIMILARITY_SCALE = 100;
