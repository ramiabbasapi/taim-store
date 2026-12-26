import "server-only";
import { cache } from "react";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/settings";
import { supabaseServer } from "@/lib/supabase/server";
import { toShopProducts } from "@/lib/shop";
import type { Lang } from "@/lib/i18n";
import {
  ASWAD_SNAPSHOT_KEY, SOURCE_KEY, findAswadProviderId, resolveSource, toPublicProduct,
  type AswadSnapshot,
} from "../../workers/aswad-catalog-sync.mjs";

export const ASWAD_PAGE_SIZE = 25;
const ASWAD_CATEGORY_IMAGES_KEY = "aswad_category_images";

/** Which catalog the storefront shows. Defaults to TAIM. */
export const getStorefrontSource = cache(async () => resolveSource((await getSettings())[SOURCE_KEY]));

export const getAswadSnapshot = cache(async (): Promise<AswadSnapshot | null> => {
  const db = supabaseAdmin();
  const [snapshotResult, imageResult, hiddenResult] = await Promise.all([
    db.from("settings").select("value").eq("key", ASWAD_SNAPSHOT_KEY).maybeSingle(),
    db.from("settings").select("value").eq("key", ASWAD_CATEGORY_IMAGES_KEY).maybeSingle(),
    db.from("settings").select("value").eq("key", "aswad_hidden_categories").maybeSingle(),
  ]);
  if (snapshotResult.error || imageResult.error || hiddenResult.error) throw new Error("Unable to load the catalog");
  if (!snapshotResult.data?.value) return null;
  const snapshot = JSON.parse(snapshotResult.data.value) as AswadSnapshot;
  let overrides: Record<string, string> = {};
  try {
    const parsed = JSON.parse(imageResult.data?.value || "{}");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) overrides = parsed;
  } catch { /* Ignore a malformed optional override and keep supplier images. */ }
  let hiddenRoots = new Set<number>();
  try {
    const parsed = JSON.parse(hiddenResult.data?.value || "[]");
    if (Array.isArray(parsed)) hiddenRoots = new Set(parsed.map(Number).filter(Number.isSafeInteger));
  } catch { /* Ignore malformed optional visibility settings. */ }
  const hiddenIds = new Set(hiddenRoots);
  let changed = true;
  while (changed) {
    changed = false;
    for (const category of snapshot.categories) {
      if (category.parentId !== null && hiddenIds.has(category.parentId) && !hiddenIds.has(category.id)) {
        hiddenIds.add(category.id);
        changed = true;
      }
    }
  }
  return {
    ...snapshot,
    categories: snapshot.categories.filter(category => !hiddenIds.has(category.id)).map((category) => ({
      ...category,
      image: typeof overrides[String(category.id)] === "string"
        ? overrides[String(category.id)]
        : category.image ?? null,
    })),
  };
});

// Supplier cost columns are intentionally never selected for storefront reads.
const PUBLIC_COLUMNS = "external_product_id,name,raw_catalog,raw_meta";

/** Final customer price per product = the hidden TAIM product's unit_price (cost + margin, or manual override). */
async function withPrices<T extends { id: string; price: number | null }>(items: T[]): Promise<T[]> {
  if (!items.length) return items;
  const { data } = await supabaseAdmin().from("products").select("provider_sku,unit_price")
    .in("provider_sku", items.map((i) => i.id)).eq("active", true).eq("is_archived", false);
  const prices = new Map((data ?? []).map((r) => [String(r.provider_sku), Number(r.unit_price)]));
  return items.map((i) => ({ ...i, price: prices.get(i.id) ?? null }));
}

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
  return { products: await withPrices((data ?? []).map(toPublicProduct)), total: count ?? 0 };
}

export async function getAswadProduct(externalId: string) {
  const db = supabaseAdmin();
  const providerId = await findAswadProviderId(db);
  if (!providerId) return null;
  const { data, error } = await db.from("provider_products").select(PUBLIC_COLUMNS)
    .eq("provider_id", providerId).eq("external_product_id", externalId).eq("active", true).maybeSingle();
  if (error) throw new Error("Unable to load the product");
  return data ? (await withPrices([toPublicProduct(data)]))[0] : null;
}

const BUY_COLUMNS = "id,name,name_en,image_url,unit,unit_price,min_qty,max_qty,is_available,target_label,delivery_type,fulfillment,purchase_model,required_fields,optional_fields,category_id,categories(title,emoji,c1,c2)";

/**
 * The purchasable form of an ASWAD product: a TAIM product row (manual fulfilment) that the admin
 * created by pricing the product. Ordering goes through the normal wallet checkout. Null = not for sale yet.
 */
export async function getAswadBuyProduct(externalId: string, lang: Lang = "ar") {
  const sb = await supabaseServer();
  const { data, error } = await sb.from("products").select(BUY_COLUMNS)
    .eq("provider_sku", externalId).eq("active", true).eq("is_archived", false).maybeSingle();
  if (error || !data) return null;
  return (await toShopProducts([data] as never[], lang))[0] ?? null;
}
