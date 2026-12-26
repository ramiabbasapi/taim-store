export const ASWAD_BASE_URL: string;
export const ASWAD_TOKEN_ENV: string;
export function aswadGet(path: string, options?: { token?: string; fetchImpl?: typeof fetch; timeoutMs?: number; attempts?: number; allowAnonymous?: boolean; sleep?: (ms: number) => Promise<void> }): Promise<unknown>;
export function fetchAswadCatalog(options?: Record<string, unknown>): Promise<unknown>;
export function parseAswadCatalog(payload: unknown): ParsedAswadCatalog;
export type AswadCategory = { id: number; parentId: number | null; name: string; image: string | null };
export type AswadDiagnostics = {
  sourceCategories: number; treeCategories: number; treeProducts: number; sourceProducts: number;
  invalidCategories: number; orphanCategories: number; promotedOrphans: number; invalidProducts: number;
  unclassified: number; badPrice: number; badCurrency: number;
  orphanSamples: { id: number; parentId: number | null; name: string; parentExists: boolean }[];
  samples: { id: number; reason: string; categoryId?: number | null; categoryName?: string }[];
};
export type ParsedAswadCatalog = { categories: AswadCategory[]; products: unknown[]; diagnostics: AswadDiagnostics };
