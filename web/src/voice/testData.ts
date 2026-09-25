// Test data comes from the api fixtures, so tests and MOCK=1 always agree.
import analyzeFixture from '../../../api/fixtures/analyze.json';
import recommendFixture from '../../../api/fixtures/recommend.json';
import type { Garment, Inventory, Recommendation } from './types';

export function garment(
  id: string,
  category: Garment['category'],
  color: string,
  extra: Partial<Garment> = {},
): Garment {
  return {
    id,
    category,
    color,
    pattern: 'solid',
    formality: 3,
    tactile_cue: '',
    zone: 'center',
    condition: [],
    stain: { level: 'none' },
    ...extra,
  };
}

// JSON imports widen literals (category: string), so cast; api/tests validates the fixtures against the contract.
/** Two near-identical shirts, one stained: the cleaner-duplicate demo case. */
export const DEMO_INVENTORY = analyzeFixture as unknown as Inventory;
export const DEMO_RECOMMENDATION = recommendFixture as unknown as Recommendation;
