import "server-only";
import { cache } from "react";
import { supabaseServer } from "@/lib/supabase/server";
import type { ShopProduct, ShopCurrency, ShopVariant } from "@/components/shop/types";

/** آخر سعر صرف USD→SYP. القيمة 0 تعني: غير مضبوط (نخفي عرض الليرة بدل أن نخمّن رقماً). */
export const getSypRate = cache(async (): Promise<number> => {
  try {
    const sb = await supabaseServer();
    const { data } = await sb.from("exchange_rates").select("rate").eq("base_currency", "USD").eq("quote_currency", "SYP").order("effective_at", { ascending: false }).limit(1);
    const r = Number(data?.[0]?.rate ?? 0);
    return Number.isFinite(r) && r > 0 ? r : 0;
  } catch { return 0; }
});

export const getCurrencies = cache(async (): Promise<ShopCurrency[]> => {
  const fallback: ShopCurrency[] = [{ code: "USD", label: "دولار" }];
  try {
    const sb = await supabaseServer();
    const { data } = await sb.from("supported_currencies").select("code,name_ar,name_en").eq("enabled", true).order("code");
    const list = (data ?? []).filter((c) => c.code === "USD" || c.code === "SYP").map((c) => ({ code: c.code as "USD" | "SYP", label: c.name_ar || c.name_en || c.code }));
    return list.length ? list : fallback;
  } catch { return fallback; }
});

/**
 * يجرّب الأعمدة الاختيارية (مثل image_url) أولاً، وإن لم يكن ملف 017 قد طُبّق بعد
 * يعيد الاستعلام بالأعمدة الأساسية، فلا تنكسر الصفحات العامة أثناء الترقية.
 */
export async function selectTolerant<T>(run: (cols: string) => PromiseLike<{ data: unknown; error: unknown }>, base: string, optional: string): Promise<T[]> {
  const first = await run(`${base},${optional}`);
  if (!first.error) return (first.data ?? []) as T[];
  const second = await run(base);
  return (second.data ?? []) as T[];
}

type RawProduct = {
  id: number; name: string; image_url: string | null; unit: string | null; unit_price: number | string;
  min_qty: number | null; max_qty: number | null; target_label: string | null; short_description_ar?: string | null;
  categories?: { title: string; emoji: string | null; c1: string | null; c2: string | null } | null;
};

/** يحوّل صفوف المنتجات إلى الشكل الذي تحتاجه نافذة الشراء، مع باقات كل منتج (استعلام واحد لا N استعلام). */
export async function toShopProducts(rows: RawProduct[]): Promise<ShopProduct[]> {
  if (!rows.length) return [];
  const sb = await supabaseServer();
  const { data: vs } = await sb.from("product_variants").select("id,product_id,name_ar,price").in("product_id", rows.map((r) => r.id)).eq("active", true).order("sort");
  const byProduct = new Map<number, ShopVariant[]>();
  for (const v of vs ?? []) {
    const list = byProduct.get(v.product_id as number) ?? [];
    list.push({ id: v.id as number, name: v.name_ar as string, price: Number(v.price) });
    byProduct.set(v.product_id as number, list);
  }
  return rows.map((r) => ({
    id: r.id, name: r.name, image: r.image_url, unit: r.unit ?? "", unitPrice: Number(r.unit_price),
    minQty: r.min_qty ?? 1, maxQty: r.max_qty ?? 100000, targetLabel: r.target_label || "المعرّف",
    emoji: r.categories?.emoji ?? "🎮", c1: r.categories?.c1 ?? "#6d3df0", c2: r.categories?.c2 ?? "#22d3ee",
    variants: byProduct.get(r.id) ?? [],
  }));
}
