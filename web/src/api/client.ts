// Typed client for the api. Types come from schema.ts, generated from api/models.py (npm run gen:api).
import type { components } from './schema';

type Schemas = components['schemas'];
export type Garment = Schemas['Garment'];
export type Inventory = Schemas['Inventory'];
export type Recommendation = Schemas['Recommendation'];
export type AnalyzeRequest = Schemas['AnalyzeRequest'];
export type RecommendRequest = Schemas['RecommendRequest'];

/** Empty in dev (Vite proxies /api to :8000); the api's origin in production. */
const API_BASE: string = import.meta.env.VITE_API_URL ?? '';
/** Past this the user hears an error instead of waiting forever. */
export const API_TIMEOUT_MS = 30_000;

export class ApiError extends Error {
  constructor(readonly status: number) {
    super(`api responded ${status}`);
    this.name = 'ApiError';
  }
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(API_TIMEOUT_MS),
  });
  if (!response.ok) throw new ApiError(response.status);
  return (await response.json()) as T;
}

export const api = {
  analyze: (request: AnalyzeRequest) => post<Inventory>('/api/analyze', request),
  recommend: (request: RecommendRequest) => post<Recommendation>('/api/recommend', request),
};
