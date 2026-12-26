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


const MARGIN_KEY = "aswad_profit_pct";

/** Current profit margin (%) added on top of the ASWAD cost. Default 10. */
async function readMargin(db: ReturnType<typeof supabaseAdmin>) {
  const { data } = await db.from("settings").select("value").eq("key", MARGIN_KEY).maybeSingle();
  const pct = Number(data?.value);
  return Number.isFinite(pct) && pct >= 0 && pct <= 1000 ? pct : 10;
}

/** Re-prices and publishes the hidden sellable products (one SQL function, see migration 20261224000200). */
async function publish(db: ReturnType<typeof supabaseAdmin>, only: string | null = null) {
  const { data, error } = await db.rpc("aswad_publish_catalog", { p_pct: await readMargin(db), p_only: only } as never);
  if (error) throw new Error(/aswad_publish_catalog/i.test(error.message) ? "MIGRATION" : "PUBLISH");
  return data as { published: number; skipped: number };
}

export async function saveAswadMargin(formData: FormData) {
  const { user } = await requirePermission("settings.manage");
  const pct = Number(String(formData.get("pct") ?? "").replace(",", "."));
  if (!Number.isFinite(pct) || pct < 0 || pct > 1000) back("نسبة الربح يجب أن تكون بين 0 و 1000.");
  const db = supabaseAdmin();
  const { error } = await db.from("settings").upsert({ key: MARGIN_KEY, value: String(pct), is_public: false, updated_by: user.id }, { onConflict: "key" });
  if (error) back("تعذر حفظ نسبة الربح.");
  try {
    const r = await publish(db);
    revalidatePath("/", "layout");
    back(`تم تطبيق نسبة الربح ${pct}%: ${r.published} منتج قابل للشراء، و${r.skipped} غير معروض (كمياتها قائمة ثابتة أو أقصى طلب لها أقل من 0.01$).`, true);
  } catch (e) {
    back((e as Error).message === "MIGRATION" ? "حُفظت النسبة، لكن شغّل ملف migration الأخير (20261224000200) في Supabase أولاً." : "حُفظت النسبة لكن تعذر تطبيقها على المنتجات.");
  }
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
        try {
          const r = await publish(db);
          message += ` ${r.published} منتج قابل للشراء بنسبة الربح الحالية.`;
        } catch (e) {
          message += (e as Error).message === "MIGRATION" ? " (شغّل migration 20261224000200 ليصبح الشراء متاحاً)" : " (تعذر تجهيز المنتجات للبيع)";
        }
        const { error: auditError } = await sb.rpc("admin_log_provider_action", { p_action: "provider_catalog_synced", p_details: { provider_id: providerId, products_count: counts.products } });
        if (auditError) message += " (تعذر تسجيل العملية في سجل الإدارة)";
      } else {
        await aswadGet("/client/api/ping", { allowAnonymous: true, timeoutMs: 8_000, attempts: 1 });
        await aswadGet("/client/api/profile", { timeoutMs: 12_000, attempts: 1 });
        message = "نجح Ping وProfile: الخادم متاح والتوكن صالح. لم يتم استيراد أو تعديل أي منتج.";
      }
      await db.from("providers").update({ connection_status: "ok", last_checked_at: new Date().toISOString(), last_error: null }).eq("id", providerId);
      if (d) console.info("ASWAD", mode, "ok", JSON.stringify(d));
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

export async function saveAswadCategoryOverride(formData: FormData) {
  const { user } = await requirePermission("catalog.manage");
  const db = supabaseAdmin();
  const categoryId = Number(formData.get("category"));
  const image = String(formData.get("image_url") || "").trim();
  if (!Number.isSafeInteger(categoryId) || categoryId < 1) back("معرّف القسم غير صالح.");
  const snapshot = await getAswadSnapshot();
  if (!snapshot?.categories.some((category) => category.id === categoryId)) back("القسم غير موجود في كتالوج ASWAD الحالي.");

  const storageUrl = new URL(db.storage.from("product-images").getPublicUrl("media/categories/").data.publicUrl);
  if (image) {
    let selected: URL;
    try { selected = new URL(image); } catch { back("رابط الصورة غير صالح."); }
    if (selected!.protocol !== "https:" || selected!.origin !== storageUrl.origin ||
        !selected!.pathname.startsWith("/storage/v1/object/public/product-images/media/categories/") ||
        image.length > 1000 || image.includes("..")) back("اختر صورة القسم من معرض وسائط TAIM فقط.");
  }

  const { data: current, error: readError } = await db.from("settings")
    .select("value").eq("key", "aswad_category_images").maybeSingle();
  if (readError) back("تعذر قراءة تخصيصات صور الأقسام.");
  let overrides: Record<string, string> = {};
  try {
    const parsed = JSON.parse(current?.value || "{}");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) overrides = parsed;
  } catch { /* Replace malformed optional settings with a clean map. */ }
  if (image) overrides[String(categoryId)] = image;
  else delete overrides[String(categoryId)];

  const { error: saveError } = await db.from("settings").upsert({
    key: "aswad_category_images", value: JSON.stringify(overrides), is_public: false, updated_by: user.id,
  }, { onConflict: "key" });
  if (saveError) back("تعذر حفظ صورة القسم.");
  revalidatePath("/", "layout");
  revalidatePath("/products");
  back(image ? "تم حفظ صورة القسم." : "تم إلغاء الصورة المخصصة للقسم.", true);
}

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
  try { await publish(db, externalId); }
  catch { back("حُفظ التعديل لكن تعذر تطبيقه على المنتج المعروض. تأكد من تشغيل migration 20261224000200."); }
  revalidatePath("/admin/providers");
  revalidatePath("/", "layout");
  back(price === null ? "تم حفظ الصورة؛ السعر يُحسب من نسبة الربح." : "تم حفظ الصورة والسعر اليدوي.", true);
}
