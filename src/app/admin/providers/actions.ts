"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isIP } from "node:net";
import { requirePermission } from "@/lib/auth";
import { dhruRequest, normalizeDhruServices } from "../../../../workers/dhru-fusion-adapter.mjs";

const SAFE_HEADER = /^[A-Za-z0-9!#$%&'*+.^_|~-]+$/;

/** Returns only the public egress IP of this Next.js service; protected by providers.manage. */
export async function getServerOutboundIp() {
  await requirePermission("providers.manage");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch("https://api.ipify.org?format=json", {
      method: "GET",
      headers: { accept: "application/json" },
      cache: "no-store",
      redirect: "error",
      signal: controller.signal,
    });
    if (!response.ok) throw new Error("ip_lookup_failed");
    const payload: unknown = await response.json();
    const ip = payload && typeof payload === "object" && "ip" in payload
      ? String((payload as { ip?: unknown }).ip || "")
      : "";
    if (!isIP(ip)) throw new Error("invalid_ip_response");
    return { ip };
  } catch {
    throw new Error("تعذر تحديد عنوان IP الخارجي من خدمة الموقع. حاول مرة أخرى.");
  } finally {
    clearTimeout(timer);
  }
}

const schema = z.object({
  id: z.coerce.number().int().positive().optional(),
  adapter_code: z.enum(["generic_http", "mega_api", "dhru_fusion", "alzaeem_api"]).default("generic_http"),
  name: z.string().trim().min(2).max(100),
  code: z.string().trim().regex(/^[a-z0-9_]{2,30}$/),
  base_url: z.string().url().max(500),
  notes: z.string().max(1000).default(""),
  active: z.enum(["on", "off"]).default("off"),
  service_type: z.enum(["game_topup", "app_subscription", "bill_payment", "gift_card", "other"]),
  auth_type: z.enum(["none", "bearer", "api_key_header", "basic", "hmac"]),
  secret_ref: z.string().trim().regex(/^$|^[A-Z][A-Z0-9_]{2,100}$/).optional().default(""),
  webhook_secret_ref: z.string().trim().regex(/^$|^[A-Z][A-Z0-9_]{2,100}$/).optional().default(""),
  supports_idempotency: z.enum(["on", "off"]).default("off"),
  mode: z.enum(["sandbox", "live"]),
  request_config: z.string().max(12000).default("{}"),
  response_config: z.string().max(12000).default("{}"),
  headers_config: z.string().max(12000).default("{}"),
});


function validateProviderBaseUrl(raw: string) {
  let url: URL;
  try { url = new URL(raw); } catch { throw new Error("رابط المزود غير صالح"); }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) throw new Error("يجب أن يكون رابط المزود HTTPS دون بيانات دخول أو query أو fragment");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") || !host.includes(".")) throw new Error("لا يمكن استخدام عنوان محلي أو داخلي للمزود");
  if (isIP(host)) throw new Error("استخدم اسم نطاق عام للمزود وليس عنوان IP مباشراً");
  return url;
}

function parseObject(value: string, label: string) {
  let parsed: unknown;
  try { parsed = JSON.parse(value || "{}"); } catch { throw new Error(`${label}: JSON غير صالح`); }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error(`${label}: يجب إدخال كائن JSON`);
  return parsed as Record<string, unknown>;
}
function rejectSecretFields(value: unknown, label: string, depth = 0): void {
  if (depth > 8) throw new Error(`${label}: JSON متداخل أكثر من اللازم`);
  if (!value || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value)) {
    if (/(?:secret|token|password|authorization|(?:^|[_-])api[-_]?key(?:$|[_-](?:value|secret|token)))/i.test(key)) throw new Error(`${label}: لا تحفظ الأسرار داخل JSON؛ استخدم متغير بيئة server-side`);
    rejectSecretFields(child, label, depth + 1);
  }
}

