"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getAswadSnapshot } from "@/lib/aswad";
import { aswadGet, fetchAswadCatalog, parseAswadCatalog } from "../../../../workers/aswad-api-adapter.mjs";
import { SOURCE_KEY, ensureAswadProvider, findAswadProviderId, resolveSource, syncAswadCatalog } from "../../../../workers/aswad-catalog-sync.mjs";

// Production redacts thrown server-action messages, so outcomes are passed back in the URL.
function back(message: string, ok = false): never {
  redirect(`/admin/providers?${new URLSearchParams({ [ok ? "aswad_ok" : "aswad_error"]: message.slice(0, 400) })}`);
}

export async function setStorefrontSource(formData: FormData) {
  const { sb, user } = await requirePermission("settings.manage");
  const source = resolveSource(formData.get("source"));
  if (source === "aswad" && !(await getAswadSnapshot())?.counts.visible) back("استورد الكتالوج بنجاح قبل التحويل إليه.");
  const { error } = await sb.from("settings").upsert({ key: SOURCE_KEY, value: source, is_public: true, updated_by: user.id }, { onConflict: "key" });
  if (error) back("تعذر حفظ مصدر الكتالوج.");
  revalidatePath("/", "layout");
  back(source === "aswad" ? "المتجر يعرض الآن كتالوج ASWAD." : "المتجر يعرض الآن كتالوج TAIM.", true);
}

async function run(mode: "test" | "sync") {
  const { sb } = await requirePermission("providers.manage");
  const db = supabaseAdmin();
  let message = "";
  let failure = "";
  try {
    const providerId = await ensureAswadProvider(db);
    try {
      let d: ReturnType<typeof parseAswadCatalog>["diagnostics"] | null = null;
      if (mode === "sync") {
        const parsed = parseAswadCatalog(await fetchAswadCatalog({ timeoutMs: 60_000, attempts: 1 }));
        d = parsed.diagnostics;
        const { counts } = await syncAswadCatalog(db, parsed, { batchSize: 50 });
        message = `تم الاستيراد: ${counts.categories} قسم، ${counts.products} منتج، ${counts.visible} ظاهر، ${counts.removed} أُخفي.`;
        const { error: auditError } = await sb.rpc("admin_log_provider_action", { p_action: "provider_catalog_synced", p_details: { provider_id: providerId, products_count: counts.products } });
        if (auditError) message += " (تعذر تسجيل العملية في سجل الإدارة)";
      } else {
        await aswadGet("/client/api/ping", { allowAnonymous: true, timeoutMs: 8_000, attempts: 1 });
        await aswadGet("/client/api/profile", { timeoutMs: 12_000, attempts: 1 });
        message = "نجح Ping وProfile: الخادم متاح والتوكن صالح. لم يتم استيراد أو تعديل أي منتج.";
      }
      await db.from("providers").update({ connection_status: "ok", last_checked_at: new Date().toISOString(), last_error: null }).eq("id", providerId);
      if (d) console.info("ASWAD", mode, "ok", JSON.stringify({ ...d, samples: d.samples.length }));
    } catch (error) {
      await db.from("providers").update({ connection_status: "failed", last_checked_at: new Date().toISOString(), last_error: (error as Error).message.slice(0, 500) }).eq("id", providerId);
      throw error;
    }
  } catch (error) {
    failure = (error as Error).message;
    console.error("ASWAD", mode, "failed:", failure);
  }
  revalidatePath("/admin/providers");
  revalidatePath("/admin/provider-catalog");
  revalidatePath("/admin/mapping");
  revalidatePath("/", "layout");
  back(failure || message, !failure);
}

export async function testAswadConnection() { await run("test"); }
export async function syncAswad() { await run("sync"); }

export async function saveAswadOverride(formData: FormData) {
  const { sb } = await requirePermission("catalog.manage");
  const externalId = String(formData.get("product") || "");
  const image = String(formData.get("image_url") || "");
  const priceText = String(formData.get("price") || "").trim();
  const price = priceText ? Number(priceText) : null;
  const mediaPrefix = sb.storage.from("product-images").getPublicUrl("media/").data.publicUrl;
  if (!/^[1-9][0-9]{0,14}$/.test(externalId)) back("معرّف المنتج غير صالح.");
  if (image && (!image.startsWith(mediaPrefix) || image.includes(".."))) back("اختر صورة من مكتبة وسائط TAIM.");
  if (price !== null && !(Number.isFinite(price) && price > 0 && price < 1e9)) back("سعر البيع غير صالح.");
  const db = supabaseAdmin();
  const providerId = await findAswadProviderId(db);
  if (!providerId) back("لم يتم استيراد الكتالوج بعد.");
  const { data: row, error } = await db.from("provider_products").select("id,raw_meta")
    .eq("provider_id", providerId).eq("external_product_id", externalId).maybeSingle();
  if (error || !row) back("المنتج غير موجود.");
  const meta = { ...((row.raw_meta ?? {}) as Record<string, unknown>), taim_image_url: image || null, taim_price_usd: price };
  const { error: updateError } = await db.from("provider_products").update({ raw_meta: meta }).eq("id", row.id);
  if (updateError) back("تعذر حفظ التعديل.");
  revalidatePath("/admin/providers");
  revalidatePath("/", "layout");
  back("تم حفظ صورة وسعر المنتج.", true);
}
