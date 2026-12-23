import type { AswadCategory, AswadDiagnostics, ParsedAswadCatalog } from './aswad-api-adapter.mjs';
export const ASWAD_PROVIDER_CODE: string;
export const ASWAD_SNAPSHOT_KEY: string;
export const SOURCE_KEY: string;
export function resolveSource(value: unknown): 'taim' | 'aswad';
export function findAswadProviderId(db: unknown): Promise<number | null>;
export type AswadSnapshot = {
  syncedAt: string;
  counts: { categories: number; products: number; visible: number; available: number; removed: number };
  diagnostics: AswadDiagnostics;
  categories: AswadCategory[];
};
export function syncAswadCatalog(db: unknown, parsed: ParsedAswadCatalog, options?: { now?: () => string; batchSize?: number }): Promise<AswadSnapshot>;
export type AswadPublicProduct = { id: string; name: string; categoryId: number | null; available: boolean; image: string | null; price: number | null };
export function toPublicProduct(row: unknown): AswadPublicProduct;
export function ensureAswadProvider(db: unknown): Promise<number>;
