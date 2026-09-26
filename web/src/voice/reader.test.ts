import { describe, expect, it } from 'vitest';
import { readerFromUrl, readerHref } from './reader';

describe('screen reader mode', () => {
  it('is on only with ?reader=1', () => {
    expect(readerFromUrl('?reader=1')).toBe(true);
    expect(readerFromUrl('?lang=en')).toBe(false);
    expect(readerFromUrl('')).toBe(false);
  });

  it('switches it on or off and keeps the language', () => {
    expect(readerHref(true, '?lang=en')).toBe('?lang=en&reader=1');
    expect(readerHref(false, '?lang=en&reader=1')).toBe('?lang=en');
    expect(readerHref(false, '?reader=1')).toBe('?');
  });
});
