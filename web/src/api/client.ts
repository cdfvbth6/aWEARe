// Typed client for the api. Types come from schema.ts, generated from api/models.py (npm run gen:api).
import type { components } from './schema';

type Schemas = components['schemas'];
/** `photo`, web only: which photo the garment was in (1, 2), said with its place when there were two. */
export type Garment = Schemas['Garment'] & { photo?: number };
export type Inventory = Omit<Schemas['Inventory'], 'items'> & { items: Garment[] };
export type Recommendation = Schemas['Recommendation'];
export type AnalyzeRequest = Schemas['AnalyzeRequest'];
export type RecommendRequest = Schemas['RecommendRequest'];
export type CareLabelRequest = Schemas['CareLabelRequest'];
export type CareLabel = Schemas['CareLabel'];
export type CareSymbol = Schemas['CareSymbol'];

export type LiveRequest = Schemas['LiveRequest'];
export type LiveView = Schemas['LiveView'];
export type SeenGarment = Schemas['SeenGarment'];
export type SpeakRequest = Schemas['SpeakRequest'];
export type StainMark = Schemas['StainMark'];
export type Weather = Schemas['Weather'];
export type StainRequest = Schemas['StainRequest'];
export type StainSpot = Schemas['StainSpot'];
export type CareRequest = Schemas['CareRequest'];
export type CarePlan = Schemas['CarePlan'];
export type GarmentCare = Schemas['GarmentCare'];
export type WashGroup = Schemas['WashGroup'];
export type Detergent = Schemas['Detergent'];
export type Iron = Schemas['Iron'];
export type Category = Schemas['Category'];
export type Pattern = Schemas['Pattern'];
export type ColorFamily = Schemas['ColorFamily'];
export type Fabric = Schemas['Fabric'];
export type Wear = Schemas['Wear'];
export type StainLevel = Schemas['StainLevel'];
export type Zone = Schemas['Zone'];
export type Condition = Schemas['Condition'];
export type FrameIssue = Schemas['FrameIssue'];
/** Server error codes, plus the two failures that never reach the server. */
export type FailureCode = Schemas['ErrorCode'] | 'network';

/** Empty in dev (Vite proxies /api to :8000); the api's origin in production. */
const API_BASE: string = import.meta.env.VITE_API_URL ?? '';
/** Past this the user hears an error instead of waiting forever. The api's own upstream timeout is shorter. */
export const API_TIMEOUT_MS = 30_000;
/** The live view is only useful while the user still holds the same frame; above the api's 6 s deadline. */
export const LIVE_TIMEOUT_MS = 8_000;
/** Above the api's 10 s for one utterance; the voice falls back to the browser's much sooner (voice.ts). */
export const SPEAK_TIMEOUT_MS = 12_000;

export class ApiFailure extends Error {
  constructor(readonly code: FailureCode) {
    super(`api failed: ${code}`);
    this.name = 'ApiFailure';
  }
}

async function post<T>(path: string, body: unknown, timeoutMs = API_TIMEOUT_MS): Promise<T> {
  return (await send(path, body, timeoutMs)).json() as Promise<T>;
}

async function send(path: string, body: unknown, timeoutMs: number): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    throw new ApiFailure(error instanceof DOMException && error.name === 'TimeoutError' ? 'timeout' : 'network');
  }
  if (!response.ok) {
    const error = (await response.json().catch(() => null)) as Schemas['ApiError'] | null;
    throw new ApiFailure(error?.code ?? 'internal');
  }
  return response;
}

export const api = {
  analyze: (request: AnalyzeRequest) => post<Inventory>('/api/analyze', request),
  recommend: (request: RecommendRequest) => post<Recommendation>('/api/recommend', request),
  careLabel: (request: CareLabelRequest) => post<CareLabel>('/api/care-label', request),

  live: (request: LiveRequest) => post<LiveView>('/api/live', request, LIVE_TIMEOUT_MS),
  stain: (request: StainRequest) => post<StainSpot>('/api/stain', request),
  care: (request: CareRequest) => post<CarePlan>('/api/care', request),
  /** One utterance in Gemini's voice, as a WAV file. */
  speak: async (request: SpeakRequest) => (await send('/api/speak', request, SPEAK_TIMEOUT_MS)).blob(),
};
