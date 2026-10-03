import { describe, expect, it } from 'vitest';
import { analyzeFrames as analyzeScene, colorWords, whiteBalance, type Tools } from './analyze';
import { hexToLab } from './color';
import { blank, type Pixels } from './pixels';
import { FABRICS, PATTERNS } from './prompts';
import { disc, noisy, paint, surface, towards, vectorsFor, type Rgb } from './testData';

const RED: Rgb = [190, 30, 40];
const BLUE: Rgb = [47, 93, 168];
const BLACK: Rgb = [25, 25, 28];
const SURFACE: Rgb = [232, 230, 226];

const TEXTS = ['a t-shirt', 'trousers', 'a pair of shoes', PATTERNS.solid[0], PATTERNS.printed[0], FABRICS.cotton[0], FABRICS.denim[0], FABRICS.leather[0]];
const [TSHIRT, TROUSERS, SHOES, SOLID, PRINTED, COTTON, DENIM, LEATHER] = TEXTS.map((_, i) => i);

const analyzeFrames = async (...args: Parameters<typeof analyzeScene>) => (await analyzeScene(...args)).inventory;

/** The fashion model, faked: it tells the garment by the colour of the crop (white is the crop's background). */
function fakeTools(printed = false): Tools & { crops: Pixels[] } {
  const crops: Pixels[] = [];
  return {
    crops,
    vectors: vectorsFor(TEXTS),
    async embed(crop) {
      crops.push(crop);
      const sum = [0, 0, 0];
      let n = 0;
      for (let i = 0; i < crop.data.length; i += 4) {
        if (crop.data[i] > 250 && crop.data[i + 1] > 250 && crop.data[i + 2] > 250) continue;
        for (let c = 0; c < 3; c++) sum[c] += crop.data[i + c];
        n++;
      }
      const [r, , b] = sum.map((s) => s / n);
      const pattern = printed ? PRINTED : SOLID;
      if (r > 150) return towards(TSHIRT, pattern, COTTON);
      if (b > 120) return towards(TROUSERS, pattern, DENIM);
      return towards(SHOES, pattern, LEATHER);
    },
  };
}

/** A red t-shirt with a coffee stain on the left, jeans with a hole on the right. */
function scene(seed: number, { stain = true } = {}): Pixels {
  const image = surface(400, 300, SURFACE);
  paint(image, { x0: 40, y0: 60, x1: 160, y1: 240 }, RED);
  if (stain) disc(image, 100, 100, 8, [110, 70, 40]);
  paint(image, { x0: 240, y0: 50, x1: 360, y1: 260 }, BLUE);
  disc(image, 300, 155, 6, SURFACE);
  return noisy(image, 4, seed);
}

