import { describe, expect, it } from 'vitest';
import { deltaE2000, distance, familyOf, hexToLab, kmeans, nameColor, toLab, type Lab } from './color';

describe('toLab', () => {
  it('puts white at L 100 and black at L 0, both with no colour', () => {
    const white = toLab(255, 255, 255);
    expect(white[0]).toBeCloseTo(100, 0);
    expect(Math.abs(white[1]) + Math.abs(white[2])).toBeLessThan(0.5);
    expect(toLab(0, 0, 0)[0]).toBeCloseTo(0, 1);
  });

  it('gives pure red its known Lab', () => {
    const [L, a, b] = toLab(255, 0, 0);
    expect(L).toBeCloseTo(53.24, 0);
    expect(a).toBeCloseTo(80.09, 0);
    expect(b).toBeCloseTo(67.2, 0);
  });
});

describe('deltaE2000', () => {
  // Sharma, Wu and Dalal (2005), the reference test pairs.
  it.each<[Lab, Lab, number]>([
    [[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425],
    [[50, -1.3802, -84.2814], [50, 0, -82.7485], 1.0],
    [[50, 2.5, 0], [50, 0, -2.5], 4.3065],
    [[50, 2.5, 0], [73, 25, -18], 27.1492],
    [[60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387], 1.2644],
  ])('%j vs %j is %f', (a, b, expected) => {
    expect(deltaE2000(a, b)).toBeCloseTo(expected, 3);
  });

  it('is zero for the same colour', () => {
    expect(deltaE2000([40, 10, -20], [40, 10, -20])).toBe(0);
  });
});

describe('kmeans', () => {
  const reds: Lab[] = Array.from({ length: 30 }, (_, i) => [50 + (i % 3), 70, 50]);
  const blues: Lab[] = Array.from({ length: 10 }, (_, i) => [30 + (i % 2), 10, -60]);

  it('finds both colours, biggest first, with their shares', () => {
    const clusters = kmeans([...reds, ...blues], 2);
    expect(clusters).toHaveLength(2);
    expect(clusters[0].share).toBeCloseTo(0.75);
    expect(distance(clusters[0].center, [51, 70, 50])).toBeLessThan(1);
    expect(distance(clusters[1].center, [30.5, 10, -60])).toBeLessThan(1);
  });

  it('gives the same answer every time', () => {
    expect(kmeans([...blues, ...reds], 3)).toEqual(kmeans([...blues, ...reds], 3));
  });

  it('copes with fewer points than clusters, and with none', () => {
    expect(kmeans([[50, 0, 0]], 3)).toEqual([{ center: [50, 0, 0], share: 1 }]);
    expect(kmeans([], 2)).toEqual([]);
  });
});

describe('nameColor', () => {
  it.each([
    ['#FFFFFF', 'white', 'white'],
    ['#101010', 'black', 'black'],
    ['#1F2944', 'navy', 'navy'],
    ['#D0202A', 'red', 'red'],
    ['#7A4E2D', 'brown', 'brown'],
    ['#808080', 'grey', 'grey'],
    ['#3C8A3E', 'green', 'green'],
    ['#F1A5C0', 'pink', 'pink'],
  ])('%s is %s', (hex, key, family) => {
    expect(nameColor(hexToLab(hex))).toEqual({ key, family });
  });

  it('says multi for several colours', () => {
    expect(familyOf('multi')).toBe('multi');
    expect(familyOf('khaki')).toBe('beige');
  });
});
