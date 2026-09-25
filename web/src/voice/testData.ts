import type { Garment, Inventory, Recommendation } from './types';

export function garment(id: string, category: string, color: string, extra: Partial<Garment> = {}): Garment {
  return {
    id,
    category,
    color,
    pattern: 'solid',
    formality: 3,
    tactile_cue: '',
    position: { label: 'center', bbox: [0.4, 0.4, 0.6, 0.6] },
    stain: { present: false, confidence: 0 },
    ...extra,
  };
}

/** Two near-identical shirts, one stained: the cleaner-duplicate demo case. */
export const DEMO_INVENTORY: Inventory = {
  items: [
    garment('g1', 'shirt', 'γαλάζιο', {
      tactile_cue: 'κουμπάκια στον γιακά',
      position: { label: 'top-left', bbox: [0.05, 0.05, 0.45, 0.45] },
      stain: { present: true, confidence: 0.82, location: 'δεξί μανίκι', kind: 'καφές' },
      cleaning_tip: 'Ξέπλυνε με κρύο νερό πριν το πλύσιμο.',
    }),
    garment('g2', 'shirt', 'γαλάζιο', {
      tactile_cue: 'κουμπάκια στον γιακά',
      position: { label: 'top-right', bbox: [0.55, 0.05, 0.95, 0.45] },
    }),
    garment('g3', 'jeans', 'σκούρο μπλε', {
      tactile_cue: 'χοντρό ύφασμα με ραφές',
      position: { label: 'bottom-left', bbox: [0.05, 0.55, 0.45, 0.95] },
    }),
    garment('g4', 'jacket', 'μαύρη', {
      tactile_cue: 'φερμουάρ',
      position: { label: 'center', bbox: [0.35, 0.35, 0.65, 0.65] },
    }),
    garment('g5', 'shoes', 'λευκά', {
      tactile_cue: 'κορδόνια',
      position: { label: 'bottom-right', bbox: [0.55, 0.55, 0.95, 0.95] },
    }),
  ],
  count: 5,
  frame_issues: [],
};

export const DEMO_RECOMMENDATION: Recommendation = {
  outfit: ['g2', 'g3', 'g5'],
  rationale: 'Διάλεξα το καθαρό γαλάζιο πουκάμισο αντί για εκείνο με τον λεκέ.',
  warnings: [],
};
