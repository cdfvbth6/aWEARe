// Stand-ins until B's camera and D's api client land. Delays mimic the real latency,
// so the "never silent > 2 s" behaviour can be heard in the demo.
import type { VoiceDeps } from './deps';
import { DEMO_INVENTORY, DEMO_RECOMMENDATION } from './testData';

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export const stubDeps: VoiceDeps = {
  async capture() {
    await delay(300);
    return { ok: true, imageB64: 'stub' };
  },
  async analyze() {
    await delay(3000);
    return DEMO_INVENTORY;
  },
  async recommend() {
    await delay(3000);
    return DEMO_RECOMMENDATION;
  },
};
