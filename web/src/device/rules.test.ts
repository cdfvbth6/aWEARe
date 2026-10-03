import { describe, expect, it } from 'vitest';
import { KINDS } from './prompts';
import { wornAs } from './rules';

const variant = (category: keyof typeof KINDS, text: string) => KINDS[category].find((v) => v.text === text);

describe('wornAs', () => {
  it('gives the kind its formality, occasions and what the hand feels', () => {
    expect(wornAs('blazer', 'wool')).toEqual({ formality: 4, wear: ['work', 'evening', 'formal'], cue: 'lapels' });
    expect(wornAs('sleepwear', 'cotton')).toMatchObject({ wear: ['home'] });
  });

  it('lets the variant say what the kind cannot', () => {
    expect(wornAs('shoes', 'leather', variant('shoes', 'a pair of sneakers'))).toMatchObject({ formality: 2, wear: ['home', 'sport', 'casual'] });
    expect(wornAs('trousers', 'cotton', variant('trousers', 'suit trousers'))).toMatchObject({ formality: 4 });
    expect(wornAs('hoodie', 'cotton', variant('hoodie', 'a sweatshirt'))).toMatchObject({ cue: 'soft_jersey' });
  });

  it('dresses silk up and sporty fabric down, within 1 to 5', () => {
    expect(wornAs('dress', 'silk').formality).toBe(4);
    expect(wornAs('dress', 'silk', variant('dress', 'an evening dress')).formality).toBe(5);
    expect(wornAs('tshirt', 'synthetic').formality).toBe(1);
    expect(wornAs('hoodie', 'synthetic').formality).toBe(1);
    // A variant that sets its own formality already knows its fabric.
    expect(wornAs('shoes', 'synthetic', variant('shoes', 'a pair of sneakers')).formality).toBe(2);
  });

  it('says the fabric the hand feels, but never over a part', () => {
    expect(wornAs('skirt', 'leather').cue).toBe('smooth_leather');
    expect(wornAs('sweater', 'wool').cue).toBe('woolly');
    expect(wornAs('jacket', 'leather').cue).toBe('zip_front');
    expect(wornAs('shirt', 'denim').cue).toBe('buttons_front');
  });
});
