// Test data comes from the api's test samples, one source for both test suites.
import analyzeFixture from '../../../api/tests/samples/analyze.json';
import careFixture from '../../../api/tests/samples/care.json';
import recommendFixture from '../../../api/tests/samples/recommend.json';
import type { CarePlan } from '../api/client';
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
    color_family: 'black',
    pattern: 'solid',
    fabric: 'cotton',
    formality: 3,
    wear: [],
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
/** The care fixture with the loads ai/laundry.py builds from it (api/tests/test_care.py checks the same loads). */
export const DEMO_CARE_PLAN = {
  garments: careFixture.garments,
  loads: [
    { group: 'light', temperature_c: 40, garment_ids: ['g1', 'g2'] },
    { group: 'dark', temperature_c: 30, garment_ids: ['g3', 'g4'] },
  ],
} as unknown as CarePlan;