describe('analyzeFrames', () => {
  it('lists every garment as the api does: kind, colour, place, flaws, ids in reading order', async () => {
    const inventory = await analyzeFrames([scene(1), scene(2)], 'en', fakeTools());
    expect(inventory.frame_issues).toEqual([]);
    const [shirt, jeans] = inventory.items;
    expect(shirt).toMatchObject({
      id: 'g1',
      category: 'tshirt',
      name: null,
      color: 'red',
      color_family: 'red',
      pattern: 'solid',
      fabric: 'cotton',
      zone: 'mid-left',
      from_left: 1,
      condition: [],
      damage: null,
      stain: { level: 'likely', side: 'front', location: 'at the top', kind: null },
    });
    expect(shirt.tactile_cue).toBeTruthy();
    expect(jeans).toMatchObject({
      id: 'g2',
      category: 'jeans',
      color: 'blue',
      fabric: 'denim',
      zone: 'mid-right',
      from_left: 2,
      damage: 'a hole in the middle',
      stain: { level: 'none', side: null, location: null },
    });
  });

  it('speaks the request language, the colour agreeing with the noun', async () => {
    const [shirt] = (await analyzeFrames([scene(1), scene(2)], 'el', fakeTools())).items;
    expect(shirt.color).toBe('κόκκινη');
    expect(shirt.stain.location).toBe('στο πάνω μέρος');
  });

  it('says a stain seen in one frame only as possible: nothing confirms it', async () => {
    const [shirt] = (await analyzeFrames([scene(1)], 'en', fakeTools())).items;
    expect(shirt.stain.level).toBe('possible');
  });

  it('drops a mark the second frame does not show: glare or noise', async () => {
    const [shirt] = (await analyzeFrames([scene(1), scene(2, { stain: false })], 'en', fakeTools())).items;
    expect(shirt.stain.level).toBe('none');
  });

  it('says no stain on a printed garment rather than a false one', async () => {
    const [shirt] = (await analyzeFrames([scene(1), scene(2)], 'en', fakeTools(true))).items;
    expect(shirt.stain.level).toBe('none');
  });

  it('shows the model each garment cut out on white, square', async () => {
    const tools = fakeTools();
    await analyzeFrames([scene(1)], 'en', tools);
    expect(tools.crops).toHaveLength(2);
    for (const crop of tools.crops) {
      expect(crop.width).toBe(crop.height);
      expect([...crop.data.subarray(0, 4)]).toEqual([255, 255, 255, 255]);
    }
  });

  it('joins the two shoes of a pair into one garment', async () => {
    const image = surface(400, 300, SURFACE);
    paint(image, { x0: 120, y0: 100, x1: 175, y1: 200 }, BLACK);
    paint(image, { x0: 200, y0: 100, x1: 255, y1: 200 }, BLACK);
    const { items } = await analyzeFrames([noisy(image, 3)], 'en', fakeTools());
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ category: 'shoes', color: 'black', damage: null });
  });

  it('says which edge cuts a garment off', async () => {
    const image = paint(surface(400, 300, SURFACE), { x0: 0, y0: 80, x1: 120, y1: 220 }, RED);
    expect((await analyzeFrames([image], 'en', fakeTools())).frame_issues).toEqual(['cut_off_left']);
  });

  it('finds nothing on an empty surface', async () => {
    expect(await analyzeFrames([noisy(surface(), 5)], 'en', fakeTools())).toEqual({ items: [], frame_issues: [] });
  });

  it('ranks each garment by its strongest mark, in the items order', async () => {
    const { stainScores } = await analyzeScene([scene(1)], 'en', fakeTools());
    expect(stainScores).toHaveLength(2);
    expect(stainScores[0]).toBeGreaterThan(1);
    expect(stainScores[1]).toBe(0);
  });

  it('fails when the fashion model does', async () => {
    const tools = { ...fakeTools(), embed: () => Promise.reject(new Error('model')) };
    await expect(analyzeFrames([scene(1)], 'en', tools)).rejects.toThrow('model');
  });
});

describe('colorWords', () => {
  const white = hexToLab('#F2F2EE');
  const blue = hexToLab('#2F5DA8');

  it('says a pattern with its second colour', () => {
    expect(colorWords({ main: white, second: blue }, 'striped', 'shirt', 'en')).toEqual({ color: 'white with blue stripes', color_family: 'white' });
    expect(colorWords({ main: white, second: blue }, 'striped', 'shirt', 'el').color).toBe('λευκό με μπλε ρίγες');
  });

  it('takes a solid garment second colour for a shadow', () => {
    expect(colorWords({ main: white, second: blue }, 'solid', 'shirt', 'en').color).toBe('white');
  });
});

describe('whiteBalance', () => {
  it('makes a white surface under warm light grey again, within the limit', () => {
    const [r, g, b] = whiteBalance(blank(100, 100, [240, 228, 205]));
    expect(r).toBeLessThan(1);
    expect(b).toBeGreaterThan(1);
    expect(b).toBeLessThanOrEqual(1.25);
    expect(240 * r).toBeCloseTo(205 * b, -1);
    expect(g).toBeGreaterThan(0.95);
  });

  it('leaves the light alone on a coloured surface or in the dark', () => {
    expect(whiteBalance(blank(100, 100, [200, 120, 70]))).toEqual([1, 1, 1]);
    expect(whiteBalance(blank(100, 100, [20, 18, 15]))).toEqual([1, 1, 1]);
  });
});
