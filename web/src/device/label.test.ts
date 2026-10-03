import { describe, expect, it } from 'vitest';
import { parseLabel, temperatureIn } from './label';

describe('temperatureIn', () => {
  it.each([
    ['MACHINE WASH 40°C', 40],
    ['30 °C', 30],
    ['wash at 60C', 60],
    ['95º', 95],
  ])('%s is %i', (text, expected) => {
    expect(temperatureIn(text.toLowerCase())).toBe(expected);
  });

  it('never takes a size, a percentage or a code for a temperature', () => {
    expect(temperatureIn('size 40 eu 42 100% cotton rn 12345')).toBeNull();
    expect(temperatureIn('45°c')).toBeNull();
  });
});

describe('parseLabel', () => {
  it('reads the English words next to the symbols', () => {
    expect(parseLabel('100% COTTON\nMachine wash 30°C\nDo not bleach\nDo not tumble dry\nCool iron\nDo not dry clean')).toEqual({
      readable: true,
      wash_temp_c: 30,
      symbols: ['no_bleach', 'do_not_tumble_dry', 'do_not_dry_clean', 'machine_wash', 'iron_low'],
    });
  });

  it('reads the Greek ones', () => {
    expect(parseLabel('Πλύσιμο στο χέρι 30°\nΜη σιδερώνετε\nΌχι στεγνωτήριο').symbols).toEqual(['do_not_tumble_dry', 'do_not_iron', 'hand_wash']);
  });

  it('keeps a positive form apart from its negative one', () => {
    expect(parseLabel('tumble dry low').symbols).toEqual(['tumble_dry_low']);
    expect(parseLabel('dry clean only').symbols).toEqual(['dry_clean']);
  });

  it('says unreadable when no word or temperature is read, never a guess', () => {
    expect(parseLabel('@#! ~~ |||')).toEqual({ readable: false, wash_temp_c: null, symbols: [] });
  });
});
