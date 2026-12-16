"use server";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
import { uploadPublicMedia, rollbackPublicMedia } from "@/lib/admin-media";

function objectJson(raw: string, label: string) {
  let value: unknown;
  try { value = JSON.parse(raw || "{}"); } catch { throw new Error(`${label}: JSON غير صالح`); }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${label}: يجب أن يكون كائن JSON`);
  const inspect = (node: unknown, depth = 0): void => {
    if (depth > 8) throw new Error(`${label}: JSON متداخل أكثر من اللازم`);
    if (!node || typeof node !== "object") return;
    for (const [key, child] of Object.entries(node)) {
      if (/(?:secret|token|password|authorization|(?:^|[_-])api[-_]?key(?:$|[_-](?:value|secret|token)))/i.test(key)) throw new Error(`${label}: لا تحفظ مفاتيح أو أسرار داخل الإعدادات؛ استخدم متغيرات الخادم`);
      inspect(child, depth + 1);
    }
  };
  inspect(value);
  return value as Record<string, unknown>;
}

export async function savePaymentMethod(form: FormData) {
  const { sb } = await requirePermission("finance.manage");
  const id = Number(form.get("id") || 0);
  const name = String(form.get("name") || "").trim().slice(0, 100);
  const currency = String(form.get("currency") || "");
  const mode = String(form.get("payment_mode") || "manual");
  const providerRaw = String(form.get("provider_id") || "");
  const provider_id = providerRaw ? Number(providerRaw) : null;
  const min_amount = Number(form.get("min_amount"));
  const maxRaw = String(form.get("max_amount") || "").trim();
  const max_amount = maxRaw ? Number(maxRaw) : null;
  const fee_percent = Number(form.get("fee_percent") || 0);
  const account_info = String(form.get("account_info") || "").trim().slice(0, 3000);
  const payment_config = objectJson(String(form.get("payment_config") || "{}"), "إعدادات API");
  if (name.length < 2 || !["USD", "SYP"].includes(currency) || !["manual", "automatic"].includes(mode)) throw new Error("تحقق من الاسم والعملة ونوع التنفيذ");
  if (mode === "manual" && !account_info) throw new Error("أدخل عنوان التحويل أو بيانات الحساب لطريقة الإيداع اليدوية");
  if (!Number.isFinite(min_amount) || min_amount <= 0 || (max_amount !== null && (!Number.isFinite(max_amount) || max_amount < min_amount)) || !Number.isFinite(fee_percent) || fee_percent < 0 || fee_percent > 100) throw new Error("حدود المبلغ أو الرسوم غير صالحة");
  if (mode === "automatic") {
    if (!provider_id) throw new Error("اختر مزود API لطريقة الإيداع الآلية");
    const { data: provider, error } = await sb.from("providers").select("id,active,supports_idempotency,webhook_secret_ref").eq("id", provider_id).single();
    if (error || !provider || !provider.active) throw new Error("المزود غير موجود أو غير مفعّل");
    if (!provider.supports_idempotency) throw new Error("فعّل دعم Idempotency للمزود قبل ربط الدفع الآلي لحماية المستخدم من إنشاء دفعات مكررة");
    if (!provider.webhook_secret_ref) throw new Error("أضف Webhook Secret Ref للمزود في إعداداته أولاً");
    const webhook = payment_config.webhook as Record<string, unknown> | undefined;
    if (typeof payment_config.create_endpoint !== "string" || !String(payment_config.create_endpoint).startsWith("/") || String(payment_config.create_endpoint).startsWith("//")) throw new Error("payment_config.create_endpoint يجب أن يكون مساراً نسبياً");
    const validPath = (value: unknown) => typeof value === "string" && /^[a-zA-Z0-9_.-]{1,180}$/.test(value) && !/(^|\.)(?:__proto__|constructor|prototype)(\.|$)/.test(value);
    if (!webhook || typeof webhook.signature_header !== "string" || !/^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,100}$/.test(webhook.signature_header) || /^(host|content-length|cookie)$/i.test(webhook.signature_header) || !validPath(webhook.reference_path) || !validPath(webhook.status_path) || !validPath(webhook.amount_path) || !validPath(webhook.currency_path) || !validPath(webhook.event_id_path)) throw new Error("أكمل إعدادات Webhook بمسارات JSON صالحة وترويسة توقيع صحيحة");
    for (const key of ["response_status_path", "response_reference_path", "response_payment_url_path"]) if (payment_config[key] !== undefined && !validPath(payment_config[key])) throw new Error(`مسار الاستجابة غير صالح: ${key}`);
    if (payment_config.request_fields !== undefined) {
      const fields = payment_config.request_fields as Record<string, unknown>;
      if (!fields || typeof fields !== "object" || Array.isArray(fields) || Object.entries(fields).some(([key, value]) => !/^[a-zA-Z0-9_.-]{1,80}$/.test(key) || !validPath(value))) throw new Error("request_fields يجب أن يربط أسماء حقول آمنة بمسارات مصدر صالحة");
    }
    if (payment_config.idempotency_header !== undefined && (typeof payment_config.idempotency_header !== "string" || !/^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,100}$/.test(payment_config.idempotency_header) || /^(authorization|host|content-length|cookie)$/i.test(payment_config.idempotency_header))) throw new Error("اسم ترويسة Idempotency غير صالح");
  }
  const imageFile = form.get("image");
  const uploaded = imageFile instanceof File && imageFile.size > 0 ? await uploadPublicMedia(sb, imageFile, "payment-methods") : null;
  const payload = {
    name, head: String(form.get("head") || "").trim().slice(0, 160), emoji: String(form.get("emoji") || "💳").slice(0, 8),
    currency, min_amount, max_amount, fee_percent,
    account_info,
    instructions_ar: String(form.get("instructions_ar") || "").slice(0, 3000),
    payment_mode: mode, provider_id: mode === "automatic" ? provider_id : null,
    integration_code: mode === "automatic" ? String(form.get("integration_code") || "").trim().slice(0, 80) || null : null,
    payment_config: mode === "automatic" ? payment_config : {},
    active: form.get("active") === "on", sort: Number(form.get("sort") || 0), updated_at: new Date().toISOString(),
  };
  const img = String(form.get("image_url") || "").trim().slice(0, 500);
  if (!uploaded && img && !/^https:\/\//i.test(img)) throw new Error("رابط الصورة يجب أن يبدأ بـ HTTPS");
  const save = (row: Record<string, unknown>) => id ? sb.from("topup_methods").update(row).eq("id", id) : sb.from("topup_methods").insert(row);
  const result = await save({ ...payload, image_url: uploaded?.publicUrl || img || null });
  if (result.error) { await rollbackPublicMedia(sb, uploaded?.path || null); throw new Error(result.error.message); }
  revalidatePath("/admin/payment-methods"); revalidatePath("/account/wallet"); revalidatePath("/account/wallet/deposit");
}

export async function togglePaymentMethod(form: FormData) {
  const { sb } = await requirePermission("finance.manage");
  const id = Number(form.get("id")); const active = form.get("active") === "true";
  if (!Number.isSafeInteger(id) || id < 1) throw new Error("معرّف الطريقة غير صالح");
  const { error } = await sb.from("topup_methods").update({ active, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/admin/payment-methods"); revalidatePath("/account/wallet");
}
