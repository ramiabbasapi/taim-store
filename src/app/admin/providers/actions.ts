"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isIP } from "node:net";
import { requirePermission } from "@/lib/auth";

const schema = z.object({
  id: z.coerce.number().int().positive().optional(),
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
  validateProviderBaseUrl(v.base_url);
  const requestConfig = parseObject(v.request_config, "إعدادات الطلب");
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
    name: v.name, code: v.code, base_url: v.base_url, notes: v.notes,
    active: v.active === "on", service_type: v.service_type, auth_type: v.auth_type,
    secret_ref: v.secret_ref || null, webhook_secret_ref: v.webhook_secret_ref || null, supports_idempotency: v.supports_idempotency === "on", mode: v.mode,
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
    .select("id,base_url,auth_type,secret_ref,headers_config,request_config")
    .eq("id", id).single();
  if (readError || !provider) throw new Error("تعذر العثور على المزود");
  const config = (provider.request_config || {}) as Record<string, unknown>;
  const endpoint = config.health_endpoint;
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
    const headerName = typeof config.api_key_header === "string" ? config.api_key_header : "x-api-key";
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
  const providerUpdate: Record<string, unknown> = { connection_status: ok ? "ok" : "failed", last_checked_at: new Date().toISOString(), health_checked_at: new Date().toISOString(), last_error: errorText };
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
