import "server-only";
import { cache } from "react";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/settings";
import {
  ASWAD_SNAPSHOT_KEY, SOURCE_KEY, findAswadProviderId, resolveSource, toPublicProduct,
  type AswadSnapshot,
} from "../../workers/aswad-catalog-sync.mjs";

export const ASWAD_PAGE_SIZE = 48;

/** Which catalog the storefront shows. Defaults to TAIM. */
export const getStorefrontSource = cache(async () => resolveSource((await getSettings())[SOURCE_KEY]));

export const getAswadSnapshot = cache(async (): Promise<AswadSnapshot | null> => {
  const { data, error } = await supabaseAdmin().from("settings").select("value").eq("key", ASWAD_SNAPSHOT_KEY).maybeSingle();
  if (error) throw new Error("Unable to load the catalog");
  if (!data?.value) return null;
  return JSON.parse(data.value) as AswadSnapshot;
});

// Supplier cost columns are intentionally never selected for storefront reads.
const PUBLIC_COLUMNS = "external_product_id,name,raw_catalog,raw_meta";

export async function listAswadProducts({ categoryId, q, page = 1, size = ASWAD_PAGE_SIZE }: { categoryId?: number | null; q?: string; page?: number; size?: number }) {
  const db = supabaseAdmin();
  const providerId = await findAswadProviderId(db);
  if (!providerId) return { products: [], total: 0 };
  let query = db.from("provider_products").select(PUBLIC_COLUMNS, { count: "exact" })
    .eq("provider_id", providerId).eq("active", true)
    .order("name").order("id").range((page - 1) * size, page * size - 1);
  if (categoryId) query = query.eq("raw_catalog->>categoryId", String(categoryId));
  if (q) query = query.ilike("name", `%${q.replace(/[\\%_]/g, "\\$&")}%`);
  const { data, error, count } = await query;
  if (error) throw new Error("Unable to load the catalog");
  return { products: (data ?? []).map(toPublicProduct), total: count ?? 0 };
}

export async function getAswadProduct(externalId: string) {
  const db = supabaseAdmin();
  const providerId = await findAswadProviderId(db);
  if (!providerId) return null;
  const { data, error } = await db.from("provider_products").select(PUBLIC_COLUMNS)
    .eq("provider_id", providerId).eq("external_product_id", externalId).eq("active", true).maybeSingle();
  if (error) throw new Error("Unable to load the product");
  return data ? toPublicProduct(data) : null;
}