export async function saveProvider(formData: FormData) {
  const { sb } = await requirePermission("providers.manage");
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message || "بيانات المزود غير صالحة");
  const v = parsed.data;
  const providerUrl = validateProviderBaseUrl(v.base_url);
  if (v.adapter_code === "alzaeem_api" && (providerUrl.hostname.toLowerCase() !== "api.alzaeemstore.com" || providerUrl.pathname !== "/" || v.auth_type !== "api_key_header")) throw new Error("Alzaeem API يتطلب https://api.alzaeemstore.com ومصادقة API Key Header باسم api-token");
  if (v.adapter_code === "mega_api" && providerUrl.hostname.toLowerCase() !== "mega-game.net") throw new Error("MEGA API يجب أن يستخدم النطاق الرسمي https://mega-game.net");
  if (v.adapter_code === "mega_api" && v.auth_type !== "api_key_header") throw new Error("MEGA API يتطلب نوع مصادقة API Key Header باسم apiToken");
  const requestConfig = parseObject(v.request_config, "إعدادات الطلب");
  if (v.adapter_code === "dhru_fusion") {
    if (v.auth_type !== "api_key_header") throw new Error("Dhru Fusion يستخدم API Access Key؛ اختر API Key Header لحفظ مرجع المتغير السري");
    if (typeof requestConfig.username !== "string" || !requestConfig.username.trim()) throw new Error("أدخل Dhru username ضمن إعدادات الطلب");
    if (requestConfig.api_endpoint !== undefined && (typeof requestConfig.api_endpoint !== "string" || !requestConfig.api_endpoint.startsWith("/") || requestConfig.api_endpoint.startsWith("//"))) throw new Error("مسار Dhru API يجب أن يبدأ بشرطة مائلة واحدة");
  }
  const responseConfig = parseObject(v.response_config, "إعدادات الاستجابة");
  const headersConfig = parseObject(v.headers_config, "الترويسات");
  rejectSecretFields(requestConfig, "إعدادات الطلب"); rejectSecretFields(responseConfig, "إعدادات الاستجابة");
  for (const [key, value] of Object.entries(headersConfig)) {
    if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,100}$/.test(key) || /(?:authorization|host|content-length|cookie|api[-_]?key|token|secret|password)/i.test(key) || typeof value !== "string" || value.length > 1000 || /[\r\n]/.test(value)) {
      throw new Error("ترويسات المزود غير صالحة");
    }
  }
  if (v.auth_type !== "none" && !v.secret_ref) throw new Error("أدخل اسم متغير البيئة الذي يحتوي على بيانات اعتماد المزود، وليس المفتاح نفسه");
  const payload = {
    name: v.name, code: v.code, base_url: v.base_url, notes: v.notes, adapter_code: v.adapter_code,
    active: v.adapter_code === "alzaeem_api" && !v.id ? false : v.active === "on", service_type: v.service_type, auth_type: v.auth_type,
    secret_ref: v.secret_ref || null, webhook_secret_ref: v.webhook_secret_ref || null, supports_idempotency: v.supports_idempotency === "on" || v.adapter_code === "mega_api" || v.adapter_code === "alzaeem_api", mode: v.mode,
    request_config: requestConfig, response_config: responseConfig, headers_config: headersConfig,
    connection_status: "untested", last_error: null, updated_at: new Date().toISOString(),
  };
  const result = v.id
    ? await sb.from("providers").update(payload).eq("id", v.id).select("id").single()
    : await sb.from("providers").insert(payload).select("id").single();
  const { data, error } = result;
  if (error) throw new Error(error.message);
  const { error: auditError } = await sb.rpc("admin_log_provider_action", {
    p_action: v.id ? "provider_updated" : "provider_created",
    p_details: { provider_id: data.id, code: v.code },
  });
  if (auditError) throw new Error(`تم حفظ بيانات المزود لكن تعذر تسجيلها في سجل الإدارة: ${auditError.message}`);
  revalidatePath("/admin/providers");
}

