"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { dbMessage } from "@/lib/errors";
import { getSettings } from "@/lib/settings";

export type OrderState = { error?: string } | undefined;

const schema = z.object({
  product: z.coerce.number().int().positive(),
  variant: z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.number().int().positive().nullable()),
  target: z.string().trim().max(64).optional(),
  fields: z.string().max(30000).optional(),
  qty: z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  idem: z.string().min(8).max(100),
});

/** السعر لا يُرسل من المتصفح؛ قاعدة البيانات تعيد حسابه ذرياً وتخزن حقول المستلم في place_order_v4. */
export async function placeOrder(_: OrderState, fd: FormData): Promise<OrderState> {
  const entries = Object.fromEntries(fd);
  const fieldEntries: Record<string, string> = {};
  for (const [key, value] of fd.entries()) {
    if (key.startsWith("field_") && typeof value === "string") {
      fieldEntries[key.slice(6)] = value;
    }
  }
  if (!Object.keys(fieldEntries).length && typeof entries.fields === "string") {
    try {
      const parsed = JSON.parse(entries.fields);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        for (const [key, value] of Object.entries(parsed)) {
          if (typeof value === "string") fieldEntries[key] = value;
        }
      }
    } catch {
      return { error: "بيانات الحقول غير صالحة" };
    }
  }
  const r = schema.safeParse(entries);
  if (!r.success) return { error: r.error.issues[0]?.message ?? "بيانات غير صالحة" };
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect(`/login?next=/products/${r.data.product}`);

  const { data: profile, error: profileError } = await sb.from("profiles")
    .select("preferred_currency").eq("id", user.id).single();
  if (profileError || !profile) return { error: "تعذر التحقق من عملة حسابك. حدّث الصفحة وحاول مجدداً." };
  const accountCurrency = profile.preferred_currency === "SYP" ? "SYP" : "USD";

  const { data: product, error: productError } = await sb
    .from("products")
    .select("id,is_available,target_label,target_regex,delivery_type,purchase_model,required_fields,optional_fields,provider_id")
    .eq("id", r.data.product)
    .eq("active", true)
    .eq("is_archived", false)
    .maybeSingle();
  if (productError || !product) return { error: "المنتج غير متاح أو تعذر التحقق منه" };
  const settings = await getSettings();
  const catalogSource = settings.catalog_source === "alzaeem" ? "alzaeem" : "taim";
  const belongsToSelectedCatalog = catalogSource === "alzaeem"
    ? Number(product.provider_id) === 3
    : product.provider_id === null;
  if (!belongsToSelectedCatalog) return { error: "هذا المنتج غير متاح ضمن الكتالوج الحالي." };
  if (product.is_available === false) return { error: "هذا المنتج غير متوفر حالياً ولا يمكن طلبه." };
  // API orders are validated by create_checkout_intent: the provider and provider-product mapping must both be active before wallet debit.

  const requiredRaw = Array.isArray(product.required_fields) ? product.required_fields : [];
  const optionalRaw = Array.isArray(product.optional_fields) ? product.optional_fields : [];
  const configs = [...requiredRaw, ...optionalRaw];
  const allowedKeys = new Set<string>();
  for (const raw of configs) {
    if (!raw || typeof raw !== "object") continue;
    const cfg = raw as Record<string, unknown>;
    if (typeof cfg.key === "string" && cfg.key.length <= 64) allowedKeys.add(cfg.key);
  }

  const recipient: Record<string, string> = {};
  for (const [key, value] of Object.entries(fieldEntries)) {
    if (!allowedKeys.has(key) || key.length > 64) continue;
    const fieldConfig = configs.find((raw) => raw && typeof raw === "object" && (raw as Record<string, unknown>).key === key) as Record<string, unknown> | undefined;
    const normalizedValue = fieldConfig?.type === "password" ? value : value.trim();
    if (normalizedValue.length > 256) return { error: "طول أحد حقول الطلب غير صالح" };
    recipient[key] = normalizedValue;
  }
  for (const raw of requiredRaw) {
    if (!raw || typeof raw !== "object") continue;
    const cfg = raw as Record<string, unknown>;
    const key = typeof cfg.key === "string" ? cfg.key : "";
    if (!key) continue;
    const value = recipient[key] ?? "";
    if (!value.trim()) return { error: "يرجى إكمال الحقول المطلوبة" };
    if (typeof cfg.pattern === "string" && cfg.pattern.length <= 250) {
      try {
        if (!new RegExp(cfg.pattern).test(value)) return { error: "إحدى القيم المدخلة لا تطابق التنسيق المطلوب" };
      } catch {
        return { error: "إعداد التحقق للمنتج غير صالح" };
      }
    }
  }
  for (const raw of configs) {
    if (!raw || typeof raw !== "object") continue;
    const cfg = raw as Record<string, unknown>;
    const key = typeof cfg.key === "string" ? cfg.key : "";
    const value = recipient[key];
    if (value === undefined) continue;
    const minLength = typeof cfg.minLength === "number" ? cfg.minLength : typeof cfg.min_length === "number" ? cfg.min_length : null;
    const maxLength = typeof cfg.maxLength === "number" ? cfg.maxLength : typeof cfg.max_length === "number" ? cfg.max_length : null;
    if (minLength !== null && value.length < minLength) return { error: "أحد الحقول أقصر من الحد المطلوب" };
    if (maxLength !== null && value.length > maxLength) return { error: "أحد الحقول أطول من الحد المطلوب" };
  }

  if (product.purchase_model === "fixed_packages_with_id" && !r.data.variant) return { error: "اختر إحدى الباقات قبل المتابعة" };
  let target = product.purchase_model === "instant_purchase" ? "digital_code" : r.data.target?.trim() || recipient.target?.trim() || "";
  if (!target) {
    const targetField = requiredRaw.find((raw) => raw && typeof raw === "object" && ["target", "Player_ID", "player_id"].includes(String((raw as Record<string, unknown>).key)));
    if (targetField && typeof targetField === "object") {
      const key = (targetField as Record<string, unknown>).key;
      if (typeof key === "string") target = recipient[key] || "";
    } else if (configs.length > 0) {
      target = "manual_request";
    }
  }
  if (product.delivery_type === "stock_codes" || product.delivery_type === "staff" || product.purchase_model === "instant_purchase") target = target || "digital_code";
  if (!target) return { error: "أدخل المعرّف أو البيانات المطلوبة" };
  if (target.length > 64) return { error: "البيانات المدخلة طويلة جداً" };
  if (typeof product.target_regex === "string" && product.target_regex && target !== "digital_code" && target !== "manual_request") {
    try {
      if (!new RegExp(product.target_regex).test(target)) return { error: "قيمة التنفيذ لا تطابق التنسيق المطلوب" };
    } catch {
      return { error: "إعداد التحقق للمنتج غير صالح" };
    }
  }

  const fieldMeta = Object.fromEntries(configs.flatMap((raw) => {
    if (!raw || typeof raw !== "object") return [];
    const cfg = raw as Record<string, unknown>;
    if (typeof cfg.key !== "string" || !cfg.key) return [];
    return [[cfg.key, { label: String(cfg.label_ar || cfg.label_en || cfg.key), type: String(cfg.type || "text") }]];
  }));
  const recipientSnapshot = (Object.keys(fieldMeta).length ? { ...recipient, __field_meta: fieldMeta } : recipient) as unknown as Record<string, string>;

  const v4 = await sb.rpc("place_order_v4", {
    p_product: r.data.product, p_variant: r.data.variant, p_target: target, p_qty: r.data.qty,
    p_idem: r.data.idem, p_currency: accountCurrency, p_recipient: recipientSnapshot,
  });
  let data = v4.data;
  let error = v4.error;
  if (error && (error.code === "PGRST202" || /place_order_v4|Could not find the function/i.test(error.message))) {
    // Never silently drop dynamic recipient fields: v3 has no recipient snapshot parameter.
    if (Object.keys(recipient).length > 0) {
      return { error: "ميزة حقول الشراء الإضافية تحتاج تحديث قاعدة البيانات (Migration 022). لم يتم إنشاء الطلب أو خصم الرصيد." };
    }
    const v3 = await sb.rpc("place_order_v3", {
      p_product: r.data.product, p_variant: r.data.variant, p_target: target, p_qty: r.data.qty,
      p_idem: r.data.idem, p_currency: accountCurrency,
    });
    data = v3.data;
    error = v3.error;
  }
  if (error) return { error: dbMessage(error) };
  redirect(`/account/orders?new=${data}`);
}
