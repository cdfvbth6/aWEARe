// /api/analyze on the phone: the same Inventory, with no image leaving it. The garments are found on a small copy
// of the first frame (segment.ts), each one is cut out on white and named by the fashion model (embed.ts,
// classify.ts), and its colours, stains and holes are judged on a bigger copy (color.ts, defects.ts). A stain is
// kept only when the second frame shows it too, at the same spot: glare and noise move, stains do not.
import type { AnalyzeRequest, Category, ColorFamily, Garment, Inventory, Pattern, StainLevel } from '../api/client';
import type { Lang } from '../i18n';
import { colorText, cueText, holeText, patternedText, spotText, type ColorKey } from '../i18n/vision';
import { fashionOf, type Fashion, type Vectors } from './classify';
import { chroma, deltaE2000, kmeans, nameColor, toLab, type Lab } from './color';
import {
  BORDER_SHARE,
  CROP_MARGIN,
  DETAIL_EDGE,
  MAX_GAIN,
  NEUTRAL_SURFACE_CHROMA,
  PAIR_GAP_SHARE,
  PAIR_MAX_DELTA,
  SAME_SPOT_SHARE,
  SECOND_COLOR_DELTA,
  SECOND_COLOR_SHARE,
  SEGMENT_EDGE,
  STAIN_LIKELY_FROM,
} from './config';
import { findDefects, spotOn, type Blob, type Garment as Piece } from './defects';
import type { Embed } from './embed';
import { cutOff, fromLeft, numbered, zoneOf } from './place';
import { balanced, cutOut, decodeJpeg, downscale, labImage, padSquare, type Box, type Pixels } from './pixels';
import { wornAs } from './rules';
import { segment, type Segmentation } from './segment';

export type Tools = { embed: Embed; vectors: Vectors };
type Gains = [number, number, number];

/** Kinds that come in two pieces lying apart: one garment. */
const PAIRS: Category[] = ['shoes', 'socks', 'gloves'];
/** Kinds where the surface shows through by design (handles, an opening, a sheer weave, fingers): never a hole. */
const NO_HOLES: Category[] = ['bag', 'belt', 'shoes', 'hat', 'gloves', 'tights', 'other'];

/**
 * The light's colour cast, from the surface around the garments, when the surface is nearly grey (a white sheet
 * under warm light): the gains that make it grey again, never more than MAX_GAIN. A coloured surface tells nothing
 * about the light, so then no correction.
 */
export function whiteBalance(image: Pixels): Gains {
  const { width: w, height: h, data } = image;
  const band = Math.max(2, Math.round(BORDER_SHARE * Math.min(w, h)));
  const channels: number[][] = [[], [], []];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x >= band && y >= band && x < w - band && y < h - band) continue;
      for (let c = 0; c < 3; c++) channels[c].push(data[(y * w + x) * 4 + c]);
    }
  }
  const median = channels.map((values) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)]) as Gains;
  const lab = toLab(...median);
  if (lab[0] < 20 || chroma(lab) >= NEUTRAL_SURFACE_CHROMA) return [1, 1, 1];
  const grey = (median[0] + median[1] + median[2]) / 3;
  return median.map((v) => Math.min(MAX_GAIN, Math.max(1 / MAX_GAIN, grey / Math.max(1, v)))) as Gains;
}

/** One frame ready to judge: the balanced detail copy and its Lab. */
type Detail = { image: Pixels; lab: Float32Array };

function detailOf(frame: Pixels, gains: Gains): Detail {
  const image = balanced(downscale(frame, DETAIL_EDGE), gains);
  return { image, lab: labImage(image) };
}

/** A garment as pieces of the segmentation (two for a pair), seen at the detail size. */
type Found = { labels: number[]; box: Box; small: Box; fashion: Fashion; main: Lab };