export async function toggleProvider(formData: FormData) {
  const { sb } = await requirePermission("providers.manage");
  const id = Number(formData.get("id"));
  const active = formData.get("active") === "true";
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error("معرّف المزود غير صالح");
  const { error } = await sb.from("providers").update({ active, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) throw new Error(error.message);
  const { error: auditError } = await sb.rpc("admin_log_provider_action", {
    p_action: active ? "provider_enabled" : "provider_disabled",
    p_details: { provider_id: id },
  });
  if (auditError) throw new Error(`تم تحديث حالة المزود لكن تعذر تسجيلها في سجل الإدارة: ${auditError.message}`);
  revalidatePath("/admin/providers");
}

export async function testProvider(formData: FormData) {
  const { sb } = await requirePermission("providers.manage");
  const id = Number(formData.get("id"));
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error("معرّف المزود غير صالح");
  const { data: provider, error: readError } = await sb.from("providers")
    .select("id,base_url,adapter_code,auth_type,secret_ref,headers_config,request_config")
    .eq("id", id).single();
  if (readError || !provider) throw new Error("تعذر العثور على المزود");
  const config = (provider.request_config || {}) as Record<string, unknown>;
  if (provider.adapter_code === "alzaeem_api") {
    const started = Date.now();
    const { requestAlzaeemApi } = await import("../../../../workers/alzaeem-api-adapter.mjs");
    let result: { response: Response; data: any; durationMs: number };
    try { result = await requestAlzaeemApi(provider, "/client/api/profile"); }
    catch (error) { throw new Error(error instanceof Error ? error.message : "تعذر الاتصال بـ Alzaeem API"); }
    const profile = result.data && typeof result.data === "object" ? result.data : {};
    const ok = result.response.ok && !profile.code && profile.balance !== undefined && profile.email !== undefined;
    const errorText = ok ? null : String(profile.msg || profile.message || ("HTTP " + result.response.status));
    const { error: updateError } = await sb.from("providers").update({
      connection_status: ok ? "ok" : "failed", last_checked_at: new Date().toISOString(),
      last_error: errorText, ...(ok ? { consecutive_failures: 0 } : {}),
    }).eq("id", id);
    if (updateError) throw new Error(updateError.message);
    const { error: logError } = await sb.from("provider_logs").insert({
      provider_id: id, action: "test_connection", ok, http_status: result.response.status,
      duration_ms: result.durationMs, request_summary: { method: "GET", endpoint: "/client/api/profile" },
      response_summary: ok ? { balance: String(profile.balance), currency: "USD", has_email: Boolean(profile.email) } : { api_code: profile.code ?? null },
      error: errorText,
    });
    if (logError) throw new Error("تعذر تسجيل نتيجة الاختبار: " + logError.message);
    const { error: auditError } = await sb.rpc("admin_log_provider_action", {
      p_action: "provider_connection_tested", p_details: { provider_id: id, ok, http_status: result.response.status },
    });
    if (auditError) throw new Error("تم اختبار الاتصال لكن تعذر تسجيل النتيجة في سجل الإدارة: " + auditError.message);
    if (!ok) throw new Error(errorText || "فشل اختبار Alzaeem profile");
    revalidatePath("/admin/providers");
    return;
  }
  if (provider.adapter_code === "dhru_fusion") {
    const started = Date.now();
    const result = await dhruRequest(provider, "accountinfo");
    const account = result.data?.SUCCESS?.[0] || result.data?.success?.[0] || result.data?.data || {};
    const providerUpdate: Record<string, unknown> = { connection_status: result.ok ? "ok" : "failed", last_checked_at: new Date().toISOString(), last_error: result.ok ? null : result.error };
    if (result.ok) providerUpdate.consecutive_failures = 0;
    const { error: updateError } = await sb.from("providers").update(providerUpdate).eq("id", id);
    if (updateError) throw new Error(updateError.message);
    const { error: logError } = await sb.from("provider_logs").insert({ provider_id: id, action: "test_connection", ok: result.ok, http_status: result.status, duration_ms: Date.now() - started, request_summary: { method: "POST", endpoint: config.api_endpoint || "/api/index.php", action: "accountinfo" }, response_summary: result.ok ? { account_fields: Object.keys(account || {}), currency: account?.CURRENCY || account?.Currency || null } : {}, error: result.error });
    if (logError) throw new Error(`تعذر تسجيل نتيجة الاختبار: ${logError.message}`);
    const { error: auditError } = await sb.rpc("admin_log_provider_action", { p_action: "provider_connection_tested", p_details: { provider_id: id, ok: result.ok, http_status: result.status } });
    if (auditError) throw new Error(`تم اختبار الاتصال لكن تعذر تسجيل النتيجة في سجل الإدارة: ${auditError.message}`);
    if (!result.ok) throw new Error(result.error || "فشل اختبار Dhru accountinfo");
    revalidatePath("/admin/providers");
    return;
  }
  const endpoint = config.health_endpoint || (provider.adapter_code === "mega_api" ? config.catalog_endpoint : undefined);
  if (typeof endpoint !== "string" || !endpoint.startsWith("/")) throw new Error("أضف health_endpoint كمسار نسبي ضمن إعدادات الطلب قبل اختبار الاتصال");
  const base = new URL(provider.base_url);
  const url = new URL(endpoint, base);
  if (url.origin !== base.origin) throw new Error("مسار الاختبار يجب أن يبقى ضمن نطاق المزود");
  const headers: Record<string, string> = { accept: "application/json" };
  const custom = provider.headers_config as Record<string, unknown> | null;
  for (const [key, value] of Object.entries(custom || {})) if (/^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,100}$/.test(key) && !/(?:authorization|host|content-length|cookie|api[-_]?key|token|secret|password)/i.test(key) && typeof value === "string" && !/[\r\n]/.test(value)) headers[key] = value;
  const secretName = provider.secret_ref;
  const secret = secretName ? process.env[secretName] : undefined;
  if (provider.auth_type === "hmac") throw new Error("HMAC يحتاج Adapter مخصصاً ولم يتم تفعيله في هذا الإصدار");
  if (provider.auth_type !== "none" && !secret) throw new Error("متغير بيانات اعتماد المزود غير مضبوط في بيئة الخادم");
  if (provider.auth_type === "bearer" && secret) headers.authorization = `Bearer ${secret}`;
  if (provider.auth_type === "api_key_header" && secret) {
    const headerName = typeof config.api_key_header === "string" ? config.api_key_header : provider.adapter_code === "mega_api" ? "apiToken" : "x-api-key";
    if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,100}$/.test(headerName) || /^(authorization|host|content-length|cookie)$/i.test(headerName)) throw new Error("اسم API key header غير صالح");
    headers[headerName] = secret;
  }
  if (provider.auth_type === "basic" && secret) headers.authorization = `Basic ${Buffer.from(secret).toString("base64")}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  const started = Date.now();
  let status: number | null = null;
  let ok = false;
  let errorText: string | null = null;
  try {
    const response = await fetch(url, { method: "GET", headers, signal: controller.signal, redirect: "error", cache: "no-store" });
    status = response.status;
    ok = response.ok;
    if (!ok) errorText = `HTTP ${response.status}`;
  } catch (error) {
    errorText = error instanceof Error && error.name === "AbortError" ? "Connection timeout" : "Connection failed";
  } finally { clearTimeout(timer); }
  const providerUpdate: Record<string, unknown> = { connection_status: ok ? "ok" : "failed", last_checked_at: new Date().toISOString(), last_error: errorText };
  if (ok) providerUpdate.consecutive_failures = 0;
  const { error: updateError } = await sb.from("providers").update(providerUpdate).eq("id", id);
  if (updateError) throw new Error(updateError.message);
  const { error: logError } = await sb.from("provider_logs").insert({ provider_id: id, action: "test_connection", ok, http_status: status, duration_ms: Date.now() - started, request_summary: { method: "GET", endpoint }, response_summary: { status }, error: errorText });
  if (logError) throw new Error(`تعذر تسجيل نتيجة الاختبار: ${logError.message}`);
  const { error: auditError } = await sb.rpc("admin_log_provider_action", {
    p_action: "provider_connection_tested",
    p_details: { provider_id: id, ok, http_status: status },
  });
  if (auditError) throw new Error(`تم اختبار الاتصال لكن تعذر تسجيل النتيجة في سجل الإدارة: ${auditError.message}`);
  revalidatePath("/admin/providers");
}

export async function requeueProviderJob(formData: FormData) {
  const { sb } = await requirePermission("providers.manage");
  const queueId = Number(formData.get("queue_id"));
  const note = String(formData.get("note") || "").trim().slice(0, 1000);
  if (!Number.isSafeInteger(queueId) || queueId < 1) throw new Error("معرّف المهمة غير صالح");
  if (note.length < 8) throw new Error("تحقق من حالة الطلب لدى المزود وسجّل ملاحظة (8 أحرف على الأقل)");

  const { error } = await sb.rpc("admin_requeue_provider_job", { p_queue_id: queueId, p_note: note });
  if (error) throw new Error("تعذر إعادة المهمة. لا تعاودها قبل التحقق من عدم تنفيذ المزود للطلب.");
  revalidatePath("/admin/providers");
  revalidatePath("/admin/orders");
}


function providerValue(source: unknown, path: unknown): unknown {
  if (typeof path !== "string" || !/^[a-zA-Z0-9_.-]{1,180}$/.test(path) || /(^|\.)(?:__proto__|constructor|prototype)(\.|$)/.test(path)) return undefined;
  return path.split(".").reduce<unknown>((value, key) => value !== null && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined, source);
}

export async function syncProviderCatalog(formData: FormData) {
  const { sb } = await requirePermission("providers.manage");
  const id = Number(formData.get("id"));
  if (!Number.isSafeInteger(id) || id < 1) throw new Error("معرّف المزود غير صالح");
  const { data: provider, error } = await sb.from("providers")
    .select("id,name,base_url,adapter_code,active,auth_type,secret_ref,headers_config,request_config")
    .eq("id", id).single();
  if (error || !provider || (!provider.active && provider.adapter_code !== "alzaeem_api")) throw new Error("المزود غير موجود أو غير مفعّل");
  const config = (provider.request_config || {}) as Record<string, unknown>;
  if (provider.adapter_code === "alzaeem_api") {
    const { requestAlzaeemApi } = await import("../../../../workers/alzaeem-api-adapter.mjs");
    const result = await requestAlzaeemApi(provider, "/client/api/products");
    if (!result.response.ok || !Array.isArray(result.data) || result.data.length === 0 || result.data.length > 5000) {
      const errorText = result.data?.msg || result.data?.message || ("HTTP " + result.response.status);
      throw new Error("تعذر جلب كتالوج Alzaeem: " + String(errorText).slice(0, 400));
    }
    const rows = result.data.map((item: any) => {
      const externalId = item?.id;
      const price = Number(item?.price);
      if ((typeof externalId !== "string" && typeof externalId !== "number") || !/^[0-9]+$/.test(String(externalId)) ||
          typeof item?.name !== "string" || !item.name.trim() || !Number.isFinite(price) || price < 0) {
        throw new Error("يحتوي كتالوج Alzaeem على منتج بمعرّف أو اسم أو سعر غير صالح؛ لم يتم حفظ أي جزء من الكتالوج.");
      }
      const qtyValues = item.qty_values;
      const availableRaw = item.available;
      const availableText = String(availableRaw ?? "").trim().toLowerCase();
      const availableValue = availableRaw === true || availableRaw === 1 || ["1", "true", "yes", "available", "active", "on"].includes(availableText)
        ? true
        : availableRaw === false || availableRaw === 0 || ["0", "false", "no", "unavailable", "inactive", "off"].includes(availableText)
          ? false
          : null;
      const availabilityStatus = availableValue === true ? "available" : availableValue === false ? "unavailable" : "unknown";
      let minQty: number | null = null;
      let maxQty: number | null = null;
      let quantityLimitsStatus: "default_single" | "valid" | "missing" | "invalid" = "missing";
      const parsePositiveInteger = (value: unknown): number | null => {
        if (value === null || value === undefined || (typeof value === "string" && !value.trim())) return null;
        const parsed = typeof value === "number" ? value : Number(String(value).trim());
        return Number.isSafeInteger(parsed) && parsed >= 1 ? parsed : null;
      };
      if (qtyValues == null) {
        minQty = 1; maxQty = 1; quantityLimitsStatus = "default_single";
      } else if (Array.isArray(qtyValues)) {
        const values = qtyValues.map(parsePositiveInteger).filter((value): value is number => value !== null);
        if (values.length) {
          minQty = Math.min(...values); maxQty = Math.max(...values);
          quantityLimitsStatus = "valid";
        } else {
          quantityLimitsStatus = "invalid";
        }
      } else if (typeof qtyValues === "object") {
        const rawMin = (qtyValues as Record<string, unknown>).min;
        const rawMax = (qtyValues as Record<string, unknown>).max;
        minQty = parsePositiveInteger(rawMin);
        maxQty = parsePositiveInteger(rawMax);
        if (minQty !== null && maxQty !== null && maxQty < minQty) {
          minQty = null; maxQty = null;
          quantityLimitsStatus = "invalid";
        } else if (minQty !== null || maxQty !== null) {
          quantityLimitsStatus = "valid";
        } else {
          quantityLimitsStatus = rawMin == null && rawMax == null ? "missing" : "invalid";
        }
      } else {
        quantityLimitsStatus = "invalid";
      }
      return {
        provider_id: id, external_product_id: String(externalId), external_sku: String(externalId),
        name: item.name.slice(0, 200), external_name: item.name.slice(0, 200), name_en: "",
        currency_code: "USD", currency: "USD", provider_price: price, cost_price: price,
        min_qty: minQty, max_qty: maxQty, active: availableValue !== false,
        raw_catalog: item,
        raw_meta: { source: "alzaeem_api_catalog_sync", provider_name: provider.name,
          source_currency: "USD", currency_verified: true,
          metadata: { quantity_limits_status: quantityLimitsStatus, product_type: item.product_type ?? null, params: item.params ?? null,
            params_schema: item.params_schema ?? null, qty_values: item.qty_values ?? null,
            source_available: availableRaw ?? null, availability_status: availabilityStatus,
            parent_id: item.parent_id ?? null, category_name: item.category_name ?? null,
            category_img: item.category_img ?? null } },
        synced_at: new Date().toISOString(),
      };
    });
    if (new Set(rows.map((row: any) => row.external_product_id)).size !== rows.length) throw new Error("كتالوج Alzaeem يحتوي معرفات مكررة");
    // Keep each PostgREST upsert small: a full Alzaeem catalog can contain
    // hundreds or thousands of rows and exceed the database statement timeout.
    // Upsert is idempotent on provider_id + external_product_id, so a retry
    // safely updates already-saved batches and continues with the remaining rows.
    const batchSize = 50;
    for (let offset = 0; offset < rows.length; offset += batchSize) {
      const batch = rows.slice(offset, offset + batchSize);
      const { error: upsertError } = await sb.from("provider_products")
        .upsert(batch, { onConflict: "provider_id,external_product_id" });
      if (upsertError) {
        throw new Error(
          `تعذر حفظ كتالوج Alzaeem عند الدفعة ${Math.floor(offset / batchSize) + 1} ` +
          `(${Math.min(offset + batch.length, rows.length)} من ${rows.length}): ${upsertError.message}`
        );
      }
    }
    const { error: auditError } = await sb.rpc("admin_log_provider_action", {
      p_action: "provider_catalog_synced", p_details: { provider_id: id, products_count: rows.length },
    });
    if (auditError) throw new Error("تم استيراد كتالوج Alzaeem لكن تعذر تسجيل العملية: " + auditError.message);
    revalidatePath("/admin/providers"); revalidatePath("/admin/provider-catalog"); revalidatePath("/admin/mapping");
    return;
  }
  if (provider.adapter_code === "dhru_fusion") {
    const accountResult = await dhruRequest(provider, "accountinfo");
    if (!accountResult.ok) throw new Error(accountResult.error || "تعذر قراءة حساب Dhru");
    const findCurrency = (value: unknown, depth = 0): string | null => {
      if (depth > 6 || !value || typeof value !== "object") return null;
      for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
        if (/^(currency|curr|currency_code)$/i.test(key) && typeof child === "string" && /^[A-Za-z]{3}$/.test(child)) return child.toUpperCase();
        const nested = findCurrency(child, depth + 1);
        if (nested) return nested;
      }
      return null;
    };
    const currency = findCurrency(accountResult.data);
    if (!currency || !["USD", "SYP"].includes(currency)) throw new Error("تعذر تأكيد عملة حساب Dhru من accountinfo. لم يتم استيراد الأسعار لتجنب إدخال عملة خاطئة.");
    const catalogResult = await dhruRequest(provider, "imeiservicelist");
    if (!catalogResult.ok) throw new Error(catalogResult.error || "تعذر جلب قائمة خدمات Dhru");
    const services = normalizeDhruServices(catalogResult.data);
    if (!services.length || services.length > 5000) throw new Error("استجابة Dhru لا تحتوي خدمات قابلة للاستيراد؛ لم يتم تعديل الكتالوج.");
    const rows = services.map((service) => {
      const externalId = service.SERVICEID;
      const price = Number(service.CREDIT);
      const minRaw = service.MINQNT ?? service.min_qty ?? null;
      const maxRaw = service.MAXQNT ?? service.max_qty ?? null;
      const minQty = minRaw == null || minRaw === "" ? null : Number(minRaw);
      const maxQty = maxRaw == null || maxRaw === "" ? null : Number(maxRaw);
      if ((typeof externalId !== "string" && typeof externalId !== "number") || !String(externalId).trim() || !Number.isFinite(price) || price < 0) throw new Error("تحتوي خدمات Dhru على معرّف أو CREDIT غير صالح");
      if ((minQty !== null && (!Number.isSafeInteger(minQty) || minQty < 1)) || (maxQty !== null && (!Number.isSafeInteger(maxQty) || maxQty < 1)) || (minQty !== null && maxQty !== null && maxQty < minQty)) throw new Error(`حدود كمية غير صالحة لخدمة Dhru ${String(externalId)}`);
      const metadata = { service_type: service.SERVICETYPE ?? null, info: service.INFO ?? null, time: service.TIME ?? null, quantity_supported: service.QNT ?? null, quantity_options: service.QNTOPTIONS ?? null, custom_fields: service.Requires?.Custom ?? service.Requires ?? null, group: service._group || null };
      return { provider_id: id, external_product_id: String(externalId).slice(0,160), external_sku: String(externalId).slice(0,160), name: String(service.SERVICENAME).slice(0,200), external_name: String(service.SERVICENAME).slice(0,200), name_en: "", currency_code: currency, currency, provider_price: price, cost_price: price, min_qty: minQty, max_qty: maxQty, active: true, raw_catalog: service, raw_meta: { source: "dhru_fusion_catalog_sync", provider_name: provider.name, metadata, source_currency: currency, currency_verified: true }, synced_at: new Date().toISOString() };
    });
    if (new Set(rows.map(row => row.external_product_id)).size !== rows.length) throw new Error("قائمة Dhru تحتوي SERVICEID مكرر");
    const { error: upsertError } = await sb.from("provider_products").upsert(rows, { onConflict: "provider_id,external_product_id" });
    if (upsertError) throw new Error("تعذر حفظ كتالوج Dhru: " + upsertError.message);
    const { error: auditError } = await sb.rpc("admin_log_provider_action", { p_action: "provider_catalog_synced", p_details: { provider_id: id, products_count: rows.length, adapter: "dhru_fusion", currency } });
    if (auditError) throw new Error("تم استيراد الكتالوج لكن تعذر تسجيل العملية: " + auditError.message);
    revalidatePath("/admin/providers");
    revalidatePath("/admin/mapping");
    return;
  }
  const endpoint = config.catalog_endpoint || (provider.adapter_code === "mega_api" ? "/api/fastapi/products" : undefined);
  if (typeof endpoint !== "string" || !endpoint.startsWith("/") || endpoint.startsWith("//")) throw new Error("أضف catalog_endpoint كمسار نسبي ضمن إعدادات الطلب");
  const base = validateProviderBaseUrl(provider.base_url);
  const url = new URL(endpoint, base);
  if (url.origin !== base.origin) throw new Error("مسار الكتالوج يجب أن يبقى ضمن نطاق المزود");
  const headers: Record<string, string> = { accept: "application/json" };
  const custom = provider.headers_config as Record<string, unknown> | null;
  for (const [key, value] of Object.entries(custom || {})) {
    if (!SAFE_HEADER.test(key) || /(?:authorization|host|content-length|cookie|api[-_]?key|token|secret|password)/i.test(key) || typeof value !== "string" || /[\r\n]/.test(value)) throw new Error("ترويسات المزود غير صالحة");
    headers[key] = value;
  }
  const secret = provider.secret_ref ? process.env[provider.secret_ref] : undefined;
  if (provider.auth_type !== "none" && !secret) throw new Error("متغير سر المزود غير مضبوط في بيئة الخادم");
  if (provider.auth_type === "bearer" && secret) headers.authorization = `Bearer ${secret}`;
  else if (provider.auth_type === "api_key_header" && secret) {
    const name = typeof config.api_key_header === "string" ? config.api_key_header : provider.adapter_code === "mega_api" ? "apiToken" : "x-api-key";
    if (!SAFE_HEADER.test(name) || /^(authorization|host|content-length|cookie)$/i.test(name)) throw new Error("اسم ترويسة API Key غير صالح");
    headers[name] = secret;
  } else if (provider.auth_type === "basic" && secret) headers.authorization = `Basic ${Buffer.from(secret).toString("base64")}`;
  else if (provider.auth_type !== "none") throw new Error("نوع مصادقة المزود غير مدعوم في استيراد الكتالوج");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  let response: Response;
  try {
    response = await fetch(url, { method: "GET", headers, signal: controller.signal, redirect: "error", cache: "no-store" });
  } catch (error) {
    throw new Error(error instanceof Error && error.name === "AbortError" ? "انتهت مهلة جلب كتالوج المزود" : "تعذر الاتصال بكتالوج المزود");
  } finally { clearTimeout(timer); }
  if (!response.ok) throw new Error(`فشل جلب الكتالوج (HTTP ${response.status})`);
  let payload: unknown;
  try { payload = await response.json(); } catch { throw new Error("استجابة كتالوج المزود ليست JSON صالحاً"); }
  const productsPath = typeof config.catalog_products_path === "string" ? config.catalog_products_path : "data.products";
  let products = providerValue(payload, productsPath);
  if (provider.adapter_code === "mega_api" && !Array.isArray(products)) {
    for (const candidate of ["data", "data.products", "data.items", "products", "items", "result.products"]) {
      const found = providerValue(payload, candidate);
      if (Array.isArray(found)) { products = found; break; }
    }
  }
  if (!Array.isArray(products) || products.length === 0 || products.length > 5000) throw new Error("لم يتم العثور على قائمة منتجات صالحة في استجابة المزود؛ تحقق من catalog_products_path بعد مراجعة شكل JSON الفعلي");
  const mapping = (config.catalog_mapping && typeof config.catalog_mapping === "object" ? config.catalog_mapping : {}) as Record<string, unknown>;
  const idPath = mapping.id || "id";
  const namePath = mapping.name || "name";
  const pricePath = mapping.price || "price";
  const currencyPath = mapping.currency || "currency";
  const activePath = mapping.active || "isActive";
  const rows = products.map((item) => {
    const externalId = providerValue(item, idPath) ?? (provider.adapter_code === "mega_api" ? providerValue(item, "product_id") ?? providerValue(item, "productId") : undefined);
    const name = providerValue(item, namePath) ?? (provider.adapter_code === "mega_api" ? providerValue(item, "product_name") ?? providerValue(item, "productName") : undefined);
    const rawPrice = providerValue(item, pricePath) ?? (provider.adapter_code === "mega_api" ? providerValue(item, "amount") ?? providerValue(item, "cost") : undefined);
    const price = Number(rawPrice);
    const rawCurrency = providerValue(item, currencyPath) ?? (provider.adapter_code === "mega_api" ? providerValue(item, "currency_code") : undefined);
    const configuredCurrency = typeof config.catalog_default_currency === "string" ? config.catalog_default_currency.toUpperCase() : "";
    const currencyOverride = typeof config.catalog_currency_override === "string" ? config.catalog_currency_override.toUpperCase() : "";
    const currency = currencyOverride || (typeof rawCurrency === "string" && /^[A-Za-z]{3}$/.test(rawCurrency) ? rawCurrency.toUpperCase() : configuredCurrency);
    if (!/^[A-Z]{3}$/.test(currency)) throw new Error(`عملة المنتج ${String(externalId)} غير موجودة في استجابة المزود. اضبط catalog_default_currency بعد التأكد من العملة الأصلية، أو عيّن catalog_mapping.currency.`);
    if (!["USD", "SYP"].includes(currency)) throw new Error(`عملة المنتج ${String(externalId)} غير مدعومة حالياً: ${currency}`);
    const activeValue = providerValue(item, activePath) ?? (provider.adapter_code === "mega_api" ? providerValue(item, "active") : undefined);
    if ((typeof externalId !== "string" && typeof externalId !== "number") || !String(externalId).trim() || !Number.isFinite(price) || price < 0) throw new Error("تحتوي استجابة المزود على منتج دون معرّف أو سعر صالح");
    const metadata: Record<string, unknown> = {};
    const metadataPaths = (config.catalog_metadata_paths && typeof config.catalog_metadata_paths === "object" ? config.catalog_metadata_paths : {}) as Record<string, unknown>;
    for (const [key, sourcePath] of Object.entries(metadataPaths)) {
      if (!/^[a-zA-Z0-9_.-]{1,80}$/.test(key)) continue;
      const value = providerValue(item, sourcePath);
      if (value === undefined) continue;
      const encoded = JSON.stringify(value);
      if (encoded && encoded.length <= 10000) metadata[key] = value;
    }
    if (provider.adapter_code === "mega_api" && metadata.daynamicFields === undefined) {
      const dynamicFields = providerValue(item, "daynamicFields");
      if (dynamicFields !== undefined) metadata.daynamicFields = dynamicFields;
    }
    const minPath = mapping.min_qty || "minCount";
    const maxPath = mapping.max_qty || "maxCount";
    const minRaw = providerValue(item, minPath) ?? providerValue(item, "min_count");
    const maxRaw = providerValue(item, maxPath) ?? providerValue(item, "max_count");
    const minQty = minRaw == null || minRaw === "" ? null : Number(minRaw);
    const maxQty = maxRaw == null || maxRaw === "" ? null : Number(maxRaw);
    if ((minQty !== null && (!Number.isSafeInteger(minQty) || minQty < 1)) || (maxQty !== null && (!Number.isSafeInteger(maxQty) || maxQty < 1)) || (minQty !== null && maxQty !== null && maxQty < minQty)) throw new Error(`حدود كمية غير صالحة في منتج المزود ${String(externalId)}`);
    return {
      provider_id: id, external_product_id: String(externalId).slice(0, 160), external_sku: String(externalId).slice(0, 160),
      name: typeof name === "string" ? name.slice(0, 200) : String(externalId),
      external_name: typeof name === "string" ? name.slice(0, 200) : String(externalId),
      name_en: "", currency_code: currency, currency, provider_price: price, cost_price: price, min_qty: minQty, max_qty: maxQty,
      active: activeValue === undefined ? true : activeValue === true || activeValue === 1 || activeValue === "1" || activeValue === "true",
      raw_catalog: item, raw_meta: { source: "catalog_sync", provider_name: provider.name, metadata, source_currency: currency, currency_verified: true }, synced_at: new Date().toISOString(),
    };
  });
  const unique = new Set(rows.map(row => row.external_sku));
  if (unique.size !== rows.length) throw new Error("استجابة المزود تحتوي معرّفات منتجات مكررة");
  const { error: upsertError } = await sb.from("provider_products").upsert(rows, { onConflict: "provider_id,external_product_id" });
  if (upsertError) throw new Error("تعذر حفظ كتالوج المزود: " + upsertError.message);
  const { error: auditError } = await sb.rpc("admin_log_provider_action", {
    p_action: "provider_catalog_synced", p_details: { provider_id: id, products_count: rows.length },
  });
  if (auditError) throw new Error("تم استيراد الكتالوج لكن تعذر تسجيل العملية في سجل الإدارة: " + auditError.message);
  revalidatePath("/admin/providers");
  revalidatePath("/admin/mapping");
}
