import { describe, expect, it } from 'vitest';
import { closest, decodeLabels, decodeVector, encodeVector, fashionOf, normalize } from './classify';
import { allTexts, FABRICS, PATTERNS } from './prompts';
import { towards, vectorsFor } from './testData';

describe('label vectors', () => {
  it('come back from 8 bits nearly as they were, at unit length', () => {
    const vector = normalize(Float32Array.from({ length: 64 }, (_, i) => Math.sin(i * 1.7)));
    const back = decodeVector(encodeVector(vector));
    expect(Math.hypot(...back)).toBeCloseTo(1, 5);
    const cosine = back.reduce((sum, x, i) => sum + x * vector[i], 0);
    expect(cosine).toBeGreaterThan(0.9999);
  });

  it('are read from labels.json by text', () => {
    const vectors = decodeLabels({ model: 'm', dim: 2, vectors: { 'a hoodie': encodeVector(Float32Array.of(0, 1)) } });
    expect([...vectors.keys()]).toEqual(['a hoodie']);
    expect(vectors.get('a hoodie')?.[1]).toBeCloseTo(1);
  });
});

describe('closest', () => {
  const vectors = vectorsFor(['red', 'crimson', 'blue']);

  it('sums an option over all the ways to say it', () => {
    const result = closest(towards(0, 1, 2), { red: ['red', 'crimson'], blue: ['blue'] }, vectors);
    expect(result.key).toBe('red');
    expect(result.p).toBeCloseTo(2 / 3, 5);
  });

  it('names its closest text', () => {
    expect(closest(towards(1), { red: ['red', 'crimson'], blue: ['blue'] }, vectors)).toMatchObject({ key: 'red', text: 'crimson' });
  });

  it('fails with no vectors at all', () => {
    expect(() => closest(towards(0), { x: ['missing'] }, vectors)).toThrow();
  });
});

describe('fashionOf', () => {
  const texts = ['trousers', 'a hoodie', 'sweatpants', PATTERNS.solid[0], PATTERNS.striped[0], FABRICS.denim[0], FABRICS.cotton[0]];
  const vectors = vectorsFor(texts);

  it('names the kind, its variant, the pattern and the fabric', () => {
    expect(fashionOf(towards(2, 4, 6), vectors)).toEqual({
      category: 'trousers',
      variant: { text: 'sweatpants', formality: 1, wear: ['home', 'sport', 'casual'] },
      pattern: 'striped',
      fabric: 'cotton',
    });
  });

  it('takes denim trousers for jeans', () => {
    expect(fashionOf(towards(0, 3, 5), vectors)).toMatchObject({ category: 'jeans', fabric: 'denim' });
  });

  it('says "other" when no kind is close enough to trust', () => {
    // As close to every text of every kind: no kind stands out.
    const all = allTexts();
    const many = new Map(all.map((text, i) => [text, Float32Array.from(all, (_, j) => (i === j ? 1 : 0))]));
    const unsure = normalize(Float32Array.from(all, () => 1));
    expect(fashionOf(unsure, many)).toMatchObject({ category: 'other', variant: undefined });
  });

  it('asks the model only texts it has a vector for', () => {
    expect(new Set(allTexts()).size).toBe(allTexts().length);
    expect(allTexts()).toContain('a hoodie');
    expect(allTexts()).toContain(FABRICS.leather[0]);
  });
});