/** Maps the small frame's labels onto the detail frame. */
function masks(seg: Segmentation, detail: Pixels) {
  const { width: w, height: h, labels } = seg;
  // A small pixel is inside its garment when its four neighbours are the garment's too: there the light on the edge
  // and the surface's colour bleeding in cannot fool the colour or look like a stain.
  const inner = new Int32Array(w * h);
  for (let v = 1; v < h - 1; v++) {
    for (let u = 1; u < w - 1; u++) {
      const i = v * w + u;
      const l = labels[i];
      if (l && labels[i - 1] === l && labels[i + 1] === l && labels[i - w] === l && labels[i + w] === l) inner[i] = l;
    }
  }
  const sx = w / detail.width;
  const sy = h / detail.height;
  const small = (x: number, y: number) => Math.floor(y * sy) * w + Math.floor(x * sx);
  return {
    /** The garment's pixel, edge included: for the model's crop. */
    of: (pieces: number[]) => (x: number, y: number) => pieces.includes(labels[small(x, y)]),
    /** Its pixel inside the edge: for its colours, stains and holes. */
    inside: (pieces: number[]) => (x: number, y: number) => pieces.includes(inner[small(x, y)]),
    toDetail: (box: Box): Box => ({
      x0: Math.floor(box.x0 / sx),
      y0: Math.floor(box.y0 / sy),
      x1: Math.min(detail.width, Math.ceil(box.x1 / sx)),
      y1: Math.min(detail.height, Math.ceil(box.y1 / sy)),
    }),
  };
}

const union = (a: Box, b: Box): Box => ({
  x0: Math.min(a.x0, b.x0),
  y0: Math.min(a.y0, b.y0),
  x1: Math.max(a.x1, b.x1),
  y1: Math.max(a.y1, b.y1),
});
const gapBetween = (a: Box, b: Box) =>
  Math.max(0, Math.max(a.x0, b.x0) - Math.min(a.x1, b.x1), Math.max(a.y0, b.y0) - Math.min(a.y1, b.y1));

/** The Lab of the garment's inner pixels, every other pixel each way (enough for its colours). */
function innerPoints(detail: Detail, box: Box, inside: (x: number, y: number) => boolean): Lab[] {
  const points: Lab[] = [];
  for (let y = box.y0; y < box.y1; y += 2) {
    for (let x = box.x0; x < box.x1; x += 2) {
      if (!inside(x, y)) continue;
      const i = (y * detail.image.width + x) * 3;
      points.push([detail.lab[i], detail.lab[i + 1], detail.lab[i + 2]]);
    }
  }
  return points;
}

/** The two biggest colours that are told apart: the main one and, when it covers enough, a second one. */
export function garmentColors(points: Lab[]): { main: Lab; second?: Lab } {
  const clusters = kmeans(points.length > 4000 ? points.filter((_, i) => i % Math.ceil(points.length / 4000) === 0) : points, 3);
  const main = clusters[0]?.center ?? [50, 0, 0];
  const second = clusters
    .slice(1)
    .find((c) => c.share >= SECOND_COLOR_SHARE && deltaE2000(c.center, main) >= SECOND_COLOR_DELTA);
  return { main, second: second?.center };
}

/** The colour as the api says it, in `lang`: "λευκή", "white with blue stripes". */
export function colorWords(
  colors: { main: Lab; second?: Lab },
  pattern: Pattern,
  category: Category,
  lang: Lang,
): { color: string; color_family: ColorFamily } {
  const main = nameColor(colors.main);
  const second: ColorKey | undefined = colors.second ? nameColor(colors.second).key : undefined;
  // A solid garment's second colour is its shadow or a fold, not a pattern.
  const color =
    second && second !== main.key && pattern !== 'solid'
      ? patternedText(main.key, second, pattern, category, lang)
      : colorText(main.key, category, lang);
  return { color, color_family: main.family };
}

/** The same stain in the other frame: a blob of it near the same place, in shares of the frame. */
function seenAgain(blob: Blob, others: Blob[], width: number): boolean {
  const centre = (b: Blob) => [(b.box.x0 + b.box.x1) / 2 / width, (b.box.y0 + b.box.y1) / 2 / width];
  const [x, y] = centre(blob);
  return others.some((other) => {
    const [ox, oy] = centre(other);
    return Math.hypot(x - ox, y - oy) <= SAME_SPOT_SHARE;
  });
}

/**
 * The Inventory of one photo from its frames (the first sets the zones). With one frame a stain is at most
 * possible, since nothing confirms it. Fails only if the fashion model does. `stainScores`, in the items' order: the
 * strongest mark's contrast on each garment (0 for none), for `npm run eval:device` to rank stains by.
 */
