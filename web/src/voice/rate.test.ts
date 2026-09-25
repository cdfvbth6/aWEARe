import { describe, expect, it } from 'vitest';
import { DEFAULT_RATE, MAX_RATE, MIN_RATE, stepRate } from './rate';

describe('stepRate', () => {
  it('walks from the default to each limit without drift, then stops', () => {
    let rate = DEFAULT_RATE;
    for (let next = stepRate(rate, -1); next !== null; next = stepRate(rate, -1)) rate = next;
    expect(rate).toBe(MIN_RATE);
    rate = DEFAULT_RATE;
    for (let next = stepRate(rate, 1); next !== null; next = stepRate(rate, 1)) rate = next;
    expect(rate).toBe(MAX_RATE);
  });
});
