import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VoiceDeps } from '../voice/deps';
import { encodeVector } from './classify';

vi.mock('./embed', () => ({ loadEmbed: vi.fn(() => Promise.resolve(async () => Float32Array.of(1, 0))) }));
vi.mock('./analyze', () => ({ analyzeOnDevice: vi.fn(() => Promise.resolve({ items: [], frame_issues: [] })) }));

const apiDeps = {
  recommend: vi.fn(),
  care: vi.fn(),
  voice: vi.fn(),
  analyze: vi.fn(),
  readLabel: vi.fn(),
  pointStain: vi.fn(),
  capture: vi.fn(),
  guide: vi.fn(),
} as unknown as VoiceDeps;

const labels = { model: 'm', dim: 2, vectors: { 'a hoodie': encodeVector(Float32Array.of(1, 0)) } };

// Each test with a fresh module: the model, once loaded, is kept for the page's life.
const deviceDeps = async (deps: VoiceDeps) => (await import('./deps')).deviceDeps(deps);
const answer = () => vi.fn(() => Promise.resolve(new Response(JSON.stringify(labels))));

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
});
afterEach(() => vi.unstubAllGlobals());

describe('deviceDeps', () => {
  it('keeps the api only for words: the outfit, the washing, the voice', async () => {
    vi.stubGlobal('fetch', answer());
    const deps = await deviceDeps(apiDeps);
    expect(deps.recommend).toBe(apiDeps.recommend);
    expect(deps.care).toBe(apiDeps.care);
    expect(deps.voice).toBe(apiDeps.voice);
    for (const seeing of ['analyze', 'readLabel', 'pointStain', 'capture', 'guide'] as const) {
      expect(deps[seeing]).not.toBe(apiDeps[seeing]);
    }
  });

  it('analyzes on the phone, never through the api', async () => {
    vi.stubGlobal('fetch', answer());
    const inventory = await (await deviceDeps(apiDeps)).analyze({ images_b64: ['x'], lang: 'en' });
    expect(inventory).toEqual({ items: [], frame_issues: [] });
    expect(apiDeps.analyze).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledWith('/models/fashion-labels.json');
  });

  it('says "no connection" when the model cannot be fetched offline, and tries again next time', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('offline'))));
    vi.stubGlobal('navigator', { onLine: false });
    const deps = await deviceDeps(apiDeps);
    await expect(deps.analyze({ images_b64: ['x'], lang: 'en' })).rejects.toMatchObject({ code: 'network' });
    vi.stubGlobal('fetch', answer());
    await expect(deps.analyze({ images_b64: ['x'], lang: 'en' })).resolves.toEqual({ items: [], frame_issues: [] });
  });
});