export async function analyzeFrames(
  frames: Pixels[],
  lang: Lang,
  { embed, vectors }: Tools,
): Promise<{ inventory: Inventory; stainScores: number[] }> {
  const gains = whiteBalance(downscale(frames[0], SEGMENT_EDGE));
  const first = detailOf(frames[0], gains);
  const seg = segment(downscale(first.image, SEGMENT_EDGE));
  const next = frames[1] ? detailOf(frames[1], gains) : null;
  // The frames come from one burst at one size; a second frame of another size cannot be compared spot by spot.
  const second = next && next.image.width === first.image.width && next.image.height === first.image.height ? next : null;
  const map = masks(seg, first.image);

  // What each piece is, and its main colour, to join the pieces of a pair.
  const pieces: Found[] = [];
  for (const [index, region] of seg.regions.entries()) {
    const labels = [index + 1];
    const box = map.toDetail(region.box);
    const crop = padSquare(cutOut(first.image, box, map.of(labels)), CROP_MARGIN);
    const fashion = fashionOf(await embed(crop), vectors);
    const { main } = garmentColors(innerPoints(first, box, map.inside(labels)));
    pieces.push({ labels, box, small: region.box, fashion, main });
  }
  const garments: Found[] = [];
  for (const piece of pieces) {
    const mate = garments.find(
      (g) =>
        PAIRS.includes(piece.fashion.category) &&
        g.fashion.category === piece.fashion.category &&
        g.labels.length === 1 &&
        gapBetween(g.box, piece.box) <= PAIR_GAP_SHARE * first.image.width &&
        deltaE2000(g.main, piece.main) <= PAIR_MAX_DELTA,
    );
    if (!mate) garments.push(piece);
    else Object.assign(mate, { labels: [...mate.labels, ...piece.labels], box: union(mate.box, piece.box), small: union(mate.small, piece.small) });
  }

  const order = fromLeft(garments.map((g) => g.small));
  const surface = { colors: seg.surface, threshold: seg.threshold };
  const items = garments.map((found, i): Omit<Garment, 'id'> & { score: number } => {
    const { category, variant, pattern, fabric } = found.fashion;
    const inside = map.inside(found.labels);
    const colors = garmentColors(innerPoints(first, found.box, inside));
    const worn = wornAs(category, fabric, variant);
    const piece: Piece = { box: found.box, inside };
    const defects = findDefects(first.lab, first.image.width, piece, surface);
    const again = second ? findDefects(second.lab, second.image.width, piece, surface) : null;
    // A print's own shapes look like marks to this finder: on a printed garment no stain is said rather than a false one.
    const stains = pattern === 'printed' ? [] : defects.stains.filter((s) => !again || seenAgain(s, again.stains, first.image.width));
    const holes = NO_HOLES.includes(category) ? [] : defects.holes.filter((h) => !again || seenAgain(h, again.holes, first.image.width));
    const stain = stains[0];
    const level: StainLevel = !stain ? 'none' : again && stain.contrast >= STAIN_LIKELY_FROM ? 'likely' : 'possible';
    return {
      score: defects.stains[0]?.contrast ?? 0,
      category,
      name: null,
      ...colorWords(colors, pattern, category, lang),
      pattern,
      fabric,
      formality: worn.formality,
      wear: worn.wear,
      tactile_cue: cueText(worn.cue, lang),
      zone: zoneOf(found.small, seg.width, seg.height),
      from_left: order[i],
      condition: [],
      damage: holes[0] ? holeText(spotOn(holes[0].box, found.box), lang) : null,
      cleaning_tip: null,
      stain: {
        level,
        side: stain ? 'front' : null,
        location: stain ? spotText(spotOn(stain.box, found.box), lang) : null,
        kind: null,
      },
    };
  });
  const ordered = numbered(items);
  return {
    inventory: { items: ordered.map(({ score: _, ...garment }) => garment), frame_issues: cutOff(seg.regions) },
    stainScores: ordered.map((garment) => garment.score),
  };
}

/** /api/analyze's request, answered on the phone: the front's first two frames. */
export async function analyzeOnDevice(request: AnalyzeRequest, tools: Tools, decode = decodeJpeg): Promise<Inventory> {
  const frames = await Promise.all(request.images_b64.slice(0, 2).map((b64) => decode(b64, DETAIL_EDGE)));
  return (await analyzeFrames(frames, request.lang, tools)).inventory;
}
